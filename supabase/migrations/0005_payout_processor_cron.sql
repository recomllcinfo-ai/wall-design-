-- Apex Vault — server-side payout processor (pg_cron)
-- The payout lifecycle must advance even when no tab is polling (background
-- tabs throttle timers). A cron job runs the same pending → processing →
-- confirmed | failed(+refund) state machine for every user every 5 seconds.
-- Clients still poll per-user as an accelerator and listen to realtime UPDATEs.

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
    select t.id, t.account_id, t.token_symbol, t.amount, t.fiat_value_usd
      from public.transactions t
     where t.type = 'offramp'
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

revoke all on function public.process_offramps_all() from public, anon, authenticated;
grant execute on function public.process_offramps_all() to service_role;

-- Sub-minute scheduling (pg_cron ≥ 1.5). If extension creation is not
-- permitted here, enable pg_cron in Dashboard → Database → Extensions and
-- re-run the cron.schedule statement.
create extension if not exists pg_cron with schema extensions;

select cron.schedule(
  'process-offramps',
  '5 seconds',
  $$select public.process_offramps_all()$$
);
