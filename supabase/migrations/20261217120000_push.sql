-- Phase 6 part B: push notifications (Feature List F1; docs/FCM-Setup.md; NOTES.md 2026-12-14).
--
-- How it fits together:
--   a notifications row is inserted (part A triggers, part C daily job)
--   -> notifications_request_push() queues an HTTPS call to the Edge Function send-push (pg_net,
--      sent only if the transaction commits)
--   -> send-push reads the row and the user's device_tokens with the service role, sends one
--      FCM message per device, sets pushed_at, and deletes tokens FCM reports as gone.
--
-- Two values live in Supabase Vault, not in this file (run once in the SQL Editor):
--   select vault.create_secret('https://<ref>.supabase.co/functions/v1/send-push', 'push_function_url');
--   select vault.create_secret('<a long random password>', 'push_webhook_secret');
-- The same password is the Edge Function secret PUSH_WEBHOOK_SECRET, so send-push answers only
-- this database. If either value is missing, nothing is sent and the inbox still works.

create extension if not exists pg_net with schema extensions;

-- ------------------------------------------------------------------ table

create table public.device_tokens (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references public.profiles (id) on delete cascade,
  token        text not null unique check (char_length(token) between 20 and 4096), -- FCM token
  platform     text not null check (platform in ('android', 'ios', 'web')),
  created_at   timestamptz not null default now(),
  last_seen_at timestamptz not null default now()
);
create index device_tokens_user_idx on public.device_tokens (user_id);

alter table public.device_tokens enable row level security;

create policy "device_tokens: read own" on public.device_tokens
  for select to authenticated using (user_id = (select auth.uid()));

-- Writes only through the functions below (and send-push, which uses the service role).
revoke all on public.device_tokens from public, anon, authenticated;
grant select on public.device_tokens to authenticated;

-- ---------------------------------------------------------------- functions

-- Saves this device for the signed-in user. A token already saved for someone else (another
-- account used the same browser) moves to this user, so a device only gets one person's pushes.
create function public.register_device_token(p_token text, p_platform text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
begin
  if uid is null then
    raise exception 'Please log in again' using errcode = '42501';
  end if;
  if p_token is null or char_length(p_token) not between 20 and 4096 then
    raise exception 'This device could not be registered' using errcode = '22023';
  end if;
  if p_platform is null or p_platform not in ('android', 'ios', 'web') then
    raise exception 'Unknown platform' using errcode = '22023';
  end if;
  insert into public.device_tokens (user_id, token, platform)
  values (uid, p_token, p_platform)
  on conflict (token) do update
    set user_id = excluded.user_id, platform = excluded.platform, last_seen_at = now();
end;
$$;

-- Forgets this device (on log out or when the user turns pushes off).
create function public.remove_device_token(p_token text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is null then
    raise exception 'Please log in again' using errcode = '42501';
  end if;
  delete from public.device_tokens where token = p_token and user_id = (select auth.uid());
end;
$$;

revoke execute on function public.register_device_token(text, text) from public, anon;
revoke execute on function public.remove_device_token(text) from public, anon;
grant execute on function public.register_device_token(text, text) to authenticated;
grant execute on function public.remove_device_token(text) to authenticated;

-- ---------------------------------------------------------------- push hook

-- Never blocks the event: if Vault or pg_net is not set up, or the call cannot be queued, the
-- notification is still saved (the inbox has it) and a warning goes to the database log.
create function public.notifications_request_push()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  fn_url text;
  secret text;
begin
  begin
    select decrypted_secret into fn_url
      from vault.decrypted_secrets where name = 'push_function_url';
    select decrypted_secret into secret
      from vault.decrypted_secrets where name = 'push_webhook_secret';
    if fn_url is null or secret is null then
      return null;
    end if;
    perform net.http_post(
      url := fn_url,
      body := jsonb_build_object('notification_id', new.id),
      headers := jsonb_build_object('Content-Type', 'application/json', 'x-push-secret', secret),
      timeout_milliseconds := 10000);
  exception when others then
    raise warning 'Evenly push not queued: %', sqlerrm;
  end;
  return null;
end;
$$;

revoke execute on function public.notifications_request_push() from public, anon, authenticated;

create trigger notifications_push
  after insert on public.notifications
  for each row execute function public.notifications_request_push();
