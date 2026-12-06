-- 41_case_items.sql — Keysda kamida 10 ta sovrin; PUBG keyslariga o'yin buyumlari (14 ta, rasm va nom bilan).
create or replace function public.admin_case_settings(p_case uuid, p_prizes jsonb, p_min_accounts int, p_account_share numeric,
  p_daily_limit int, p_risk_prizes jsonb default null)
returns void language plpgsql security definer set search_path = public as $$
declare lvl text; arr jsonb;
begin
  perform public._require_admin();
  if p_prizes is null or jsonb_typeof(p_prizes) <> 'array' or jsonb_array_length(p_prizes) = 0 then raise exception 'Sovrinlar ro''yxati bo''sh'; end if;
  for lvl, arr in select 'low', p_prizes union all select key, value from jsonb_each(coalesce(p_risk_prizes, '{}'::jsonb)) loop
    if lvl not in ('low','mid','high') or jsonb_typeof(arr) <> 'array' then raise exception 'Daraja noto''g''ri'; end if;
    if jsonb_array_length(arr) > 0 and jsonb_array_length(arr) < 10 then
      raise exception 'Har bir darajada kamida 10 ta sovrin bo''lishi kerak (hozir %)', jsonb_array_length(arr);
    end if;
    if exists (select 1 from jsonb_array_elements(arr) p
               where p->>'k' not in ('olmos','jeton') or (p->>'n')::numeric <= 0 or (p->>'w')::numeric <= 0) then
      raise exception 'Sovrin noto''g''ri: tur olmos/jeton, miqdor va foiz musbat bo''lsin';
    end if;
  end loop;
  update public.cases set prizes = p_prizes, min_accounts = greatest(1, coalesce(p_min_accounts, 1)),
    account_share = least(1, greatest(0, coalesce(p_account_share, 0.15))), daily_limit = nullif(p_daily_limit, 0),
    risk_prizes = coalesce(p_risk_prizes, risk_prizes)
   where id = p_case;
end $$;

-- PUBG keyslari: 14 ta buyum (3 daraja), qaytish ~46%
with x as (select array['Harbiy dubulg''a','Harbiy jilet','Birinchi yordam qutisi','Taktik ryukzak','Ko''k energetik','Ko''k optik nishon','Binafsha avtomat','Binafsha tova','Binafsha SMG','Qizil neon snayper','Qizil tungi ko''zoynak','Oltin avtomat','Oltin dubulg''a','Oltin airdrop'] nm)
update public.cases set prizes = (select jsonb_agg(jsonb_build_object('k','jeton','n',(array[1, 1, 2, 2, 3, 3, 4, 5, 6, 8, 10, 15, 20, 40])[i],'w',(array[18.94, 18.95, 18.95, 8.78, 8.78, 8.78, 3.76, 3.76, 3.76, 1.88, 1.88, 0.7, 0.7, 0.38]::numeric[])[i],'name',nm[i],'r',(array[0,0,0,1,1,1,2,2,2,3,3,4,4,5])[i],'img','https://uzdrop.ogiloyadirova.workers.dev/case-art/pubg/item-'||i||'.webp') order by i) from generate_series(1,14) i),
 risk_prizes = jsonb_build_object('mid', (select jsonb_agg(jsonb_build_object('k','jeton','n',(array[1, 1, 1, 2, 3, 4, 5, 7, 9, 14, 20, 35, 50, 100])[i],'w',(array[23.73, 23.76, 23.76, 5.95, 5.95, 5.95, 2.38, 2.38, 2.38, 1.34, 1.34, 0.45, 0.45, 0.18]::numeric[])[i],'name',nm[i],'r',(array[0,0,0,1,1,1,2,2,2,3,3,4,4,5])[i],'img','https://uzdrop.ogiloyadirova.workers.dev/case-art/pubg/item-'||i||'.webp') order by i) from generate_series(1,14) i), 'high', (select jsonb_agg(jsonb_build_object('k','jeton','n',(array[1, 1, 1, 1, 2, 2, 6, 8, 12, 25, 40, 80, 120, 300])[i],'w',(array[28.66, 28.66, 28.66, 2.63, 2.63, 2.63, 1.31, 1.31, 1.31, 0.74, 0.74, 0.3, 0.3, 0.12]::numeric[])[i],'name',nm[i],'r',(array[0,0,0,1,1,1,2,2,2,3,3,4,4,5])[i],'img','https://uzdrop.ogiloyadirova.workers.dev/case-art/pubg/item-'||i||'.webp') order by i) from generate_series(1,14) i))
 from x where game = 'pubg';
