import { TUTORIAL_CHAPTERS, type OnboardingView, type TutorialChapter } from '@galaxy/shared';
import { useQuery } from '@tanstack/react-query';
import { type CSSProperties, type RefObject, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link, useLocation, useNavigate } from 'react-router';
import { api } from '../api/client';
import { tourActive, useTutorial, useTutorialUpdate } from '../api/tutorial';
import { useMe } from '../auth/useMe';
import { copy } from '../copy/es';
import { Dialog } from '../ui/Dialog';
import { anyDialogOpen } from '../ui/dialogs';
import { playPerkins } from '../perkins/perkins-sfx';
import { PerkinsCard } from '../perkins/PerkinsCard';
import { PerkinsCelebration } from '../perkins/Celebration';
import { Icon } from '../ui/Icon';
import { onTour } from './bus';
import { chapterSteps, CHAPTER_ROUTE, type TourStep } from './steps';

// The guided tour (GDD §12.2; polish phase 3, tutorial v2): a veil with a rounded hole around what matters, a ring that
// beats round it, a pointer at it and PERKINS's card (perkins/PerkinsCard) with what to do, one step at a time, under
// the chapter's name (never a counter); a docked card when a panel is open; a pill that brings the player back when
// they wander; a chord and a burst of stars when a chapter is done, and PERKINS's celebration at the end. Skippable at
// any moment (Saltar tutorial, or Escape), and never in the admin panel or over the arena (the arena coaches itself).

const t = copy.tour;
const PAD = 10;
/** About how tall a card is, until it is measured. */
const CARD_H = 200;

function clip(h: { x: number; y: number; w: number; h: number }, vw: number, vh: number) {
  const x = Math.max(4, h.x);
  const y = Math.max(4, h.y);
  return { x, y, w: Math.max(0, Math.min(vw - 4, h.x + h.w) - x), h: Math.max(0, Math.min(vh - 4, h.y + h.h) - y) };
}

/** The element a step points at, measured again a few times a second (entrances animate, panels scroll). */
function useTargetRect(target: string | undefined): DOMRect | null {
  const [rect, setRect] = useState<DOMRect | null>(null);
  useEffect(() => {
    if (!target) return;
    let scrolled = false;
    const measure = () => {
      const el = document.querySelector<HTMLElement>(`[data-tour="${target}"]`);
      if (el && !scrolled) {
        el.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
        scrolled = true;
      }
      const r = el?.getBoundingClientRect() ?? null;
      setRect((prev) => (prev && r && prev.x === r.x && prev.y === r.y && prev.width === r.width && prev.height === r.height ? prev : r));
    };
    const first = setTimeout(measure, 0);
    const id = setInterval(measure, 150);
    return () => {
      clearTimeout(first);
      clearInterval(id);
    };
  }, [target]);
  // Each step mounts its own card (keyed by step), so a rect never outlives its target.
  return target ? rect : null;
}

/** Another dialog (a panel, the reveal, the relic picker) is open: the card docks and leaves it alone. */
function useOtherDialog(): boolean {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const check = () => setOpen(anyDialogOpen());
    check();
    const id = setInterval(check, 200);
    return () => clearInterval(id);
  }, []);
  return open;
}

/** The card's size once drawn (an estimate until then: tests and browsers without ResizeObserver keep it). */
function useCardSize(ref: RefObject<HTMLDivElement | null>): { w: number; h: number } {
  const [size, setSize] = useState({ w: 400, h: CARD_H });
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver !== 'function') return;
    const ro = new ResizeObserver(() => setSize((p) => (p.w === el.offsetWidth && p.h === el.offsetHeight ? p : { w: el.offsetWidth, h: el.offsetHeight })));
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref]);
  return size;
}

type Pointer = { x: number; y: number; dir: 'up' | 'down' | 'left' | 'right' };

/**
 * Where the card goes: below what it points at, above, to its right or to its left, the first side where the whole
 * card fits on screen; in the bottom right corner when none does or when it is docked; centred without a target.
 * The pointer goes between the card and the hole.
 */
