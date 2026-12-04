-- 28_admin_set_game.sql — admin akkaunt o'yinini o'zgartiradi (masalan Standoff 2 → PUBG)
create or replace function public.admin_set_game(p_account uuid, p_game text)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform public._require_admin();
  if p_game is null or p_game not in ('standoff2','pubg','mlbb','freefire','cs2','brawl','other') then
    raise exception 'Noma''lum o''yin';
  end if;
  update public.accounts set game = p_game, updated_at = now()
   where id = p_account and status in ('pending','active','pool','auction');
  if not found then raise exception 'Akkaunt topilmadi yoki allaqachon sotilgan'; end if;
end $$;
revoke all on function public.admin_set_game(uuid, text) from public, anon;
grant execute on function public.admin_set_game(uuid, text) to authenticated;
