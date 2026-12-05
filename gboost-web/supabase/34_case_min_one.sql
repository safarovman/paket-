-- Keys uchun kamida 1 ta akkaunt yetarli (3 talik talab olib tashlandi)
alter table public.cases alter column min_accounts set default 1;
update public.cases set min_accounts = 1 where min_accounts > 1;
-- admin_case_settings: p_min_accounts standart qiymati 1 (Supabase'da "case_min_accounts_one")
