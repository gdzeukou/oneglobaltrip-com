create table public.travel_trip_plans (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  guest_id uuid references auth.users(id) on delete cascade,
  match_city text,
  destination text not null check (char_length(btrim(destination)) between 1 and 120),
  state text not null default 'pending' check (state in ('pending', 'accepted', 'declined')),
  start_on date,
  end_on date,
  budget text not null default '' check (char_length(budget) <= 120),
  ideas text not null default '' check (char_length(ideas) <= 4000),
  created_at timestamptz not null default now(),
  check (guest_id is null or guest_id <> owner_id),
  check ((guest_id is null) = (match_city is null)),
  check (start_on is null or end_on is null or start_on <= end_on)
);

alter table public.travel_trip_plans enable row level security;
revoke all on public.travel_trip_plans from public, anon, authenticated;
grant select on public.travel_trip_plans to authenticated;
grant insert (guest_id, match_city, destination) on public.travel_trip_plans to authenticated;
create index on public.travel_trip_plans (owner_id, created_at desc);
create index on public.travel_trip_plans (guest_id, created_at desc) where guest_id is not null;

create policy "Read own and eligible shared trips" on public.travel_trip_plans
for select to authenticated using (
  (owner_id = (select auth.uid()) and (guest_id is null or public.travel_can_message(match_city, guest_id)))
  or (guest_id = (select auth.uid()) and public.travel_can_message(match_city, owner_id))
);

create policy "Create solo trips and propose to matches" on public.travel_trip_plans
for insert to authenticated with check (
  owner_id = (select auth.uid())
  and (guest_id is null or public.travel_can_message(match_city, guest_id))
);

create function public.travel_reply_to_trip(p_id uuid, p_accept boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.travel_trip_plans
  set state = case when p_accept then 'accepted' else 'declined' end
  where id = p_id and guest_id = (select auth.uid()) and state = 'pending'
    and public.travel_can_message(match_city, owner_id);
  if not found then
    raise exception 'Trip invitation is no longer available';
  end if;
end;
$$;

create function public.travel_edit_trip(
  p_id uuid, p_start date, p_end date, p_budget text, p_ideas text,
  p_previous_start date, p_previous_end date, p_previous_budget text, p_previous_ideas text
)
returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.travel_trip_plans
  set start_on = p_start, end_on = p_end, budget = p_budget, ideas = p_ideas
  where id = p_id
    and start_on is not distinct from p_previous_start
    and end_on is not distinct from p_previous_end
    and budget = p_previous_budget and ideas = p_previous_ideas
    and (
      (owner_id = (select auth.uid()) and guest_id is null)
      or (state = 'accepted' and (
        (owner_id = (select auth.uid()) and public.travel_can_message(match_city, guest_id))
        or (guest_id = (select auth.uid()) and public.travel_can_message(match_city, owner_id))
      ))
    );
  if not found then
    raise exception 'Trip changed or is no longer available';
  end if;
end;
$$;

revoke all on function public.travel_reply_to_trip(uuid, boolean) from public, anon, authenticated;
grant execute on function public.travel_reply_to_trip(uuid, boolean) to authenticated;
revoke all on function public.travel_edit_trip(uuid, date, date, text, text, date, date, text, text) from public, anon, authenticated;
grant execute on function public.travel_edit_trip(uuid, date, date, text, text, date, date, text, text) to authenticated;
