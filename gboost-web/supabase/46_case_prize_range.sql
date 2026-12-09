-- 46: keys sovrini endi oraliqda tushadi: n … n×1.4 (o'rtacha n×1.1, kichik qiymatlar ko'proq)
do $$
declare d text; sig regprocedure;
begin
  select p.oid::regprocedure into sig from pg_proc p where proname = 'open_case' and pronamespace = 'public'::regnamespace;
  d := pg_get_functiondef(sig);
  d := replace(d, $a$greatest(1, round((pz->>'n')::numeric * v_scale))$a$,
                  $a$greatest(1, round((pz->>'n')::numeric * v_scale * (1 + 0.4 * power(random(), 3)::numeric)))$a$);
  d := replace(d, $a$greatest(0.1, round((pz->>'n')::numeric * v_scale, 1))$a$,
                  $a$greatest(0.1, round((pz->>'n')::numeric * v_scale * (1 + 0.4 * power(random(), 3)::numeric), 1))$a$);
  if position('power(random(), 3)' in d) = 0 then raise exception 'open_case: almashtirish topilmadi'; end if;
  execute d;
end $$;
