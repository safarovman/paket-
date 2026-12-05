-- 40_mines_dynamic.sql — Bombalar: o'yinchilar soniga qarab o'zgaruvchan foyda.
-- So'nggi `window` daqiqada o'ynagan har xil foydalanuvchilar soni (players) hisoblanadi:
--   players ≤ low_players  → bizning foyda = low_edge %  (masalan 3 kishi → 10%)
--   players ≥ high_players → bizning foyda = high_edge % (masalan 50 kishi → 30%)
--   oraliqda — chiziqli o'tadi.
-- Foiz o'yin BOSHLANGANDA belgilanadi va o'sha o'yin oxirigacha o'zgarmaydi (koeffitsiyentlar oldindan ko'rinadi).
update public.site_settings set value = value || '{"dynamic": {"enabled": true, "low_players": 3, "low_edge": 10, "high_players": 50, "high_edge": 30, "window": 10}}'::jsonb
 where key = 'mines' and not value ? 'dynamic';

create or replace function public.mines_rtp()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare cfg jsonb; d jsonb; v_players int; v_edge numeric; lp int; hp int; le numeric; he numeric; t numeric;
begin
  select value into cfg from public.site_settings where key = 'mines';
  d := cfg->'dynamic';
  if d is null or not coalesce((d->>'enabled')::boolean, false) then
    return jsonb_build_object('rtp', least(0.99, greatest(0.5, coalesce((cfg->>'rtp')::numeric, 0.9))), 'players', null, 'dynamic', false);
  end if;
  select count(distinct user_id) into v_players from public.mines_games
   where created_at > now() - make_interval(mins => greatest(1, coalesce((d->>'window')::int, 10)));
  lp := coalesce((d->>'low_players')::int, 3); hp := greatest(lp + 1, coalesce((d->>'high_players')::int, 50));
  le := coalesce((d->>'low_edge')::numeric, 10); he := coalesce((d->>'high_edge')::numeric, 30);
  t := least(1, greatest(0, (v_players - lp)::numeric / (hp - lp)));
  v_edge := le + (he - le) * t;
  return jsonb_build_object('rtp', round(least(0.99, greatest(0.5, 1 - v_edge / 100)), 4), 'players', v_players, 'dynamic', true);
end $$;
grant execute on function public.mines_rtp() to anon, authenticated;

-- O'yin ko'rinishiga o'yinning o'z foizi qo'shiladi (koeffitsiyentlar jadvali shu bo'yicha chiziladi)
create or replace function public._mines_view(g public.mines_games)
returns jsonb language sql stable set search_path = public as $$
  select jsonb_build_object(
    'id', g.id, 'bet', g.bet, 'bombs', g.bombs, 'rtp', g.rtp, 'opened', to_jsonb(g.opened), 'status', g.status, 'payout', g.payout,
    'mult', public.mines_mult(g.bombs, coalesce(array_length(g.opened, 1), 0), g.rtp),
    'next_mult', case when coalesce(array_length(g.opened, 1), 0) < 25 - g.bombs
                      then public.mines_mult(g.bombs, coalesce(array_length(g.opened, 1), 0) + 1, g.rtp) end,
    'mines', case when g.status = 'active' then null else to_jsonb(g.mines) end,
    'jetons', (select jetons from public.profiles where id = g.user_id))
$$;
revoke all on function public._mines_view(public.mines_games) from public, anon, authenticated;

create or replace function public.mines_start(p_bet bigint, p_bombs int)
returns jsonb language plpgsql security definer set search_path = public as $$
declare cfg jsonb; v_j bigint; g public.mines_games; v_mines int[]; v_minb int;
begin
  if auth.uid() is null then raise exception 'Avval tizimga kiring'; end if;
  select value into cfg from public.site_settings where key = 'mines';
  if cfg is null or not coalesce((cfg->>'enabled')::boolean, false) then raise exception 'O''yin vaqtincha o''chirilgan'; end if;
  v_minb := least(24, greatest(1, coalesce((cfg->>'min_bombs')::int, 1)));
  if p_bombs is null or p_bombs < v_minb or p_bombs > 24 then raise exception 'Bombalar soni % dan 24 gacha', v_minb; end if;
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
  values (auth.uid(), p_bet, p_bombs, (public.mines_rtp()->>'rtp')::numeric, v_mines)
  returning * into g;
  return public._mines_view(g);
end $$;

-- Asosiy sozlamalar saqlanganda "dynamic" o'chib ketmasin (birlashtirib saqlaymiz)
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
  on conflict (key) do update set value = public.site_settings.value || excluded.value, updated_at = now();
end $$;

create or replace function public.admin_set_mines_dynamic(p_enabled boolean, p_low_players int, p_low_edge numeric,
  p_high_players int, p_high_edge numeric, p_window int)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform public._require_admin();
  if coalesce(p_low_players, -1) < 0 or coalesce(p_high_players, 0) <= p_low_players then raise exception 'Ko''p o''yinchi soni kam o''yinchi sonidan katta bo''lsin'; end if;
  if p_low_edge is null or p_high_edge is null or p_low_edge < 1 or p_high_edge > 50 or p_low_edge > p_high_edge then
    raise exception 'Foyda 1%% dan 50%% gacha, kam o''yinchidagi foyda ko''p o''yinchidagidan katta bo''lmasin';
  end if;
  if coalesce(p_window, 0) < 1 or p_window > 1440 then raise exception 'Vaqt oralig''i 1–1440 daqiqa'; end if;
  update public.site_settings set value = value || jsonb_build_object('dynamic', jsonb_build_object(
      'enabled', coalesce(p_enabled, true), 'low_players', p_low_players, 'low_edge', p_low_edge,
      'high_players', p_high_players, 'high_edge', p_high_edge, 'window', p_window)), updated_at = now()
   where key = 'mines';
end $$;
revoke all on function public.admin_set_mines_dynamic(boolean, int, numeric, int, numeric, int) from public, anon;
grant execute on function public.admin_set_mines_dynamic(boolean, int, numeric, int, numeric, int) to authenticated;
