import { type MusicStyleChoice, readSinceBeta, SETTINGS_COLOR_VISIONS, SETTINGS_HUD_SCALE, SETTINGS_MOTIONS, SETTINGS_MUSIC_STYLES } from '@galaxy/shared';
import { useStore } from 'zustand';
import { createStore } from 'zustand/vanilla';
import { CSS_TOKENS, cssTokens } from '../a11y/color-vision';

// The game's own preferences (plan «escáner pro», part A): the pro scanner, motion and colour vision, and the last
// release note seen. They live in this browser under one versioned key, like the rest of the settings, are checked on
// the way in (a hand-edited or older value falls back to the usual one) and keep working in memory when storage is
// blocked (private windows). The audio, the cursor and the aiming keep their own keys (audio/mixer.ts, ui/cursor.ts,
// arena/settings.ts). Signed in, all of them are also kept on the account (settings/sync.ts).

export const MOTIONS = SETTINGS_MOTIONS;
export type Motion = (typeof MOTIONS)[number];
export const COLOR_VISIONS = SETTINGS_COLOR_VISIONS;
export type ColorVision = (typeof COLOR_VISIONS)[number];

export interface Prefs {
  /** The cinematic scanner reveal (on by default: the owner, 2026-11-12). */
  scannerPro: boolean;
  /** «Sistema» follows the operating system's reduced-motion setting; the other two override it. */
  motion: Motion;
  /** The colour-blind palettes (part C). */
  colorVision: ColorVision;
  /** The highest «Notas de versión» opened (`1.4`), or none yet (before the beta's notes became one 1.0, `notesSeen`). */
  notesRead: string | null;
  /** The soundtrack's style (plan «banda sonora»): Ambiente espacial by default. */
  musicStyle: MusicStyleChoice;
  /** A soft white glow behind my probe in the runs, to tell it from the background (the owner; off by default). */
  probeGlow: boolean;
  /** Which chats tell me with a notice while I do not have them open (the owner, 2026-11-14: clan, room and mentions). */
  chatNotify: ChatNotify;
  /** The run's centre-screen notices: a new layer, a Núcleo, events and their rewards (the owner, 2026-11-16; on by default). */
  runNotices: boolean;
  /** The run's HUD, a percent from 75 to 150 in steps of 5 (the owner, 2026-12-13; 100 by default). */
  hudScale: number;
}

/** The HUD scale's slider: from, to and step, in percent. */
export const HUD_SCALE_MIN = SETTINGS_HUD_SCALE.min;
export const HUD_SCALE_MAX = SETTINGS_HUD_SCALE.max;
export const HUD_SCALE_STEP = SETTINGS_HUD_SCALE.step;

/**
 * The run's HUD top row at its fullest (twelve thousand kills, a pile of loot, signals) and its natural width, nothing
 * squeezed onto a second line: CSS pixels at 100 %, its widest life bar and both side margins included. Measured in
 * Chromium; test/browser/hud-coin-fade.browser.test.ts guards it at 1280, 1600, 1920 and 2560.
 */
const HUD_ROW_PX = 1380;
/** The game's smallest screen is 720 px tall: a bigger HUD leaves the run at least that much room, scaled. */
const HUD_HEIGHT_PX = 720;
/** Large screens (2560×1440 and up) draw the HUD a quarter bigger already (app.css). */
export const LARGE_SCREEN = '(min-width: 2560px) and (min-height: 1200px)';

/**
 * The biggest HUD scale a screen this size fits, as a percent on the slider's steps: the top row whole across its width
 * and at least the smallest screen's height left for the run, in its scaled pixels. Never under 100 (the HUD's own size)
 * nor past the slider's end. `base` is what the screen adds already (1.25 on large ones).
 */
