import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { cityHref, listCityRoutes, mapDirections, modes, routeKey } from '@/lib/cityRoutes';

export function SavedCityRoutes() {
  const [routes, setRoutes] = useState(listCityRoutes);
  const [error, setError] = useState('');
  useEffect(() => {
    const sync = () => setRoutes(listCityRoutes());
    window.addEventListener('storage', sync);
    return () => window.removeEventListener('storage', sync);
  }, []);
  function remove(city: string) {
    try {
      localStorage.removeItem(routeKey(city));
      setRoutes(listCityRoutes());
      setError('');
    } catch { setError('This route could not be removed.'); }
  }
  return <section id="local-routes" className="ogt-section-tight">
    <div className="ogt-wrap space-y-4">
      <h2 className="ogt-h2">Local routes</h2>
      {!routes.length && <p>Save a city route to find it here on this device. <Link className="ogt-link" to="/">Plan a route</Link></p>}
      {error && <p role="alert">{error}</p>}
      {routes.map((r) => <article className="ogt-panel space-y-3" key={r.city}>
        <h3 className="ogt-h3">{r.city}</h3><p>From {r.origin || 'your current location'}</p>
        <ol className="list-decimal pl-6 space-y-2">{r.stops.map((s, i) => <li key={i}>
          <a className="ogt-link" href={mapDirections(r.city, i ? r.stops[i - 1].place : r.origin, s)} target="_blank" rel="noreferrer">{modes[s.mode]} to {s.place} ↗</a>
        </li>)}</ol>
        <div className="flex flex-wrap gap-4">
          <Link className="ogt-link" to={cityHref(r.city)}>Edit route</Link>
          <button type="button" className="ogt-link" onClick={() => remove(r.city)}>Remove route</button>
        </div>
      </article>)}
    </div>
  </section>;
}
