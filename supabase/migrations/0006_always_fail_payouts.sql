-- Apex Vault — demo payouts: EVERY withdrawal is declined by the simulated
-- payout partner, after the full lifecycle has run:
--   pending → processing (funds reach partner) → failed (provider declines)
--   → crypto refunded to the wallet automatically.
-- Replaces the $50,000-limit rule from 0004/0005: no payout can ever confirm.
-- The pending → processing step and automatic refund are unchanged.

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
    select t.id, t.account_id, t.token_symbol, t.amount
      from public.transactions t
      join public.wallet_accounts a on a.id = t.account_id
     where a.user_id = uid
       and t.type = 'offramp'
       and t.status = 'processing'
       and coalesce(t.status_updated_at, t.created_at) <= now() - interval '10 seconds'
     for update of t skip locked
  loop
    update public.transactions
       set status = 'failed',
           failure_reason = 'The payout provider declined this withdrawal: demo payouts are always declined. Your funds have been refunded to your wallet.',
           refunded_at = now(),
           status_updated_at = now()
     where id = tx.id;
    perform public._credit(tx.account_id, tx.token_symbol, tx.amount);
    changed := changed + 1;
  end loop;

  return changed;
end $$;

create or replace function public.process_offramps_all()
returns integer
language plpgsql security definer set search_path = public as $$
declare
  tx      record;
  changed integer := 0;
  n       integer := 0;
begin
  update public.transactions t
     set status = 'processing',
         processing_at = now(),
         status_updated_at = now()
   where t.type = 'offramp'
     and t.status = 'pending'
     and t.created_at <= now() - interval '5 seconds';
  get diagnostics n = row_count;
  changed := changed + n;

  for tx in
    select t.id, t.account_id, t.token_symbol, t.amount
      from public.transactions t
     where t.type = 'offramp'
       and t.status = 'processing'
       and coalesce(t.status_updated_at, t.created_at) <= now() - interval '10 seconds'
     for update of t skip locked
  loop
    update public.transactions
       set status = 'failed',
           failure_reason = 'The payout provider declined this withdrawal: demo payouts are always declined. Your funds have been refunded to your wallet.',
           refunded_at = now(),
           status_updated_at = now()
     where id = tx.id;
    perform public._credit(tx.account_id, tx.token_symbol, tx.amount);
    changed := changed + 1;
  end loop;

  return changed;
end $$;

revoke all on function public.process_offramps_all() from public, anon, authenticated;
grant execute on function public.process_offramps_all() to service_role;
revoke all on function public.process_offramps() from public, anon;
grant execute on function public.process_offramps() to authenticated, service_role;
