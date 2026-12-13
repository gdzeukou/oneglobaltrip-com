import { useEffect, useState, type FormEvent } from 'react';
import { Link, Navigate, useLocation, useSearchParams } from 'react-router-dom';
import { ArrowDown, ArrowUp, ArrowUpRight, Bike, Bus, Car, Footprints, MapPin, Plus, X } from 'lucide-react';
import { SitePage } from '@/components/site/SiteShell';
import { globeDestinations } from '@/data/globeDestinations';
import { initialRoute, mapDirections, modes, routeKey, type Mode, type Stop } from '@/lib/cityRoutes';
import '@/styles/get-around.css';

const cities = [{ name: 'Houston', lat: 29.7604, lng: -95.3698 }, ...globeDestinations];
const icons = { walking: Footprints, transit: Bus, driving: Car, bicycling: Bike };
const suggestions: Record<string, string[]> = {
  houston: ['Discovery Green', 'Museum of Fine Arts, Houston', 'Hermann Park'],
  paris: ['Gare du Nord', 'Musée d’Orsay', 'Jardin du Luxembourg'],
  london: ['King’s Cross Station', 'Borough Market', 'Tate Modern'],
  tokyo: ['Tokyo Station', 'Ueno Park', 'Shibuya Crossing'],
};

function Planner({ city, incoming }: { city: string; incoming: string }) {
  const [route, setRoute] = useState(() => initialRoute(city, incoming));
  const [message, setMessage] = useState('');
  const [saved, setSaved] = useState(false);
  function change(stops: Stop[], origin = route.origin) {
    setRoute({ city, stops, origin });
    setMessage('');
    setSaved(false);
  }
  function update(index: number, values: Partial<Stop>) {
    change(route.stops.map((s, i) => i === index ? { ...s, ...values } : s));
  }
  function move(index: number, offset: number) {
    const next = [...route.stops];
    [next[index], next[index + offset]] = [next[index + offset], next[index]];
    change(next);
  }
  function addPlace(place = '') {
    const empty = route.stops.findIndex((s) => !s.place.trim());
    if (place && empty >= 0) update(empty, { place });
    else change([...route.stops, { place, mode: 'walking' }]);
  }
  function save(event: FormEvent) {
    event.preventDefault();
    const stops = route.stops.map((s) => ({ ...s, place: s.place.trim() }));
    if (stops.some((s) => !s.place)) { setMessage('Give each stop a place or address.'); return; }
    try {
      localStorage.setItem(routeKey(city), JSON.stringify({ city, origin: route.origin.trim(), stops }));
      setSaved(true);
      setMessage('Saved on this device.');
    } catch { setMessage('Your browser could not save the route. Directions are still available.'); }
  }
  const places = suggestions[city.toLowerCase()] ?? [];
  return <form className="around-planner" onSubmit={save}>
    <div className="around-planner-title"><h2>Your route</h2><span>{route.stops.length} {route.stops.length === 1 ? 'stop' : 'stops'}</span></div>
    <label className="around-field">Starting point
      <input value={route.origin} onChange={(e) => change(route.stops, e.target.value)} maxLength={220} placeholder="Current location or an address" list="around-places" />
    </label>
    <datalist id="around-places">{places.map((place) => <option key={place} value={place} />)}</datalist>
    <ol className="around-stops">{route.stops.map((stop, i) => {
      const from = i ? route.stops[i - 1].place.trim() : route.origin.trim();
      const ready = Boolean(stop.place.trim() && (!i || from));
      const Icon = icons[stop.mode];
      return <li key={i}>
        <div className="around-stop-head"><label htmlFor={'stop-' + i}>Stop {i + 1}</label>
          {route.stops.length > 1 && <div className="around-tools">
            <button type="button" aria-label={'Move stop ' + (i + 1) + ' up'} disabled={!i} onClick={() => move(i, -1)}><ArrowUp size={16}/></button>
            <button type="button" aria-label={'Move stop ' + (i + 1) + ' down'} disabled={i === route.stops.length - 1} onClick={() => move(i, 1)}><ArrowDown size={16}/></button>
            <button type="button" aria-label={'Remove stop ' + (i + 1)} onClick={() => change(route.stops.filter((_, j) => j !== i))}><X size={16}/></button>
          </div>}
        </div>
        <input id={'stop-' + i} list="around-places" required maxLength={220} value={stop.place} placeholder="Venue, hotel or street address" onChange={(e) => update(i, { place: e.target.value })}/>
        <div className="around-leg"><label><Icon size={16} aria-hidden="true"/><select aria-label={'Transport to stop ' + (i + 1)} value={stop.mode} onChange={(e) => update(i, { mode: e.target.value as Mode })}>
          {Object.entries(modes).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select></label>
          {ready && <a href={mapDirections(city, from, stop)} target="_blank" rel="noreferrer">Directions <ArrowUpRight size={15}/><span className="sr-only"> to {stop.place} in Google Maps</span></a>}
        </div>
      </li>;
    })}</ol>
    {places.length > 0 && <div className="around-suggestions" aria-label="Suggested stops">
      {places.filter((place) => !route.stops.some((s) => s.place === place)).map((place) =>
        <button type="button" key={place} onClick={() => addPlace(place)}><Plus size={13}/>{place}</button>)}
    </div>}
    <div className="around-actions"><button type="button" className="around-secondary" onClick={() => addPlace()}><Plus size={16}/> Add stop</button>
      <button type="submit" className="around-primary">Save route</button></div>
    <p role="status" className="around-feedback">{message} {saved && <Link to="/trips#local-routes">View in My trips</Link>}</p>
  </form>;
}

export default function GetAround() {
  const [params, setParams] = useSearchParams();
  const { hash } = useLocation();
  const [plannerOpen, setPlannerOpen] = useState(false);
  const city = params.get('city')?.trim().slice(0, 120) || 'Houston';
  const stop = params.get('stop')?.trim().slice(0, 220) || '';
  const [draft, setDraft] = useState(city);
  useEffect(() => { setDraft(city); setPlannerOpen(false); }, [city]);
  const point = cities.find((c) => c.name.toLowerCase() === city.toLowerCase());
  const q = encodeURIComponent(city);
  const mapsSearch = 'https://www.google.com/maps/search/?api=1&query=';
  if (hash === '#picks' || hash === '#swipe-panel') return <Navigate replace to={'/swipe' + hash} />;
  return <SitePage title={'Get around ' + city}>
    <div className="around"><div className="ogt-wrap">
      <header className="around-heading">
        <h1>Explore <em>{city}.</em></h1>
        <form onSubmit={(e) => { e.preventDefault(); if (draft.trim()) setParams({ city: draft.trim() }); }}>
          <MapPin size={17} aria-hidden="true"/><input aria-label="City to explore" required maxLength={120} list="around-cities" value={draft} onChange={(e) => setDraft(e.target.value)}/>
          <datalist id="around-cities">{cities.map((c) => <option key={c.name + c.lat} value={c.name}/>)}</datalist>
          <button>Change city</button>
        </form>
      </header>
      <section className="mb-6 rounded-3xl bg-[#193f32] px-6 py-8 text-white sm:px-10 sm:py-12">
        <h2 className="max-w-xl text-4xl font-semibold tracking-tight sm:text-5xl">Where should we go?</h2>
        <div className="mt-6 flex flex-wrap items-center gap-4">
          <Link className="inline-flex items-center gap-2 rounded-full bg-white px-5 py-3 font-semibold text-[#193f32]" to={'/discover?city=' + q + '#discover-events'}>Find an event <ArrowUpRight size={18}/></Link>
          <Link className="rounded-full border border-white/60 px-5 py-3 font-semibold" to={'/discover?city=' + q + '#meet-travelers'}>Meet people in {city}</Link>
        </div>
      </section>
      <div className="around-options">
        <button type="button" aria-expanded={plannerOpen || Boolean(stop)} onClick={() => {
          if (stop) setParams({ city });
          else setPlannerOpen(!plannerOpen);
        }}><span>Get directions</span><small>Walk, ride or drive</small><ArrowUpRight/></button>
        <Link to={'/trip?to=' + q}><span>Flights &amp; stays</span><small>Plan a visit</small><ArrowUpRight/></Link>
      </div>
      {(plannerOpen || stop) && (
      <div className="around-grid">
        <Planner key={city + '|' + stop} city={city} incoming={stop}/>
        <section className="around-map" aria-label={'City overview for ' + city}>
          {point ? <iframe key={point.name} title={'Street map of ' + city} src={'https://www.openstreetmap.org/export/embed.html?' + new URLSearchParams({ bbox: [point.lng - .045, point.lat - .027, point.lng + .045, point.lat + .027].join(','), layer: 'mapnik' })} /> :
            <div className="around-map-placeholder"><MapPin size={40}/><h2>{city}</h2></div>}
          <div className="around-map-caption"><a href={mapsSearch + q} target="_blank" rel="noreferrer"><MapPin size={16}/> Open city map</a><a href={mapsSearch + encodeURIComponent('Transit stations in ' + city)} target="_blank" rel="noreferrer">Find transit stations ↗</a></div>
        </section>
      </div>
      )}
      <div className="around-shortcuts"><Link to="/swipe">Swipe trip ideas ↗</Link><Link to="/trips">Open my plans ↗</Link></div>
    </div></div>
  </SitePage>;
}
