-- Optional cleanup for an existing Quietly database that was previously configured
-- for server-delivered Web Push. This does NOT touch public.quietly_vaults or its data.
-- Run once in Supabase SQL Editor only if you previously set up the old push scheduler.

do $$
declare
  old_job record;
begin
  if to_regclass('cron.job') is not null then
    for old_job in execute 'select jobid from cron.job where jobname = $1' using 'quietly-push-every-minute'
    loop
      execute format('select cron.unschedule(%s)', old_job.jobid);
    end loop;
  end if;
end;
$$;

drop function if exists public.quietly_claim_due_reminders();
drop table if exists public.quietly_push_schedules;
drop table if exists public.quietly_push_subscriptions;
drop function if exists public.quietly_set_push_updated_at();

-- If you created these Vault secrets only for Quietly's old push setup, you may
-- delete them manually in Supabase Vault. This script intentionally leaves
-- Vault secrets untouched in case another project feature uses them.
