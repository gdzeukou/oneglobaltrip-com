create table public.travel_event_invites (
  id uuid primary key default gen_random_uuid(),
  sender_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  recipient_id uuid not null references auth.users(id) on delete cascade,
  event_id uuid not null references public.travel_events(id) on delete cascade,
  city text not null,
  state text not null default 'pending' check (state in ('pending', 'accepted', 'declined')),
  created_at timestamptz not null default now(),
  check (sender_id <> recipient_id)
);

create unique index on public.travel_event_invites
  (event_id, least(sender_id, recipient_id), greatest(sender_id, recipient_id));

alter table public.travel_event_invites enable row level security;
revoke all on public.travel_event_invites from public, anon, authenticated;
grant select on public.travel_event_invites to authenticated;
grant insert (recipient_id, event_id, city) on public.travel_event_invites to authenticated;
create index on public.travel_event_invites (recipient_id, city, created_at desc);

create policy "Matches can read their event invitations"
on public.travel_event_invites for select to authenticated using (
  (sender_id = (select auth.uid()) and public.travel_can_message(city, recipient_id))
  or (recipient_id = (select auth.uid()) and public.travel_can_message(city, sender_id))
);

create policy "Matches can invite each other to upcoming local events"
on public.travel_event_invites for insert to authenticated with check (
  sender_id = (select auth.uid())
  and public.travel_can_message(city, recipient_id)
  and exists (
    select 1 from public.travel_events e
    where e.id = travel_event_invites.event_id and lower(e.city) = travel_event_invites.city
      and e.event_date >= current_date - 1
  )
);

create function public.travel_reply_to_event(p_invite uuid, p_accept boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare
  accepted_event uuid;
begin
  if p_accept is null then
    raise exception 'Choose whether to accept';
  end if;

  update public.travel_event_invites i
  set state = case when p_accept then 'accepted' else 'declined' end
  where i.id = p_invite and i.recipient_id = (select auth.uid()) and i.state = 'pending'
    and public.travel_can_message(i.city, i.sender_id)
    and (not p_accept or exists (
      select 1 from public.travel_events e
      where e.id = i.event_id and lower(e.city) = i.city and e.event_date >= current_date - 1
    ))
  returning i.event_id into accepted_event;

  if not found then
    raise exception 'Event invitation is no longer available';
  end if;

  if p_accept then
    insert into public.travel_event_plans (user_id, event_id, status, share_presence)
    values (auth.uid(), accepted_event, 'going', false)
    on conflict (user_id, event_id) do update set status = 'going';
  end if;
end;
$$;
revoke all on function public.travel_reply_to_event(uuid, boolean) from public, anon, authenticated;
grant execute on function public.travel_reply_to_event(uuid, boolean) to authenticated;
