-- 42_case_levels.sql — Xavf darajalari qayta: Past = faqat Oddiy/Kam/Noyob; O'rtacha = hammasi;
-- Yuqori = o'rtachasi yo'q (yo juda kichik, yo Epik/Afsonaviy/Mega). Har daraja qaytishi ≈46%.
-- "Kamida 10 buyum" qoidasi endi butun keysga (uchala daraja birgalikda) qo'llanadi.
create or replace function public.admin_case_settings(p_case uuid, p_prizes jsonb, p_min_accounts int, p_account_share numeric,
  p_daily_limit int, p_risk_prizes jsonb default null)
returns void language plpgsql security definer set search_path = public as $$
declare lvl text; arr jsonb; v_distinct int;
begin
  perform public._require_admin();
  if p_prizes is null or jsonb_typeof(p_prizes) <> 'array' or jsonb_array_length(p_prizes) = 0 then raise exception 'Sovrinlar ro''yxati bo''sh'; end if;
  for lvl, arr in select 'low', p_prizes union all select key, value from jsonb_each(coalesce(p_risk_prizes, '{}'::jsonb)) loop
    if lvl not in ('low','mid','high') or jsonb_typeof(arr) <> 'array' then raise exception 'Daraja noto''g''ri'; end if;
    if exists (select 1 from jsonb_array_elements(arr) p
               where p->>'k' not in ('olmos','jeton') or (p->>'n')::numeric <= 0 or (p->>'w')::numeric <= 0) then
      raise exception 'Sovrin noto''g''ri: tur olmos/jeton, miqdor va foiz musbat bo''lsin';
    end if;
  end loop;
  -- Keysda (uchala daraja birgalikda) kamida 10 ta har xil buyum
  select count(distinct coalesce(nullif(p->>'img',''), nullif(p->>'name',''), (p->>'k') || ':' || (p->>'n'))) into v_distinct
    from (select jsonb_array_elements(p_prizes) p
          union all select jsonb_array_elements(value) from jsonb_each(coalesce(p_risk_prizes, '{}'::jsonb))) s;
  if v_distinct < 10 then raise exception 'Keysda kamida 10 ta har xil buyum bo''lishi kerak (hozir %)', v_distinct; end if;
  update public.cases set prizes = p_prizes, min_accounts = greatest(1, coalesce(p_min_accounts, 1)),
    account_share = least(1, greatest(0, coalesce(p_account_share, 0.15))), daily_limit = nullif(p_daily_limit, 0),
    risk_prizes = coalesce(p_risk_prizes, risk_prizes)
   where id = p_case;
end $$;

-- PUBG keyslari
with x as (select array['Harbiy dubulg''a','Harbiy jilet','Birinchi yordam qutisi','Taktik ryukzak','Ko''k energetik','Ko''k optik nishon','Binafsha avtomat','Binafsha tova','Binafsha SMG','Qizil neon snayper','Qizil tungi ko''zoynak','Oltin avtomat','Oltin dubulg''a','Oltin airdrop'] nm)
update public.cases set prizes = (select jsonb_agg(jsonb_build_object('k','jeton','n',(array[1, 1, 2, 2, 3, 3, 4, 5, 6])[j],'w',(array[9.57, 9.56, 9.56, 16.98, 16.98, 16.98, 6.79, 6.79, 6.79]::numeric[])[j],'name',nm[(array[0, 1, 2, 3, 4, 5, 6, 7, 8])[j]+1],'r',(array[0,0,0,1,1,1,2,2,2,3,3,4,4,5])[(array[0, 1, 2, 3, 4, 5, 6, 7, 8])[j]+1],'img','https://uzdrop.ogiloyadirova.workers.dev/case-art/pubg/item-'||((array[0, 1, 2, 3, 4, 5, 6, 7, 8])[j]+1)||'.webp') order by j) from generate_series(1,9) j),
 risk_prizes = jsonb_build_object('mid', (select jsonb_agg(jsonb_build_object('k','jeton','n',(array[1, 1, 1, 2, 3, 4, 5, 7, 9, 14, 20, 35, 50, 100])[j],'w',(array[26.0, 25.98, 25.98, 4.12, 4.12, 4.12, 1.76, 1.76, 1.76, 1.54, 1.54, 0.53, 0.53, 0.26]::numeric[])[j],'name',nm[(array[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13])[j]+1],'r',(array[0,0,0,1,1,1,2,2,2,3,3,4,4,5])[(array[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13])[j]+1],'img','https://uzdrop.ogiloyadirova.workers.dev/case-art/pubg/item-'||((array[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13])[j]+1)||'.webp') order by j) from generate_series(1,14) j), 'high', (select jsonb_agg(jsonb_build_object('k','jeton','n',(array[1, 1, 1, 25, 40, 80, 120, 300])[j],'w',(array[32.28, 32.27, 32.27, 1.21, 1.21, 0.32, 0.32, 0.12]::numeric[])[j],'name',nm[(array[0, 1, 2, 9, 10, 11, 12, 13])[j]+1],'r',(array[0,0,0,1,1,1,2,2,2,3,3,4,4,5])[(array[0, 1, 2, 9, 10, 11, 12, 13])[j]+1],'img','https://uzdrop.ogiloyadirova.workers.dev/case-art/pubg/item-'||((array[0, 1, 2, 9, 10, 11, 12, 13])[j]+1)||'.webp') order by j) from generate_series(1,8) j))
 from x where game = 'pubg';
