/**
 * A stack of cards you answer one at a time: right to keep, left to pass.
 *
 * Drag the top card, tap a button, or use the arrow keys. The deck owns the
 * gesture and the exit; the page owns the list and what a verdict means.
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Heart, RotateCcw, X } from 'lucide-react';
import '@/styles/swipe.css';
import { useCardPhoto, type SwipeCard } from '@/lib/swipeCards';

const THRESHOLD = 90;
const EXIT_MS = 240;

type Props<T extends { id: string }> = {
  items: T[];
  render: (item: T) => React.ReactNode;
  onSwipe: (item: T, liked: boolean) => void;
  onUndo?: () => void;
  /** Shown when the stack is empty. */
  empty: React.ReactNode;
  label: string;
  likeLabel?: string;
  disabled?: boolean;
  /** An extra control between pass and like. */
  extra?: (item: T) => React.ReactNode;
};

export default function SwipeDeck<T extends { id: string }>({
  items, render, onSwipe, onUndo, empty, label, likeLabel = 'Like', disabled, extra,
}: Props<T>) {
  const top = items[0];
  const [dx, setDx] = useState(0);
  const [exit, setExit] = useState<-1 | 0 | 1>(0);
  const [dragging, setDragging] = useState(false);
  const start = useRef<{ x: number; id: number } | null>(null);
  const timer = useRef<number>();

  useEffect(() => () => window.clearTimeout(timer.current), []);
  // A new top card starts square, wherever the last one ended.
  useEffect(() => {
    setDx(0);
    setExit(0);
  }, [top?.id]);

  const decide = useCallback((liked: boolean) => {
    if (!top || exit || disabled) return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduced) {
      onSwipe(top, liked);
      return;
    }
    setExit(liked ? 1 : -1);
    timer.current = window.setTimeout(() => onSwipe(top, liked), EXIT_MS);
  }, [top, exit, disabled, onSwipe]);

  const down = (event: React.PointerEvent<HTMLDivElement>) => {
    if (exit || disabled || event.button > 0) return;
    if ((event.target as HTMLElement).closest('a, button, input, textarea, select')) return;
    start.current = { x: event.clientX, id: event.pointerId };
    event.currentTarget.setPointerCapture(event.pointerId);
    setDragging(true);
  };
  const move = (event: React.PointerEvent<HTMLDivElement>) => {
    if (start.current?.id === event.pointerId) setDx(event.clientX - start.current.x);
  };
  const up = (event: React.PointerEvent<HTMLDivElement>) => {
    if (start.current?.id !== event.pointerId) return;
    const distance = event.clientX - start.current.x;
    start.current = null;
    setDragging(false);
    if (Math.abs(distance) >= THRESHOLD) decide(distance > 0);
    else setDx(0);
  };
  const cancel = () => {
    start.current = null;
    setDragging(false);
    setDx(0);
  };

  const shift = exit ? exit * 520 : dx;
  const pull = Math.max(-1, Math.min(1, shift / THRESHOLD));

  return (
    <div
      className="ogt-sdeck"
      role="group"
      aria-label={label}
      tabIndex={0}
      onKeyDown={(event) => {
        if (event.target !== event.currentTarget) return;
        if (event.key === 'ArrowRight') decide(true);
        if (event.key === 'ArrowLeft') decide(false);
      }}
    >
      <div className="ogt-sdeck-stack">
        {!top && <div className="ogt-sdeck-empty">{empty}</div>}
        {items.slice(0, 3).reverse().map((item) => {
          const depth = items.indexOf(item);
          const isTop = depth === 0;
          return (
            <div
              key={item.id}
              className="ogt-sdeck-slot"
              data-top={isTop ? '' : undefined}
              data-dragging={isTop && dragging ? '' : undefined}
              aria-hidden={!isTop || undefined}
              style={isTop
                ? { transform: `translateX(${shift}px) rotate(${shift / 22}deg)`, opacity: exit ? 0 : 1 }
                : { transform: `translateY(${depth * 12}px) scale(${1 - depth * 0.045})` }}
              onPointerDown={isTop ? down : undefined}
              onPointerMove={isTop ? move : undefined}
              onPointerUp={isTop ? up : undefined}
              onPointerCancel={isTop ? cancel : undefined}
            >
              {render(item)}
              {isTop && (
                <>
                  <span className="ogt-sdeck-verdict" data-side="go" style={{ opacity: Math.max(0, pull) }} aria-hidden="true">Go</span>
                  <span className="ogt-sdeck-verdict" data-side="pass" style={{ opacity: Math.max(0, -pull) }} aria-hidden="true">Pass</span>
                </>
              )}
            </div>
          );
        })}
      </div>

      <div className="ogt-sdeck-actions">
        <button type="button" className="ogt-sdeck-btn" data-kind="pass" disabled={!top || disabled} onClick={() => decide(false)} aria-label="Pass">
          <X size={26} aria-hidden="true" />
        </button>
        {top && extra ? extra(top) : (
          <button type="button" className="ogt-sdeck-btn" data-kind="undo" disabled={!onUndo || disabled} onClick={onUndo} aria-label="Undo the last swipe">
            <RotateCcw size={18} aria-hidden="true" />
          </button>
        )}
        <button type="button" className="ogt-sdeck-btn" data-kind="like" disabled={!top || disabled} onClick={() => decide(true)} aria-label={likeLabel}>
          <Heart size={26} aria-hidden="true" />
        </button>
      </div>
      <p className="ogt-sdeck-hint" aria-hidden="true">Drag, tap, or use ← →</p>
    </div>
  );
}

/** A city, a thing to do or a trip: one picture, one line, where and when. */
export function PlaceCard({ card }: { card: SwipeCard }) {
  const photo = useCardPhoto(card);
  return (
    <article className="ogt-swipe-card" style={{ '--card': card.color } as React.CSSProperties}>
      {photo && <img src={photo} alt="" draggable={false} loading="eager" />}
      <div className="ogt-swipe-card-body">
        <p className="ogt-swipe-card-tag">{card.tag}</p>
        <h3>{card.title}</h3>
        <p className="ogt-swipe-card-line">{card.line}</p>
        <ul className="ogt-swipe-card-meta">
          {card.meta.map((m) => <li key={m}>{m}</li>)}
        </ul>
      </div>
    </article>
  );
}
