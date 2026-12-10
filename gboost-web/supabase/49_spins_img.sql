-- 49: jonli lenta uchun — spinda buyum nomi (title) va rasmi (img) saqlanadi
alter table public.spins add column if not exists img text;
do $$
declare d text;
begin
  d := pg_get_functiondef('public.open_case(uuid,text)'::regprocedure);
  d := replace(d,
    $a$insert into public.spins(user_id, username, case_id, case_name, account_id, title, game, value, prize_kind, prize_amount, cost, risk)
  values (auth.uid(), v_name, c.id, c.name, v_acc.id, v_acc.title, coalesce(v_acc.game, c.game),$a$,
    $a$insert into public.spins(user_id, username, case_id, case_name, account_id, title, img, game, value, prize_kind, prize_amount, cost, risk)
  values (auth.uid(), v_name, c.id, c.name, v_acc.id,
          case when v_acc.id is null then pz->>'name' else v_acc.title end,
          case when v_acc.id is null then pz->>'img' else v_acc.image_url end,
          coalesce(v_acc.game, c.game),$a$);
  if position('title, img, game' in d) = 0 then raise exception 'open_case: insert topilmadi'; end if;
  execute d;
end $$;
