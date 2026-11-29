/**
 * The people deck on the homepage.
 *
 * Only real profiles. A visitor without an account sees what the deck is and
 * how to get in; a member who has opted in to a city swipes the people there,
 * and the swipes land in the same place as the ones made on Discover.
 */

import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { MessageCircle } from 'lucide-react';
import SwipeDeck from '@/components/site/SwipeDeck';
import { HotLink } from '@/components/site/fx';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/integrations/supabase/client';
import { intentions, prompts, type Answers } from '@/pages/discover/SocialOnboarding';
import { rememberAfterAuth } from '@/utils/afterAuth';

type Person = {
  user_id: string; display_name: string; avatar_url: string | null; bio: string | null;
  interests: string[] | null; shared_event: string | null; matched: boolean; swiped: boolean;
  prompt_key: keyof typeof prompts; prompt_answer: string; incoming_like: boolean;
};
type Stay = { city: string; start_on: string; end_on: string };

const SETUP = '/discover#meet-travelers';
const cityName = (key: string) => key.replace(/(^|[\s-])\p{L}/gu, (c) => c.toUpperCase());

function Gate({ title, children, actions }: { title: string; children: React.ReactNode; actions: React.ReactNode }) {
  return (
    <div className="ogt-sdeck">
      <div className="ogt-sdeck-stack">
        <div className="ogt-sdeck-empty ogt-sdeck-gate">
          <p className="ogt-swipe-card-tag">People</p>
          <h3>{title}</h3>
          <p>{children}</p>
          <div className="ogt-sdeck-gate-actions">{actions}</div>
        </div>
      </div>
    </div>
  );
}

