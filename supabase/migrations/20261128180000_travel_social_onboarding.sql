create table public.travel_social_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade default auth.uid(),
  intentions text[] not null check (
    cardinality(intentions) between 1 and 3 and array_position(intentions, null) is null
    and intentions <@ array['friends', 'activities', 'dating']::text[]
  ),
  interests text[] not null check (
    cardinality(interests) between 1 and 6 and array_position(interests, null) is null
    and interests <@ array['Coffee', 'Food', 'Outdoors', 'Music', 'Culture', 'Travel']::text[]
  ),
  prompt_key text not null check (prompt_key in ('weekend', 'show', 'trip')),
  prompt_answer text not null check (char_length(btrim(prompt_answer)) between 1 and 280),
  adult_confirmed boolean not null check (adult_confirmed)
);

alter table public.travel_social_profiles enable row level security;
revoke all on public.travel_social_profiles from anon, authenticated;
grant select, insert, update, delete on public.travel_social_profiles to authenticated;
create policy "Own social profile" on public.travel_social_profiles for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

alter table public.travel_swipes
  add column opener text check (opener is null or (liked and char_length(btrim(opener)) between 1 and 280)),
  add column social_intention text check (social_intention in ('friends', 'activities', 'dating')),
  add column reacted_prompt text check (reacted_prompt in ('weekend', 'show', 'trip'));

create function public.travel_social_people(p_city text, p_event_id uuid, p_intention text)
returns table (
  user_id uuid, display_name text, avatar_url text, bio text, interests text[],
  shared_event text, matched boolean, swiped boolean, prompt_key text, prompt_answer text,
  incoming_like boolean, incoming_opener text, incoming_prompt text, shared_interest_count bigint
)
language sql stable security definer set search_path = ''
as $$
  select person.user_id, person.display_name, person.avatar_url, person.bio,
    profile.interests, person.shared_event, person.matched, person.swiped,
    profile.prompt_key, profile.prompt_answer, coalesce(incoming.liked, false),
    case when incoming.liked then incoming.opener end,
    case when incoming.liked then incoming.reacted_prompt end,
    (select count(distinct interest) from unnest(profile.interests) as choices(interest)
      where interest = any(mine.interests))
  from public.travel_social_profiles mine
  cross join lateral public.travel_people(p_city, p_event_id) person
  join public.travel_social_profiles profile on profile.user_id = person.user_id
  left join public.travel_swipes incoming on incoming.user_id = person.user_id
    and (incoming.social_intention is null or incoming.social_intention = p_intention)
    and incoming.target_id = mine.user_id and incoming.city = lower(btrim(p_city))
  where mine.user_id = (select auth.uid()) and p_intention = any(mine.intentions)
    and p_intention = any(profile.intentions)
  order by person.matched desc, coalesce(incoming.liked, false) desc,
    person.shared_event is not null desc, 14 desc, person.user_id
$$;

revoke all on function public.travel_social_people(text, uuid, text) from public, anon, authenticated;
grant execute on function public.travel_social_people(text, uuid, text) to authenticated;

create function public.save_travel_social_profile(
  p_name text, p_home_city text, p_intentions text[], p_interests text[],
  p_prompt_key text, p_answer text, p_adult boolean
) returns void language plpgsql security invoker set search_path = ''
as $$
begin
  if auth.uid() is null or p_name is null or p_home_city is null
    or char_length(btrim(p_name)) not between 1 and 60
    or char_length(btrim(p_home_city)) not between 1 and 100 then
    raise exception 'Enter a display name and home city';
  end if;

  insert into public.user_profiles_public (user_id, display_name, home_city, is_discoverable)
  values (auth.uid(), btrim(p_name), btrim(p_home_city), true)
  on conflict (user_id) do update set display_name = excluded.display_name,
    home_city = excluded.home_city, is_discoverable = true;

  insert into public.travel_social_profiles (user_id, intentions, interests, prompt_key, prompt_answer, adult_confirmed)
  values (auth.uid(), p_intentions, p_interests, p_prompt_key, btrim(p_answer), p_adult)
  on conflict (user_id) do update set intentions = excluded.intentions, interests = excluded.interests,
    prompt_key = excluded.prompt_key, prompt_answer = excluded.prompt_answer,
    adult_confirmed = excluded.adult_confirmed;
end;
$$;
revoke all on function public.save_travel_social_profile(text, text, text[], text[], text, text, boolean)
  from public, anon, authenticated;
grant execute on function public.save_travel_social_profile(text, text, text[], text[], text, text, boolean)
  to authenticated;
