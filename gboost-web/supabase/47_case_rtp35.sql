-- 47: keys qaytishi ~35% (oraliq ×1.1 bilan), eng katta sovrin cheklandi:
--     o'rta daraja ≤150 (×5 narx), yuqori ≤300 (×10 narx); oldin 350 va 1000 edi
create or replace function pg_temp.setnw(arr jsonb, n numeric[], w numeric[]) returns jsonb language sql as $$
  select jsonb_agg(e || jsonb_build_object('n', n[i], 'w', w[i]) order by i)
  from jsonb_array_elements(arr) with ordinality t(e, i) $$;

update public.cases set
  prizes = pg_temp.setnw(prizes,
    array[2.4,3.6,5.4,6.6,8.6,10.4,12.8,16.8,22.2],
    array[8.3,8.51,8.83,16.09,16.75,17.4,7.31,7.94,8.87]),
  risk_prizes = risk_prizes
    || jsonb_build_object('mid', pg_temp.setnw(risk_prizes->'mid',
         array[1.2,2.5,3.8,6.4,9.7,13.5,18.5,24.6,32.1,48.5,72.4,95,120,150],
         array[24.17,22.8,19.83,6.48,5.76,5.04,4.32,3.6,3.24,2.02,1.3,0.72,0.43,0.29]))
    || jsonb_build_object('high', pg_temp.setnw(risk_prizes->'high',
         array[1.1,2.3,3.5,60,90,140,200,300],
         array[31.02,31.01,31.01,2.6,2.34,1.04,0.65,0.33]))
where jsonb_array_length(prizes) = 9
  and jsonb_array_length(risk_prizes->'mid') = 14
  and jsonb_array_length(risk_prizes->'high') = 8;
