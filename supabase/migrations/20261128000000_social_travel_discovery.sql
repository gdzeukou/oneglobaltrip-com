create table public.travel_events (
  id uuid primary key default gen_random_uuid(),
  city text not null check (char_length(btrim(city)) between 1 and 100),
  title text not null,
  category text not null check (category in ('Cinema', 'Nightlife', 'Music', 'Culture', 'Other')),
  venue text not null,
  event_date date not null,
  local_time time,
  booking_url text check (booking_url ~ '^https://[^[:space:]]+$')
);
create index on public.travel_events (lower(city), event_date);

create table public.travel_event_plans (
  user_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  event_id uuid not null references public.travel_events(id) on delete cascade,
  status text not null check (status in ('interested', 'going')),
  share_presence boolean not null default false,
  primary key (user_id, event_id),
  check (not share_presence or status = 'going')
);
create index on public.travel_event_plans (event_id) where share_presence;

create table public.travel_meet_preferences (
  user_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  city text not null,
  start_on date not null,
  end_on date not null,
  primary key (user_id, city),
  check (char_length(city) between 1 and 100 and city = lower(btrim(city))),
  check (end_on >= start_on)
);
create index on public.travel_meet_preferences (city, end_on, start_on);

create table public.travel_swipes (
  user_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  city text not null,
  target_id uuid not null references auth.users(id) on delete cascade,
  liked boolean not null,
  primary key (user_id, city, target_id),
  foreign key (user_id, city) references public.travel_meet_preferences on delete cascade,
  check (user_id <> target_id)
);

alter table public.travel_events enable row level security;
alter table public.travel_event_plans enable row level security;
alter table public.travel_meet_preferences enable row level security;
alter table public.travel_swipes enable row level security;

revoke all on public.travel_events, public.travel_event_plans, public.travel_meet_preferences, public.travel_swipes from anon, authenticated;
grant select on public.travel_events to anon, authenticated;
grant select, insert, update, delete on public.travel_event_plans, public.travel_meet_preferences to authenticated;
grant insert, update on public.travel_swipes to authenticated;
grant select on public.travel_swipes to authenticated;

create policy "Anyone can browse events" on public.travel_events for select to anon, authenticated using (true);
create policy "Own event plans" on public.travel_event_plans for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "Own meet preferences" on public.travel_meet_preferences for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "Own swipes" on public.travel_swipes for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create function public.travel_people(p_city text, p_event_id uuid default null)
returns table (
  user_id uuid, display_name text, avatar_url text, bio text, interests jsonb,
  shared_event text, matched boolean, swiped boolean
)
language sql stable security definer set search_path = ''
as $$
  select profile.user_id, profile.display_name::text, profile.avatar_url::text,
    profile.bio::text, to_jsonb(profile.travel_interests),
    shared.title, coalesce(mine.liked and theirs.liked, false), mine.user_id is not null
  from public.travel_meet_preferences me
  join public.user_profiles_public profile
    on profile.user_id <> me.user_id and profile.is_discoverable
  left join public.travel_meet_preferences other
    on other.user_id = profile.user_id and other.city = me.city
    and other.start_on <= me.end_on and other.end_on >= greatest(me.start_on, current_date)
  left join public.travel_swipes mine on mine.user_id = me.user_id
    and mine.city = me.city and mine.target_id = profile.user_id
  left join public.travel_swipes theirs on theirs.user_id = profile.user_id
    and theirs.city = me.city and theirs.target_id = me.user_id
  left join lateral (
    select e.title
    from public.travel_event_plans own_plan
    join public.travel_event_plans their_plan on their_plan.event_id = own_plan.event_id
    join public.travel_events e on e.id = own_plan.event_id
    where own_plan.user_id = me.user_id and their_plan.user_id = profile.user_id
      and own_plan.share_presence and their_plan.share_presence
      and lower(e.city) = me.city and e.event_date between greatest(me.start_on, current_date) and me.end_on
    order by (e.id = p_event_id) desc nulls last, e.event_date
    limit 1
  ) shared on true
  where me.user_id = (select auth.uid()) and me.city = lower(btrim(p_city))
    and me.end_on >= current_date
    and (other.user_id is not null or lower(btrim(profile.home_city)) = me.city)
    and (mine.user_id is null or (mine.liked and theirs.liked))
    and not exists (
      select 1 from public.user_connections blocked
      where blocked.status = 'blocked'
        and ((blocked.requester_id = me.user_id and blocked.addressee_id = profile.user_id)
          or (blocked.addressee_id = me.user_id and blocked.requester_id = profile.user_id))
    )
  order by coalesce(mine.liked and theirs.liked, false) desc, shared.title is not null desc,
    (select count(*) from public.travel_event_plans p
      join public.travel_events e on e.id = p.event_id
      where p.user_id = me.user_id and lower(e.city) = me.city
        and lower(e.category) in (
          select lower(value) from jsonb_array_elements_text(
            coalesce(to_jsonb(profile.travel_interests), '[]'::jsonb)
          )
        )) desc,
    profile.user_id
  limit 100
$$;

revoke all on function public.travel_people(text, uuid) from public, anon, authenticated;
grant execute on function public.travel_people(text, uuid) to authenticated;

create function public.travel_can_message(p_city text, p_peer uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.travel_swipes mine
    join public.travel_swipes theirs on theirs.city = mine.city
      and theirs.user_id = mine.target_id and theirs.target_id = mine.user_id
    join public.user_profiles_public profile on profile.user_id = p_peer and profile.is_discoverable
    where mine.user_id = (select auth.uid()) and mine.target_id = p_peer
      and mine.city = p_city and mine.liked and theirs.liked
      and not exists (
        select 1 from public.user_connections blocked where blocked.status = 'blocked'
          and ((blocked.requester_id = mine.user_id and blocked.addressee_id = p_peer)
            or (blocked.addressee_id = mine.user_id and blocked.requester_id = p_peer))
      )
  )
$$;
revoke all on function public.travel_can_message(text, uuid) from public, anon, authenticated;
grant execute on function public.travel_can_message(text, uuid) to authenticated;

create table public.travel_messages (
  id uuid primary key default gen_random_uuid(),
  city text not null,
  sender_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  recipient_id uuid not null references auth.users(id) on delete cascade,
  body text not null check (char_length(btrim(body)) between 1 and 1000),
  created_at timestamptz not null default now()
);
create index on public.travel_messages (city, sender_id, recipient_id, created_at);
alter table public.travel_messages enable row level security;
revoke all on public.travel_messages from anon, authenticated;
grant select on public.travel_messages to authenticated;
grant insert (city, recipient_id, body) on public.travel_messages to authenticated;
create policy "Matched travelers may read their messages" on public.travel_messages for select to authenticated using (
  (sender_id = (select auth.uid()) and public.travel_can_message(city, recipient_id))
  or (recipient_id = (select auth.uid()) and public.travel_can_message(city, sender_id))
);
create policy "Matched travelers may send messages" on public.travel_messages for insert to authenticated with check (
  sender_id = (select auth.uid()) and public.travel_can_message(city, recipient_id)
);
