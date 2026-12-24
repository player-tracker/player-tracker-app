-- 0019: the practice plan a coach actually writes.
--
-- session_parts already held a name and a number of minutes; that is a timetable, not a plan. A
-- plan says which part of the session a drill belongs to (warm-up, fundamentals, team defense...),
-- which skill it trains, how it is dosed (sets, reps, rest, intensity) and what the coach wants the
-- players to take from it. All of it is nullable: an existing part keeps working, and a coach can
-- type a drill name and minutes alone.
--
-- The 0013 rule still holds and is the ceiling on a plan: the minutes of the parts may not exceed
-- the session's own duration. This migration adds fields, not a new rule.

alter table public.session_parts
  add column if not exists category     text,
  add column if not exists skill        text,
  add column if not exists sets         integer check (sets is null or sets > 0),
  add column if not exists reps         integer check (reps is null or reps > 0),
  add column if not exists rest_seconds integer check (rest_seconds is null or rest_seconds >= 0),
  add column if not exists intensity    text check (intensity is null or intensity in ('low','medium','high','max')),
  add column if not exists coach_note   text not null default '',
  add column if not exists media_note   text not null default '';

-- What the session is for, in the coach's words, and anything that does not belong to one drill.
alter table public.sessions
  add column if not exists objectives  text not null default '',
  add column if not exists plan_notes  text not null default '';

create index if not exists ix_session_parts_order on public.session_parts (session_id, position);

comment on column public.session_parts.category is
  'Practice part: warmup, physical, fundamentals, individual_offense, individual_defense, team_offense, team_defense, transition, game_situations, scrimmage, cooldown.';
comment on column public.session_parts.intensity is
  'low | medium | high | max. Null when the coach did not set one.';
