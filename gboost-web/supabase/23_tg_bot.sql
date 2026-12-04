-- 23_tg_bot.sql — Telegram bot orqali balans to'ldirish.
-- Oqim: saytda olmos miqdori → request_deposit('telegram') → PAY-kod → botga /start PAY-kod
--       → bot karta va summani beradi → foydalanuvchi chek rasmini yuboradi → bot adminlarga yuboradi
--       → admin "Tasdiqlash" bosadi → balans to'ldiriladi. Bot O'ZI hech qachon balansni to'ldirmaydi.
-- Bu funksiyalarni faqat Edge Function (service_role) chaqira oladi.

alter table public.deposits add column if not exists tg_chat_id bigint;
alter table public.deposits add column if not exists receipt_at timestamptz;
alter table public.deposits add column if not exists reviewed_via text;
create index if not exists deposits_tg_chat_idx on public.deposits (tg_chat_id) where tg_chat_id is not null;

-- Bot nomi saytga ochiq (havola uchun)
drop policy if exists "settings bot public read" on public.site_settings;
create policy "settings bot public read" on public.site_settings for select using (key = 'telegram_bot');

-- 1) /start PAY-kod — so'rovni shu chatga bog'laydi, to'lov ma'lumotini qaytaradi
create or replace function public.bot_start(p_code text, p_chat bigint)
returns jsonb language plpgsql security definer set search_path = public as $$
declare d public.deposits; s jsonb; p public.profiles;
begin
  select * into d from public.deposits where code = upper(trim(p_code)) for update;
  if d.id is null then return jsonb_build_object('error', 'not_found'); end if;
  if d.status <> 'pending' then return jsonb_build_object('error', 'closed', 'status', d.status); end if;
  if d.tg_chat_id is not null and d.tg_chat_id <> p_chat then return jsonb_build_object('error', 'other_chat'); end if;
  if d.created_at < now() - interval '24 hours' then return jsonb_build_object('error', 'expired'); end if;
  update public.deposits set tg_chat_id = p_chat, method = 'telegram' where id = d.id;
  select value into s from public.site_settings where key = 'deposit';
  select * into p from public.profiles where id = d.user_id;
  return jsonb_build_object('ok', true, 'code', d.code, 'amount', d.amount,
    'card', coalesce(s->>'card', ''), 'owner', coalesce(s->>'owner', ''),
    'public_id', p.public_id, 'username', p.username);
end $$;

-- 2) Chek keldi — shu chatning oxirgi ochiq so'rovi (adminga yuborish uchun ma'lumot)
create or replace function public.bot_receipt(p_chat bigint)
returns jsonb language plpgsql security definer set search_path = public as $$
declare d public.deposits; p public.profiles;
begin
  select * into d from public.deposits
   where tg_chat_id = p_chat and status = 'pending' and created_at > now() - interval '24 hours'
   order by created_at desc limit 1 for update;
  if d.id is null then return jsonb_build_object('error', 'no_pending'); end if;
  -- spamdan himoya: bitta so'rovga 1 daqiqada ko'pi bilan bitta chek
  if d.receipt_at is not null and d.receipt_at > now() - interval '1 minute' then
    return jsonb_build_object('error', 'too_fast');
  end if;
  update public.deposits set receipt_at = now() where id = d.id;
  select * into p from public.profiles where id = d.user_id;
  return jsonb_build_object('ok', true, 'id', d.id, 'code', d.code, 'amount', d.amount,
    'public_id', p.public_id, 'username', p.username, 'telegram', p.telegram, 'email', p.email);
end $$;

-- 3) Admin tugmani bosdi — tasdiqlash / rad etish (adminligini Edge Function tekshiradi)
create or replace function public.bot_review(p_id uuid, p_approve boolean, p_by text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare d public.deposits;
begin
  select * into d from public.deposits where id = p_id for update;
  if d.id is null then return jsonb_build_object('error', 'not_found'); end if;
  if d.status <> 'pending' then return jsonb_build_object('error', 'closed', 'status', d.status, 'chat', d.tg_chat_id); end if;
  update public.deposits set status = case when p_approve then 'approved' else 'rejected' end,
                             reviewed_via = left('telegram:' || coalesce(p_by, ''), 80)
   where id = d.id;
  if p_approve then perform public._add_balance(d.user_id, d.amount, 'deposit', 'telegram'); end if;
  return jsonb_build_object('ok', true, 'status', case when p_approve then 'approved' else 'rejected' end,
    'chat', d.tg_chat_id, 'amount', d.amount, 'code', d.code,
    'balance', (select balance from public.profiles where id = d.user_id));
end $$;

-- 4) Bot nomini saqlash (sozlashda)
create or replace function public.bot_set_info(p_username text)
returns void language sql security definer set search_path = public as $$
  insert into public.site_settings(key, value) values ('telegram_bot', jsonb_build_object('username', p_username))
  on conflict (key) do update set value = excluded.value;
$$;

revoke all on function public.bot_start(text, bigint)          from public, anon, authenticated;
revoke all on function public.bot_receipt(bigint)              from public, anon, authenticated;
revoke all on function public.bot_review(uuid, boolean, text)  from public, anon, authenticated;
revoke all on function public.bot_set_info(text)               from public, anon, authenticated;
grant execute on function public.bot_start(text, bigint)         to service_role;
grant execute on function public.bot_receipt(bigint)             to service_role;
grant execute on function public.bot_review(uuid, boolean, text) to service_role;
grant execute on function public.bot_set_info(text)              to service_role;
