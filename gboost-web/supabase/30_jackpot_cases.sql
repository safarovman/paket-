-- 30_jackpot_cases.sql — Jackpot keys: har spinda olmos / jeton / (kam ehtimol bilan) akkaunt.
--
-- Qoidalar (ochiq, saytda ko'rsatiladi):
--  * Keys faqat ichida kamida min_accounts (3) ta akkaunt bo'lganda ochiladi. Akkaunt tushsa — admin yangisini
--    qo'shguncha keys "yangilanmoqda" holatida turadi.
--  * Akkaunt tushish ehtimoli = min(5%, account_share × keys narxi ÷ keysdagi o'rtacha akkaunt narxi);
--    akkauntlar orasida qimmati kamroq tushadi (og'irlik 1/narx).
--  * Qolgan hollarda prizes jadvalidan olmos yoki jeton (miqdorlar keys narxiga mutanosib, 30 olmos = 1×).
--  * Jetonlar faqat akkauntga almashtiriladi: akkaunt narxi jetonda = ceil(olmos narxi ÷ 5).
--  * Sinov (4000 spin): o'yinchilarga ~56–65% qaytadi (olmos + jeton×5 + akkaunt narxi), marja ~35–40%.
--  * Tasodif faqat serverda. Kunlik limit ixtiyoriy (cases.daily_limit, null = cheksiz).

alter table public.profiles add column if not exists jetons bigint not null default 0 check (jetons >= 0);

alter table public.cases add column if not exists prizes jsonb not null default
  '[{"k":"olmos","n":1,"w":25},{"k":"olmos","n":3,"w":12},{"k":"jeton","n":1,"w":18},{"k":"jeton","n":2,"w":16},
    {"k":"jeton","n":4,"w":14},{"k":"jeton","n":7,"w":9},{"k":"jeton","n":12,"w":4.5},{"k":"jeton","n":30,"w":1.5}]'::jsonb;
alter table public.cases add column if not exists min_accounts int not null default 3;
alter table public.cases add column if not exists account_share numeric not null default 0.15;
alter table public.cases add column if not exists daily_limit int;

alter table public.spins add column if not exists prize_kind text;      -- 'account' | 'olmos' | 'jeton'
alter table public.spins add column if not exists prize_amount bigint;

-- Jeton harakatlari tarixi
create table if not exists public.jeton_tx (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  amount bigint not null,
  type text not null,            -- spin | buy | refund | admin
  note text,
  created_at timestamptz not null default now()
);
alter table public.jeton_tx enable row level security;
drop policy if exists "own jeton tx" on public.jeton_tx;
create policy "own jeton tx" on public.jeton_tx for select using (user_id = auth.uid() or public.is_admin());
grant select on public.jeton_tx to authenticated;

create or replace function public._add_jetons(p_user uuid, p_amount bigint, p_type text, p_note text)
returns void language plpgsql security definer set search_path = public as $$
begin
  update public.profiles set jetons = jetons + p_amount where id = p_user;
  if not found then raise exception 'Profil topilmadi'; end if;
  insert into public.jeton_tx(user_id, amount, type, note) values (p_user, p_amount, p_type, left(p_note, 200));
end $$;
revoke all on function public._add_jetons(uuid, bigint, text, text) from public, anon, authenticated;

create or replace function public.jeton_price(p bigint) returns bigint language sql immutable as $$
  select greatest(1, ceil(p / 5.0))::bigint
$$;
grant execute on function public.jeton_price(bigint) to anon, authenticated;

-- Spin xabarlari Telegramga yuborilmaydi (juda ko'p bo'ladi)
drop trigger if exists transactions_notify on public.transactions;
create trigger transactions_notify after insert on public.transactions
  for each row when (new.type not in ('spin', 'spin_win'))
  execute function public._notify_admin();

-- Keys holati (saytda ko'rsatish uchun): akkauntlar soni va akkaunt ehtimoli
create or replace function public.case_info(p_case uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'accounts', count(a.id),
    'min_accounts', c.min_accounts,
    'ready', count(a.id) >= c.min_accounts,
    'account_chance', case when count(a.id) = 0 then 0
                           else least(0.05, c.account_share * c.price / avg(a.price)) end,
    'scale', c.price / 30.0)
  from public.cases c left join public.accounts a on a.case_id = c.id and a.status = 'pool'
  where c.id = p_case
  group by c.id, c.min_accounts, c.account_share, c.price;
$$;
grant execute on function public.case_info(uuid) to anon, authenticated;

-- Spin
drop function if exists public.open_case(uuid);
create function public.open_case(p_case uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  c public.cases; v_bal bigint; v_name text; v_cnt int; v_avg numeric; v_pacc numeric;
  v_r numeric; v_total numeric; v_acc public.accounts; rec record; pz jsonb; v_kind text; v_amt bigint;
  v_scale numeric;
begin
  if auth.uid() is null then raise exception 'Avval tizimga kiring'; end if;
  select * into c from public.cases where cases.id = p_case and active;
  if c.id is null then raise exception 'Keys topilmadi'; end if;

  select count(*), avg(price) into v_cnt, v_avg from public.accounts where case_id = c.id and status = 'pool';
  if v_cnt < c.min_accounts then raise exception 'Keysga yangi akkaunt qo''shilishini kuting'; end if;

  if c.daily_limit is not null and (select count(*) from public.spins
       where user_id = auth.uid() and created_at > now() - interval '1 day') >= c.daily_limit then
    raise exception 'Kunlik spin limiti tugadi';
  end if;

  select balance, username into v_bal, v_name from public.profiles where profiles.id = auth.uid() for update;
  if v_bal < c.price then raise exception 'Balans yetarli emas'; end if;
  perform public._add_balance(auth.uid(), -c.price, 'spin', c.name);

  v_pacc := least(0.05, c.account_share * c.price / v_avg);
  v_r := random();

  if v_r < v_pacc then
    -- Akkaunt: og'irlik 1/narx
    select sum(1.0 / a.price) into v_total from public.accounts a where a.case_id = c.id and a.status = 'pool';
    v_r := random() * v_total;
    for rec in select a.* from public.accounts a where a.case_id = c.id and a.status = 'pool'
               order by a.price desc, a.id for update skip locked loop
      v_r := v_r - 1.0 / rec.price; v_acc := rec; exit when v_r <= 0;
    end loop;
  end if;

  if v_acc.id is not null then
    update public.accounts set status = 'won', owner_id = auth.uid(), updated_at = now() where accounts.id = v_acc.id;
    v_kind := 'account'; v_amt := v_acc.price;
  else
    v_scale := c.price / 30.0;
    select sum((p->>'w')::numeric) into v_total from jsonb_array_elements(c.prizes) p;
    v_r := random() * v_total;
    for pz in select p from jsonb_array_elements(c.prizes) p loop
      v_r := v_r - (pz->>'w')::numeric;
      v_kind := pz->>'k'; v_amt := greatest(1, round((pz->>'n')::numeric * v_scale))::bigint;
      exit when v_r <= 0;
    end loop;
    if v_kind = 'olmos' then perform public._add_balance(auth.uid(), v_amt, 'spin_win', c.name);
    else perform public._add_jetons(auth.uid(), v_amt, 'spin', c.name); end if;
  end if;

  insert into public.spins(user_id, username, case_id, case_name, account_id, title, game, value, prize_kind, prize_amount)
  values (auth.uid(), v_name, c.id, c.name, v_acc.id, v_acc.title, coalesce(v_acc.game, c.game),
          case when v_kind = 'account' then v_acc.price when v_kind = 'olmos' then v_amt else v_amt * 5 end,
          v_kind, v_amt);

  return jsonb_build_object('kind', v_kind, 'amount', v_amt,
    'account', case when v_acc.id is null then null else jsonb_build_object(
      'id', v_acc.id, 'title', v_acc.title, 'game', v_acc.game, 'rank', v_acc.rank,
      'image_url', v_acc.image_url, 'images', v_acc.images, 'price', v_acc.price, 'frame', v_acc.frame) end,
    'balance', (select balance from public.profiles where id = auth.uid()),
    'jetons', (select jetons from public.profiles where id = auth.uid()));
end $$;
revoke all on function public.open_case(uuid) from public, anon;
grant execute on function public.open_case(uuid) to authenticated;

-- Jeton do'koni: bozordagi akkauntni jetonga olish (oddiy xarid kabi ariza bo'ladi)
alter table public.deliveries drop constraint if exists deliveries_source_check;
alter table public.deliveries add constraint deliveries_source_check check (source in ('buy', 'spin', 'jeton'));

create or replace function public.buy_with_jetons(p_account uuid)
returns text language plpgsql security definer set search_path = public as $$
declare a public.accounts; v_j bigint; v_price bigint; v_code text;
begin
  if auth.uid() is null then raise exception 'Avval tizimga kiring'; end if;
  select * into a from public.accounts where id = p_account for update;
  if a.id is null or a.status <> 'active' then raise exception 'Akkaunt sotuvda emas'; end if;
  if a.seller_id = auth.uid() then raise exception 'O''z akkauntingizni ololmaysiz'; end if;
  if (select count(*) from public.deliveries where user_id = auth.uid() and status = 'pending') >= 5 then
    raise exception 'Sizda 5 ta ko''rib chiqilayotgan ariza bor. Avval ular tasdiqlanishini kuting.';
  end if;
  v_price := public.jeton_price(a.price);
  select jetons into v_j from public.profiles where id = auth.uid() for update;
  if v_j < v_price then raise exception 'Jeton yetarli emas: % kerak, sizda %', v_price, v_j; end if;

  perform public._add_jetons(auth.uid(), -v_price, 'buy', '#' || a.public_no || ' ' || a.title);
  update public.accounts set status = 'sold', owner_id = auth.uid(), updated_at = now() where id = a.id;
  loop
    v_code := public._gen_code('ARZ');
    begin
      insert into public.deliveries(code, user_id, account_id, source, price, status)
      values (v_code, auth.uid(), a.id, 'jeton', v_price, 'pending');
      return v_code;
    exception when unique_violation then null;
    end;
  end loop;
end $$;
revoke all on function public.buy_with_jetons(uuid) from public, anon;
grant execute on function public.buy_with_jetons(uuid) to authenticated;

-- Bekor qilish / rad etish: jeton bilan olingan bo'lsa — jeton qaytadi
create or replace function public._refund_order(d public.deliveries, p_note text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if d.source = 'jeton' then perform public._add_jetons(d.user_id, d.price, 'refund', p_note || d.code);
  else perform public._add_balance(d.user_id, d.price, 'refund', p_note || d.code); end if;
end $$;
revoke all on function public._refund_order(public.deliveries, text) from public, anon, authenticated;

create or replace function public.cancel_order(p_order uuid)
returns void language plpgsql security definer set search_path = public as $$
declare d public.deliveries;
begin
  if auth.uid() is null then raise exception 'Avval tizimga kiring'; end if;
  select * into d from public.deliveries where id = p_order and user_id = auth.uid() for update;
  if d.id is null then raise exception 'Ariza topilmadi'; end if;
  if d.status <> 'pending' then raise exception 'Bu arizani endi bekor qilib bo''lmaydi'; end if;
  if d.created_at < now() - public._order_grace() then
    raise exception 'Bekor qilish muddati (5 daqiqa) tugagan — ariza admin tomonidan ko''rib chiqilmoqda';
  end if;
  update public.deliveries set status = 'cancelled', done_at = now(), admin_note = 'Mijoz bekor qildi' where id = d.id;
  perform public._refund_order(d, 'Ariza bekor qilindi: ');
  update public.accounts set status = 'active', owner_id = null, updated_at = now() where id = d.account_id and status = 'sold';
end $$;

create or replace function public.admin_reject_order(p_order uuid, p_note text)
returns void language plpgsql security definer set search_path = public as $$
declare d public.deliveries;
begin
  perform public._require_admin();
  select * into d from public.deliveries where id = p_order for update;
  if d.id is null or d.status <> 'pending' then raise exception 'Ariza topilmadi yoki allaqachon ko''rib chiqilgan'; end if;
  update public.deliveries set status = 'cancelled', done_at = now(), admin_note = coalesce(nullif(trim(p_note), ''), 'Admin rad etdi') where id = d.id;
  perform public._refund_order(d, 'Ariza rad etildi: ');
  update public.accounts set status = 'active', owner_id = null, updated_at = now() where id = d.account_id and status = 'sold';
end $$;

-- Admin: keys sozlamalari (sovrinlar, min akkaunt, akkaunt ulushi, kunlik limit)
create or replace function public.admin_case_settings(p_case uuid, p_prizes jsonb, p_min_accounts int, p_account_share numeric, p_daily_limit int)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform public._require_admin();
  if p_prizes is null or jsonb_typeof(p_prizes) <> 'array' or jsonb_array_length(p_prizes) = 0 then raise exception 'Sovrinlar ro''yxati bo''sh'; end if;
  if exists (select 1 from jsonb_array_elements(p_prizes) p
             where p->>'k' not in ('olmos','jeton') or (p->>'n')::numeric <= 0 or (p->>'w')::numeric <= 0) then
    raise exception 'Sovrin noto''g''ri: tur olmos/jeton, miqdor va ehtimol musbat bo''lsin';
  end if;
  update public.cases set prizes = p_prizes, min_accounts = greatest(1, coalesce(p_min_accounts, 3)),
    account_share = least(1, greatest(0, coalesce(p_account_share, 0.15))), daily_limit = nullif(p_daily_limit, 0)
   where id = p_case;
end $$;
revoke all on function public.admin_case_settings(uuid, jsonb, int, numeric, int) from public, anon;
grant execute on function public.admin_case_settings(uuid, jsonb, int, numeric, int) to authenticated;

-- Admin: foydalanuvchi jetonlarini tuzatish
create or replace function public.admin_add_jetons(p_public_id bigint, p_amount bigint, p_note text)
returns void language plpgsql security definer set search_path = public as $$
declare v_user uuid;
begin
  perform public._require_admin();
  select id into v_user from public.profiles where public_id = p_public_id;
  if v_user is null then raise exception 'Foydalanuvchi topilmadi'; end if;
  perform public._add_jetons(v_user, p_amount, 'admin', coalesce(p_note, 'Admin'));
end $$;
revoke all on function public.admin_add_jetons(bigint, bigint, text) from public, anon;
grant execute on function public.admin_add_jetons(bigint, bigint, text) to authenticated;