export default function PeopleDeck({ likedCity }: { likedCity?: string }) {
  const { user, loading } = useAuth();
  const client = useQueryClient();
  const today = new Date().toLocaleDateString('sv-SE');
  const [cityPick, setCityPick] = useState('');
  const [mode, setMode] = useState('');
  const [match, setMatch] = useState<Person | null>(null);
  const [gone, setGone] = useState<string[]>([]);

  const profile = useQuery({
    queryKey: ['home-social-profile', user?.id],
    enabled: Boolean(user),
    queryFn: async () => {
      const [answers, identity, stays] = await Promise.all([
        supabase.from('travel_social_profiles').select('intentions,interests,prompt_key,prompt_answer').eq('user_id', user!.id).maybeSingle(),
        supabase.from('user_profiles_public').select('is_discoverable').eq('user_id', user!.id).maybeSingle(),
        supabase.from('travel_meet_preferences').select('city,start_on,end_on').eq('user_id', user!.id).gte('end_on', today).order('start_on'),
      ]);
      if (answers.error) throw answers.error;
      if (identity.error) throw identity.error;
      if (stays.error) throw stays.error;
      return {
        answers: answers.data as Answers | null,
        discoverable: Boolean(identity.data?.is_discoverable),
        stays: (stays.data ?? []) as Stay[],
      };
    },
  });

  const stays = profile.data?.stays ?? [];
  const answers = profile.data?.answers;
  const city = stays.find((s) => s.city === cityPick)?.city ?? stays[0]?.city ?? '';
  const intention = answers?.intentions.includes(mode) ? mode : answers?.intentions[0] ?? '';
  const ready = Boolean(answers && profile.data?.discoverable && city && intention);

  const people = useQuery({
    queryKey: ['home-people', user?.id, city, intention],
    enabled: Boolean(user && ready),
    queryFn: async () => {
      const { data, error } = await supabase.rpc('travel_social_people', { p_city: city, p_event_id: null, p_intention: intention });
      if (error) throw error;
      return (data ?? []) as Person[];
    },
  });

  const swipe = useMutation({
    mutationFn: async ({ who, liked }: { who: Person; liked: boolean }) => {
      const { error } = await supabase.from('travel_swipes').upsert({
        user_id: user!.id, city, target_id: who.user_id, liked, social_intention: intention,
      });
      if (error) throw error;
    },
    onSuccess: (_, { who, liked }) => {
      setGone((ids) => [...ids, who.user_id]);
      if (liked && who.incoming_like) setMatch(who);
      void client.invalidateQueries({ queryKey: ['travel-people', user?.id] });
    },
  });

  if (loading || (user && profile.isLoading)) {
    return <Gate title="Finding your people…" actions={null}>One moment.</Gate>;
  }

  if (!user) {
    return (
      <Gate
        title="Real people, going where you’re going."
        actions={<>
          <Link to="/auth?tab=signup" className="ogt-btn ogt-btn-hot" state={{ from: { pathname: SETUP } }} onClick={() => rememberAfterAuth(SETUP)}>Create my profile</Link>
          <Link to="/auth" className="ogt-btn ogt-btn-glass" state={{ from: { pathname: SETUP } }} onClick={() => rememberAfterAuth(SETUP)}>Sign in</Link>
        </>}
      >
        Say who you want to meet, answer one prompt, pick a city and dates. Then swipe the people who will be
        there. Two likes make a match, and a match opens a chat.
      </Gate>
    );
  }

  if (profile.isError) {
    return (
      <Gate title="People could not load." actions={<button type="button" className="ogt-btn ogt-btn-glass" onClick={() => void profile.refetch()}>Try again</button>}>
        Your likes on cities and trips are safe. Try the people deck again in a moment.
      </Gate>
    );
  }

  if (!ready) {
    const hasProfile = Boolean(answers && profile.data?.discoverable);
    const target = likedCity ? `/discover?city=${encodeURIComponent(likedCity)}#meet-travelers` : SETUP;
    return (
      <Gate
        title={hasProfile ? 'Pick a city and your dates.' : 'Three questions, then you’re in.'}
        actions={<HotLink to={target}>{hasProfile ? 'Choose where and when' : 'Set up my profile'}</HotLink>}
      >
        {hasProfile
          ? `People see you only in a city you opt in to, for the dates you choose.${likedCity ? ` You liked ${likedCity}. Start there.` : ''}`
          : 'Who you want to meet, what you like doing, and one prompt in your own words. It takes a minute.'}
      </Gate>
    );
  }

  const place = cityName(city);
  const queue = (people.data ?? []).filter((p) => !p.swiped && !p.matched && !gone.includes(p.user_id));

  return (
    <>
      <div className="ogt-sdeck-filters">
        {stays.length > 1 && (
          <label>In
            <select value={city} onChange={(e) => { setCityPick(e.target.value); setMatch(null); }}>
              {stays.map((s) => <option key={s.city} value={s.city}>{cityName(s.city)}</option>)}
            </select>
          </label>
        )}
        {(answers?.intentions.length ?? 0) > 1 && (
          <label>Here to
            <select value={intention} onChange={(e) => { setMode(e.target.value); setMatch(null); }}>
              {answers!.intentions.map((key) => <option key={key} value={key}>{intentions[key as keyof typeof intentions]}</option>)}
            </select>
          </label>
        )}
      </div>
      {match && (
        <p className="ogt-sdeck-match" role="status">
          <strong>It’s a match.</strong> You and {match.display_name} liked each other.{' '}
          <Link to={`/discover?city=${encodeURIComponent(place)}#meet-travelers`}>Open the chat</Link>
        </p>
      )}
      {swipe.isError && <p className="ogt-sdeck-match" role="alert">That swipe did not save. Try again.</p>}
      <SwipeDeck
        items={queue.map((p) => ({ ...p, id: p.user_id }))}
        label={`People in ${place}`}
        likeLabel="Like this person"
        disabled={swipe.isPending}
        onSwipe={(who, liked) => swipe.mutate({ who, liked })}
        extra={() => (
          <Link className="ogt-sdeck-btn" data-kind="undo" to={`/discover?city=${encodeURIComponent(place)}#meet-travelers`} aria-label="Matches and chat">
            <MessageCircle size={18} aria-hidden="true" />
          </Link>
        )}
        empty={people.isLoading ? <p>Loading people in {place}…</p> : people.isError ? (
          <div className="ogt-sdeck-gate">
            <h3>People could not load.</h3>
            <div className="ogt-sdeck-gate-actions"><button type="button" className="ogt-btn ogt-btn-glass" onClick={() => void people.refetch()}>Try again</button></div>
          </div>
        ) : (
          <div className="ogt-sdeck-gate">
            <h3>You’ve seen everyone in {place}.</h3>
            <p>New people show up as they opt in. Add another city or widen your dates.</p>
            <div className="ogt-sdeck-gate-actions"><HotLink to={SETUP}>Add a city</HotLink></div>
          </div>
        )}
        render={(p) => (
          <article className="ogt-swipe-card ogt-person-card">
            {p.avatar_url && <img src={p.avatar_url} alt="" draggable={false} />}
            <div className="ogt-swipe-card-body">
              <p className="ogt-swipe-card-tag">{p.incoming_like ? 'Liked you' : place}</p>
              <h3>{p.display_name}</h3>
              <blockquote>
                <span>{prompts[p.prompt_key]}</span>
                {p.prompt_answer}
              </blockquote>
              {p.shared_event && <p className="ogt-swipe-card-line">You’re both going to {p.shared_event}.</p>}
              <ul className="ogt-swipe-card-meta">
                {(p.interests ?? []).map((i) => <li key={i}>{i}</li>)}
              </ul>
            </div>
          </article>
        )}
      />
    </>
  );
}
