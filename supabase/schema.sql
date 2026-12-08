create table if not exists public.sugar_readings (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  date date not null,
  morning numeric(5, 1) check (morning is null or (morning >= 1 and morning <= 999)),
  evening numeric(5, 1) check (evening is null or (evening >= 1 and evening <= 999)),
  morning_time time,
  evening_time time,
  note text not null default '',
  created_at timestamptz not null default now(),
  unique (user_id, date),
  check (morning is not null or evening is not null)
);

alter table public.sugar_readings enable row level security;

create policy "Users can read their own sugar readings"
on public.sugar_readings for select
to authenticated
using ((select auth.uid()) = user_id);

create policy "Users can add their own sugar readings"
on public.sugar_readings for insert
to authenticated
with check ((select auth.uid()) = user_id);

create policy "Users can update their own sugar readings"
on public.sugar_readings for update
to authenticated
using ((select auth.uid()) = user_id)
with check ((select auth.uid()) = user_id);

create policy "Users can delete their own sugar readings"
on public.sugar_readings for delete
to authenticated
using ((select auth.uid()) = user_id);

grant select, insert, update, delete on public.sugar_readings to authenticated;
