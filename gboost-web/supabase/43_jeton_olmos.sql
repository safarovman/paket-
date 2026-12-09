-- 43: 1 jeton = 1 olmos. Jetonlar endi kasrli (0.1 aniqlikda), eski balanslar ×5.
-- Keys sovrinlari "tabiiy" qiymatlar (18.5, 32.1 …), har daraja qaytishi ≈46%.

-- 1) Ustunlar: kasrli jeton, eski qiymatlar ×5
alter table public.profiles alter column jetons type numeric(14,1) using jetons * 5;
alter table public.jeton_tx alter column amount type numeric(14,1) using amount * 5;
alter table public.mines_games alter column bet type numeric(14,1) using bet * 5;
alter table public.mines_games alter column payout type numeric(14,1) using payout * 5;
alter table public.spins alter column prize_amount type numeric(14,1)
  using case when prize_kind = 'jeton' then prize_amount * 5 else prize_amount end;
alter table public.spins alter column value type numeric(14,1);
update public.deliveries set price = price * 5 where source = 'jeton';

-- 2) Sozlamalar: mines tikish chegaralari ×5, almashtirish kursi /5
update public.site_settings set value = value
  || jsonb_build_object('min', coalesce((value->>'min')::numeric, 1) * 5,
                        'max', coalesce((value->>'max')::numeric, 1000) * 5,
                        'max_win', coalesce((value->>'max_win')::numeric, 20000) * 5)
  where key = 'mines';
update public.site_settings set value = value
  || jsonb_build_object('rate', round(coalesce((value->>'rate')::numeric, 1) / 5, 4),
                        'min', coalesce((value->>'min')::numeric, 1) * 5)
  where key = 'jeton_exchange';

-- 3) Funksiyalar
drop function if exists public._add_jetons(uuid, bigint, text, text);
create or replace function public._add_jetons(p_user uuid, p_amount numeric, p_type text, p_note text)
returns void language plpgsql security definer set search_path = public as $$
begin
  p_amount := round(p_amount, 1);
  update public.profiles set jetons = jetons + p_amount where id = p_user;
  if not found then raise exception 'Profil topilmadi'; end if;
  insert into public.jeton_tx(user_id, amount, type, note) values (p_user, p_amount, p_type, left(p_note, 200));
end $$;
revoke all on function public._add_jetons(uuid, numeric, text, text) from public, anon, authenticated;

-- akkaunt narxi jetonda = olmosdagi narxi
create or replace function public.jeton_price(p bigint) returns bigint language sql immutable as $$
  select greatest(1, p)::bigint
$$;

create or replace function public.buy_with_jetons(p_account uuid)
returns text language plpgsql security definer set search_path = public as $$
declare a public.accounts; v_j numeric; v_price bigint; v_code text;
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

drop function if exists public.admin_add_jetons(bigint, bigint, text);
create or replace function public.admin_add_jetons(p_public_id bigint, p_amount numeric, p_note text)
returns void language plpgsql security definer set search_path = public as $$
declare v_user uuid;
begin
  perform public._require_admin();
  select id into v_user from public.profiles where public_id = p_public_id;
  if v_user is null then raise exception 'Foydalanuvchi topilmadi'; end if;
  perform public._add_jetons(v_user, p_amount, 'admin', coalesce(p_note, 'Admin'));
end $$;
grant execute on function public.admin_add_jetons(bigint, numeric, text) to authenticated;

drop function if exists public.exchange_jetons(bigint);
create or replace function public.exchange_jetons(p_amount numeric)
returns jsonb language plpgsql security definer set search_path = public as $$
declare cfg jsonb; v_rate numeric; v_min numeric; v_j numeric; v_olmos bigint;
begin
  if auth.uid() is null then raise exception 'Avval tizimga kiring'; end if;
  select value into cfg from public.site_settings where key = 'jeton_exchange';
  if cfg is null or not coalesce((cfg->>'enabled')::boolean, false) then raise exception 'Almashtirish vaqtincha o''chirilgan'; end if;
  v_rate := (cfg->>'rate')::numeric; v_min := coalesce((cfg->>'min')::numeric, 1);
  p_amount := round(p_amount, 1);
  if p_amount is null or p_amount < v_min then raise exception 'Kamida % jeton almashtiriladi', v_min; end if;
  select jetons into v_j from public.profiles where id = auth.uid() for update;
  if v_j < p_amount then raise exception 'Jetonlar yetarli emas'; end if;
  v_olmos := floor(p_amount * v_rate);
  if v_olmos < 1 then raise exception 'Juda kam miqdor'; end if;
  perform public._add_jetons(auth.uid(), -p_amount, 'exchange', p_amount || ' jeton → ' || v_olmos || ' olmos');
  perform public._add_balance(auth.uid(), v_olmos, 'jeton_exchange', p_amount || ' jeton almashtirildi');
  return jsonb_build_object('olmos', v_olmos,
    'balance', (select balance from public.profiles where id = auth.uid()),
    'jetons', (select jetons from public.profiles where id = auth.uid()));
