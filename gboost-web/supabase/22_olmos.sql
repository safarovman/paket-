-- 22_olmos.sql — saytdagi pul birligi: so'm → OLMOS (token).
-- Kurs: 1 olmos = 847 so'm. Barcha summalar butun olmosda saqlanadi.
-- Bir marta ishga tushiriladi (qayta ishga tushirilsa summalar yana 847 ga bo'linadi!).

begin;

-- 1) Yordamchi: so'm → olmos (yaxlitlash; musbat summa kamida 1 olmos)
create or replace function pg_temp.to_olmos(x bigint) returns bigint language sql immutable as $$
  select case when x is null then null when x = 0 then 0
              when x > 0 then greatest(1, round(x / 847.0))::bigint
              else least(-1, round(x / 847.0))::bigint end
$$;

-- 2) Cheklovlar (so'mdagi minimal summalar) — olmosga
alter table public.deposits    drop constraint if exists deposits_amount_check;
alter table public.withdrawals drop constraint if exists withdrawals_amount_check;
alter table public.auctions    drop constraint if exists auctions_start_price_check;
alter table public.auctions    drop constraint if exists auctions_min_step_check;

-- 3) Mavjud summalarni o'tkazish
update public.profiles     set balance     = pg_temp.to_olmos(balance);
update public.accounts     set price       = pg_temp.to_olmos(price), asked_price = pg_temp.to_olmos(asked_price);
update public.transactions set amount      = pg_temp.to_olmos(amount);
update public.deliveries   set price       = pg_temp.to_olmos(price);
update public.deposits     set amount      = pg_temp.to_olmos(amount);
update public.withdrawals  set amount      = pg_temp.to_olmos(amount);
update public.auctions     set start_price = pg_temp.to_olmos(start_price), min_step = pg_temp.to_olmos(min_step),
                               current_bid = pg_temp.to_olmos(current_bid);
update public.auction_bids set amount      = pg_temp.to_olmos(amount);
update public.cases        set price       = pg_temp.to_olmos(price);
update public.spins        set value       = pg_temp.to_olmos(value);

alter table public.deposits    add constraint deposits_amount_check    check (amount >= 1);
alter table public.withdrawals add constraint withdrawals_amount_check check (amount >= 1);
alter table public.auctions    add constraint auctions_start_price_check check (start_price >= 1);
alter table public.auctions    add constraint auctions_min_step_check    check (min_step >= 1);

-- 4) Funksiyalardagi chegaralar va xabarlar — olmosda
do $$
declare
  f record; d text;
begin
  for f in select p.oid, p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.prokind = 'f'
             and p.proname in ('admin_create_account','submit_account','admin_create_auction','admin_manual_deposit',
                               'request_deposit','request_withdraw','place_bid')
  loop
    d := pg_get_functiondef(f.oid);
    d := replace(d, '< 1000 then raise exception ''Narx kamida 1 000 so''''m''',            '< 1 then raise exception ''Narx kamida 1 olmos''');
    d := replace(d, '< 1000 then raise exception ''Boshlang''''ich narx kamida 1 000 so''''m''', '< 1 then raise exception ''Boshlang''''ich narx kamida 1 olmos''');
    d := replace(d, '< 100 then raise exception ''Minimal qadam kamida 100 so''''m''',      '< 1 then raise exception ''Minimal qadam kamida 1 olmos''');
    d := replace(d, '< 1000 then raise exception ''Minimal summa 1 000 so''''m''',          '< 1 then raise exception ''Minimal summa 1 olmos''');
    d := replace(d, '< 10000 then raise exception ''Minimal yechish 10 000 so''''m''',      '< 12 then raise exception ''Minimal yechish 12 olmos''');
    d := replace(d, 'p_amount > 100000000 then',  'p_amount > 120000 then');      -- ~100 mln so'm
    d := replace(d, 'p_amount > 1000000000 then', 'p_amount > 1200000 then');     -- ~1 mlrd so'm
    d := replace(d, 'Taklif kamida % so''''m bo''''lishi kerak', 'Taklif kamida % olmos bo''''lishi kerak');
    if d ~ 'so''''m' then raise exception 'Funksiyada so''m qoldi: %', f.proname; end if;
    execute d;
  end loop;
end $$;

commit;
