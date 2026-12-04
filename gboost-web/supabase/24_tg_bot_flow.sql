-- 24_tg_bot_flow.sql — Telegram bot: to'liq to'ldirish oqimi bot ichida.
-- Hisob to'ldirish → ID → "Bu aniq sizmi?" → summa (so'm) → "Barcha ilovalardan" → karta → chek
-- → chek adminga (Telegram + admin panel) → admin tasdiqlaydi/rad etadi → foydalanuvchiga botda xabar.
-- Cheklar Supabase'da SAQLANMAYDI: faqat Telegram file_id (qisqa matn) yoziladi.

-- Suhbat holati (har bir chat uchun)
create table if not exists public.tg_sessions (
  chat_id    bigint primary key,
  step       text not null default 'idle',
  profile_id uuid references public.profiles(id) on delete set null,
  som        bigint,
  known_ids  bigint[] not null default '{}',
  updated_at timestamptz not null default now()
);
alter table public.tg_sessions enable row level security;
revoke all on public.tg_sessions from anon, authenticated, public;
grant select, insert, update, delete on public.tg_sessions to service_role;

alter table public.deposits add column if not exists receipt_file_id text;
alter table public.deposits add column if not exists receipt_is_photo boolean;
alter table public.deposits add column if not exists tg_notified_at timestamptz;
alter table public.deposits add column if not exists admin_msgs jsonb;
alter table public.deposits add column if not exists som bigint;

-- ID bo'yicha foydalanuvchini topish (ban bo'lganlar chiqmaydi)
create or replace function public.bot_find_profile(p_public_id bigint)
returns jsonb language sql security definer set search_path = public as $$
  select case when p.id is null then jsonb_build_object('error', 'not_found')
              else jsonb_build_object('ok', true, 'id', p.id, 'public_id', p.public_id, 'username', p.username) end
  from (select 1) x left join public.profiles p on p.public_id = p_public_id and not coalesce(p.is_banned, false);
$$;

