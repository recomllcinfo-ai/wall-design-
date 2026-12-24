-- Apex Vault — full withdrawal (fiat off-ramp) lifecycle
--   pending      → request received, crypto debited & held for the payout partner
--   processing   → funds sent to the payout partner, fiat payout in progress
--   confirmed    → payout sent (shown as "Paid" in the app)
--   failed       → provider declined; crypto is refunded to the balance automatically
--
-- All amounts are simulated demo funds. No real money moves anywhere.

-- ── New columns on transactions ──────────────────────────────────────────────
alter table public.transactions add column if not exists payout_method      text;          -- 'bank' | 'card'
alter table public.transactions add column if not exists payout_destination text;          -- masked label, e.g. 'Chase •••• 4821'
alter table public.transactions add column if not exists provider_ref       text;          -- payout reference, e.g. 'APX-WD-1A2B3C4D'
alter table public.transactions add column if not exists failure_reason     text;          -- why the payout failed
alter table public.transactions add column if not exists processing_at      timestamptz;   -- when payout partner received the funds
alter table public.transactions add column if not exists status_updated_at  timestamptz;   -- when status last changed
alter table public.transactions add column if not exists refunded_at        timestamptz;   -- when a failed payout refunded the crypto

-- ── Status now includes 'processing' ─────────────────────────────────────────
alter table public.transactions drop constraint if exists transactions_status_check;
alter table public.transactions add constraint transactions_status_check
  check (status = any (array['pending', 'processing', 'confirmed', 'failed']));

create index if not exists transactions_offramp_inflight_idx
  on public.transactions (account_id)
  where type = 'offramp' and status in ('pending', 'processing');

-- ── Withdrawal request ───────────────────────────────────────────────────────
-- p_fiat_usd is the GROSS USD value of the crypto being sold. The 1% provider
-- fee is computed here and stored in gas_fee_usd, so net payout = fiat_value_usd - gas_fee_usd.
-- p_payout is the masked destination label (never a full account/card number).
drop function if exists public.fiat_offramp(uuid, text, numeric, numeric, text, text);

create or replace function public.fiat_offramp(
  p_account  uuid,
  p_symbol   text,
  p_amount   numeric,
  p_fiat_usd numeric,
  p_payout   text,
  p_network  text,
  p_method   text default 'bank'
) returns text
language plpgsql security definer set search_path = public as $$
declare
  acc   public.wallet_accounts;
  h     text := public._new_hash();
  gross numeric := coalesce(p_fiat_usd, 0);
  fee   numeric := round(coalesce(p_fiat_usd, 0) * 0.01, 2);
  dest  text := nullif(trim(coalesce(p_payout, '')), '');
  ref   text;
begin
  if p_amount is null or p_amount <= 0 then raise exception 'Amount must be greater than 0'; end if;
  if gross <= 0 then raise exception 'Price unavailable — please try again'; end if;
  if p_method is null or p_method not in ('bank', 'card') then raise exception 'Invalid payout method'; end if;
  if dest is null or char_length(dest) < 4 then raise exception 'Payout destination is required'; end if;
  dest := left(dest, 80);

  acc := public._owned_account(p_account);
  perform public._debit(acc.id, p_symbol, p_amount);

  ref := 'APX-WD-' || upper(substr(md5(random()::text || clock_timestamp()::text), 1, 8));

  insert into public.transactions
    (account_id, hash, type, status, from_address, to_address, amount, token_symbol,
     fiat_value_usd, network_id, gas_fee_eth, gas_fee_usd, memo,
     payout_method, payout_destination, provider_ref, status_updated_at)
  values
    (acc.id, h, 'offramp', 'pending', acc.address, dest, p_amount, p_symbol,
     gross, p_network, 0, fee,
     (case p_method when 'card' then 'Payout to card ' else 'Payout to ' end) || dest,
     p_method, dest, ref, now());
  return h;
end $$;

-- ── Payout processor (simulated provider) ────────────────────────────────────
-- Advances the signed-in user's withdrawals:
--   pending    → processing  after 6 s   (funds reach the payout partner)
--   processing → confirmed   after 12 s  (payout sent), or
--   processing → failed      after 12 s  if the gross value exceeds the provider's
--                             $50,000 single-payout limit — the crypto is refunded.
-- Returns how many rows changed so the client only refreshes when needed.
create or replace function public.process_offramps()
returns integer
language plpgsql security definer set search_path = public as $$
declare
  tx      record;
  uid     uuid := auth.uid();
  changed integer := 0;
  n       integer := 0;
begin
  if uid is null then return 0; end if;

  update public.transactions t
     set status = 'processing',
         processing_at = now(),
         status_updated_at = now()
    from public.wallet_accounts a
   where a.id = t.account_id
     and a.user_id = uid
     and t.type = 'offramp'
     and t.status = 'pending'
     and t.created_at <= now() - interval '5 seconds';
  get diagnostics n = row_count;
  changed := changed + n;

  for tx in
    select t.id, t.account_id, t.token_symbol, t.amount, t.fiat_value_usd
      from public.transactions t
      join public.wallet_accounts a on a.id = t.account_id
     where a.user_id = uid
       and t.type = 'offramp'
       and t.status = 'processing'
       and coalesce(t.status_updated_at, t.created_at) <= now() - interval '10 seconds'
     for update of t skip locked
  loop
    if tx.fiat_value_usd > 50000 then
      update public.transactions
         set status = 'failed',
             failure_reason = 'The payout provider declined this withdrawal: it exceeds the $50,000 single-payout limit. Your funds were returned to your wallet.',
             refunded_at = now(),
             status_updated_at = now()
       where id = tx.id;
      perform public._credit(tx.account_id, tx.token_symbol, tx.amount);
    else
      update public.transactions
         set status = 'confirmed',
             status_updated_at = now()
       where id = tx.id;
    end if;
    changed := changed + 1;
  end loop;

  return changed;
end $$;

-- ── Permissions ──────────────────────────────────────────────────────────────
revoke all on function public.fiat_offramp(uuid, text, numeric, numeric, text, text, text) from public, anon;
grant execute on function public.fiat_offramp(uuid, text, numeric, numeric, text, text, text) to authenticated, service_role;

revoke all on function public.process_offramps() from public, anon;
grant execute on function public.process_offramps() to authenticated, service_role;
