-- 0022: the two things about a drill that are neither a word nor a number.
--
-- drawing: the strokes the coach made on the tactical board, kept as an array of flat coordinate
-- arrays in the board's own 500 x 470 space (a 15m x 14m half court, basket at the bottom):
--   [[x0,y0,x1,y1,...], ...]
-- Nothing is uploaded and no file is stored: a plan stays a few kilobytes, the screen draws the
-- strokes as SVG, and the PDF draws the same strokes as vectors.
--
-- rating: how the drill went, 1..5. Null means "not rated" and is not zero; the check refuses 0 so
-- a row can never claim a rating nobody gave.
--
-- Both are additive and nullable-or-defaulted, so every plan written before this migration keeps
-- working exactly as it did.

alter table public.session_parts
  add column if not exists drawing jsonb not null default '[]'::jsonb,
  add column if not exists rating  smallint check (rating is null or rating between 1 and 5);

comment on column public.session_parts.drawing is
  'Tactical board strokes: [[x0,y0,x1,y1,...], ...] in the board 500x470 half-court space. Empty array when the coach drew nothing.';
comment on column public.session_parts.rating is
  'How the drill went, 1..5. Null when it was not rated.';
