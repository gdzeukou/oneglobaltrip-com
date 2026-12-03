import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { supabase } from '@/integrations/supabase/client';
import { cityHref } from '@/lib/cityRoutes';
import { useAuth } from '@/contexts/AuthContext';

type TripPlan = {
  id: string;
  owner_id: string;
  guest_id: string | null;
  destination: string;
  state: 'pending' | 'accepted' | 'declined';
  start_on: string | null;
  end_on: string | null;
  budget: string;
  ideas: string;
};

type Match = { city: string; peerId: string };
const plansKey = (userId: string) => ['travel-trip-plans', userId];

function EditTrip({ trip, userId }: { trip: TripPlan; userId: string }) {
  const client = useQueryClient();
  const [editing, setEditing] = useState<TripPlan | null>(null);
  const update = useMutation({
    mutationFn: async ({ form, original }: { form: FormData; original: TripPlan }) => {
      const { error } = await supabase.rpc('travel_edit_trip', {
        p_id: trip.id,
        p_start: form.get('start') || null,
        p_end: form.get('end') || null,
        p_budget: String(form.get('budget')).trim(),
        p_ideas: String(form.get('ideas')).trim(),
        p_previous_start: original.start_on,
        p_previous_end: original.end_on,
        p_previous_budget: original.budget,
        p_previous_ideas: original.ideas,
      });
      if (error) throw error;
    },
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: plansKey(userId) });
      setEditing(null);
    },
    onError: () => client.invalidateQueries({ queryKey: plansKey(userId) }),
  });

  if (!editing) {
    return <div className="space-y-2">
      {(trip.start_on || trip.end_on) && <p>{[trip.start_on, trip.end_on].filter(Boolean).join(' → ')}</p>}
      {trip.budget && <p>Budget {trip.budget}</p>}
      {trip.ideas && <p className="whitespace-pre-wrap break-words">{trip.ideas}</p>}
      <Button variant="outline" onClick={() => { update.reset(); setEditing(trip); }}>Edit trip plan</Button>
    </div>;
  }

  return <form className="grid gap-3" onSubmit={(event) => {
    event.preventDefault();
    if (!update.isPending) update.mutate({ form: new FormData(event.currentTarget), original: editing });
  }}>
    <label>Start date<Input type="date" name="start" defaultValue={editing.start_on ?? ''} /></label>
    <label>End date<Input type="date" name="end" defaultValue={editing.end_on ?? ''} /></label>
    <label>Budget<Input name="budget" maxLength={120} defaultValue={editing.budget} placeholder="e.g. EUR 800 per person" /></label>
    <label>Itinerary ideas<Textarea name="ideas" maxLength={4000} defaultValue={editing.ideas} /></label>
    <div className="flex gap-2">
      <Button type="submit" disabled={update.isPending}>Save plan</Button>
      <Button type="button" variant="ghost" disabled={update.isPending} onClick={() => setEditing(null)}>Cancel</Button>
    </div>
    {update.isError && <p role="alert">Could not save. Check your dates or reopen the editor to load the latest plan.</p>}
  </form>;
}

export function TravelTripPlans({ userId, match }: { userId: string; match?: Match }) {
  const client = useQueryClient();
  const [destination, setDestination] = useState('');
  const key = [...plansKey(userId), match?.city, match?.peerId];
  const plans = useQuery({
    queryKey: key,
    refetchInterval: 8000,
    queryFn: async () => {
      let request = supabase.from('travel_trip_plans')
        .select('id,owner_id,guest_id,destination,state,start_on,end_on,budget,ideas')
        .order('created_at', { ascending: false });
      if (match) {
        const { city, peerId } = match;
        request = request.eq('match_city', city)
          .or(`and(owner_id.eq.${userId},guest_id.eq.${peerId}),and(owner_id.eq.${peerId},guest_id.eq.${userId})`);
      }
      const { data, error } = await request;
      if (error) throw error;
      return data as TripPlan[];
    },
  });
  const refresh = () => client.invalidateQueries({ queryKey: plansKey(userId) });
  const create = useMutation({
    mutationFn: async (place: string) => {
      const { error } = await supabase.from('travel_trip_plans').insert({
        destination: place, match_city: match?.city ?? null, guest_id: match?.peerId ?? null,
      });
      if (error) throw error;
    },
    onSuccess: async () => {
      setDestination('');
      await refresh();
    },
  });
  const reply = useMutation({
    mutationFn: async ({ id, accept }: { id: string; accept: boolean }) => {
      const { error } = await supabase.rpc('travel_reply_to_trip', { p_id: id, p_accept: accept });
      if (error) throw error;
    },
    onSettled: refresh,
  });
  const propose = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (destination.trim() && !create.isPending) create.mutate(destination.trim());
  };

  return <section className="space-y-4">
    <h3 className="ogt-h3">{match ? 'Plan a trip together' : 'Solo and shared trips'}</h3>
    <form onSubmit={propose} className="flex flex-wrap items-end gap-2">
      <label className="flex-1">Destination
        <Input value={destination} onChange={(event) => setDestination(event.target.value)}
          placeholder="e.g. Barcelona, Spain" required maxLength={120} disabled={create.isPending} />
      </label>
      <Button type="submit" disabled={!destination.trim() || create.isPending}>
        {match ? 'Propose a trip' : 'Create a solo trip'}
      </Button>
    </form>
    {create.isError && <p role="alert">Could not create the trip. Try again.</p>}
    {reply.isError && <p role="alert">Could not respond to the invitation. Check its latest status.</p>}
    {plans.isLoading && <p role="status">Loading trip plans…</p>}
    {plans.isError && <p role="alert">Could not load trip plans.</p>}
    {plans.data?.map((trip) => <article key={trip.id} className="rounded-lg border p-4 space-y-2">
      <h4 className="font-semibold break-words">{trip.destination}</h4>
      <p>{trip.guest_id ? { pending: 'Invitation pending', accepted: 'Shared trip', declined: 'Invitation declined' }[trip.state] : 'Private solo trip'}</p>
      {trip.state === 'pending' && trip.guest_id === userId && <div className="flex gap-2">
        <Button disabled={reply.isPending} onClick={() => reply.mutate({ id: trip.id, accept: true })}>Accept</Button>
        <Button variant="outline" disabled={reply.isPending} onClick={() => reply.mutate({ id: trip.id, accept: false })}>Decline</Button>
      </div>}
      {(!trip.guest_id || trip.state === 'accepted') &&
        <>
          <EditTrip trip={trip} userId={userId} />
          <Link className="ogt-link" to={cityHref(trip.destination)}>Plan local transport</Link>
        </>}
    </article>)}
  </section>;
}

export function MyTravelTripPlans() {
  const { user } = useAuth();
  return <section className="ogt-section-tight">
    <div className="ogt-wrap">
      {user ? <TravelTripPlans key={user.id} userId={user.id} /> :
        <Link to="/auth" state={{ from: { pathname: '/trips' } }} className="ogt-link">Sign in to plan a trip</Link>}
    </div>
  </section>;
}
