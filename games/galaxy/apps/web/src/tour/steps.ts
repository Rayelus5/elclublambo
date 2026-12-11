import type { OnboardingView, StationView, TutorialChapter } from '@galaxy/shared';
import { copy } from '../copy/es';
import type { PerkinsMood } from '../perkins/Portrait';
import type { TourEvent } from './bus';

// The tour's steps (GDD §12.2; polish phase 3, tutorial v2), chapter by chapter. Each points at an element marked
// data-tour="…" (or none: a centred card), says one thing in PERKINS's rich text (perkins/rich.ts), and either waits
// for «Siguiente» (info) or for the player to do it (action: an event or reaching a screen, with a hint that names
// what to press). A step already done in the game, or that this player's station makes pointless, is skipped.

/** What the steps read: the gift, whether this is a veteran's replay, the rush still due, and the player's game. */
export interface TourCtx {
  gift: number;
  replay: boolean;
  /** PERKINS can still speed up the refinery's first load. */
  rush: boolean;
  onboarding?: OnboardingView;
  station?: StationView;
}

export interface TourStep {
  id: string;
  chapter: TutorialChapter;
  /** The screen it happens on (the router's path, without /galaxy). */
  route: string;
  target?: string;
  kind: 'info' | 'action';
  /** PERKINS's rich text. */
  text: (ctx: TourCtx) => string;
  /** What to press, for an action step (a generic hint otherwise). */
  hint?: () => string;
  /** A wide card with a picture under the text (the station's cycle, material against components). */
  extra?: 'cycle' | 'vs';
  /** His face once he has said it (talking while he types). */
  mood?: PerkinsMood;
  /** Something the tour does by itself, then moves on: PERKINS speeds up the refinery. */
  auto?: 'rush';
  /**
   * A docked step that lives in a panel: when the player closes it, the card points at the room that opens it again
   * (with its own text and hint, or the step's).
   */
  away?: { target: string; text?: () => string; hint?: () => string };
  advance?: { event?: TourEvent; route?: string };
  /** A button in the card that takes the player there. */
  go?: { to: string; label: string };
  /** The card sits in a corner and leaves the screen alone (a panel or the reveal is open). */
  docked?: boolean;
  /** Nothing on screen: the arena coaches this one. */
  hidden?: boolean;
  skipIf?: (ctx: TourCtx) => boolean;
}

const t = copy.tour;

/** The refinery as the station chapter reads it: what fits in its queue now, and whether PERKINS will speed it up. */
function refinery(c: TourCtx) {
  const s = c.station;
  if (!s) return null;
  const r = s.refinery;
  const material = s.wallet['material'] ?? 0;
  const fits = Math.max(0, Math.min(material, r.capacity - r.queue));
  return { ...r, material, fits, rushes: c.rush && (r.queue > 0 || fits > 0) };
}
const rateOf = (c: TourCtx) => (c.station ? copy.station.refinery.rate(c.station.refinery.rate) : null);
/** PERKINS will speed up the first load (unknown station: yes, if it is still due). */
const willRush = (c: TourCtx) => refinery(c)?.rushes ?? c.rush;
const antennaWorks = (c: TourCtx) => (c.station ? c.station.antenna.level > 0 : !!c.onboarding?.repairRoom);
const antennaCost = (c: TourCtx) => c.station?.rooms.find((r) => r.id === 'antenna')?.next?.cost.components ?? 0;
const toRefinery = { target: 'room-refinery', text: () => t.station.reopenRefinery, hint: () => t.station.openRefineryHint };

