export const modes = { walking: 'Walk', transit: 'Transit', driving: 'Drive', bicycling: 'Bike' } as const;
export type Mode = keyof typeof modes;
export type Stop = { place: string; mode: Mode };
export type CityRoute = { city: string; origin: string; stops: Stop[] };
const prefix = 'ogt:local-route:v1:';
export const routeKey = (city: string) => prefix + city.trim().toLowerCase();

export function cityHref(city: string, place = '') {
  return '/?city=' + encodeURIComponent(city) + (place ? '&stop=' + encodeURIComponent(place) : '');
}

export function mapDirections(city: string, origin: string, stop: Stop) {
  const qualify = (place: string) => place.toLowerCase().includes(city.toLowerCase()) ? place : place + ', ' + city;
  const base = 'https://www.google.com/maps/dir/?api=1&travelmode=' + stop.mode;
  return base + '&destination=' + encodeURIComponent(qualify(stop.place.trim())) +
    (origin.trim() ? '&origin=' + encodeURIComponent(qualify(origin.trim())) : '');
}

function decode(raw: string | null): CityRoute | null {
  try {
    const r = JSON.parse(raw ?? 'null');
    if (!r || typeof r.city !== 'string' || !r.city.trim() || typeof r.origin !== 'string' ||
        !Array.isArray(r.stops) || !r.stops.length || !r.stops.every((s: Stop) =>
          s && typeof s.place === 'string' && s.place.trim() && Object.prototype.hasOwnProperty.call(modes, s.mode))) return null;
    return r;
  } catch { return null; }
}

export function listCityRoutes(): CityRoute[] {
  try {
    return Object.keys(localStorage).filter((key) => key.startsWith(prefix))
      .flatMap((key) => decode(localStorage.getItem(key)) ?? [])
      .sort((a, b) => a.city.localeCompare(b.city));
  } catch { return []; }
}

export function initialRoute(city: string, incoming: string): CityRoute {
  let saved: CityRoute | null = null;
  try { saved = decode(localStorage.getItem(routeKey(city))); } catch { /* Directions also work without storage. */ }
  const stops = [...(saved?.stops ?? [])];
  if (incoming && !stops.some((s) => s.place.toLowerCase() === incoming.toLowerCase())) {
    stops.push({ place: incoming, mode: 'walking' });
  }
  if (!stops.length) stops.push({ place: '', mode: 'walking' });
  return { city, origin: saved?.origin ?? '', stops };
}
