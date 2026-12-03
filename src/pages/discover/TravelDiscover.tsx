import { useState, useRef, type FormEvent } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarDays, MapPin, Users } from 'lucide-react';
import { SitePage } from '@/components/site/SiteShell';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/integrations/supabase/client';

import { Textarea } from '@/components/ui/textarea';
import { cityHref } from '@/lib/cityRoutes';
import { rememberAfterAuth } from '@/utils/afterAuth';
import { SocialOnboarding, intentions, prompts, type Answers, type ProfileSubmission } from './SocialOnboarding';
import { TravelTripPlans } from './TravelTripPlans';

const categories = ['Cinema', 'Nightlife', 'Music', 'Culture', 'Other'];
const localToday = () => new Date().toLocaleDateString('sv-SE');
const eventDate = (date: string) => new Date(date + 'T12:00:00').toLocaleDateString(undefined, {
  weekday: 'short', month: 'short', day: 'numeric',
});

type TravelEvent = {
  id: string; city: string; title: string; category: string; venue: string;
  event_date: string; local_time: string | null; booking_url: string | null;
};
type Plan = { event_id: string; status: 'interested' | 'going'; share_presence: boolean; travel_events: TravelEvent };
type Person = {
  user_id: string; display_name: string; avatar_url: string | null; bio: string | null;
  interests: string[] | null; shared_event: string | null; matched: boolean; swiped: boolean;
  prompt_key: keyof typeof prompts;
  prompt_answer: string;
  incoming_like: boolean;
  incoming_opener: string | null;
  incoming_prompt: keyof typeof prompts | null;
};

function useEventPlans(userId?: string) {
  return useQuery({
    queryKey: ['travel-event-plans', userId],
    enabled: Boolean(userId),
    queryFn: async () => {
      const { data, error } = await supabase.from('travel_event_plans')
        .select('event_id,status,share_presence,travel_events(*)').eq('user_id', userId!);
      if (error) throw error;
      return (data ?? []) as unknown as Plan[];
    },
  });
}

export function SavedTravelEvents() {
  const { user } = useAuth();
  const client = useQueryClient();
  const plans = useEventPlans(user?.id);
  const edit = useMutation({
    mutationFn: async ({ eventId, keepPrivate }: { eventId: string; keepPrivate?: boolean }) => {
      const request = keepPrivate
        ? supabase.from('travel_event_plans').update({ share_presence: false })
        : supabase.from('travel_event_plans').delete();
      const { error } = await request.eq('user_id', user!.id).eq('event_id', eventId);
      if (error) throw error;
    },
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ['travel-event-plans', user?.id] });
      void client.invalidateQueries({ queryKey: ['travel-people', user?.id] });
    },
  });
  const cities = [...new Set(plans.data?.map(({ travel_events }) => travel_events.city))].sort();

  return (
    <section className="ogt-section-tight">
      <div className="ogt-wrap space-y-4">
        <h2 className="ogt-h2">Event plans</h2>
        <Link to="/discover" className="ogt-link">Explore events</Link>
        {plans.isLoading && <p role="status">Loading event plans…</p>}
        {plans.isError && <p role="alert">Event plans could not load.</p>}
        {edit.isError && <p role="alert">Your change could not be saved. Try again.</p>}
        {user && plans.isSuccess && !cities.length && <p className="ogt-muted">Your saved events will appear here.</p>}
        {cities.map((city) => (
          <div key={city} className="ogt-panel space-y-3">
            <h3 className="ogt-h3">{city}</h3>
            <ul className="space-y-3">
              {plans.data?.filter((plan) => plan.travel_events.city === city)
                .sort((a, b) => a.travel_events.event_date.localeCompare(b.travel_events.event_date))
                .map(({ event_id, status, share_presence, travel_events: event }) => (
                  <li key={event_id} className="flex flex-wrap items-center justify-between gap-3">
                    <div><strong>{event.title}</strong><br />
                      <span className="ogt-muted">
                        {eventDate(event.event_date)} · {status === 'going' ? 'Going' : 'Interested'} · {share_presence ? 'Shared with eligible travelers' : 'Private'}
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <Link className="ogt-link" to={cityHref(event.city, event.venue)}>Get there</Link>
                      {share_presence && <Button variant="outline" disabled={edit.isPending} onClick={() => edit.mutate({ eventId: event_id, keepPrivate: true })}>Make private</Button>}
                      <Button variant="ghost" disabled={edit.isPending} onClick={() => edit.mutate({ eventId: event_id })} aria-label={'Remove ' + event.title}>Remove</Button>
                    </div>
                  </li>
                ))}
            </ul>
          </div>
        ))}
      </div>
    </section>
  );
}