export const TOUR_STEPS: TourStep[] = [
  { id: 'hub-hello', chapter: 'hub', route: '/', kind: 'info', text: () => t.hub.hello },
  { id: 'hub-wallet', chapter: 'hub', route: '/', target: 'wallet', kind: 'info', text: () => t.hub.wallet },
  { id: 'hub-play', chapter: 'hub', route: '/', target: 'play', kind: 'info', text: () => t.hub.play },
  { id: 'hub-home', chapter: 'hub', route: '/', target: 'home', kind: 'info', text: () => t.hub.home },
  { id: 'hub-scanner', chapter: 'hub', route: '/', target: 'scanner', kind: 'action', text: () => t.hub.scanner, hint: () => t.hub.scannerHint, advance: { route: '/escaner' } },

  { id: 'scan-odds', chapter: 'scanner', route: '/escaner', target: 'odds', kind: 'info', text: () => t.scanner.odds },
  { id: 'scan-pity', chapter: 'scanner', route: '/escaner', target: 'pity', kind: 'info', text: () => t.scanner.pity },
  { id: 'scan-pull', chapter: 'scanner', route: '/escaner', target: 'pull10', kind: 'action', text: () => t.scanner.pull, hint: () => t.scanner.pullHint, advance: { event: 'scanner:pulled' }, skipIf: (c) => !!c.onboarding?.welcomePulls },
  { id: 'scan-reveal', chapter: 'scanner', route: '/escaner', kind: 'action', docked: true, text: () => t.scanner.reveal, advance: { event: 'scanner:revealClosed' }, skipIf: (c) => !!c.onboarding?.welcomePulls },
  { id: 'scan-relics', chapter: 'scanner', route: '/escaner', kind: 'action', text: () => t.scanner.relics, go: { to: '/incursion', label: t.scanner.toHangar }, advance: { route: '/incursion' } },

  { id: 'hangar-sector', chapter: 'hangar', route: '/incursion', target: 'sector', kind: 'info', text: () => t.hangar.sector },
  { id: 'hangar-probe', chapter: 'hangar', route: '/incursion', target: 'probe', kind: 'info', text: () => t.hangar.probe },
  { id: 'hangar-relic', chapter: 'hangar', route: '/incursion', target: 'relic-slot', kind: 'action', text: () => t.hangar.relic, hint: () => t.hangar.relicHint, advance: { event: 'hangar:relicEquipped' }, skipIf: (c) => !!c.onboarding?.equipRelic },
  { id: 'hangar-launch', chapter: 'hangar', route: '/incursion', target: 'launch', kind: 'action', text: () => t.hangar.launch, hint: () => t.hangar.launchHint, advance: { event: 'run:started' } },

  { id: 'run', chapter: 'run', route: '/incursion', kind: 'action', hidden: true, text: () => t.run.play, advance: { event: 'run:ended' } },

  { id: 'results-loot', chapter: 'results', route: '/incursion', target: 'loot', kind: 'info', text: () => t.results.loot },
  { id: 'results-home', chapter: 'results', route: '/incursion', kind: 'action', text: () => t.results.home, go: { to: '/estacion', label: t.results.toStation }, advance: { route: '/estacion' } },

  // The station (tutorial v2): the cycle and its two resources first, then the refinery by doing it (load, PERKINS's
  // rush, collect), then the antenna (repair, what signals are for). Each player's station decides what is pointless.
  { id: 'station-gift', chapter: 'station', route: '/estacion', kind: 'info', text: (c) => (c.replay ? t.station.again : c.gift > 0 ? t.station.gift(c.gift) : t.station.noGift) },
  { id: 'station-cycle', chapter: 'station', route: '/estacion', kind: 'info', extra: 'cycle', text: () => t.station.cycle.text },
  { id: 'station-vs', chapter: 'station', route: '/estacion', kind: 'info', extra: 'vs', text: () => t.station.vs.text },
  { id: 'station-open-refinery', chapter: 'station', route: '/estacion', target: 'room-refinery', kind: 'action', text: () => t.station.openRefinery, hint: () => t.station.openRefineryHint, advance: { event: 'station:opened:refinery' } },
  {
    id: 'station-load',
    chapter: 'station',
    route: '/estacion',
    target: 'refinery-load',
    kind: 'action',
    docked: true,
    away: toRefinery,
    text: (c) => {
      const r = refinery(c);
      return r ? t.station.load(r.material) : t.station.loadAny;
    },
    hint: () => t.station.loadHint,
    advance: { event: 'station:refinery:loaded' },
    skipIf: (c) => refinery(c)?.fits === 0,
  },
  {
    id: 'station-rush',
    chapter: 'station',
    route: '/estacion',
    target: 'refinery-meter',
    kind: 'info',
    docked: true,
    auto: 'rush',
    mood: 'think',
    text: (c) => {
      const rate = rateOf(c);
      return rate ? t.station.rush(rate) : t.station.rushAny;
    },
    skipIf: (c) => !willRush(c),
  },
  {
    id: 'station-wait',
    chapter: 'station',
    route: '/estacion',
    target: 'refinery-meter',
    kind: 'info',
    docked: true,
    away: { target: 'room-refinery' },
    text: (c) => {
      const rate = rateOf(c);
      return rate ? t.station.wait(rate) : t.station.waitAny;
    },
    skipIf: (c) => willRush(c) || (refinery(c)?.ready ?? 0) > 0,
  },
  {
    id: 'station-collect',
    chapter: 'station',
    route: '/estacion',
    target: 'refinery-collect',
    kind: 'action',
    docked: true,
    away: toRefinery,
    text: () => t.station.collect,
    hint: () => t.station.collectHint,
    advance: { event: 'station:refinery:collected' },
    skipIf: (c) => (refinery(c)?.ready ?? 0) === 0 && !willRush(c),
  },
  { id: 'station-open-antenna', chapter: 'station', route: '/estacion', target: 'room-antenna', kind: 'action', text: () => t.station.antenna, hint: () => t.station.antennaHint, advance: { event: 'station:opened:antenna' }, skipIf: antennaWorks },
  {
    id: 'station-repair',
    chapter: 'station',
    route: '/estacion',
    target: 'upgrade-antenna',
    kind: 'action',
    docked: true,
    away: { target: 'room-antenna', text: () => t.station.reopenAntenna, hint: () => t.station.antennaHint },
    text: (c) => {
      const cost = antennaCost(c);
      return cost > 0 ? t.station.repair(cost, !c.replay && c.gift === cost) : t.station.repairAny;
    },
    hint: () => t.station.repairHint,
    advance: { event: 'station:repaired:antenna' },
    skipIf: antennaWorks,
  },
  { id: 'station-signals', chapter: 'station', route: '/estacion', target: 'antenna-meter', kind: 'info', docked: true, away: { target: 'room-antenna' }, text: (c) => t.station.signals(c.station?.antenna.capHours ?? null) },
  { id: 'station-bye', chapter: 'station', route: '/estacion', kind: 'info', mood: 'happy', text: () => t.station.bye },
];

