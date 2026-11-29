import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { supabase } from '@/integrations/supabase/client';

type EventOption = {
  id: string;
  title: string;
  venue: string;
  event_date: string;
  local_time: string | null;
};

type Invitation = {
  id: string;
  sender_id: string;
  state: 'pending' | 'accepted' | 'declined';
  event: EventOption;
};

function when(event: EventOption) {
  const date = new Date(event.event_date + 'T12:00:00').toLocaleDateString(undefined, {
    weekday: 'short', month: 'short', day: 'numeric',
  });
  return [date, event.local_time?.slice(0, 5), event.venue].filter(Boolean).join(' · ');
}

export function TravelEventInvites({ city, userId, peerId, peerName, events }: {
  city: string;
  userId: string;
  peerId: string;
  peerName: string;
  events: EventOption[];
}) {
  const client = useQueryClient();
  const [selected, setSelected] = useState('');
  const queryKey = ['travel-event-invites', city, userId, peerId];
  const invites = useQuery({
    queryKey,
    refetchInterval: 8000,
    queryFn: async () => {
      const { data, error } = await supabase.from('travel_event_invites')
        .select('id,sender_id,state,event:travel_events!inner(id,title,venue,event_date,local_time)')
        .eq('city', city)
        .or(`and(sender_id.eq.${userId},recipient_id.eq.${peerId}),and(sender_id.eq.${peerId},recipient_id.eq.${userId})`)
        .order('created_at', { ascending: false });
      if (error) throw error;
      return data as unknown as Invitation[];
    },
  });
  const send = useMutation({
    mutationFn: async (eventId: string) => {
      const { error } = await supabase.from('travel_event_invites').insert({
        city, recipient_id: peerId, event_id: eventId,
      });
      if (error) throw error;
    },
    onSuccess: async () => {
      setSelected('');
      await client.invalidateQueries({ queryKey });
    },
    onError: () => void client.invalidateQueries({ queryKey }),
  });
  const reply = useMutation({
    mutationFn: async ({ id, accept }: { id: string; accept: boolean }) => {
      const { error } = await supabase.rpc('travel_reply_to_event', { p_invite: id, p_accept: accept });
      if (error) throw error;
    },
    onSuccess: () => Promise.all([
      client.invalidateQueries({ queryKey }),
      client.invalidateQueries({ queryKey: ['travel-event-plans', userId] }),
    ]),
    onError: () => void client.invalidateQueries({ queryKey }),
  });

  const today = new Date().toLocaleDateString('sv-SE');
  const available = events.filter((event) => event.event_date >= today
    && !invites.data?.some((invite) => invite.event.id === event.id));
  return (
    <section className="space-y-3 rounded-xl border p-4">
      <h4 className="font-semibold">Meet up in person</h4>
      {invites.isLoading && <p role="status">Loading invitations…</p>}
      {invites.isError && <p role="alert">Invitations could not load. <button type="button" className="ogt-link" onClick={() => void invites.refetch()}>Try again</button></p>}
      {invites.isSuccess && (available.length ? <form className="flex flex-wrap items-end gap-2" onSubmit={(event) => {
        event.preventDefault();
        if (!send.isPending && available.some((option) => option.id === selected)) send.mutate(selected);
      }}>
        <label className="min-w-0 flex-1 space-y-1">Event
          <select className="block w-full rounded-md border bg-background p-2" value={available.some((event) => event.id === selected) ? selected : ''}
            onChange={(event) => setSelected(event.target.value)} required>
            <option value="">Choose from current search</option>
            {available.map((event) => <option key={event.id} value={event.id}>{event.title} · {when(event)}</option>)}
          </select>
        </label>
        <Button type="submit" disabled={send.isPending || !available.some((event) => event.id === selected)}>Send invitation</Button>
      </form> : <p className="ogt-muted">There are no other events to suggest in your current search.</p>)}
      {send.isError && <p role="alert">Could not send the invitation. Try again.</p>}
      {reply.isError && <p role="alert">Could not save your answer. Try again.</p>}
      {invites.isSuccess && Boolean(invites.data.length) && <ul className="space-y-3">
        {invites.data.map((invite) => {
          const received = invite.sender_id !== userId;
          return <li className="space-y-2 border-t pt-3" key={invite.id}>
            <p><strong>{invite.event.title}</strong> · {when(invite.event)}</p>
            <p className="ogt-muted">{received ? 'Invited by ' + peerName : 'Invitation sent'} · {invite.state}</p>
            {received && invite.state === 'pending' && <div className="flex flex-wrap gap-2">
              <Button disabled={reply.isPending || invite.event.event_date < today} onClick={() => reply.mutate({ id: invite.id, accept: true })}>Accept and add to my trip</Button>
              <Button variant="outline" disabled={reply.isPending} onClick={() => reply.mutate({ id: invite.id, accept: false })}>Decline</Button>
            </div>}
          </li>;
        })}
      </ul>}
    </section>
  );
}
