-- Botdan video/rasm orqali akkaunt yuklash olib tashlandi
drop function if exists public.bot_vdraft_add_photo(uuid, text);
drop table if exists public.tg_video_drafts;
