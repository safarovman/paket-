-- 48: bombalarda koeffitsiyent 1 dan kichik bo'lmaydi: kamida 1.00, 1.01, 1.02 …
create or replace function public.mines_mult(p_bombs integer, p_k integer, p_rtp numeric)
 returns numeric language plpgsql immutable as $function$
declare m numeric := p_rtp; i int;
begin
  if p_k <= 0 then return 0; end if;
  for i in 0 .. p_k - 1 loop m := m * (25 - i)::numeric / (25 - p_bombs - i); end loop;
  m := greatest(m, 1 + 0.01 * (p_k - 1));
  return round(m, 4);
end $function$;
