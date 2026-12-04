-- 27_bot_admin_panel.sql — Telegram botdagi admin paneli (/admin):
--   karta va egasini o'zgartirish, adminlar qo'shish/o'chirish, barcha foydalanuvchilarga eslatma (post).
-- Asosiy adminlar — Edge Function secret TELEGRAM_ADMIN_CHAT_IDS (o'zgarmaydi).
-- Qo'shilgan adminlar (tg_admins) — faqat cheklarni tasdiqlaydi/rad etadi.

create table if not exists public.tg_admins (
  chat_id    bigint primary key,
  name       text,
  added_by   bigint,
  created_at timestamptz not null default now()
);
alter table public.tg_admins enable row level security;
revoke all on public.tg_admins from anon, authenticated, public;
grant select, insert, update, delete on public.tg_admins to service_role;

alter table public.tg_sessions add column if not exists blocked boolean not null default false;
alter table public.tg_sessions add column if not exists draft jsonb;   -- admin: eslatma qoralamasi / karta kiritish
alter table public.tg_sessions add column if not exists first_name text;
alter table public.tg_sessions add column if not exists tg_username text;

-- Karta (sayt sozlamasi bilan bir xil joy: site_settings.deposit)
create or replace function public.bot_get_card()
returns jsonb language sql security definer set search_path = public as $$
  select coalesce((select value from public.site_settings where key = 'deposit'), '{}'::jsonb);
$$;

create or replace function public.bot_set_card(p_card text, p_owner text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v jsonb; c text := regexp_replace(coalesce(p_card, ''), '\D', '', 'g');
begin
  if length(c) <> 16 then return jsonb_build_object('error', 'card'); end if;
  select value into v from public.site_settings where key = 'deposit';
  v := coalesce(v, jsonb_build_object('enabled', true, 'message', ''))
       || jsonb_build_object('card', c, 'owner', left(trim(coalesce(p_owner, '')), 60));
  insert into public.site_settings(key, value) values ('deposit', v)
  on conflict (key) do update set value = excluded.value;
  return jsonb_build_object('ok', true, 'card', c);
end $$;

-- Statistika (admin menyusi uchun)
create or replace function public.bot_stats()
returns jsonb language sql security definer set search_path = public as $$
  select jsonb_build_object(
    'users', (select count(*) from public.tg_sessions where not blocked),
    'blocked', (select count(*) from public.tg_sessions where blocked),
    'pending', (select count(*) from public.deposits where status = 'pending' and tg_chat_id is not null and receipt_at is not null),
    'uncredited', (select count(*) from public.deposits where status = 'approved' and not credited));
$$;

do $$ declare f text; begin
  foreach f in array array['bot_get_card()','bot_set_card(text, text)','bot_stats()'] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
    execute format('grant execute on function public.%s to service_role', f);
  end loop;
end $$;