end $$;
grant execute on function public.exchange_jetons(numeric) to authenticated;

drop function if exists public.admin_set_jeton_exchange(numeric, bigint, boolean);
create or replace function public.admin_set_jeton_exchange(p_rate numeric, p_min numeric, p_enabled boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform public._require_admin();
  if p_rate is null or p_rate <= 0 then raise exception 'Kurs musbat bo''lsin'; end if;
  insert into public.site_settings(key, value, updated_at)
  values ('jeton_exchange', jsonb_build_object('rate', p_rate, 'min', greatest(0.1, round(coalesce(p_min, 1), 1)), 'enabled', coalesce(p_enabled, true)), now())
  on conflict (key) do update set value = excluded.value, updated_at = now();
end $$;
grant execute on function public.admin_set_jeton_exchange(numeric, numeric, boolean) to authenticated;

create or replace function public.open_case(p_case uuid, p_risk text default 'low')
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  c public.cases; v_bal bigint; v_name text; v_cnt int; v_avg numeric;
  v_r numeric; v_total numeric; v_acc public.accounts; rec record; pz jsonb; v_kind text; v_amt numeric;
  v_scale numeric; v_hit boolean := false; v_prizes jsonb; v_risk text;
begin
  if auth.uid() is null then raise exception 'Avval tizimga kiring'; end if;
  select * into c from public.cases where cases.id = p_case and active for update;
  if c.id is null then raise exception 'Keys topilmadi'; end if;

  select count(*), avg(price) into v_cnt, v_avg from public.accounts where case_id = c.id and status = 'pool';
  if v_cnt < c.min_accounts then raise exception 'Keysga yangi akkaunt qo''shilishini kuting'; end if;

  if c.daily_limit is not null and (select count(*) from public.spins
       where user_id = auth.uid() and created_at > now() - interval '1 day') >= c.daily_limit then
    raise exception 'Kunlik spin limiti tugadi';
  end if;

  v_risk := case when p_risk in ('mid','high') and c.risk_prizes ? p_risk
                  and jsonb_array_length(c.risk_prizes->p_risk) > 0 then p_risk else 'low' end;
  v_prizes := case when v_risk = 'low' then c.prizes else c.risk_prizes->v_risk end;

  select balance, username into v_bal, v_name from public.profiles where profiles.id = auth.uid() for update;
  if v_bal < c.price then raise exception 'Balans yetarli emas'; end if;
  perform public._add_balance(auth.uid(), -c.price, 'spin', c.name);

  v_hit := c.goal is not null and c.goal_progress + c.price >= c.goal;

  if v_hit then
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
    update public.cases set goal_progress = case when goal is null then 0 else greatest(0, goal_progress + c.price - goal) end,
      round_started_at = now() where id = c.id;
  else
    v_scale := c.price / 30.0;
    select sum((p->>'w')::numeric) into v_total from jsonb_array_elements(v_prizes) p;
    v_r := random() * v_total;
    for pz in select p from jsonb_array_elements(v_prizes) p loop
      v_r := v_r - (pz->>'w')::numeric;
      v_kind := pz->>'k';
      v_amt := case when v_kind = 'olmos' then greatest(1, round((pz->>'n')::numeric * v_scale))
                    else greatest(0.1, round((pz->>'n')::numeric * v_scale, 1)) end;
      exit when v_r <= 0;
    end loop;
    if v_kind = 'olmos' then perform public._add_balance(auth.uid(), v_amt::bigint, 'spin_win', c.name);
    else perform public._add_jetons(auth.uid(), v_amt, 'spin', c.name); end if;
    -- 1 jeton = 1 olmos: maqsadga sof foyda qo'shiladi
    update public.cases set goal_progress = goal_progress + c.price - ceil(v_amt) where id = c.id;
  end if;

  insert into public.spins(user_id, username, case_id, case_name, account_id, title, game, value, prize_kind, prize_amount, cost, risk)
  values (auth.uid(), v_name, c.id, c.name, v_acc.id, v_acc.title, coalesce(v_acc.game, c.game),
          v_amt, v_kind, v_amt, c.price, v_risk);

  return jsonb_build_object('kind', v_kind, 'amount', v_amt,
    'prize', case when v_kind = 'account' then null else pz end,
    'account', case when v_acc.id is null then null else jsonb_build_object(
      'id', v_acc.id, 'title', v_acc.title, 'game', v_acc.game, 'rank', v_acc.rank,
      'image_url', v_acc.image_url, 'images', v_acc.images, 'price', v_acc.price, 'frame', v_acc.frame) end,
    'balance', (select balance from public.profiles where id = auth.uid()),
    'jetons', (select jetons from public.profiles where id = auth.uid()));
end $$;

-- Bombalar
create or replace function public._mines_finish(g public.mines_games)
returns public.mines_games language plpgsql security definer set search_path = public as $$
declare v_k int := coalesce(array_length(g.opened, 1), 0); v_pay numeric; v_cap numeric;
begin
  select coalesce((value->>'max_win')::numeric, 100000) into v_cap from public.site_settings where key = 'mines';
  v_pay := least(coalesce(v_cap, 100000), floor(g.bet * public.mines_mult(g.bombs, v_k, g.rtp) * 10) / 10);
  update public.mines_games set status = 'won', payout = v_pay, finished_at = now() where id = g.id returning * into g;
  if v_pay > 0 then perform public._add_jetons(g.user_id, v_pay, 'mines_win', 'Bombalar: yutuq ×' || public.mines_mult(g.bombs, v_k, g.rtp)); end if;
  return g;
end $$;

create or replace function public.mines_open(p_game uuid, p_cell int)
returns jsonb language plpgsql security definer set search_path = public as $$
declare g public.mines_games; v_cap numeric;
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
  select coalesce((value->>'max_win')::numeric, 100000) into v_cap from public.site_settings where key = 'mines';
  if array_length(g.opened, 1) >= 25 - g.bombs
     or g.bet * public.mines_mult(g.bombs, array_length(g.opened, 1), g.rtp) >= v_cap then
    g := public._mines_finish(g);
  end if;
  return public._mines_view(g);
end $$;

drop function if exists public.mines_start(bigint, int);
create or replace function public.mines_start(p_bet numeric, p_bombs int)
returns jsonb language plpgsql security definer set search_path = public as $$
declare cfg jsonb; v_j numeric; g public.mines_games; v_mines int[]; v_minb int; v_min numeric; v_max numeric;
begin
  if auth.uid() is null then raise exception 'Avval tizimga kiring'; end if;
  select value into cfg from public.site_settings where key = 'mines';
  if cfg is null or not coalesce((cfg->>'enabled')::boolean, false) then raise exception 'O''yin vaqtincha o''chirilgan'; end if;
  v_minb := least(24, greatest(1, coalesce((cfg->>'min_bombs')::int, 1)));
  v_min := coalesce((cfg->>'min')::numeric, 1); v_max := coalesce((cfg->>'max')::numeric, 5000);
  p_bet := round(p_bet, 1);
  if p_bombs is null or p_bombs < v_minb or p_bombs > 24 then raise exception 'Bombalar soni % dan 24 gacha', v_minb; end if;
  if p_bet is null or p_bet < v_min or p_bet <= 0 then raise exception 'Kamida % jeton tiking', v_min; end if;
  if p_bet > v_max then raise exception 'Ko''pi bilan % jeton tikish mumkin', v_max; end if;

  select jetons into v_j from public.profiles where id = auth.uid() for update;
  if exists (select 1 from public.mines_games where user_id = auth.uid() and status = 'active') then
    raise exception 'Avvalgi o''yinni tugating';
  end if;
  if v_j < p_bet then raise exception 'Jetonlar yetarli emas'; end if;

  select array_agg(x order by x) into v_mines from (select x from generate_series(0, 24) x order by random() limit p_bombs) s;
  perform public._add_jetons(auth.uid(), -p_bet, 'mines', 'Bombalar: tikish (' || p_bombs || ' bomba)');
  insert into public.mines_games(user_id, bet, bombs, rtp, mines)
  values (auth.uid(), p_bet, p_bombs, (public.mines_rtp()->>'rtp')::numeric, v_mines)
  returning * into g;
  return public._mines_view(g);
end $$;
grant execute on function public.mines_start(numeric, int) to authenticated;

drop function if exists public.admin_set_mines(boolean, numeric, bigint, bigint, bigint, int);
create or replace function public.admin_set_mines(p_enabled boolean, p_rtp numeric, p_min numeric, p_max numeric, p_max_win numeric, p_min_bombs int default 3)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform public._require_admin();
  if p_rtp is null or p_rtp < 0.5 or p_rtp > 0.99 then raise exception 'Qaytish foizi 50%% dan 99%% gacha bo''lsin'; end if;
  if p_min is null or p_min <= 0 or p_max is null or p_max < p_min then raise exception 'Tikish chegaralari noto''g''ri'; end if;
  if p_max_win is null or p_max_win < p_max then raise exception 'Eng katta yutuq tikishdan katta bo''lsin'; end if;
  insert into public.site_settings(key, value, updated_at)
  values ('mines', jsonb_build_object('enabled', coalesce(p_enabled, true), 'rtp', p_rtp, 'min', round(p_min, 1), 'max', round(p_max, 1),
          'max_win', round(p_max_win, 1), 'min_bombs', least(24, greatest(1, coalesce(p_min_bombs, 3)))), now())
  on conflict (key) do update set value = public.site_settings.value || excluded.value, updated_at = now();
end $$;
grant execute on function public.admin_set_mines(boolean, numeric, numeric, numeric, numeric, int) to authenticated;

-- 4) Keys sovrinlari: tabiiy qiymatlar (30 olmoslik keys uchun), qaytish ≈46%
do $$
declare
  ln jsonb := '[3.5,5.2,7.8,9.6,12.4,15.1,18.5,24.3,32.1]';
  lw jsonb := '[8.3,8.51,8.83,16.09,16.75,17.4,7.31,7.94,8.87]';
  mn jsonb := '[1.2,2.5,3.8,6.4,9.7,13.5,18.5,24.6,32.1,48.5,72.4,125,185.5,350]';
  mw jsonb := '[19.5,18.4,16,9,8,7,6,5,4.5,2.8,1.8,1.0,0.6,0.4]';
  hn jsonb := '[1.1,2.3,3.5,95.5,150,280,450,1000]';
  hw jsonb := '[31.55,31.55,31.55,2.0,1.8,0.8,0.5,0.25]';
