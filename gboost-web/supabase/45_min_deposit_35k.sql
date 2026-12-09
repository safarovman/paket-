-- 45: Telegram botda eng kam to'ldirish 35 000 so'm (oldin 10 000)
do $$
declare d text;
begin
  select pg_get_functiondef('public.bot_create_deposit(bigint,uuid,bigint)'::regprocedure) into d;
  d := replace(d, 'p_som < 10000 then', 'p_som < 35000 then');
  execute d;
end $$;
