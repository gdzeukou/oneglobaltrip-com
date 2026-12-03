/**
 * The one header, footer and page frame for One Global Trip.
 *
 * The menu follows what people come to do: swipe, meet people, keep their
 * trips, and book one. Flights, stays and visas sit one level down.
 */

import React, { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Compass, Users, CalendarDays, Briefcase, Menu, X } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import '@/styles/site.css';
import '@/styles/site-fx.css';
import '@/styles/app-shell.css';
import { useReveal } from '@/components/site/fx';
import { rememberAfterAuth } from '@/utils/afterAuth';

const PEOPLE = '/discover#meet-travelers';

export const NAV = [
  { to: '/', label: 'Explore', icon: Compass },
  { to: '/discover#discover-events', label: 'Events', icon: CalendarDays },
  { to: '/discover#meet-travelers', label: 'People', icon: Users },
  { to: '/trips', label: 'My plans', icon: Briefcase },
];

/** Booking and visas, shown in the phone menu and the footer. */
const MORE = [
  { to: '/flights', label: 'Flights' },
  { to: '/stays', label: 'Stays' },
  { to: '/activities', label: 'Activities' },
  { to: '/visas', label: 'Visas' },
];

/** Rough, uneven ink for the stamps. Referenced from CSS as url(#ogt-ink). */
function InkFilter() {
  return (
    <svg width="0" height="0" style={{ position: 'absolute' }} aria-hidden="true" focusable="false">
      <filter id="ogt-ink" x="-10%" y="-10%" width="120%" height="120%">
        <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="7" result="grain" />
        <feColorMatrix in="grain" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -1.3 1.45" result="holes" />
        <feComposite in="SourceGraphic" in2="holes" operator="in" result="worn" />
        <feTurbulence type="fractalNoise" baseFrequency="0.04" numOctaves="2" seed="3" result="warp" />
        <feDisplacementMap in="worn" in2="warp" scale="2.5" />
      </filter>
    </svg>
  );
}

export function SiteHeader() {
  const { user } = useAuth();
  const { pathname, hash, search } = useLocation();
  const city = new URLSearchParams(search).get('city');
  const destination = (to: string) => city && to.startsWith('/discover#') ? '/discover?city=' + encodeURIComponent(city) + '#' + to.split('#')[1] : to;
  const active = (to: string) => to === '/' ? pathname === '/' || pathname === '/swipe' : to === '/trips' ? pathname === '/trips' : pathname === '/discover' && (hash === '#meet-travelers' ? to.endsWith(hash) : to.endsWith('#discover-events'));
  const [open, setOpen] = useState(false);

  useEffect(() => setOpen(false), [pathname, search, hash]);

  return (
    <header className="ogt-header">
      <div className="ogt-wrap">
        <div className="ogt-header-row">
          <Link to="/" className="ogt-logo" aria-label="One Global Trip, home">
            <span className="ogt-logo-mark" aria-hidden="true">OGT</span>
            One Global Trip
          </Link>
          <nav className="ogt-nav ogt-app-nav" aria-label="Main">
            {NAV.map((n) => (
              <Link key={n.to} to={destination(n.to)} aria-current={active(n.to) ? 'page' : undefined}><n.icon size={18} aria-hidden="true" /><span>{n.label}</span></Link>
            ))}
          </nav>
          <div className="ogt-header-actions">
            <Link to={user ? '/dashboard' : '/auth'} className="ogt-signin">{user ? 'My account' : 'Sign in'}</Link>
            {user
              ? <Link to={PEOPLE} className="ogt-btn">My matches</Link>
              : <Link to="/auth?tab=signup" className="ogt-btn" state={{ from: { pathname: PEOPLE } }} onClick={() => rememberAfterAuth(PEOPLE)}>Create profile</Link>}
            <button
              type="button"
              className="ogt-menu-btn"
              aria-expanded={open}
              aria-controls="ogt-drawer"
              aria-label={open ? 'Close menu' : 'Open menu'}
              onClick={() => setOpen(!open)}
            >
              {open ? <X size={20} /> : <Menu size={20} />}
            </button>
          </div>
        </div>
        {open && (
          <nav id="ogt-drawer" className="ogt-drawer" aria-label="Main, mobile">
            {[...MORE, { to: '/trip', label: 'Flights & stays' }, { to: '/swipe', label: 'Swipe ideas' }].map((n) => (
              <Link key={n.to} to={n.to}>{n.label}</Link>
            ))}
            {user
              ? <Link to={PEOPLE}>My matches</Link>
              : <Link to="/auth?tab=signup" state={{ from: { pathname: PEOPLE } }} onClick={() => rememberAfterAuth(PEOPLE)}>Create profile</Link>}
            <Link to={user ? '/dashboard' : '/auth'}>{user ? 'My account' : 'Sign in'}</Link>
          </nav>
        )}
      </div>
    </header>
  );
}