export function placeCard(hole: { x: number; y: number; w: number; h: number } | null, card: { w: number; h: number }, vw: number, vh: number, docked: boolean): { style: CSSProperties; pointer: Pointer | null } {
  if (docked) return { style: { right: 24, bottom: 24 }, pointer: null };
  if (!hole) return { style: { left: '50%', top: '50%', transform: 'translate(-50%, -50%)' }, pointer: null };
  const M = 16;
  const GAP = 44;
  const clampX = (v: number) => Math.min(Math.max(M, v), vw - card.w - M);
  const clampY = (v: number) => Math.min(Math.max(M, v), vh - card.h - M);
  const cx = hole.x + hole.w / 2;
  const cy = hole.y + hole.h / 2;
  const sides: { x: number; y: number; pointer: Pointer }[] = [
    { x: clampX(cx - card.w / 2), y: hole.y + hole.h + GAP, pointer: { x: cx - 16, y: hole.y + hole.h + 6, dir: 'up' } },
    { x: clampX(cx - card.w / 2), y: hole.y - card.h - GAP, pointer: { x: cx - 16, y: hole.y - 38, dir: 'down' } },
    { x: hole.x + hole.w + GAP, y: clampY(cy - card.h / 2), pointer: { x: hole.x + hole.w + 8, y: cy - 16, dir: 'left' } },
    { x: hole.x - card.w - GAP, y: clampY(cy - card.h / 2), pointer: { x: hole.x - 40, y: cy - 16, dir: 'right' } },
  ];
  const fit = sides.find((o) => o.x >= M && o.x + card.w <= vw - M && o.y >= M && o.y + card.h <= vh - M);
  if (!fit) return { style: { right: 24, bottom: 24 }, pointer: null };
  return { style: { left: fit.x, top: fit.y }, pointer: fit.pointer };
}

function CoachMark({ step, onNext, onSkip, onGo, gift }: { step: TourStep; onNext: () => void; onSkip: () => void; onGo: () => void; gift: number }) {
  const rect = useTargetRect(step.target);
  const otherDialog = useOtherDialog();
  const docked = !!step.docked || otherDialog;
  const nextRef = useRef<HTMLButtonElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const size = useCardSize(cardRef);
  const modal = step.kind === 'info' && !docked;
  useEffect(() => {
    if (modal) nextRef.current?.focus();
  }, [modal, step.id]);
  const vw = typeof window === 'undefined' ? 1280 : window.innerWidth;
  const vh = typeof window === 'undefined' ? 800 : window.innerHeight;
  // The hole, kept inside the screen (a whole column can be taller than it).
  const hole = rect && !docked ? clip({ x: rect.left - PAD, y: rect.top - PAD, w: rect.width + PAD * 2, h: rect.height + PAD * 2 }, vw, vh) : null;
  const { style, pointer } = placeCard(hole, size, vw, vh, docked);
  const hint = step.kind === 'action' && !step.go ? (step.hint?.() ?? (docked ? t.inPanel : t.doIt)) : undefined;
  const button = step.go ? { label: step.go.label, onClick: onGo } : step.kind === 'info' ? { label: t.next, onClick: onNext } : undefined;
  return createPortal(
    <div className={`tour${docked ? ' docked' : ''}`}>
      {!docked ? (
        hole ? (
          <>
            {/* Four blocks keep the rest of the screen out of reach; the hole drawn over them is only light. */}
            <div className="tour-veil" style={{ left: 0, top: 0, width: '100%', height: Math.max(0, hole.y) }} />
            <div className="tour-veil" style={{ left: 0, top: hole.y + hole.h, width: '100%', bottom: 0 }} />
            <div className="tour-veil" style={{ left: 0, top: hole.y, width: Math.max(0, hole.x), height: hole.h }} />
            <div className="tour-veil" style={{ left: hole.x + hole.w, top: hole.y, right: 0, height: hole.h }} />
            <div className="pk-hole" style={{ left: hole.x, top: hole.y, width: hole.w, height: hole.h }} aria-hidden="true" />
            {step.kind === 'info' ? <div className="tour-block" style={{ left: hole.x, top: hole.y, width: hole.w, height: hole.h }} /> : null}
            <div className="tour-ring" style={{ left: hole.x, top: hole.y, width: hole.w, height: hole.h }} aria-hidden="true" />
            {pointer ? (
              <svg className={`tour-pointer ${pointer.dir}`} style={{ left: pointer.x, top: pointer.y }} viewBox="0 0 32 32" aria-hidden="true">
                <path d="M16 2 L28 18 H20 V30 H12 V18 H4 Z" />
              </svg>
            ) : null}
          </>
        ) : (
          <div className="tour-veil dim" style={{ inset: 0 }} />
        )
      ) : null}
      <PerkinsCard
        ref={cardRef}
        className={`tour-card ${step.kind}`}
        style={style}
        role={modal ? 'dialog' : 'region'}
        aria-modal={modal || undefined}
        aria-label={t.label}
        aria-live={modal ? undefined : 'polite'}
        size={docked ? 'compact' : 'normal'}
        chapter={t.chapters[step.chapter]}
        text={step.text({ gift })}
        hint={hint}
        next={button}
        nextRef={nextRef}
        secondary={{ label: t.skip, onClick: onSkip }}
      />
    </div>,
    document.body,
  );
}