/** Where a chapter happens, for the pill that brings a player back to it. */
export const CHAPTER_ROUTE: Record<TutorialChapter, string> = { hub: '/', scanner: '/escaner', hangar: '/incursion', run: '/incursion', results: '/incursion', station: '/estacion', done: '/' };

/**
 * A chapter's steps for this player: the ones whose condition says they are done are skipped (a reload after the
 * welcome pulls skips them), except the step the player is on (`here`), which never vanishes under them: the welcome
 * pulls are made by the very step that waits for the reveal to close.
 */
export function chapterSteps(chapter: TutorialChapter, here: string | null, ctx: TourCtx): TourStep[] {
  return TOUR_STEPS.filter((s) => s.chapter === chapter && (s.id === here || !s.skipIf?.(ctx)));
}

/**
 * Where a reload resumes (delivery E): at the step the server kept, or, if this player's game skips it now (the reveal
 * after the welcome pulls, collecting what was already collected), at the first step after it. Never kept by force: a
 * step whose moment has passed would wait for nothing.
 */
export function resumeAt(steps: readonly TourStep[], saved: string | null): number {
  const order = saved ? TOUR_STEPS.findIndex((s) => s.id === saved) : -1;
  if (order < 0) return 0;
  const i = steps.findIndex((s) => TOUR_STEPS.indexOf(s) >= order);
  return i < 0 ? Math.max(0, steps.length - 1) : i;
}
