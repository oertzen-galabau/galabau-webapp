alter table public.time_entries
  add column if not exists early_end_reason text;

comment on column public.time_entries.early_end_reason is
  'Pflichtgrund wenn Feierabend vor Soll-Ende (Jahresarbeitszeiten) minus Toleranz.';