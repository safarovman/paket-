-- 29_bot_code.sql — botdagi "🔑 Kod yuborish": xaridor maxfiy kodni botga yuboradi → adminga boradi
-- → admin shu xabarga reply qilib login/parolni yozadi → bot xaridorga yuboradi.
alter table public.deliveries add column if not exists tg_chat_id bigint;
alter table public.deliveries add column if not exists code_sent_at timestamptz;

create or replace function public.bot_code_lookup(p_code text, p_chat bigint)
returns jsonb language plpgsql security definer set search_path = public as $$
declare d public.deliveries; a public.accounts; p public.profiles;
begin
  select * into d from public.deliveries where code = upper(trim(p_code)) for update;
  if d.id is null then return jsonb_build_object('error', 'not_found'); end if;
  if d.status = 'pending' then return jsonb_build_object('error', 'pending'); end if;
  if d.status = 'delivered' then return jsonb_build_object('error', 'delivered'); end if;
  if d.status = 'cancelled' then return jsonb_build_object('error', 'cancelled'); end if;
  if d.code_sent_at is not null and d.code_sent_at > now() - interval '2 minutes' then
    return jsonb_build_object('error', 'too_fast');
  end if;
  update public.deliveries set tg_chat_id = p_chat, code_sent_at = now() where id = d.id;
  select * into a from public.accounts where id = d.account_id;
  select * into p from public.profiles where id = d.user_id;
  return jsonb_build_object('ok', true, 'code', d.code, 'price', d.price,
    'public_no', a.public_no, 'title', a.title, 'game', a.game,
    'buyer_id', p.public_id, 'buyer', p.username);
end $$;
revoke all on function public.bot_code_lookup(text, bigint) from public, anon, authenticated;
grant execute on function public.bot_code_lookup(text, bigint) to service_role;
