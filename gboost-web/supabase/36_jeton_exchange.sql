-- Jetonni olmosga almashtirish (kurs va minimal miqdor admin tomonidan sozlanadi)
create table if not exists public.site_settings (key text primary key, value jsonb not null, updated_at timestamptz not null default now());
alter table public.site_settings enable row level security;
drop policy if exists site_settings_read on public.site_settings;
create policy site_settings_read on public.site_settings for select using (true);
insert into public.site_settings(key, value) values ('jeton_exchange', '{"rate": 3, "min": 10, "enabled": true}')
  on conflict (key) do nothing;

-- Almashtirish tranzaksiyalari admin Telegramiga yuborilmasin
drop trigger if exists transactions_notify on public.transactions;
create trigger transactions_notify after insert on public.transactions for each row
  when (new.type <> all (array['spin', 'spin_win', 'jeton_exchange'])) execute function public._notify_admin();

create or replace function public.exchange_jetons(p_amount bigint)
returns jsonb language plpgsql security definer set search_path = public as $$
declare cfg jsonb; v_rate numeric; v_min bigint; v_j bigint; v_olmos bigint;
begin
  if auth.uid() is null then raise exception 'Avval tizimga kiring'; end if;
  select value into cfg from public.site_settings where key = 'jeton_exchange';
  if cfg is null or not coalesce((cfg->>'enabled')::boolean, false) then raise exception 'Almashtirish vaqtincha o''chirilgan'; end if;
  v_rate := (cfg->>'rate')::numeric; v_min := coalesce((cfg->>'min')::bigint, 1);
  if p_amount is null or p_amount < v_min then raise exception 'Kamida % jeton almashtiriladi', v_min; end if;
  select jetons into v_j from public.profiles where id = auth.uid() for update;
  if v_j < p_amount then raise exception 'Jetonlar yetarli emas'; end if;
  v_olmos := floor(p_amount * v_rate);
  if v_olmos < 1 then raise exception 'Juda kam miqdor'; end if;
  perform public._add_jetons(auth.uid(), -p_amount, 'exchange', p_amount || ' jeton → ' || v_olmos || ' olmos');
  perform public._add_balance(auth.uid(), v_olmos, 'jeton_exchange', p_amount || ' jeton almashtirildi');
  return jsonb_build_object('olmos', v_olmos,
    'balance', (select balance from public.profiles where id = auth.uid()),
    'jetons', (select jetons from public.profiles where id = auth.uid()));
end $$;
revoke all on function public.exchange_jetons(bigint) from public, anon;
grant execute on function public.exchange_jetons(bigint) to authenticated;

create or replace function public.admin_set_jeton_exchange(p_rate numeric, p_min bigint, p_enabled boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform public._require_admin();
  if p_rate is null or p_rate <= 0 then raise exception 'Kurs musbat bo''lsin'; end if;
  insert into public.site_settings(key, value, updated_at)
  values ('jeton_exchange', jsonb_build_object('rate', p_rate, 'min', greatest(1, coalesce(p_min, 1)), 'enabled', coalesce(p_enabled, true)), now())
  on conflict (key) do update set value = excluded.value, updated_at = now();
end $$;
revoke all on function public.admin_set_jeton_exchange(numeric, bigint, boolean) from public, anon;
grant execute on function public.admin_set_jeton_exchange(numeric, bigint, boolean) to authenticated;
