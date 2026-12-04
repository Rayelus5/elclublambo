import { useEffect, useState } from 'react';
import { useLocation } from 'react-router';
import { tourActive, useTutorial, useTutorialUpdate } from '../api/tutorial';
import { useMe } from '../auth/useMe';
import { copy } from '../copy/es';
import { anyDialogOpen } from '../ui/dialogs';
import type { TourCtx, TourStep } from './steps';
import { tipFor, type Tip } from './tips';
import { CoachMark } from './TourProvider';

const t = copy.tour.tips;
/** A tip waits this long with its mark drawn and no other window open: a screen that redirects or opens a dialog on
 * arrival does it first. */
const SETTLE_MS = 450;
const NO_CTX: TourCtx = { gift: 0, replay: false, rush: false };

/**
 * PERKINS's tips (tutorial v2, delivery F): out of the tour, the first visit to a screen of `tour/tips.ts` brings its
 * card or two, pointed at what matters there. «Entendido» (or Escape) keeps it as seen on the server, for good.
 */
export function TipHost() {
  const me = useMe().data;
  const v = useTutorial(!!me).data;
  const { pathname } = useLocation();
  const update = useTutorialUpdate();
  const tip = me && v && !tourActive(v) && !pathname.startsWith('/admin') ? tipFor(pathname, v.tips) : undefined;
  if (!tip) return null;
  return <TipCards key={tip.id} tip={tip} onDone={() => update.mutate({ action: 'tip', id: tip.id })} />;
}

function TipCards({ tip, onDone }: { tip: Tip; onDone: () => void }) {
  const [index, setIndex] = useState(0);
  const card = tip.cards[index]!;
  const ready = useReady(card.target);
  const last = index + 1 >= tip.cards.length;
  useEffect(() => {
    if (!ready) return;
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !anyDialogOpen()) onDone();
    };
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  }, [ready, onDone]);
  if (!ready) return null;
  const step: TourStep = { id: `tip-${tip.id}-${index}`, chapter: 'done', route: tip.route, target: card.target, kind: 'info', text: () => card.text };
  return (
    <CoachMark
      key={step.id}
      step={step}
      ctx={NO_CTX}
      tip={{ label: t.label, name: t.name, next: last ? t.gotIt : copy.tour.next }}
      onNext={() => (last ? onDone() : setIndex((i) => i + 1))}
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