function MatchChat({ city, userId, person }: { city: string; userId: string; person: Person }) {
  const client = useQueryClient();
  const [draft, setDraft] = useState('');
  const [meeting, setMeeting] = useState(false);
  const [placeDraft, setPlaceDraft] = useState('');
  const body = (meeting ? placeDraft : draft).trim();
  const queryKey = ['travel-messages', city, userId, person.user_id];
  const messages = useQuery({
    queryKey,
    refetchInterval: 8000,
    queryFn: async () => {
      const peer = person.user_id;
      const { data, error } = await supabase.from('travel_messages').select('id,sender_id,body')
        .eq('city', city)
        .or(`and(sender_id.eq.${userId},recipient_id.eq.${peer}),and(sender_id.eq.${peer},recipient_id.eq.${userId})`)
        .order('created_at', { ascending: false }).limit(50);
      if (error) throw error;
      return [...data].reverse();
    },
  });
  const send = useMutation({
    mutationFn: async (body: string) => {
      const { error } = await supabase.from('travel_messages').insert({
        city, recipient_id: person.user_id, body,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      if (meeting) setPlaceDraft('');
      else setDraft('');
      setMeeting(false);
      void client.invalidateQueries({ queryKey });
    },
  });

  return (
    <div className="space-y-3 rounded-lg border p-4">
      <h3 className="ogt-h3">Chat with {person.display_name}</h3>
      {messages.isLoading && <p role="status">Loading conversation…</p>}
      {messages.isError && <p role="alert">The conversation could not load.</p>}
      <ul className="max-h-72 space-y-2 overflow-auto" aria-label="Recent messages">
        {messages.data?.map((message) => {
          const prefix = 'Meeting point: ';
          const place = message.body.startsWith(prefix) ? message.body.slice(prefix.length).trim() : '';
          return <li key={message.id} className="break-words">
            <strong>{message.sender_id === userId ? 'You' : person.display_name}</strong> {message.body}
            {place && <Link className="ogt-link ml-2" to={cityHref(city, place)}>Get there</Link>}
          </li>;
        })}
      </ul>
      <button type="button" className="ogt-link" disabled={send.isPending} aria-pressed={meeting} onClick={() => setMeeting(!meeting)}>
        {meeting ? 'Write a message' : 'Suggest a meeting point'}
      </button>
      <form className="flex gap-2" onSubmit={(event) => {
        event.preventDefault();
        if (body && !send.isPending) send.mutate(meeting ? 'Meeting point: ' + body : body);
      }}>
        <Input aria-label={meeting ? 'Meeting place' : 'Message'} placeholder={meeting ? 'Public venue or address' : 'Message'} value={meeting ? placeDraft : draft} onChange={(event) => (meeting ? setPlaceDraft : setDraft)(event.target.value)} maxLength={meeting ? 220 : 1000} disabled={send.isPending} />
        <Button type="submit" disabled={send.isPending || !body}>{meeting ? 'Send meeting point' : 'Send'}</Button>
      </form>
      {send.isError && <p role="alert">Message could not be sent.</p>}
      <TravelTripPlans userId={userId} match={{ city, peerId: person.user_id }} />
    </div>
  );
}

export default function TravelDiscover() {
  const { user, loading } = useAuth();
  const client = useQueryClient();
  const location = useLocation();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const peopleView = location.hash === '#meet-travelers';
  const city = (params.get('city') || 'Houston').trim().slice(0, 100) || 'Houston';
  const cityKey = city.toLowerCase();
  const today = localToday();
  const start = params.get('start') || today;
  const end = params.get('end') || '';
  const [category, setCategory] = useState('');
  const [keyword, setKeyword] = useState('');
  const [mode, setMode] = useState('');
  const [editingProfile, setEditingProfile] = useState(false);
  const [reaction, setReaction] = useState<{ person: Person; text: string } | null>(null);
  const [prompt, setPrompt] = useState<{ event: TravelEvent; stage: 'share' | 'meet' } | null>(null);
  const [meet, setMeet] = useState(false);
  const [contextEvent, setContextEvent] = useState<string | null>(null);
  const [showMatches, setShowMatches] = useState(false);
  const [chatPeer, setChatPeer] = useState<string | null>(null);
  const [interest, setInterest] = useState('');
  const pointer = useRef<number | null>(null);
  const plans = useEventPlans(user?.id);

  const socialProfile = useQuery({
    queryKey: ['travel-social-profile', user?.id],
    enabled: Boolean(user),
    queryFn: async () => {
      const [answers, identity] = await Promise.all([
        supabase.from('travel_social_profiles').select('intentions,interests,prompt_key,prompt_answer').eq('user_id', user!.id).maybeSingle(),
        supabase.from('user_profiles_public').select('display_name,home_city,is_discoverable').eq('user_id', user!.id).maybeSingle(),
      ]);
      if (answers.error) throw answers.error;
      if (identity.error) throw identity.error;
      return { answers: answers.data as Answers | null, identity: identity.data };
    },
  });
  const answers = socialProfile.data?.answers;
  const ready = Boolean(answers && socialProfile.data?.identity?.is_discoverable);
  const intention = answers?.intentions.includes(mode) ? mode : answers?.intentions[0] ?? '';
  const saveProfile = useMutation({
    mutationFn: async (values: ProfileSubmission) => {
      const { error } = await supabase.rpc('save_travel_social_profile', {
        p_name: values.name, p_home_city: values.city, p_intentions: values.intentions,
        p_interests: values.interests, p_prompt_key: values.prompt_key, p_answer: values.prompt_answer,
        p_adult: values.adult,
      });
      if (error) throw error;
    },
    onSuccess: async () => {
      await Promise.all([
        client.invalidateQueries({ queryKey: ['travel-social-profile', user?.id] }),
        client.invalidateQueries({ queryKey: ['public-profile', user?.id] }),
        client.invalidateQueries({ queryKey: ['travel-people', user?.id] }),
      ]);
      setEditingProfile(false);
    },
  });

  const events = useQuery({
    queryKey: ['travel-events', cityKey, start, end, category, keyword],
    queryFn: async () => {
      const escapedCity = city.replace(/[\\%_]/g, '\\$&');
      let request = supabase.from('travel_events').select('*').ilike('city', escapedCity)
        .gte('event_date', start).order('event_date').order('local_time').limit(60);
      if (end) request = request.lte('event_date', end);
      if (keyword.trim()) request = request.ilike('title', '%' + keyword.trim().replace(/[\\%_]/g, (character) => '\\' + character) + '%');
      if (category) request = request.eq('category', category);
      const { data, error } = await request;
      if (error) throw error;
      return data as TravelEvent[];
    },
  });

  const preference = useQuery({
    queryKey: ['travel-meet', user?.id, cityKey],
    enabled: Boolean(user),
    queryFn: async () => {
      const { data, error } = await supabase.from('travel_meet_preferences')
        .select('start_on,end_on').eq('user_id', user!.id).eq('city', cityKey).maybeSingle();
      if (error) throw error;
      return data as { start_on: string; end_on: string } | null;
    },
  });

  const people = useQuery({
    queryKey: ['travel-people', user?.id, cityKey, contextEvent, intention],
    refetchInterval: 15000,
    enabled: Boolean(user && ready && meet && preference.data && intention),
    queryFn: async () => {
      const { data, error } = await supabase.rpc('travel_social_people', { p_city: cityKey, p_event_id: contextEvent, p_intention: intention });
      if (error) throw error;
      return data as Person[];
    },
  });

  const save = useMutation({
    mutationFn: async ({ event, status, share }: { event: TravelEvent; status: Plan['status']; share: boolean }) => {
      const { error } = await supabase.from('travel_event_plans').upsert({
        user_id: user!.id, event_id: event.id, status, share_presence: share,
      });
      if (error) throw error;
    },
    onSuccess: (_, { event, status }) => {
      void client.invalidateQueries({ queryKey: ['travel-event-plans', user?.id] });
      void client.invalidateQueries({ queryKey: ['travel-people', user?.id] });
      if (status === 'going') setPrompt(ready ? { event, stage: 'meet' } : null);
    },
  });

  const optIn = useMutation({
    mutationFn: async ({ first, last, enabled }: { first: string; last: string; enabled: boolean }) => {
      const result = enabled
        ? await supabase.from('travel_meet_preferences').upsert({
          user_id: user!.id, city: cityKey, start_on: first, end_on: last,
        })
        : await supabase.from('travel_meet_preferences').delete().eq('user_id', user!.id).eq('city', cityKey);
      if (result.error) throw result.error;
      return enabled ? { start_on: first, end_on: last } : null;
    },
    onSuccess: (value) => {
      client.setQueryData(['travel-meet', user?.id, cityKey], value);
      void client.invalidateQueries({ queryKey: ['travel-people', user?.id] });
      setMeet(Boolean(value));
      setPrompt(null);
    },
  });

  const swipe = useMutation({
    mutationFn: async ({ who, liked, opener, promptKey }: { who: Person; liked: boolean; opener?: string; promptKey?: keyof typeof prompts }) => {
      const { error } = await supabase.from('travel_swipes').upsert({
        user_id: user!.id, city: cityKey, target_id: who.user_id, liked, opener: opener || null, reacted_prompt: promptKey || null, social_intention: intention,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      setReaction(null);
      return client.invalidateQueries({ queryKey: ['travel-people', user?.id, cityKey] });
    },
  });

  const search = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const next = new URLSearchParams();
    for (const key of ['city', 'start', 'end']) {
      const value = String(form.get(key) ?? '').trim();
      if (value) next.set(key, value);
    }
    setMeet(false);
    setShowMatches(false);
    setChatPeer(null);
    setInterest('');
    setContextEvent(null);
    setReaction(null);
    navigate({ search: '?' + next.toString(), hash: location.hash });
  };

  const interestOptions = [...new Set(people.data?.flatMap((person) => person.interests ?? []))].sort();
  const candidate = people.data?.find((person) => !person.swiped && (!interest || person.interests?.includes(interest)));
  const matches = people.data?.filter((person) => person.matched) ?? [];
  const chatPerson = matches.find((person) => person.user_id === chatPeer);
  const authReturn = location.pathname + location.search + location.hash;
  const signIn = <Link className="ogt-link" to="/auth" state={{ from: { pathname: authReturn } }} onClick={() => rememberAfterAuth(authReturn)}>Sign in</Link>;

  return (
    <SitePage title="Discover events and meet people" tone="night">
      <section className="ogt-night ogt-book-hero">
        <div className="ogt-night-sky" aria-hidden="true" />
        <div className="ogt-wrap space-y-6">
          <h1 className="ogt-h1">{peopleView ? 'Meet people in' : 'Events in'} <em>{city}.</em></h1>
          <p>{peopleView ? 'Find a date, make friends, or meet a travel companion.' : 'Find something to do and save it to My plans.'}</p>
          <form key={params.toString()} onSubmit={search} className="ogt-panel grid gap-3 sm:grid-cols-4 items-end">
            <label className="space-y-2">City<Input name="city" defaultValue={city} required maxLength={100} /></label>
            <label className="space-y-2">From<Input type="date" name="start" defaultValue={start} min={today} required /></label>
            <label className="space-y-2">Through<Input type="date" name="end" defaultValue={end} min={today} /></label>
            <Button type="submit">{peopleView ? "Update city and dates" : "Find events"}</Button>
          </form>
        </div>
      </section>
      <section className="ogt-section-tight">
        <div className="ogt-wrap space-y-5">
          {!peopleView && <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="ogt-h2" id="discover-events">Upcoming events</h2>
            <Link className="ogt-link" to="/trips">My trip</Link>
          </div>
          <label className="block max-w-md space-y-2">Search event titles
            <Input type="search" value={keyword} onChange={(event) => setKeyword(event.target.value)} maxLength={100} />
          </label>
          <div className="flex flex-wrap gap-2" aria-label="Event categories">
            {['', ...categories].map((value) => <Button key={value} aria-pressed={category === value} variant={category === value ? 'default' : 'outline'} onClick={() => setCategory(value)}>{value || 'All events'}</Button>)}
          </div>
          {!user && signIn}
          {events.isLoading && <p role="status">Loading events…</p>}
          {end && end < start && <p role="alert">Choose an end date on or after the start date.</p>}
          {events.isError && <p role="alert">Events could not load. <button onClick={() => void events.refetch()} className="ogt-link">Try again</button></p>}
          {events.isSuccess && !events.data.length && !(end && end < start) && <p>No listed events for this search. Try another date or city.</p>}
          {save.isError && !prompt && <p role="alert">Your event could not be saved. Try again.</p>}
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {events.data?.map((event) => {
              const plan = plans.data?.find((item) => item.event_id === event.id);
              return (
                <article className="ogt-panel space-y-3" key={event.id}>
                  <p className="ogt-eyebrow">{event.category}</p>
                  <h3 className="ogt-h3">{event.title}</h3>
                  <p className="flex gap-2 items-center"><CalendarDays size={17} aria-hidden="true" />{eventDate(event.event_date)} {event.local_time?.slice(0, 5)}</p>
                  <p className="flex gap-2 items-center"><MapPin size={17} aria-hidden="true" />{event.venue}</p>
                  <Link className="ogt-link" to={cityHref(event.city, event.venue)}>Plan my route</Link>
                  {plan && <p className="ogt-muted">{plan.status === 'going' ? 'Going' : 'Interested'} · {plan.share_presence ? 'Shared with eligible travelers' : 'Private'}</p>}
                  {event.booking_url && <a className="ogt-link" href={event.booking_url} target="_blank" rel="noreferrer">Organizer tickets</a>}
                  {user && <div className="flex flex-wrap gap-2">
                    <Button variant="outline" disabled={save.isPending || Boolean(plan)} onClick={() => { save.reset(); save.mutate({ event, status: 'interested', share: false }); }}>Interested</Button>
                    <Button disabled={save.isPending} onClick={() => { save.reset(); optIn.reset(); setPrompt({ event, stage: 'share' }); }}>I’m going</Button>
                  </div>}
                </article>
              );
            })}
          </div>
          </div>}
          {(peopleView || contextEvent) && <section className="ogt-panel space-y-4" aria-labelledby="meet-travelers">
            <h2 className="ogt-h3" id="meet-travelers"><Users className="inline mr-2" size={20} />Meet people in {city}</h2>
            {!loading && !user && <div className="flex flex-wrap items-center gap-4">
              <Link className="ogt-btn" to="/auth?tab=signup" state={{ from: { pathname: authReturn } }}
                onClick={() => rememberAfterAuth(authReturn)}>Create an account</Link>
              {signIn}
            </div>}
            {user && socialProfile.isLoading && <p role="status">Loading your social profile…</p>}
            {user && socialProfile.isError && <p role="alert">Your social profile could not load. <button className="ogt-link" onClick={() => void socialProfile.refetch()}>Try again</button></p>}
            {user && socialProfile.isSuccess && (!ready || editingProfile) &&
              <SocialOnboarding key={user.id} name={socialProfile.data.identity?.display_name ?? ''}
                city={socialProfile.data.identity?.home_city ?? city} answers={answers ?? undefined}
                busy={saveProfile.isPending} failed={saveProfile.isError} onSave={saveProfile.mutate}
                onCancel={ready ? () => setEditingProfile(false) : undefined} />}
            {user && ready && !editingProfile && <>
            <Button variant="outline" onClick={() => { saveProfile.reset(); setEditingProfile(true); }}>Edit social profile</Button>
            {preference.isError && <p role="alert">Could not load your meeting preferences.</p>}
            {optIn.isError && !prompt && <p role="alert">Could not update your preferences.</p>}
            {!meet && <Button disabled={preference.isLoading || optIn.isPending || Boolean(end && end < start)}
              onClick={() => {
                setContextEvent(null);
                optIn.mutate({ first: start, last: end || start, enabled: true });
              }}>{preference.data ? 'Update dates and show profiles' : 'Opt in for these dates'}</Button>}
            {!meet && !end && <p className="ogt-muted">Choose a date range to meet people throughout your stay.</p>}
            {preference.data && <Button variant="ghost" disabled={optIn.isPending || swipe.isPending}
              onClick={() => optIn.mutate({ first: start, last: end || start, enabled: false })}>Turn off for {city}</Button>}
            {meet && <>
              <label className="flex flex-wrap items-center gap-2">
                I’m here to
                <select className="rounded-md border bg-background px-3 py-2" value={intention}
                  onChange={(event) => { setMode(event.target.value); setInterest(''); setChatPeer(null); setReaction(null); }}>
                  {answers?.intentions.map((key) => <option key={key} value={key}>{intentions[key as keyof typeof intentions]}</option>)}
                </select>
              </label>
              <div className="flex gap-2">
                <Button variant={!showMatches ? 'default' : 'outline'} onClick={() => setShowMatches(false)}>For you</Button>
                <Button variant={showMatches ? 'default' : 'outline'} onClick={() => { setShowMatches(true); void people.refetch(); }}>Matches ({matches.length})</Button>
              </div>
              {!showMatches && interestOptions.length > 0 && <label className="flex flex-wrap items-center gap-2">
                Interest <select className="rounded-md border bg-background px-3 py-2" value={interest} onChange={(event) => setInterest(event.target.value)}>
                  <option value="">Any interest</option>
                  {interestOptions.map((value) => <option key={value} value={value}>{value}</option>)}
                </select>
              </label>}
              {people.isLoading && <p role="status">Loading profiles…</p>}
              {people.isError && <p role="alert">Could not load profiles. <button className="ogt-link" onClick={() => void people.refetch()}>Try again</button></p>}
              {swipe.isError && <p role="alert">Your swipe could not be saved. Try again.</p>}
              {!showMatches && candidate && <article className="max-w-lg border rounded-xl p-5 space-y-3 touch-pan-y"
                onPointerDown={(event) => { pointer.current = event.clientX; }}
                onPointerCancel={() => { pointer.current = null; }}
                onPointerUp={(event) => {
                  const distance = pointer.current === null ? 0 : event.clientX - pointer.current;
                  pointer.current = null;
                  if (Math.abs(distance) >= 65 && !swipe.isPending) swipe.mutate({ who: candidate, liked: distance > 0 });
                }}>
                {candidate.avatar_url && <img draggable={false} src={candidate.avatar_url} alt="" className="size-20 rounded-full object-cover" />}
                <h3 className="ogt-h3">{candidate.display_name}</h3>
                {candidate.bio && <p>{candidate.bio}</p>}
                <div className="rounded-xl bg-muted p-4">
                  <p className="ogt-muted">{prompts[candidate.prompt_key]}</p>
                  <p className="whitespace-pre-wrap break-words text-lg">{candidate.prompt_answer}</p>
                </div>
                {candidate.incoming_like && <p>{candidate.display_name} liked your profile.</p>}
                {candidate.incoming_opener && <blockquote className="break-words rounded-md border-l-2 pl-3">
                  {candidate.incoming_prompt && <p className="ogt-muted">{prompts[candidate.incoming_prompt]}</p>}
                  {candidate.incoming_opener}
                </blockquote>}
                {candidate.interests?.length ? <p>{candidate.interests.join(' · ')}</p> : null}
                {candidate.shared_event && <p>You’re both going to {candidate.shared_event}.</p>}
                <div className="flex gap-2">
                  <Button variant="outline" disabled={swipe.isPending} onClick={() => swipe.mutate({ who: candidate, liked: false })}>Pass</Button>
                  <Button disabled={swipe.isPending} onClick={() => swipe.mutate({ who: candidate, liked: true })}>{candidate.incoming_like ? 'Match' : 'Like profile'}</Button>
                  <Button variant="outline" disabled={swipe.isPending} onClick={() => { swipe.reset(); setReaction({ person: candidate, text: '' }); }}>Reply to prompt</Button>
                </div>
              </article>}
              {!showMatches && people.isSuccess && !candidate && <p>No more profiles for these dates.</p>}
              {showMatches && people.isSuccess && (matches.length
                ? <ul className="space-y-2">{matches.map((person) => <li className="flex flex-wrap items-center gap-3" key={person.user_id}>{person.display_name}{person.shared_event ? ' · ' + person.shared_event : ''}<Button variant="outline" onClick={() => setChatPeer(person.user_id)}>Chat</Button></li>)}</ul>
                : <p>No mutual matches yet.</p>)}
              {showMatches && chatPerson && <MatchChat key={cityKey + chatPerson.user_id} city={cityKey} userId={user.id} person={chatPerson} />}
            </>}
            </>}
          </section>}
        </div>
      </section>
      <Dialog open={Boolean(reaction)} onOpenChange={(open) => { if (!open && !swipe.isPending) setReaction(null); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Reply to {reaction?.person.display_name}’s prompt</DialogTitle>
            <DialogDescription>{reaction && prompts[reaction.person.prompt_key]}</DialogDescription>
          </DialogHeader>
          {reaction && <form className="space-y-3" onSubmit={(event) => {
            event.preventDefault();
            if (!reaction.text.trim() || swipe.isPending) return;
            swipe.mutate({ who: reaction.person, liked: true, opener: reaction.text.trim(), promptKey: reaction.person.prompt_key });
          }}>
            <p className="break-words">{reaction.person.prompt_answer}</p>
            <Textarea aria-label="Your reply" maxLength={280} required value={reaction.text}
              onChange={(event) => setReaction({ ...reaction, text: event.target.value })} />
            {swipe.isError && <p role="alert">Your reply could not be sent. Try again.</p>}
            <Button type="submit" disabled={!reaction.text.trim() || swipe.isPending}>Send like with reply</Button>
          </form>}
        </DialogContent>
      </Dialog>
      <Dialog open={Boolean(prompt)} onOpenChange={(open) => { if (!open && !save.isPending && !optIn.isPending) setPrompt(null); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{prompt?.stage === 'share' ? 'Share your attendance?' : 'Meet people during this trip?'}</DialogTitle>
            <DialogDescription>
              {prompt?.stage === 'share'
                ? 'Add this event to My trip. If you share attendance, people who also share attendance at this event can see it on eligible profile cards.'
                : 'See discoverable locals and travelers whose dates overlap yours. You can turn this off later.'}
            </DialogDescription>
          </DialogHeader>
          {prompt?.stage === 'share' && <div className="flex flex-wrap gap-2">
            <Button variant="outline" disabled={save.isPending} onClick={() => save.mutate({ event: prompt.event, status: 'going', share: false })}>Add privately</Button>
            <Button disabled={save.isPending} onClick={() => save.mutate({ event: prompt.event, status: 'going', share: true })}>Add and share</Button>
          </div>}
          {prompt?.stage === 'meet' && <div className="flex flex-wrap gap-2">
            <Button variant="outline" disabled={optIn.isPending} onClick={() => setPrompt(null)}>Not now</Button>
            <Button disabled={optIn.isPending} onClick={() => {
              setContextEvent(prompt.event.id);
              optIn.mutate({ first: end ? start : prompt.event.event_date, last: end || prompt.event.event_date, enabled: true });
            }}>Show people</Button>
          </div>}
          {(save.isError || optIn.isError) && <p role="alert">Could not save your choice. Try again.</p>}
        </DialogContent>
      </Dialog>
    </SitePage>
  );
}
