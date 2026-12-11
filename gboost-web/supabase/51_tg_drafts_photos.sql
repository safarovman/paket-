-- Bot orqali akkaunt yuklash: videosiz (faqat rasm) qoralama, uzun matn → tavsif
alter table public.tg_video_drafts alter column file_id drop not null;
alter table public.tg_video_drafts add column if not exists description text;
alter table public.tg_video_drafts add column if not exists photos text[] not null default '{}';

-- Albom rasmlari bir vaqtda keladi: atomar qo'shish (8 tagacha), sonini qaytaradi
create or replace function public.bot_vdraft_add_photo(p_id uuid, p_file text)
returns integer language sql security definer set search_path = public as $$
  update public.tg_video_drafts
     set photos = case when cardinality(photos) >= 8 then photos else array_append(photos, p_file) end,
         updated_at = now()
   where id = p_id and status = 'collecting'
  returning cardinality(photos);
$$;
revoke all on function public.bot_vdraft_add_photo(uuid, text) from public, anon, authenticated;
grant execute on function public.bot_vdraft_add_photo(uuid, text) to service_role;
