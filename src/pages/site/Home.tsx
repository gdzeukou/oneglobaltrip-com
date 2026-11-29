import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Heart, X } from 'lucide-react';
import { SitePage } from '@/components/site/SiteShell';
import SwipeDeck, { PlaceCard } from '@/components/site/SwipeDeck';
import PeopleDeck from '@/components/site/PeopleDeck';
import { HotLink } from '@/components/site/fx';
import { ACTIVITY_CARDS, ALL_CARDS, CITY_CARDS, TRIP_CARDS, loadSwipes, saveSwipes, type DeckKind, type SwipeCard, type Swipes } from '@/lib/swipeCards';

export const FAQ: [string, string][] = [
  ['How does it work?', 'Swipe right on the cities, things to do, trips and people you like, left on the rest. Your likes become your picks. When two people like each other, it is a match and a chat opens.'],
  ['Do I need an account to swipe?', 'Not for cities, things to do or trips. To see and swipe people you need a profile, and you must be 18 or older.'],
  ['Is it only for dating?', 'No. You say what you are here for: dating, making friends, or finding someone to do things with. You only see people who chose the same.'],
  ['Who can see my profile?', 'Only people in a city you opted in to, on dates that overlap yours, who are here for the same thing. You can turn a city off at any time.'],
  ['What happens after a match?', 'You chat, and either of you can propose a trip. When you both want to go, we book it: flights, stays, and whatever you picked.'],
  ['What if the trip needs a visa?', 'We handle that too. We prepare the file or hunt the consulate appointment. If your passport needs nothing, you never hear about it.'],
];

type Tab = DeckKind | 'people';
const TABS: { id: Tab; label: string; cards: SwipeCard[]; noun: string }[] = [
  { id: 'city', label: 'Cities', cards: CITY_CARDS, noun: 'city' },
  { id: 'activity', label: 'Things to do', cards: ACTIVITY_CARDS, noun: 'idea' },
  { id: 'trip', label: 'Trips', cards: TRIP_CARDS, noun: 'trip' },
  { id: 'people', label: 'People', cards: [], noun: 'person' },
];
const GROUPS: [DeckKind, string][] = [['city', 'Cities'], ['activity', 'Things to do'], ['trip', 'Trips']];