-- So'rov yaratish: summa so'mda, balansga olmos (1 olmos = 847 so'm, pastga yaxlitlanadi)
create or replace function public.bot_create_deposit(p_chat bigint, p_profile uuid, p_som bigint)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_code text; v_olmos bigint; s jsonb; v_id uuid;
begin
  if p_som is null or p_som < 10000 then return jsonb_build_object('error', 'min'); end if;
  if p_som > 10000000 then return jsonb_build_object('error', 'max'); end if;
  v_olmos := floor(p_som / 847.0)::bigint;
  if not exists (select 1 from public.profiles where id = p_profile and not coalesce(is_banned, false)) then
    return jsonb_build_object('error', 'no_user');
  end if;
  if (select count(*) from public.deposits where user_id = p_profile and status = 'pending') >= 3 then
    return jsonb_build_object('error', 'too_many');
  end if;
  if (select count(*) from public.deposits where tg_chat_id = p_chat and created_at > now() - interval '1 hour') >= 6 then
    return jsonb_build_object('error', 'rate');
  end if;
  select value into s from public.site_settings where key = 'deposit';
  if s is not null and not coalesce((s->>'enabled')::boolean, true) then
    return jsonb_build_object('error', 'disabled', 'message', coalesce(s->>'message', ''));
  end if;
  loop
    v_code := public._gen_code('PAY');
    begin
      insert into public.deposits(user_id, amount, som, method, note, code, card_last4, tg_chat_id)
      values (p_profile, v_olmos, p_som, 'telegram', p_som || ' so''m — Telegram bot', v_code,
              right(regexp_replace(coalesce(s->>'card',''), '\D', '', 'g'), 4), p_chat)
      returning id into v_id;
      exit;
    exception when unique_violation then null;
    end;
  end loop;
  return jsonb_build_object('ok', true, 'id', v_id, 'code', v_code, 'amount', v_olmos, 'som', p_som,
    'card', coalesce(s->>'card', ''), 'owner', coalesce(s->>'owner', ''));
end $$;

-- Chek keldi: shu chatning oxirgi ochiq so'roviga biriktiriladi
create or replace function public.bot_receipt2(p_chat bigint, p_file text, p_photo boolean)
returns jsonb language plpgsql security definer set search_path = public as $$
declare d public.deposits; p public.profiles;
begin
  select * into d from public.deposits
   where tg_chat_id = p_chat and status = 'pending' and created_at > now() - interval '24 hours'
   order by created_at desc limit 1 for update;
  if d.id is null then return jsonb_build_object('error', 'no_pending'); end if;
  if d.receipt_at is not null and d.receipt_at > now() - interval '1 minute' then
    return jsonb_build_object('error', 'too_fast');
  end if;
  update public.deposits set receipt_at = now(), receipt_file_id = left(p_file, 300), receipt_is_photo = p_photo where id = d.id;
  select * into p from public.profiles where id = d.user_id;
  return jsonb_build_object('ok', true, 'id', d.id, 'code', d.code, 'amount', d.amount, 'som', coalesce(d.som, d.amount * 847),
    'public_id', p.public_id, 'username', p.username, 'telegram', p.telegram);
end $$;

create or replace function public.bot_save_admin_msgs(p_id uuid, p_msgs jsonb)
returns void language sql security definer set search_path = public as $$
  update public.deposits set admin_msgs = p_msgs where id = p_id;
$$;

-- Botdagi admin tugmasi
create or replace function public.bot_review(p_id uuid, p_approve boolean, p_by text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare d public.deposits;
begin
  select * into d from public.deposits where id = p_id for update;
  if d.id is null then return jsonb_build_object('error', 'not_found'); end if;
  if d.status <> 'pending' then return jsonb_build_object('error', 'closed', 'status', d.status, 'chat', d.tg_chat_id); end if;
  update public.deposits set status = case when p_approve then 'approved' else 'rejected' end,
                             reviewed_via = left('telegram:' || coalesce(p_by, ''), 80),
                             tg_notified_at = now()
   where id = d.id;
  if p_approve then perform public._add_balance(d.user_id, d.amount, 'deposit', 'telegram'); end if;
  return jsonb_build_object('ok', true, 'status', case when p_approve then 'approved' else 'rejected' end,
    'chat', d.tg_chat_id, 'amount', d.amount, 'code', d.code, 'admin_msgs', d.admin_msgs,
    'balance', (select balance from public.profiles where id = d.user_id));
end $$;

-- Admin panelda tasdiqlanganda: foydalanuvchiga bir marta xabar berish uchun ma'lumot
create or replace function public.bot_take_notify(p_id uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare d public.deposits;
begin
  select * into d from public.deposits where id = p_id for update;
  if d.id is null or d.tg_chat_id is null or d.status = 'pending' or d.tg_notified_at is not null then
    return jsonb_build_object('skip', true);
  end if;
  update public.deposits set tg_notified_at = now() where id = d.id;
  return jsonb_build_object('ok', true, 'status', d.status, 'chat', d.tg_chat_id, 'amount', d.amount, 'code', d.code,
    'admin_msgs', d.admin_msgs, 'balance', (select balance from public.profiles where id = d.user_id));
end $$;

create or replace function public.bot_get_receipt(p_id uuid)
returns jsonb language sql security definer set search_path = public as $$
  select jsonb_build_object('file', receipt_file_id, 'photo', receipt_is_photo) from public.deposits where id = p_id;
$$;

-- Admin panelda tasdiqlash/rad etish — Telegram foydalanuvchisiga ham xabar ketadi
create or replace function public.admin_deposit(p_id uuid, p_approve boolean)
returns void language plpgsql security definer set search_path = public, extensions as $$
declare d public.deposits;
begin
  perform public._require_admin();
  select * into d from public.deposits where id = p_id for update;
  if d.id is null or d.status <> 'pending' then raise exception 'So''rov topilmadi'; end if;
  update public.deposits set status = case when p_approve then 'approved' else 'rejected' end,
                             reviewed_via = 'site' where id = p_id;
  if p_approve then perform public._add_balance(d.user_id, d.amount, 'deposit', d.method); end if;
  if d.tg_chat_id is not null then
    begin
      perform net.http_post(
        url     := 'https://acwlvsazpqjnunqbaxyx.supabase.co/functions/v1/tg-bot',
        body    := jsonb_build_object('action', 'notify', 'id', d.id),
        headers := '{"Content-Type":"application/json"}'::jsonb);
    exception when others then null;
    end;
  end if;
end $$;

do $$ declare f text; begin
  foreach f in array array['bot_find_profile(bigint)','bot_create_deposit(bigint, uuid, bigint)','bot_receipt2(bigint, text, boolean)',
                           'bot_save_admin_msgs(uuid, jsonb)','bot_review(uuid, boolean, text)','bot_take_notify(uuid)','bot_get_receipt(uuid)'] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
    execute format('grant execute on function public.%s to service_role', f);
  end loop;
end $$;
