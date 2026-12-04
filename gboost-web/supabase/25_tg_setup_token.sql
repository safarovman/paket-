-- 25_tg_setup_token.sql — botni bazadan ulash uchun bir martalik kalit (10 daqiqa).
-- Ishlatish (SQL Editor):
--   with t as (insert into public.tg_setup_tokens(token) values (encode(extensions.gen_random_bytes(24),'hex')) returning token)
--   select net.http_post(url := 'https://acwlvsazpqjnunqbaxyx.supabase.co/functions/v1/tg-bot',
--     body := jsonb_build_object('action','setup_db','token',(select token from t)),
--     headers := '{"Content-Type":"application/json"}'::jsonb);
create table if not exists public.tg_setup_tokens (token text primary key, created_at timestamptz not null default now());
alter table public.tg_setup_tokens enable row level security;
revoke all on public.tg_setup_tokens from anon, authenticated, public;

create or replace function public.bot_take_setup_token(p_token text)
returns boolean language plpgsql security definer set search_path = public as $$
declare n int;
begin
  delete from public.tg_setup_tokens where token = p_token and created_at > now() - interval '10 minutes';
  get diagnostics n = row_count;
  delete from public.tg_setup_tokens where created_at < now() - interval '10 minutes';
  return n > 0;
end $$;
revoke all on function public.bot_take_setup_token(text) from public, anon, authenticated;
grant execute on function public.bot_take_setup_token(text) to service_role;