export function hudLimit(width: number, height: number, base = 1): number {
  const step = SETTINGS_HUD_SCALE.step;
  const fit = Math.min(width / (base * HUD_ROW_PX), height / (base * HUD_HEIGHT_PX)) * 100;
  // The epsilon keeps an exact fit (1080 / 720 = 150 %) on its step despite floating point.
  const floored = Math.floor(fit / step + 1e-9) * step;
  return Math.min(SETTINGS_HUD_SCALE.max, Math.max(SETTINGS_HUD_SCALE.base, floored));
}

/**
 * The factor the HUD is drawn at (--hud-k): the player's scale, unless a bigger one would not fit this screen, then the
 * biggest that fits (hudLimit). A smaller one is always the player's.
 */
export function hudFactor(scale: number, width: number, height: number, base = 1): number {
  if (scale <= SETTINGS_HUD_SCALE.base) return scale / 100;
  return Math.min(scale, hudLimit(width, height, base)) / 100;
}

/** Whether this screen is a large one, which draws the HUD a quarter bigger already. */
export function largeScreenBase(): number {
  return typeof matchMedia === 'function' && matchMedia(LARGE_SCREEN).matches ? 1.25 : 1;
}

/** A stored HUD scale made valid: inside the slider's range, on its steps; anything else is the HUD's own size. */
function hudScaleOf(v: unknown): number {
  if (typeof v !== 'number' || !Number.isFinite(v)) return SETTINGS_HUD_SCALE.base;
  const stepped = Math.round(v / HUD_SCALE_STEP) * HUD_SCALE_STEP;
  return Math.min(HUD_SCALE_MAX, Math.max(HUD_SCALE_MIN, stepped));
}

export interface ChatNotify {
  global: boolean;
  clan: boolean;
  room: boolean;
  mentions: boolean;
}
export const CHAT_NOTIFY_KEYS = ['clan', 'room', 'mentions', 'global'] as const satisfies readonly (keyof ChatNotify)[];
const DEFAULT_CHAT_NOTIFY: ChatNotify = Object.freeze({ global: false, clan: true, room: true, mentions: true });

export const DEFAULT_PREFS: Readonly<Prefs> = Object.freeze({ scannerPro: true, motion: 'system', colorVision: 'none', notesRead: null, musicStyle: 'ambient', probeGlow: false, chatNotify: DEFAULT_CHAT_NOTIFY, runNotices: true, hudScale: SETTINGS_HUD_SCALE.base });
const NOTE_VERSION = /^\d{1,3}\.\d{1,3}$/;

const KEY = 'galaxy.prefs';
const VERSION = 1;
const QUERY = '(prefers-reduced-motion: reduce)';

const oneOf = <T extends string>(list: readonly T[], v: unknown, fallback: T): T => (list.includes(v as T) ? (v as T) : fallback);

function sanitize(raw: unknown): Prefs {
  const r = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  return {
    scannerPro: typeof r['scannerPro'] === 'boolean' ? r['scannerPro'] : DEFAULT_PREFS.scannerPro,
    motion: oneOf(MOTIONS, r['motion'], DEFAULT_PREFS.motion),
    colorVision: oneOf(COLOR_VISIONS, r['colorVision'], DEFAULT_PREFS.colorVision),
    notesRead: typeof r['notesRead'] === 'string' && NOTE_VERSION.test(r['notesRead']) ? r['notesRead'] : readSinceBeta(r['notesSeen'] as string | undefined),
    musicStyle: oneOf(SETTINGS_MUSIC_STYLES, r['musicStyle'], DEFAULT_PREFS.musicStyle),
    probeGlow: typeof r['probeGlow'] === 'boolean' ? r['probeGlow'] : DEFAULT_PREFS.probeGlow,
    chatNotify: chatNotifyOf(r['chatNotify']),
    runNotices: typeof r['runNotices'] === 'boolean' ? r['runNotices'] : DEFAULT_PREFS.runNotices,
    hudScale: hudScaleOf(r['hudScale']),
  };
}

