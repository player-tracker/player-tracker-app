-- 0023: a drill's video is a link, not a file.
--
-- The academy pays for no storage and no media server, so nothing is uploaded: the coach pastes a
-- YouTube or Drive link and the plan opens it. The column is a plain text URL, empty when the drill
-- has no video, so every existing plan keeps working and the row stays the same size.

alter table public.session_parts
  add column if not exists video_url text not null default '';

comment on column public.session_parts.video_url is
  'Link to the drill''s video (YouTube/Drive/any https page). Empty when the drill has none. Nothing is hosted by us.';
