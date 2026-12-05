-- "O'yinlar" bo'limi: Keys va Bombalar kartalari uchun rasmlar (admin yuklaydi)
insert into public.site_settings(key, value) values ('games_hub', '{"case_img": null, "mines_img": null}') on conflict (key) do nothing;

create or replace function public.admin_set_games_hub(p_case_img text, p_mines_img text)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform public._require_admin();
  insert into public.site_settings(key, value, updated_at)
  values ('games_hub', jsonb_build_object('case_img', nullif(p_case_img, ''), 'mines_img', nullif(p_mines_img, '')), now())
  on conflict (key) do update set value = excluded.value, updated_at = now();
end $$;
revoke all on function public.admin_set_games_hub(text, text) from public, anon;
grant execute on function public.admin_set_games_hub(text, text) to authenticated;
