-- 26_bot_no_autocredit.sql — Telegram'dagi "Tasdiqlash" balansni TO'LDIRMAYDI.
-- Admin chekni tasdiqlaydi → so'rov "tasdiqlangan, to'ldirilmagan" bo'ladi →
-- admin admin panelda foydalanuvchi ID sini yozib, balansni O'ZI to'ldiradi (admin_manual_deposit)
-- → foydalanuvchiga botda "Hisobingiz to'ldirildi" xabari boradi.

alter table public.deposits add column if not exists credited boolean not null default true;

-- Telegram tugmasi: faqat belgilaydi
create or replace function public.bot_review(p_id uuid, p_approve boolean, p_by text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare d public.deposits; p public.profiles;
begin
  select * into d from public.deposits where id = p_id for update;
  if d.id is null then return jsonb_build_object('error', 'not_found'); end if;
  if d.status <> 'pending' then return jsonb_build_object('error', 'closed', 'status', d.status, 'chat', d.tg_chat_id); end if;
  update public.deposits set status = case when p_approve then 'approved' else 'rejected' end,
                             credited = false,
                             reviewed_via = left('telegram:' || coalesce(p_by, ''), 80),
                             tg_notified_at = now()
   where id = d.id;
  select * into p from public.profiles where id = d.user_id;
  return jsonb_build_object('ok', true, 'status', case when p_approve then 'approved' else 'rejected' end,
    'chat', d.tg_chat_id, 'amount', d.amount, 'som', d.som, 'code', d.code, 'admin_msgs', d.admin_msgs,
    'public_id', p.public_id, 'username', p.username);
end $$;

-- Admin paneldagi qo'lda to'ldirish: tasdiqlangan Telegram so'rovini yopadi va foydalanuvchiga botda xabar beradi
create or replace function public.admin_manual_deposit(p_public_id bigint, p_amount bigint, p_note text)
returns text language plpgsql security definer set search_path = public, extensions as $$
declare v_user uuid; v_code text; v_id uuid; src public.deposits; v_chat bigint;
begin
  perform public._require_admin();
  if coalesce(p_amount, 0) < 1 then raise exception 'Minimal summa 1 olmos'; end if;
  select id into v_user from public.profiles where public_id = p_public_id;
  if v_user is null then raise exception 'ID % li foydalanuvchi topilmadi', p_public_id; end if;

  -- shu foydalanuvchining tasdiqlangan, hali to'ldirilmagan eng eski Telegram so'rovi
  select * into src from public.deposits
   where user_id = v_user and status = 'approved' and not credited
   order by created_at limit 1 for update;
  if src.id is not null then update public.deposits set credited = true where id = src.id; end if;
  v_chat := coalesce(src.tg_chat_id,
    (select tg_chat_id from public.deposits where user_id = v_user and tg_chat_id is not null order by created_at desc limit 1));

  loop
    v_code := public._gen_code('PAY');
    begin
      insert into public.deposits(user_id, amount, method, note, code, status, tg_chat_id, admin_msgs)
      values (v_user, p_amount, 'telegram',
              nullif(trim(coalesce(p_note, '') || case when src.id is not null then ' (' || src.code || ')' else '' end), ''),
              v_code, 'approved', v_chat, src.admin_msgs)
      returning id into v_id;
      exit;
    exception when unique_violation then null;
    end;
  end loop;
  perform public._add_balance(v_user, p_amount, 'deposit', 'Telegram orqali: ' || coalesce(nullif(trim(p_note),''), src.code, v_code));

  if v_chat is not null then
    begin
      perform net.http_post(
        url     := 'https://acwlvsazpqjnunqbaxyx.supabase.co/functions/v1/tg-bot',
        body    := jsonb_build_object('action', 'notify', 'id', v_id),
        headers := '{"Content-Type":"application/json"}'::jsonb);
    exception when others then null;
    end;
  end if;
  return v_code;
end $$;

-- Sayt admin panelidagi so'rovni tasdiqlash (balansni to'ldiradi) — credited = true
create or replace function public.admin_deposit(p_id uuid, p_approve boolean)
returns void language plpgsql security definer set search_path = public, extensions as $$
declare d public.deposits;
begin
  perform public._require_admin();
  select * into d from public.deposits where id = p_id for update;
  if d.id is null or d.status <> 'pending' then raise exception 'So''rov topilmadi'; end if;
  update public.deposits set status = case when p_approve then 'approved' else 'rejected' end,
                             credited = true, reviewed_via = 'site' where id = p_id;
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

-- To'ldirilmagan so'rovni yopish (masalan, xato tasdiqlangan bo'lsa) — balansga tegmaydi
create or replace function public.admin_close_uncredited(p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform public._require_admin();
  update public.deposits set credited = true where id = p_id and status = 'approved' and not credited;
end $$;
revoke all on function public.admin_close_uncredited(uuid) from public, anon;
grant execute on function public.admin_close_uncredited(uuid) to authenticated;
