-- Maqsad (goal) endi keysning SOF FOYDASI bo'yicha to'ladi, tushum bo'yicha emas.
-- Katta sovrin tushsa progress kamayadi (manfiy ham bo'lishi mumkin).
create or replace function public.open_case(p_case uuid, p_risk text default 'low')
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  c public.cases; v_bal bigint; v_name text; v_cnt int; v_avg numeric; v_pacc numeric;
  v_r numeric; v_total numeric; v_acc public.accounts; rec record; pz jsonb; v_kind text; v_amt bigint;
  v_scale numeric; v_hit boolean := false; v_prizes jsonb; v_risk text;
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

  -- Xavf darajasi: low = asosiy jadval, mid/high = risk_prizes ichidan (bo'lmasa low)
  v_risk := case when p_risk in ('mid','high') and c.risk_prizes ? p_risk
                  and jsonb_array_length(c.risk_prizes->p_risk) > 0 then p_risk else 'low' end;
  v_prizes := case when v_risk = 'low' then c.prizes else c.risk_prizes->v_risk end;

  select balance, username into v_bal, v_name from public.profiles where profiles.id = auth.uid() for update;
  if v_bal < c.price then raise exception 'Balans yetarli emas'; end if;
  perform public._add_balance(auth.uid(), -c.price, 'spin', c.name);

  -- Akkaunt FAQAT maqsad bajarilganda tushadi; maqsad yo'q bo'lsa — hech qachon (faqat olmos/jeton)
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
      v_kind := pz->>'k'; v_amt := greatest(1, round((pz->>'n')::numeric * v_scale))::bigint;
      exit when v_r <= 0;
    end loop;
    if v_kind = 'olmos' then perform public._add_balance(auth.uid(), v_amt, 'spin_win', c.name);
    else perform public._add_jetons(auth.uid(), v_amt, 'spin', c.name); end if;
    -- Maqsad sof foyda bo'yicha to'ladi: keys narxi minus berilgan sovrin (1 jeton = 5 olmos qiymatida)
    update public.cases set goal_progress = goal_progress + c.price - v_amt * case when v_kind = 'jeton' then 5 else 1 end where id = c.id;
  end if;

  insert into public.spins(user_id, username, case_id, case_name, account_id, title, game, value, prize_kind, prize_amount, cost, risk)
  values (auth.uid(), v_name, c.id, c.name, v_acc.id, v_acc.title, coalesce(v_acc.game, c.game),
          case when v_kind = 'account' then v_acc.price when v_kind = 'olmos' then v_amt else v_amt * 5 end,
          v_kind, v_amt, c.price, v_risk);

  return jsonb_build_object('kind', v_kind, 'amount', v_amt,
    'account', case when v_acc.id is null then null else jsonb_build_object(
      'id', v_acc.id, 'title', v_acc.title, 'game', v_acc.game, 'rank', v_acc.rank,
      'image_url', v_acc.image_url, 'images', v_acc.images, 'price', v_acc.price, 'frame', v_acc.frame) end,
    'balance', (select balance from public.profiles where id = auth.uid()),
    'jetons', (select jetons from public.profiles where id = auth.uid()));
end $$;
revoke all on function public.open_case(uuid, text) from public, anon;
grant execute on function public.open_case(uuid, text) to authenticated;


