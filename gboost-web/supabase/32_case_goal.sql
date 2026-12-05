-- Keys maqsadi (goal), foyda statistikasi va admin tomonidan tasodifiy o'yinchiga berish
alter table public.cases add column if not exists goal bigint check (goal is null or goal > 0);
alter table public.cases add column if not exists goal_progress bigint not null default 0;
alter table public.cases add column if not exists round_started_at timestamptz not null default now();
alter table public.spins add column if not exists cost bigint not null default 0;
update public.spins s set cost = c.price from public.cases c where s.case_id = c.id and s.cost = 0 and s.prize_kind is not null;

create or replace function public.case_info(p_case uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'accounts', count(a.id),
    'min_accounts', c.min_accounts,
    'ready', count(a.id) >= c.min_accounts,
    'account_chance', case when count(a.id) = 0 or c.goal is not null then 0
                           else least(0.05, c.account_share * c.price / avg(a.price)) end,
    'goal', c.goal, 'progress', c.goal_progress,
    'scale', c.price / 30.0)
  from public.cases c left join public.accounts a on a.case_id = c.id and a.status = 'pool'
  where c.id = p_case
  group by c.id;
$$;

drop function if exists public.open_case(uuid);
create function public.open_case(p_case uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  c public.cases; v_bal bigint; v_name text; v_cnt int; v_avg numeric; v_pacc numeric;
  v_r numeric; v_total numeric; v_acc public.accounts; rec record; pz jsonb; v_kind text; v_amt bigint;
  v_scale numeric; v_hit boolean := false;
begin
  if auth.uid() is null then raise exception 'Avval tizimga kiring'; end if;
  -- Keys qatorini qulflaymiz: bir vaqtda faqat bitta spin maqsadni kesib o'tadi
  select * into c from public.cases where cases.id = p_case and active for update;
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

  if c.goal is not null then
    v_hit := c.goal_progress + c.price >= c.goal;
  else
    v_pacc := least(0.05, c.account_share * c.price / v_avg);
    v_hit := random() < v_pacc;
  end if;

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
    update public.cases set goal_progress = goal_progress + c.price where id = c.id;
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

  insert into public.spins(user_id, username, case_id, case_name, account_id, title, game, value, prize_kind, prize_amount, cost)
  values (auth.uid(), v_name, c.id, c.name, v_acc.id, v_acc.title, coalesce(v_acc.game, c.game),
          case when v_kind = 'account' then v_acc.price when v_kind = 'olmos' then v_amt else v_amt * 5 end,
          v_kind, v_amt, c.price);

  return jsonb_build_object('kind', v_kind, 'amount', v_amt,
    'account', case when v_acc.id is null then null else jsonb_build_object(
      'id', v_acc.id, 'title', v_acc.title, 'game', v_acc.game, 'rank', v_acc.rank,
      'image_url', v_acc.image_url, 'images', v_acc.images, 'price', v_acc.price, 'frame', v_acc.frame) end,
    'balance', (select balance from public.profiles where id = auth.uid()),
    'jetons', (select jetons from public.profiles where id = auth.uid()));
end $$;
revoke all on function public.open_case(uuid) from public, anon;
grant execute on function public.open_case(uuid) to authenticated;

-- Admin: maqsadni qo'yish (null/0 = maqsadsiz, oddiy ehtimol)
create or replace function public.admin_case_goal(p_case uuid, p_goal bigint)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform public._require_admin();
  update public.cases set goal = nullif(p_goal, 0) where id = p_case;
end $$;
revoke all on function public.admin_case_goal(uuid, bigint) from public, anon;
grant execute on function public.admin_case_goal(uuid, bigint) to authenticated;

-- Admin: keyslar bo'yicha foyda (1 jeton ≈ 5 olmos qiymatida hisoblanadi)
create or replace function public.admin_case_stats()
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  perform public._require_admin();
  return coalesce((select jsonb_object_agg(c.id, jsonb_build_object(
      'spins', coalesce(s.spins, 0), 'spent', coalesce(s.spent, 0),
      'olmos_out', coalesce(s.olmos_out, 0), 'jetons_out', coalesce(s.jetons_out, 0),
      'accounts_out', coalesce(s.accounts_out, 0), 'accounts_n', coalesce(s.accounts_n, 0),
      'round_spins', coalesce(s.round_spins, 0), 'round_players', coalesce(s.round_players, 0),
      'progress', c.goal_progress, 'goal', c.goal))
    from public.cases c
    left join lateral (select count(*) filter (where cost > 0) spins, sum(cost) spent,
        sum(prize_amount) filter (where prize_kind = 'olmos') olmos_out,
        sum(prize_amount) filter (where prize_kind = 'jeton') jetons_out,
        sum(value) filter (where prize_kind = 'account') accounts_out,
        count(*) filter (where prize_kind = 'account') accounts_n,
        count(*) filter (where cost > 0 and created_at > c.round_started_at) round_spins,
        count(distinct user_id) filter (where cost > 0 and created_at > c.round_started_at) round_players
      from public.spins where case_id = c.id) s on true), '{}'::jsonb);
end $$;
revoke all on function public.admin_case_stats() from public, anon;
grant execute on function public.admin_case_stats() to authenticated;

-- Admin: keysdagi akkauntni shu raundda spin qilganlardan tasodifiy biriga berish
-- (har bir spin = 1 imkoniyat; bir vaqtda faqat bitta g'olib — keys qatori qulflanadi)
create or replace function public.admin_case_giveaway(p_case uuid, p_account uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare c public.cases; a public.accounts; v_user uuid; p public.profiles;
begin
  perform public._require_admin();
  select * into c from public.cases where id = p_case for update;
  if c.id is null then raise exception 'Keys topilmadi'; end if;
  select * into a from public.accounts where id = p_account and case_id = c.id and status = 'pool' for update;
  if a.id is null then raise exception 'Akkaunt bu keysda yo''q'; end if;
  select user_id into v_user from public.spins
   where case_id = c.id and cost > 0 and created_at > c.round_started_at and user_id is not null
   order by random() limit 1;
  if v_user is null then raise exception 'Bu raundda hali hech kim spin qilmagan'; end if;
  select * into p from public.profiles where id = v_user;
  update public.accounts set status = 'won', owner_id = v_user, updated_at = now() where id = a.id;
  insert into public.spins(user_id, username, case_id, case_name, account_id, title, game, value, prize_kind, prize_amount, cost)
  values (v_user, p.username, c.id, c.name, a.id, a.title, a.game, a.price, 'account', a.price, 0);
  update public.cases set goal_progress = 0, round_started_at = now() where id = c.id;
  return jsonb_build_object('username', p.username, 'public_id', p.public_id);
end $$;
revoke all on function public.admin_case_giveaway(uuid, uuid) from public, anon;
grant execute on function public.admin_case_giveaway(uuid, uuid) to authenticated;