begin
  update public.cases set prizes = (select jsonb_agg(p || jsonb_build_object('n', ln->(o::int - 1), 'w', lw->(o::int - 1)) order by o)
                                     from jsonb_array_elements(prizes) with ordinality t(p, o))
   where jsonb_array_length(prizes) = 9 and not exists (select 1 from jsonb_array_elements(prizes) p where p->>'k' <> 'jeton');
  update public.cases set risk_prizes = jsonb_set(risk_prizes, '{mid}', (select jsonb_agg(p || jsonb_build_object('n', mn->(o::int - 1), 'w', mw->(o::int - 1)) order by o)
                                     from jsonb_array_elements(risk_prizes->'mid') with ordinality t(p, o)))
   where jsonb_array_length(risk_prizes->'mid') = 14 and not exists (select 1 from jsonb_array_elements(risk_prizes->'mid') p where p->>'k' <> 'jeton');
  update public.cases set risk_prizes = jsonb_set(risk_prizes, '{high}', (select jsonb_agg(p || jsonb_build_object('n', hn->(o::int - 1), 'w', hw->(o::int - 1)) order by o)
                                     from jsonb_array_elements(risk_prizes->'high') with ordinality t(p, o)))
   where jsonb_array_length(risk_prizes->'high') = 8 and not exists (select 1 from jsonb_array_elements(risk_prizes->'high') p where p->>'k' <> 'jeton');
  -- jeton sovrinlari bo'lgan boshqa keyslar: qiymatni ×5
  update public.cases set prizes = (select jsonb_agg(case when p->>'k' = 'jeton' then p || jsonb_build_object('n', (p->>'n')::numeric * 5) else p end order by o)
                                     from jsonb_array_elements(prizes) with ordinality t(p, o))
   where jsonb_array_length(prizes) <> 9 and exists (select 1 from jsonb_array_elements(prizes) p where p->>'k' = 'jeton');
end $$;

notify pgrst, 'reload schema';

-- 44 (alohida migratsiya mines_max_bombs): eng ko'p bomba sozlamasi, max_bombs=16, max=500, max_win=3000, low_edge=15
