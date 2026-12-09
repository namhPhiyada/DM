alter table public.sugar_readings
  add column if not exists morning_time time,
  add column if not exists evening_time time;

notify pgrst, 'reload schema';