export default function Home() {
  const [tab, setTab] = useState<Tab>('city');
  const [swipes, setSwipes] = useState<Swipes>({});
  const [last, setLast] = useState<string[]>([]);
  const [said, setSaid] = useState('');

  useEffect(() => setSwipes(loadSwipes()), []);
  const update = (next: Swipes) => {
    setSwipes(next);
    saveSwipes(next);
  };

  const active = TABS.find((t) => t.id === tab)!;
  const queue = useMemo(() => active.cards.filter((c) => !(c.id in swipes)), [active, swipes]);
  const liked = useMemo(() => {
    const byId = new Map(ALL_CARDS.map((c) => [c.id, c]));
    return Object.keys(swipes).filter((id) => swipes[id]).flatMap((id) => byId.get(id) ?? []);
  }, [swipes]);
  const city = [...liked].reverse().find((c) => c.kind === 'city')?.city ?? [...liked].reverse().find((c) => c.city)?.city;
  const passed = active.cards.some((c) => swipes[c.id] === false);

  const onSwipe = (card: SwipeCard, like: boolean) => {
    update({ ...swipes, [card.id]: like });
    setLast((ids) => [...ids, card.id]);
    setSaid(like ? `${card.title} saved to your picks.` : `Passed on ${card.title}.`);
  };
  const forget = (ids: string[]) => {
    const next = { ...swipes };
    ids.forEach((id) => delete next[id]);
    update(next);
  };
  const undo = () => {
    const id = last[last.length - 1];
    if (!id) return;
    setLast(last.slice(0, -1));
    forget([id]);
    setSaid('Last swipe undone.');
  };

  return (
    <SitePage title="Find your next adventure" tone="night">
      <section className="ogt-night ogt-swipe-hero">
        <div className="ogt-night-sky" aria-hidden="true" />
        <div className="ogt-wrap ogt-swipe-grid">
          <div className="ogt-swipe-copy">
            <p className="ogt-eyebrow">Swipe. Match. Go.</p>
            <h1 className="ogt-h1">Find your next <em>adventure.</em></h1>
            <p className="ogt-lede">
              Swipe right on the cities, plans and people you like. Left on the rest. When it’s mutual, you have a
              match, and somewhere to go together.
            </p>
            <div className="ogt-swipe-next">
              {liked.length > 0 ? (
                <>
                  <p className="ogt-swipe-count"><Heart size={16} aria-hidden="true" /> {liked.length} {liked.length === 1 ? 'pick' : 'picks'} so far</p>
                  {city && <HotLink to={`/discover?city=${encodeURIComponent(city)}#meet-travelers`}>Meet people in {city}</HotLink>}
                  <a href="#picks" className="ogt-btn ogt-btn-glass">See my picks</a>
                </>
              ) : (
                <ol className="ogt-swipe-steps">
                  <li><b>Right</b> to keep it.</li>
                  <li><b>Left</b> to pass.</li>
                  <li><b>Both right</b> is a match.</li>
                </ol>
              )}
            </div>
          </div>

          <div className="ogt-swipe-stage">
            <div className="ogt-swipe-tabs" role="tablist" aria-label="What to swipe">
              {TABS.map((t) => (
                <button key={t.id} type="button" role="tab" id={`tab-${t.id}`} aria-selected={tab === t.id} aria-controls="swipe-panel" onClick={() => setTab(t.id)}>
                  {t.label}
                </button>
              ))}
            </div>
            <div id="swipe-panel" role="tabpanel" aria-labelledby={`tab-${tab}`}>
              {tab === 'people' ? <PeopleDeck likedCity={city} /> : (
                <SwipeDeck
                  key={tab}
                  items={queue}
                  label={active.label}
                  likeLabel={`Like this ${active.noun}`}
                  onSwipe={onSwipe}
                  onUndo={last.length && last[last.length - 1] in swipes ? undo : undefined}
                  render={(card) => <PlaceCard card={card} />}
                  empty={(
                    <div className="ogt-sdeck-gate">
                      <p className="ogt-swipe-card-tag">{active.label}</p>
                      <h3>That’s every {active.noun} for now.</h3>
                      <p>{liked.length ? 'Your picks are saved. Next: the people.' : 'Nothing caught your eye? Have another look.'}</p>
                      <div className="ogt-sdeck-gate-actions">
                        <button type="button" className="ogt-btn ogt-btn-hot" onClick={() => setTab('people')}>See people</button>
                        {passed && (
                          <button type="button" className="ogt-btn ogt-btn-glass" onClick={() => forget(active.cards.filter((c) => swipes[c.id] === false).map((c) => c.id))}>
                            Show the ones I passed
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                />
              )}
            </div>
            <p className="sr-only" role="status">{said}</p>
          </div>
        </div>
      </section>

      {liked.length > 0 && (
        <section className="ogt-section ogt-band-sheet" id="picks">
          <div className="ogt-wrap">
            <p className="ogt-eyebrow">Your picks</p>
            <h2 className="ogt-h2" style={{ maxWidth: '40rem' }}>What you swiped right on.</h2>
            <div className="ogt-picks">
              {GROUPS.map(([kind, label]) => {
                const items = liked.filter((c) => c.kind === kind);
                if (!items.length) return null;
                return (
                  <div key={kind}>
                    <h3 className="ogt-h3">{label}</h3>
                    <ul>
                      {items.map((c) => (
                        <li key={c.id}>
                          <Link to={c.to}>
                            <span className="ogt-pick-name">{c.title}</span>
                            <span className="ogt-pick-meta">{kind === 'trip' ? c.meta.join(' · ') : kind === 'city' ? 'See who’s going' : c.meta[0]}</span>
                          </Link>
                          <button type="button" onClick={() => forget([c.id])} aria-label={`Remove ${c.title}`}><X size={16} aria-hidden="true" /></button>
                        </li>
                      ))}
                    </ul>
                  </div>
                );
              })}
            </div>
            <p style={{ marginTop: '2rem', display: 'flex', flexWrap: 'wrap', gap: '0.75rem' }}>
              {city && <Link to={`/discover?city=${encodeURIComponent(city)}#meet-travelers`} className="ogt-btn ogt-btn-shine">Meet people in {city}</Link>}
              <Link to="/startmytrip" className="ogt-btn ogt-btn-ghost">Turn my picks into a trip</Link>
            </p>
          </div>
        </section>
      )}

      <section className="ogt-section">
        <div className="ogt-wrap">
          <p className="ogt-eyebrow" data-reveal>How it works</p>
          <h2 className="ogt-h2" style={{ maxWidth: '42rem' }} data-reveal>Match on where you want to go. Then go.</h2>
          <ol className="ogt-route" style={{ marginTop: '2.5rem' }} data-reveal data-reveal-group>
            <li><h3 className="ogt-h3">Swipe what you like</h3><p>Cities, things to do, whole trips. No account needed. Your picks say more about you than a bio does.</p></li>
            <li><h3 className="ogt-h3">Say who you want to meet</h3><p>A date, new friends, or someone to do things with. Answer one prompt in your own words.</p></li>
            <li><h3 className="ogt-h3">Swipe people</h3><p>People in your city, or in the one you’re headed to, on the same dates. Two likes make a match.</p></li>
            <li><h3 className="ogt-h3">Go together</h3><p>Chat, propose a trip, and we book it: flights, stays, and the visa if the border asks for one.</p></li>
          </ol>
        </div>
      </section>

      <section className="ogt-section ogt-band-ink">
        <div className="ogt-wrap ogt-split" style={{ alignItems: 'center' }}>
          <div data-reveal>
            <p className="ogt-eyebrow">You stay in control</p>
            <h2 className="ogt-h2">Seen only where, when and by whom you choose.</h2>
            <ul className="ogt-checks" style={{ marginTop: '1.75rem', maxWidth: '34rem' }}>
              <li>Your profile shows only in cities you opt in to, for your dates</li>
              <li>Only people here for the same thing can see you</li>
              <li>A chat opens only after you both like each other</li>
              <li>Adults only, and you can turn a city off at any time</li>
            </ul>
          </div>
          <div data-reveal>
            <p className="ogt-eyebrow">When it clicks</p>
            <h2 className="ogt-h2">We book the trip.</h2>
            <p className="ogt-lede" style={{ marginTop: '1.25rem' }}>
              A match is better with a plan. Flights, a place to stay and things to do, in one trip with one total.
            </p>
            <p style={{ margin: '1.75rem 0 0', display: 'flex', flexWrap: 'wrap', gap: '0.75rem' }}>
              <Link to="/startmytrip" className="ogt-btn ogt-btn-paper">Start a trip</Link>
              <Link to="/visas" className="ogt-btn ogt-btn-glass">Check a visa</Link>
            </p>
          </div>
        </div>
      </section>

      <section className="ogt-section ogt-band-sheet">
        <div className="ogt-wrap">
          <h2 className="ogt-h2" data-reveal>Questions people ask first</h2>
          <div className="ogt-faq" style={{ marginTop: '2rem', maxWidth: '52rem' }} data-reveal>
            {FAQ.map(([q, a]) => (
              <details key={q}><summary>{q}</summary><p>{a}</p></details>
            ))}
          </div>
        </div>
      </section>

      <section className="ogt-night ogt-finale">
        <div className="ogt-night-sky" aria-hidden="true" />
        <div className="ogt-wrap" data-reveal>
          <p className="ogt-eyebrow">One minute to set up</p>
          <h2 className="ogt-h1">Someone wants to go <em>where you do.</em></h2>
          <p className="ogt-lede">Make a profile, pick a city, start swiping.</p>
          <div className="ogt-finale-actions">
            <HotLink to="/discover#meet-travelers" className="ogt-btn-big">Create my profile</HotLink>
            <a href="#swipe-panel" className="ogt-btn ogt-btn-glass ogt-btn-big">Keep swiping</a>
          </div>
        </div>
      </section>
    </SitePage>
  );
}