export function TourProvider() {
  const me = useMe().data;
  const tutorial = useTutorial(!!me);
  const update = useTutorialUpdate();
  const v = tutorial.data;
  const active = !!me && tourActive(v);
  const onboarding = useQuery({ queryKey: ['onboarding'], queryFn: () => api<OnboardingView>('/onboarding'), enabled: active, staleTime: 10_000 });
  const { pathname } = useLocation();
  const navigate = useNavigate();
  // Where the player is, by the step's id (not its position: the list shrinks when a condition is met meanwhile).
  const [place, setPlace] = useState<{ chapter: TutorialChapter | null; id: string | null }>({ chapter: null, id: null });
  const [asking, setAsking] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [celebrate, setCelebrate] = useState(false);
  const chapter = v?.chapter ?? 'done';
  const here = place.chapter === chapter ? place.id : null;
  const steps = useMemo(() => chapterSteps(chapter, here, onboarding.data), [chapter, here, onboarding.data]);
  const index = here ? Math.max(0, steps.findIndex((s) => s.id === here)) : 0;
  const step = steps[index];

  const advanceChapter = useCallback(() => {
    const next = TUTORIAL_CHAPTERS[TUTORIAL_CHAPTERS.indexOf(chapter) + 1] ?? 'done';
    update.mutate({ action: 'advance', chapter: next });
    if (next === 'done') {
      setCelebrate(true);
      playPerkins('finish');
    } else {
      setToast(t.chapterDone(t.chapters[chapter] ?? ''));
      playPerkins('chapter');
    }
    setPlace({ chapter: next, id: null });
  }, [chapter, update]);
  const next = useCallback(() => {
    if (index + 1 < steps.length) setPlace({ chapter, id: steps[index + 1]!.id });
    else advanceChapter();
  }, [index, steps, chapter, advanceChapter]);

  // A step waiting for an event moves on when it hears it; one waiting for a screen, when the player gets there.
  useEffect(() => (active && step?.advance?.event ? onTour((name) => (name === step.advance!.event ? next() : undefined)) : undefined), [active, step, next]);
  // (Arriving somewhere is answered on the next tick, after the screen has rendered.)
  useEffect(() => {
    if (!(active && step?.advance?.route && pathname === step.advance.route && step.route !== pathname)) return;
    const id = setTimeout(next, 0);
    return () => clearTimeout(id);
  }, [active, step, pathname, next]);
  // The results' chapter is skipped by a player who went home on their own.
  useEffect(() => {
    if (!(active && chapter === 'results' && pathname === '/estacion')) return;
    const id = setTimeout(advanceChapter, 0);
    return () => clearTimeout(id);
  }, [active, chapter, pathname, advanceChapter]);
  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => setToast(null), 2600);
    return () => clearTimeout(id);
  }, [toast]);
  // Escape asks to leave the tour, unless a panel of the game is open (its own Escape wins).
  useEffect(() => {
    // In the arena Escape pauses the run: the tour leaves it alone.
    if (!active || chapter === 'run') return;
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || document.querySelector('[role="dialog"]:not(.tour-card), [role="alertdialog"]')) return;
      setAsking(true);
    };
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  }, [active, chapter]);

  const hiddenHere = pathname.startsWith('/admin') || pathname === '/sonda' || pathname === '/entrar' || pathname === '/crear-cuenta';
  return (
    <>
      {active && step && !asking && !hiddenHere && !step.hidden && pathname === step.route && !(chapter === 'station' && update.isPending) ? (
        <CoachMark key={step.id} step={step} gift={v?.gift ?? 0} onNext={next} onSkip={() => setAsking(true)} onGo={() => step.go && navigate(step.go.to)} />
      ) : null}
      {active && step && !hiddenHere && pathname !== step.route && pathname !== CHAPTER_ROUTE[chapter] ? (
        <Link to={CHAPTER_ROUTE[chapter]} className="lip pill tour-pill">
          <Icon name="compass" />
          <span>{t.pill(t.places[chapter] ?? '')}</span>
        </Link>
      ) : null}
      {toast ? (
        <div className="tour-toast" role="status">
          <span className="tour-burst" aria-hidden="true">
            {Array.from({ length: 10 }, (_, i) => (
              <i key={i} style={{ '--i': i } as CSSProperties} />
            ))}
          </span>
          <Icon name="check" />
          <span>{toast}</span>
        </div>
      ) : null}
      {celebrate ? <PerkinsCelebration title={t.finished} text={t.finishedText} ok={t.finishedOk} onClose={() => setCelebrate(false)} /> : null}
      {asking ? (
        <Dialog title={t.skipTitle} role="alertdialog" className="tour-skip" onClose={() => setAsking(false)}>
          <p>{t.skipText}</p>
          <div className="modal-actions">
            <button type="button" className="lip pill" onClick={() => setAsking(false)} data-autofocus>
              {t.keep}
            </button>
            <button
              type="button"
              className="lip pill danger"
              onClick={() => {
                update.mutate({ action: 'skip' });
                setAsking(false);
              }}
            >
              {t.skipConfirm}
            </button>
          </div>
        </Dialog>
      ) : null}
    </>
  );
}