export function SiteFooter() {
  return (
    <footer className="ogt-footer">
      <div className="ogt-wrap">
        <div className="ogt-footer-grid">
          <div className="ogt-footer-brand">
            <p style={{ color: '#fff', fontWeight: 800, fontSize: '1.15rem', margin: 0 }}>One Global Trip</p>
            <p style={{ margin: '0.5rem 0 0', maxWidth: '22rem' }}>
              Swipe cities, plans and people. Match with someone who wants to go where you do, and we book
              the trip. Based in Houston, Texas.
            </p>
          </div>
          <div>
            <h3>Meet</h3>
            <ul>
              <li><Link to="/swipe">Swipe</Link></li>
              <li><Link to="/discover">Meet people</Link></li>
              <li><Link to="/discover#discover-events">Events</Link></li>
              <li><Link to="/trips">My trips</Link></li>
            </ul>
          </div>
          <div>
            <h3>Travel</h3>
            <ul>
              <li><Link to="/flights">Flights</Link></li>
              <li><Link to="/stays">Stays</Link></li>
              <li><Link to="/cars">Cars</Link></li>
              <li><Link to="/cruises">Cruises</Link></li>
              <li><Link to="/activities">Activities</Link></li>
              <li><Link to="/packages">Packages</Link></li>
            </ul>
          </div>
          <div>
            <h3>Visas</h3>
            <ul>
              <li><Link to="/visas/schengen">Schengen</Link></li>
              <li><Link to="/visas/uk">United Kingdom</Link></li>
              <li><Link to="/visas/canada">Canada</Link></li>
              <li><Link to="/visas">All visas</Link></li>
              <li><Link to="/scoutpass">Appointment hunt</Link></li>
              <li><Link to="/pricing">Pricing</Link></li>
            </ul>
          </div>
          <div>
            <h3>Plan</h3>
            <ul>
              <li><Link to="/">Get around town</Link></li>
              <li><Link to="/plan">Plan a trip</Link></li>
              <li><Link to="/globe">The globe</Link></li>
              <li><Link to="/startmytrip">Start a trip</Link></li>
            </ul>
          </div>
          <div>
            <h3>Company</h3>
            <ul>
              <li><Link to="/about">About</Link></li>
              <li><Link to="/contact">Contact</Link></li>
              <li><Link to="/privacy-policy">Privacy</Link></li>
              <li><Link to="/terms-conditions">Terms</Link></li>
            </ul>
          </div>
        </div>
        <p className="ogt-footer-legal">
          One Global Trip is a private travel and visa assistance company, not a government agency. Consulates alone decide whether a visa is
          granted. Entry rules change, so confirm them with the official consulate before you travel.
        </p>
      </div>
    </footer>
  );
}

export function SitePage({ children, title, tone }: { children: React.ReactNode; title?: string; /** "night": the page opens on a night band, so the header goes dark with it. */ tone?: 'night' }) {
  const { pathname, hash } = useLocation();
  useReveal(pathname);

  useEffect(() => {
    if (title) document.title = `${title} | One Global Trip`;
  }, [title]);

  // A new page starts at the top; a link to a section lands on that section.
  useEffect(() => {
    const target = hash ? document.getElementById(hash.slice(1)) : null;
    if (target) target.scrollIntoView();
    else window.scrollTo(0, 0);
  }, [pathname, hash]);

  return (
    <div className="ogt" data-tone={tone}>
      <InkFilter />
      <SiteHeader />
      <main>{children}</main>
      <SiteFooter />
    </div>
  );
}
