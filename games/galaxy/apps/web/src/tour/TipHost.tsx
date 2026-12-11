import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { tourActive, useTutorial, useTutorialUpdate } from '../api/tutorial';
import { useMe } from '../auth/useMe';
import { copy } from '../copy/es';
import { anyDialogOpen } from '../ui/dialogs';
import type { TourCtx, TourStep } from './steps';
import { tipFor, type Tip } from './tips';
import { CoachMark } from './TourProvider';

const t = copy.tour.tips;
const o = copy.tour.offer;
/** A tip waits this long with its mark drawn and no other window open: a screen that redirects or opens a dialog on
 * arrival does it first. */
const SETTLE_MS = 450;
const NO_CTX: TourCtx = { gift: 0, replay: false, rush: false };

/**
 * PERKINS out of the tour (tutorial v2):
 * - the veterans' offer (delivery G): one who finished or skipped the tutorial before the new station chapter is asked
 *   once, on the title screen, whether to see it. «Ver» plays only that chapter (no second gift), «Ahora no» never asks
 *   again; both answers are kept on the server;
 * - the tips (delivery F): the first visit to a screen of `tour/tips.ts` brings its card or two, pointed at what matters
 *   there. «Entendido» (or Escape) keeps it as seen on the server, for good.
 */
export function TipHost() {
  const me = useMe().data;
  const v = useTutorial(!!me).data;
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const update = useTutorialUpdate();
  const out = !!me && !!v && !tourActive(v) && !pathname.startsWith('/admin');
  if (out && v.stationOffer && pathname === '/') {
    return (
      <Offer
        onSee={() => {
          update.mutate({ action: 'replay', chapter: 'station' });
          navigate('/estacion');
        }}
        onLater={() => update.mutate({ action: 'offer', answer: 'later' })}
      />
    );
  }
  const tip = out ? tipFor(pathname, v.tips) : undefined;
  if (!tip) return null;
  return <TipCards key={tip.id} tip={tip} onDone={() => update.mutate({ action: 'tip', id: tip.id })} />;
}

const OFFER: TourStep = { id: 'offer-station', chapter: 'done', route: '/', kind: 'info', text: () => o.text };

/** The veterans' offer, in the middle of the title screen once it is drawn (its «Jugar» there). */
function Offer({ onSee, onLater }: { onSee: () => void; onLater: () => void }) {
  const ready = useReady('play');
  useEscape(ready, onLater);
  if (!ready) return null;
  return <CoachMark step={OFFER} ctx={NO_CTX} tip={{ label: o.label, name: o.name, next: o.see, alt: o.later }} onNext={onSee} onSkip={onLater} onGo={() => {}} />;
}

/** Escape answers «not now» (unless another window is open: its own Escape wins). */
function useEscape(on: boolean, onEscape: () => void): void {
  useEffect(() => {
    if (!on) return;
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !anyDialogOpen()) onEscape();
    };
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  }, [on, onEscape]);
}

function TipCards({ tip, onDone }: { tip: Tip; onDone: () => void }) {
  const [index, setIndex] = useState(0);
  const card = tip.cards[index]!;
  const ready = useReady(card.target);
  const last = index + 1 >= tip.cards.length;
  useEscape(ready, onDone);
  if (!ready) return null;
  const step: TourStep = { id: `tip-${tip.id}-${index}`, chapter: 'done', route: tip.route, target: card.target, kind: 'info', text: () => card.text };
  return (
    <CoachMark
      key={step.id}
      step={step}
      ctx={NO_CTX}
      tip={{ label: t.label, name: t.name, next: last ? t.gotIt : copy.tour.next, more: tip.guide ? { to: tip.guide, label: t.more } : undefined }}
      onNext={() => (last ? onDone() : setIndex((i) => i + 1))}
      onMore={onDone}
      onGo={() => {}}
    />
  );
}

/** Its mark on screen and no other window open, for a moment: then the tip can speak. */
function useReady(target: string): boolean {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (ready) return;
    let since = 0;
    const id = setInterval(() => {
      if (!document.querySelector(`[data-tour="${target}"]`) || anyDialogOpen()) {
        since = 0;
        return;
      }
      since ||= Date.now();
      if (Date.now() - since >= SETTLE_MS) setReady(true);
    }, 150);
    return () => clearInterval(id);
  }, [target, ready]);
  return ready;
}
