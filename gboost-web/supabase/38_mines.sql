-- 38_mines.sql — "Bombalar" o'yini: 5×5 maydon, foydalanuvchi jeton tikadi va bombalar sonini tanlaydi.
-- Har xavfsiz katak koeffitsiyentni oshiradi; istalgan payt "Olish" bosib yutuqni oladi. Bomba chiqsa tikilgan jeton yo'qoladi.
--
-- Koeffitsiyent (adolatli formula × RTP):  mult(k) = rtp × Π_{i<k} (25−i)/(25−bombs−i)
--   → har qanday strategiyada o'rtacha qaytish = rtp (masalan 0.90 → 10% bizning foyda), qaerda to'xtashdan qat'i nazar.
-- Bombalar joyi o'yin boshida serverda tanlanadi va o'yin tugamaguncha brauzerga YUBORILMAYDI (jadvalga to'g'ridan-to'g'ri kirish yo'q).
-- Yutqazgandan keyin (yoki yutuqni olgandan keyin) bombalar joyi ko'rsatiladi.

insert into public.site_settings(key, value) values
  ('mines', '{"enabled": true, "rtp": 0.90, "min": 1, "max": 1000, "max_win": 20000, "min_bombs": 3}')
  on conflict (key) do nothing;

create table if not exists public.mines_games (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  bet bigint not null check (bet > 0),
  bombs int not null check (bombs between 1 and 24),
  rtp numeric not null,
  mines int[] not null,
  opened int[] not null default '{}',
  status text not null default 'active' check (status in ('active', 'won', 'lost')),
  payout bigint not null default 0,
  created_at timestamptz not null default now(),
  finished_at timestamptz
);
create unique index if not exists mines_one_active on public.mines_games(user_id) where status = 'active';
create index if not exists mines_games_created on public.mines_games(created_at desc);
alter table public.mines_games enable row level security;
-- Siyosat yo'q → jadvalni faqat quyidagi funksiyalar o'qiydi (bombalar sir saqlanadi)
revoke all on public.mines_games from anon, authenticated;

create or replace function public.mines_mult(p_bombs int, p_k int, p_rtp numeric)
returns numeric language plpgsql immutable as $$
declare m numeric := p_rtp; i int;
begin
  if p_k <= 0 then return 0; end if;
  for i in 0 .. p_k - 1 loop m := m * (25 - i)::numeric / (25 - p_bombs - i); end loop;
  return round(m, 4);
end $$;
grant execute on function public.mines_mult(int, int, numeric) to anon, authenticated;

create or replace function public._mines_view(g public.mines_games)
returns jsonb language sql stable set search_path = public as $$
  select jsonb_build_object(
    'id', g.id, 'bet', g.bet, 'bombs', g.bombs, 'opened', to_jsonb(g.opened), 'status', g.status, 'payout', g.payout,
    'mult', public.mines_mult(g.bombs, coalesce(array_length(g.opened, 1), 0), g.rtp),
    'next_mult', case when coalesce(array_length(g.opened, 1), 0) < 25 - g.bombs
                      then public.mines_mult(g.bombs, coalesce(array_length(g.opened, 1), 0) + 1, g.rtp) end,
    'mines', case when g.status = 'active' then null else to_jsonb(g.mines) end,
    'jetons', (select jetons from public.profiles where id = g.user_id))
$$;
revoke all on function public._mines_view(public.mines_games) from public, anon, authenticated;

-- Joriy (tugallanmagan) o'yin — sahifa yangilansa davom ettirish uchun
create or replace function public.mines_state()
returns jsonb language plpgsql security definer set search_path = public as $$
declare g public.mines_games;
begin
  if auth.uid() is null then return null; end if;
  select * into g from public.mines_games where user_id = auth.uid() and status = 'active';
  if g.id is null then return null; end if;
  return public._mines_view(g);
end $$;
revoke all on function public.mines_state() from public, anon;
grant execute on function public.mines_state() to authenticated;

create or replace function public.mines_start(p_bet bigint, p_bombs int)
returns jsonb language plpgsql security definer set search_path = public as $$
declare cfg jsonb; v_j bigint; g public.mines_games; v_mines int[];
begin
  if auth.uid() is null then raise exception 'Avval tizimga kiring'; end if;
  select value into cfg from public.site_settings where key = 'mines';
  if cfg is null or not coalesce((cfg->>'enabled')::boolean, false) then raise exception 'O''yin vaqtincha o''chirilgan'; end if;
  -- min_bombs (standart 3): 1–2 bombada birinchi katak tikishdan kam to'laydi, shuning uchun cheklanadi
  if p_bombs is null or p_bombs < least(24, greatest(1, coalesce((cfg->>'min_bombs')::int, 1))) or p_bombs > 24 then
    raise exception 'Bombalar soni % dan 24 gacha', coalesce((cfg->>'min_bombs')::int, 1);
  end if;
  if p_bet is null or p_bet < coalesce((cfg->>'min')::bigint, 1) then raise exception 'Kamida % jeton tiking', coalesce((cfg->>'min')::bigint, 1); end if;
  if p_bet > coalesce((cfg->>'max')::bigint, 1000) then raise exception 'Ko''pi bilan % jeton tikish mumkin', (cfg->>'max'); end if;

  select jetons into v_j from public.profiles where id = auth.uid() for update;
  if exists (select 1 from public.mines_games where user_id = auth.uid() and status = 'active') then
    raise exception 'Avvalgi o''yinni tugating';
  end if;
  if v_j < p_bet then raise exception 'Jetonlar yetarli emas'; end if;

  select array_agg(x order by x) into v_mines from (select x from generate_series(0, 24) x order by random() limit p_bombs) s;
  perform public._add_jetons(auth.uid(), -p_bet, 'mines', 'Bombalar: tikish (' || p_bombs || ' bomba)');
  insert into public.mines_games(user_id, bet, bombs, rtp, mines)
  values (auth.uid(), p_bet, p_bombs, least(0.99, greatest(0.5, coalesce((cfg->>'rtp')::numeric, 0.9))), v_mines)
  returning * into g;
  return public._mines_view(g);
end $$;
revoke all on function public.mines_start(bigint, int) from public, anon;
grant execute on function public.mines_start(bigint, int) to authenticated;

create or replace function public._mines_finish(g public.mines_games)
returns public.mines_games language plpgsql security definer set search_path = public as $$
declare v_k int := coalesce(array_length(g.opened, 1), 0); v_pay bigint; v_cap bigint;
begin
  select coalesce((value->>'max_win')::bigint, 20000) into v_cap from public.site_settings where key = 'mines';
  v_pay := least(coalesce(v_cap, 20000), floor(g.bet * public.mines_mult(g.bombs, v_k, g.rtp)))::bigint;
  update public.mines_games set status = 'won', payout = v_pay, finished_at = now() where id = g.id returning * into g;
  if v_pay > 0 then perform public._add_jetons(g.user_id, v_pay, 'mines_win', 'Bombalar: yutuq ×' || public.mines_mult(g.bombs, v_k, g.rtp)); end if;
  return g;
end $$;
revoke all on function public._mines_finish(public.mines_games) from public, anon, authenticated;

create or replace function public.mines_open(p_game uuid, p_cell int)
returns jsonb language plpgsql security definer set search_path = public as $$
declare g public.mines_games; v_cap bigint;
begin
  select * into g from public.mines_games where id = p_game and user_id = auth.uid() for update;
  if g.id is null then raise exception 'O''yin topilmadi'; end if;
  if g.status <> 'active' then raise exception 'O''yin tugagan'; end if;
  if p_cell is null or p_cell < 0 or p_cell > 24 then raise exception 'Katak noto''g''ri'; end if;
  if p_cell = any(g.opened) then return public._mines_view(g); end if;

  if p_cell = any(g.mines) then
    update public.mines_games set status = 'lost', opened = opened || p_cell, finished_at = now() where id = g.id returning * into g;
    return public._mines_view(g) || jsonb_build_object('boom', p_cell);
  end if;

  update public.mines_games set opened = opened || p_cell where id = g.id returning * into g;
  -- Hamma xavfsiz kataklar ochildi yoki maksimal yutuqqa yetdi → avtomatik olish
  select coalesce((value->>'max_win')::bigint, 20000) into v_cap from public.site_settings where key = 'mines';
  if array_length(g.opened, 1) >= 25 - g.bombs
     or g.bet * public.mines_mult(g.bombs, array_length(g.opened, 1), g.rtp) >= v_cap then
    g := public._mines_finish(g);
  end if;
  return public._mines_view(g);
end $$;
revoke all on function public.mines_open(uuid, int) from public, anon;
grant execute on function public.mines_open(uuid, int) to authenticated;

create or replace function public.mines_cashout(p_game uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare g public.mines_games;
begin
  select * into g from public.mines_games where id = p_game and user_id = auth.uid() for update;
  if g.id is null then raise exception 'O''yin topilmadi'; end if;
  if g.status <> 'active' then raise exception 'O''yin tugagan'; end if;
  if coalesce(array_length(g.opened, 1), 0) = 0 then raise exception 'Avval kamida bitta katak oching'; end if;
  g := public._mines_finish(g);
  return public._mines_view(g);
end $$;
revoke all on function public.mines_cashout(uuid) from public, anon;
grant execute on function public.mines_cashout(uuid) to authenticated;

-- Oxirgi o'yinlar (saytdagi jonli lenta uchun, bombalarsiz)
create or replace function public.mines_recent()
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(r order by r.finished_at desc), '[]'::jsonb) from (
    select p.username, m.bet, m.bombs, m.status, m.payout, m.finished_at,
      public.mines_mult(m.bombs, coalesce(array_length(m.opened, 1), 0), m.rtp) as mult
    from public.mines_games m join public.profiles p on p.id = m.user_id
    where m.status <> 'active' order by m.finished_at desc limit 15) r
$$;
grant execute on function public.mines_recent() to anon, authenticated;

-- ---------- Admin ----------
drop function if exists public.admin_set_mines(boolean, numeric, bigint, bigint, bigint);
create or replace function public.admin_set_mines(p_enabled boolean, p_rtp numeric, p_min bigint, p_max bigint, p_max_win bigint, p_min_bombs int default 3)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform public._require_admin();
  if p_rtp is null or p_rtp < 0.5 or p_rtp > 0.99 then raise exception 'Qaytish 50%% dan 99%% gacha bo''lsin'; end if;
  if coalesce(p_min, 0) < 1 or coalesce(p_max, 0) < p_min then raise exception 'Tikish chegaralari noto''g''ri'; end if;
  if coalesce(p_max_win, 0) < p_max then raise exception 'Maksimal yutuq maksimal tikishdan kam bo''lmasin'; end if;
  if coalesce(p_min_bombs, 0) < 1 or p_min_bombs > 24 then raise exception 'Eng kam bomba 1 dan 24 gacha'; end if;
  insert into public.site_settings(key, value, updated_at)
  values ('mines', jsonb_build_object('enabled', coalesce(p_enabled, true), 'rtp', p_rtp, 'min', p_min, 'max', p_max,
          'max_win', p_max_win, 'min_bombs', p_min_bombs), now())
  on conflict (key) do update set value = excluded.value, updated_at = now();
end $$;
revoke all on function public.admin_set_mines(boolean, numeric, bigint, bigint, bigint, int) from public, anon;
grant execute on function public.admin_set_mines(boolean, numeric, bigint, bigint, bigint, int) to authenticated;

create or replace function public.admin_mines_stats()
returns jsonb language plpgsql security definer set search_path = public as $$
declare r jsonb;
begin
  perform public._require_admin();
  select jsonb_build_object(
    'games', count(*) filter (where status <> 'active'),
    'active', count(*) filter (where status = 'active'),
    'players', count(distinct user_id),
    'bet', coalesce(sum(bet) filter (where status <> 'active'), 0),
    'paid', coalesce(sum(payout), 0),
    'wins', count(*) filter (where status = 'won'),
    'today_bet', coalesce(sum(bet) filter (where status <> 'active' and finished_at > now() - interval '1 day'), 0),
    'today_paid', coalesce(sum(payout) filter (where finished_at > now() - interval '1 day'), 0),
    'recent', (select coalesce(jsonb_agg(x order by x.created_at desc), '[]'::jsonb) from (
       select m.created_at, p.username, m.bet, m.bombs, m.status, m.payout, coalesce(array_length(m.opened, 1), 0) as opened
       from public.mines_games m join public.profiles p on p.id = m.user_id order by m.created_at desc limit 30) x))
  into r from public.mines_games;
  return r;
end $$;
revoke all on function public.admin_mines_stats() from public, anon;
grant execute on function public.admin_mines_stats() to authenticated;
