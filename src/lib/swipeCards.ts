/**
 * What the homepage deck shows, and what the visitor did with it.
 *
 * Three decks need no account: cities, things to do and ready-made trips.
 * Likes and passes stay in this browser until the person signs in somewhere
 * else on the site. The people deck is separate and reads real profiles.
 */

import { useEffect, useState } from 'react';
import { globeDestinations } from '@/data/globeDestinations';
import { packages } from '@/data/packages';

export type DeckKind = 'city' | 'activity' | 'trip';

export type SwipeCard = {
  id: string;
  kind: DeckKind;
  tag: string;
  title: string;
  line: string;
  meta: string[];
  /** A fixed picture, when we hold one. */
  photo?: string;
  /** Otherwise the Wikipedia page whose lead picture fits. */
  wiki?: string;
  color: string;
  /** City to meet people in, when the card has one. */
  city?: string;
  /** Where the card leads once it is liked. */
  to: string;
};

const CITY_ORDER = [
  'Tokyo', 'Cape Town', 'Paris', 'Rio de Janeiro', 'Bali', 'New York', 'Istanbul', 'Bangkok',
  'Barcelona', 'Dubai', 'Mexico City', 'Rome', 'Seoul', 'Sydney', 'London', 'Buenos Aires',
  'Nairobi', 'Amsterdam', 'Singapore', 'Cairo',
];
const WIKI_TITLE: Record<string, string> = { 'New York': 'New York City' };

export const CITY_CARDS: SwipeCard[] = CITY_ORDER.flatMap((name) => {
  const d = globeDestinations.find((g) => g.name === name);
  if (!d) return [];
  return [{
    id: `city-${d.id}`,
    kind: 'city' as const,
    tag: d.region.split('/')[0].trim(),
    title: d.name,
    line: d.description,
    meta: [d.country],
    wiki: WIKI_TITLE[d.name] ?? d.name,
    color: d.color,
    city: d.name,
    to: `/discover?city=${encodeURIComponent(d.name)}`,
  }];
});

/** Ideas, not listings: the kind of evening or morning people match over. */
const ACTIVITIES: [id: string, title: string, city: string, line: string, when: string, wiki: string, color: string][] = [
  ['street-food', 'Street food crawl', 'Bangkok', 'Ten stalls, no menu, someone who knows which ones.', 'Evening', 'Yaowarat Road', '#f97316'],
  ['table-mountain', 'Sunrise on Table Mountain', 'Cape Town', 'Up before the cable car, coffee at the top.', 'Early', 'Table Mountain', '#10b981'],
  ['shibuya', 'A night out in Shibuya', 'Tokyo', 'Standing bars, a karaoke room, the last train home.', 'Night', 'Shibuya Crossing', '#ec4899'],
  ['samba', 'Samba night in Lapa', 'Rio de Janeiro', 'Live band, street caipirinhas, nobody sits down.', 'Night', 'Lapa, Rio de Janeiro', '#eab308'],
  ['louvre', 'The Louvre after dark', 'Paris', 'Late opening, fewer people, a glass of wine after.', 'Evening', 'Louvre', '#f59e0b'],
  ['bosphorus', 'Ferry across the Bosphorus', 'Istanbul', 'Two continents for the price of a tea.', 'Golden hour', 'Bosporus', '#14b8a6'],
  ['gaudi', 'A Gaudí walk', 'Barcelona', 'Sagrada Família to Park Güell, with stops for vermouth.', 'Afternoon', 'Sagrada Família', '#f97316'],
  ['rice', 'Rice terrace walk', 'Bali', 'Green in every direction, done by breakfast.', 'Morning', 'Tegallalang', '#22c55e'],
  ['jazz', 'Jazz in the Village', 'New York', 'A basement, a quartet, two sets.', 'Late', 'Village Vanguard', '#6366f1'],
  ['bondi', 'Ocean swim and coffee', 'Sydney', 'Bondi to Bronte on foot, flat white at the end.', 'Morning', 'Bondi Beach', '#0ea5e9'],
  ['dunes', 'Dunes at dusk', 'Dubai', 'An hour out of the city, then the sky does the rest.', 'Sunset', 'Rub\' al Khali', '#fbbf24'],
  ['colosseum', 'Rome on foot, at night', 'Rome', 'The Colosseum lit up, gelato, no queue.', 'Night', 'Colosseum', '#ef4444'],
];