function chatNotifyOf(raw: unknown): ChatNotify {
  const r = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const one = (k: keyof ChatNotify) => (typeof r[k] === 'boolean' ? (r[k] as boolean) : DEFAULT_CHAT_NOTIFY[k]);
  return { global: one('global'), clan: one('clan'), room: one('room'), mentions: one('mentions') };
}

/** What this browser has kept (version 1 is the first; a later one would be migrated here). */
export function readStoredPrefs(): Prefs {
  try {
    const text = localStorage.getItem(KEY);
    if (!text) return { ...DEFAULT_PREFS };
    const saved = JSON.parse(text) as { state?: unknown; version?: unknown } | null;
    return sanitize(saved?.state);
  } catch {
    return { ...DEFAULT_PREFS };
  }
}

function write(p: Prefs) {
  try {
    localStorage.setItem(KEY, JSON.stringify({ state: p, version: VERSION }));
  } catch {
    // Private windows: the choice lasts until the tab closes.
  }
}

const store = createStore<Prefs>(() => readStoredPrefs());

export const getPrefs = (): Prefs => store.getState();
export const subscribePrefs = (fn: (p: Prefs) => void): (() => void) => store.subscribe(fn);

export function setPrefs(patch: Partial<Prefs>) {
  const next = sanitize({ ...store.getState(), ...patch });
  store.setState(next, true);
  write(next);
}

/** Back to the usual values in memory (tests; storage is left as it is). */
export function resetPrefs() {
  store.setState({ ...DEFAULT_PREFS }, true);
}

export function usePrefs<T>(selector: (p: Prefs) => T): T {
  return useStore(store, selector);
}

/** Whether the operating system asks for less motion (false without matchMedia: old browsers, tests). */
export function systemReduced(): boolean {
  try {
    return typeof matchMedia === 'function' && matchMedia(QUERY).matches;
  } catch {
    return false;
  }
}

export const reducedFor = (motion: Motion, os: boolean): boolean => motion === 'reduced' || (motion === 'system' && os);

/** Reduced motion right now, for code outside React (the stage, the backdrop, the entrance). */
export function prefersReduced(): boolean {
  return reducedFor(getPrefs().motion, systemReduced());
}

/** Keeps <html data-motion data-cvd> and its --hud-k (the run's HUD scale) in step with the preferences and the system;
 * the CSS reads them. */
export function applyPrefs(root: HTMLElement = document.documentElement): () => void {
  let media: MediaQueryList | null = null;
  let large: MediaQueryList | null = null;
  try {
    media = typeof matchMedia === 'function' ? matchMedia(QUERY) : null;
    large = typeof matchMedia === 'function' ? matchMedia(LARGE_SCREEN) : null;
  } catch {
    media = null;
    large = null;
  }
  let painted: string | null = null;
  const paint = () => {
    root.dataset['motion'] = prefersReduced() ? 'reduced' : 'full';
    const mode = getPrefs().colorVision;
    root.dataset['cvd'] = mode;
    // The run's HUD scale as a factor (1.2 for 120 %), as far as the screen allows, for its zoom and the map's cards.
    root.style.setProperty('--hud-k', String(hudFactor(getPrefs().hudScale, window.innerWidth, window.innerHeight, large?.matches ? 1.25 : 1)));
    // The colour-blind palette replaces the meaningful tokens on <html> (CSSOM, allowed by the CSP); «Normal» clears
    // them, so the design's own come back.
    if (painted === mode) return;
    painted = mode;
    const tokens = cssTokens(mode);
    for (const name of CSS_TOKENS) {
      if (tokens?.[name]) root.style.setProperty(name, tokens[name]);
      else root.style.removeProperty(name);
    }
  };
  paint();
  const unsubscribe = store.subscribe(paint);
  media?.addEventListener?.('change', paint);
  // The HUD's room changes with the window.
  window.addEventListener('resize', paint);
  return () => {
    unsubscribe();
    media?.removeEventListener?.('change', paint);
    window.removeEventListener('resize', paint);
  };
}
