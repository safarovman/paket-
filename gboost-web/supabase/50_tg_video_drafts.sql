-- Botga yuborilgan akkaunt videosi → qoralama. Admin panel videodan 2 ta kadr tanlab, akkauntni joylaydi.
create table if not exists public.tg_video_drafts (
  id         uuid primary key default gen_random_uuid(),
  chat_id    bigint not null,
  file_id    text not null,
  file_size  integer,
  duration   integer,
  game       text,
  title      text,
  price      numeric,
  status     text not null default 'collecting' check (status in ('collecting','ready','done','cancelled')),
  account_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists tg_video_drafts_status on public.tg_video_drafts (status, created_at desc);
alter table public.tg_video_drafts enable row level security;
revoke all on public.tg_video_drafts from anon, authenticated, public;
grant select, insert, update, delete on public.tg_video_drafts to service_role;
grant select, update on public.tg_video_drafts to authenticated;

drop policy if exists tg_video_drafts_admin_select on public.tg_video_drafts;
create policy tg_video_drafts_admin_select on public.tg_video_drafts for select to authenticated using (public.is_admin());
drop policy if exists tg_video_drafts_admin_update on public.tg_video_drafts;
create policy tg_video_drafts_admin_update on public.tg_video_drafts for update to authenticated using (public.is_admin()) with check (public.is_admin());