export const ACTIVITY_CARDS: SwipeCard[] = ACTIVITIES.map(([id, title, city, line, when, wiki, color]) => ({
  id: `act-${id}`,
  kind: 'activity',
  tag: 'Thing to do',
  title,
  line,
  meta: [city, when],
  wiki,
  color,
  city,
  to: `/discover?city=${encodeURIComponent(city)}`,
}));

const TRIP_COLORS = ['#6366f1', '#f59e0b', '#ec4899', '#10b981', '#ef4444', '#0ea5e9'];

export const TRIP_CARDS: SwipeCard[] = packages.map((p, i) => ({
  id: `trip-${p.id}`,
  kind: 'trip',
  tag: 'Trip idea',
  title: p.title,
  line: p.description,
  meta: [p.duration, `from $${p.price.toLocaleString('en-US')}`],
  photo: p.image,
  color: TRIP_COLORS[i % TRIP_COLORS.length],
  to: `/packages/${p.id}`,
}));

export const ALL_CARDS = [...CITY_CARDS, ...ACTIVITY_CARDS, ...TRIP_CARDS];

/* ---------- what the visitor did ---------- */

/** Card id to verdict, in the order the cards were swiped. */
export type Swipes = Record<string, boolean>;
const KEY = 'ogt:swipes';

export function loadSwipes(): Swipes {
  try {
    const parsed: unknown = JSON.parse(window.localStorage.getItem(KEY) ?? '{}');
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    return Object.fromEntries(Object.entries(parsed).filter(([, v]) => typeof v === 'boolean')) as Swipes;
  } catch {
    return {};
  }
}

export function saveSwipes(swipes: Swipes) {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(swipes));
  } catch {
    /* storage blocked: the deck still works for this visit */
  }
}

/* ---------- pictures ---------- */

const PHOTO_KEY = 'ogt:card-photos';
type PhotoMap = Record<string, string | null>;
let photos: Promise<PhotoMap> | null = null;

type WikiAnswer = {
  query?: {
    normalized?: { from: string; to: string }[];
    redirects?: { from: string; to: string }[];
    pages?: Record<string, { title: string; thumbnail?: { source: string } }>;
  };
};

/** One request for every card picture, kept for the visit. Best effort. */
function loadPhotos(): Promise<PhotoMap> {
  if (photos) return photos;
  photos = (async () => {
    try {
      const cached = window.sessionStorage.getItem(PHOTO_KEY);
      if (cached) return JSON.parse(cached) as PhotoMap;
    } catch {
      /* fall through to the network */
    }
    const titles = [...new Set(ALL_CARDS.flatMap((c) => (c.wiki ? [c.wiki] : [])))];
    const url = 'https://en.wikipedia.org/w/api.php?action=query&format=json&origin=*&redirects=1'
      + '&prop=pageimages&piprop=thumbnail&pithumbsize=900&pilimit=50&titles='
      + encodeURIComponent(titles.join('|'));
    const abort = new AbortController();
    const timer = window.setTimeout(() => abort.abort(), 9000);
    try {
      const response = await fetch(url, { signal: abort.signal });
      if (!response.ok) return {};
      const { query } = (await response.json()) as WikiAnswer;
      const hop = new Map<string, string>();
      for (const step of [...(query?.normalized ?? []), ...(query?.redirects ?? [])]) hop.set(step.from, step.to);
      const byTitle = new Map(Object.values(query?.pages ?? {}).map((p) => [p.title, p.thumbnail?.source ?? null]));
      const found: PhotoMap = {};
      for (const title of titles) {
        let final = title;
        for (let i = 0; i < 3 && hop.has(final); i += 1) final = hop.get(final)!;
        found[title] = byTitle.get(final) ?? null;
      }
      try {
        window.sessionStorage.setItem(PHOTO_KEY, JSON.stringify(found));
      } catch {
        /* ignore */
      }
      return found;
    } catch {
      photos = null;
      return {};
    } finally {
      window.clearTimeout(timer);
    }
  })();
  return photos;
}

/** The card's picture, or null while it loads or when there is none. */
export function useCardPhoto(card: Pick<SwipeCard, 'photo' | 'wiki'>): string | null {
  const [found, setFound] = useState<string | null>(null);
  useEffect(() => {
    if (card.photo || !card.wiki) return;
    let live = true;
    void loadPhotos().then((map) => {
      if (live) setFound(map[card.wiki!] ?? null);
    });
    return () => {
      live = false;
    };
  }, [card.photo, card.wiki]);
  return card.photo ?? found;
}
