import { useEffect, useRef } from 'react';
import { getPrefs, subscribePrefs } from '../settings/prefs';
import { pickFormat } from './bank';
import { audioBus, getSettings, onSettings } from './mixer';
import { createEngine, type EngineState, type MusicEngine, type MusicScene, type StingerKind } from './music/engine';
import { type MusicChoice, musicLibrary, type MusicLibrary } from './music/files';
import { createOstEngine, type OstEngine } from './music/ost';
import { ostFound } from './music/ost/found';
import { MUSIC_STYLES } from './music/styles';

// The game's music (GDD §17.4; plan «banda sonora», part A): the generative soundtrack (audio/music/) behind a small
// facade the screens use. The menu plays its playlist; a run sets its scene several times a second (sector, intensity,
// Núcleo, a level-up choice, the pause); the end of a run plays its stinger and the results' piece. The style comes from
// Ajustes (prefs.musicStyle, on the account), «Mi música» from the owner's files when there are any, and the «OST»
// (lote 1.1, PR13) from the composer's files once the minimum is there (audio/music/ost.ts plays it; chosen but not
// ready, Ambiente espacial plays). Each screen says its context with useMusicScene (the shop, the station, the
// scanner, the lobby, the results; a run claims its own and updates it): the innermost one mounted holds, the menu is
// what is left. The pro scanner's own music holds the game's while it plays.

export type { MusicScene, StingerKind } from './music/engine';

const FOUND = import.meta.glob(['../assets/audio/musica/**/*.{ogg,m4a}', '!../assets/audio/musica/ost/**'], { query: '?no-inline', import: 'default', eager: true }) as Record<string, string>;

function canPlay(type: string): string {
  try {
    return document.createElement('audio').canPlayType(type);
  } catch {
    return '';
  }
}

let library: MusicLibrary | null = null;
/** The owner's music files there are (built in, so known before anything plays). */
export function musicFiles(): MusicLibrary {
  library ??= musicLibrary(FOUND, pickFormat(canPlay));
  return library;
}

/** The styles a player can pick: the generated ones, «Mi música» when it has files, the OST when it has the minimum. */
export function musicChoices(): MusicChoice[] {
  return [...MUSIC_STYLES, ...(musicFiles().hasOwn ? (['own'] as const) : []), ...(ostFound().ready ? (['ost'] as const) : [])];
}

/** The chosen style, or the default one where the choice is not available (a style still to come, no files). */
function choiceNow(): MusicChoice {
  const c = getPrefs().musicStyle as MusicChoice;
  return musicChoices().includes(c) ? c : 'ambient';
}

/** What both engines do for the facade. */
interface Player {
  setScene(s: MusicScene): void;
  start(): void;
  stop(): void;
  tick(): void;
  stinger(kind: StingerKind): void;
  setLookahead(seconds: number): void;
}

let gen: MusicEngine | null = null;
let ost: OstEngine | null = null;
let kind: 'ost' | 'generated' = 'generated';
let timer: ReturnType<typeof setInterval> | null = null;
let scene: MusicScene = { kind: 'menu' };

function sessionSeed(): number {
  try {
    return crypto.getRandomValues(new Uint32Array(1))[0]!;
  } catch {
    return 1;
  }
}

/** The engine for the current choice (made on first use; null without WebAudio). */
function ensure(): Player | null {
  const b = audioBus();
  if (!b) return null;
  const choice = choiceNow();
  kind = choice === 'ost' ? 'ost' : 'generated';
  if (kind === 'ost') {
    // The generated music is last in its chain: what the OST has nothing for (its files fail to load).
    ost ??= createOstEngine(b.ctx, b.music, { library: ostFound(), seed: sessionSeed(), fallback: () => createEngine(b.ctx, b.music, { seed: sessionSeed(), choice: 'ambient', library: musicFiles() }) });
    return ost;
  }
  gen ??= createEngine(b.ctx, b.music, { seed: sessionSeed(), choice, library: musicFiles() });
  gen.setChoice(choice);
  return gen;
}

const active = (): Player | null => (kind === 'ost' ? ost : gen);

/** The pro scanner's own music is playing (plan «escáner pro», part B): the game's waits for it to end. */
let held = false;
let resumeAfterHold = false;

/** Starts the music (after a gesture) or keeps it going; harmless to call again. */
export function startMusic(): void {
  if (held || timer || getSettings().music <= 0) return;
  const e = ensure();
  if (!e) return;
  e.setScene(scene);
  e.start();
  e.tick();
  timer = setInterval(() => active()?.tick(), 25);
}

/** Fades the music out and stops scheduling. */
export function stopMusic(): void {
  if (!timer) return;
  clearInterval(timer);
  timer = null;
  active()?.stop();
}

/**
 * Silences the game's music while another plays (the pro scanner's), and brings it back after if it was playing.
 * Unlike duckMusic it stops it, so the two never sound together.
 */
export function holdMusic(on: boolean): void {
  if (on === held) return;
  if (on) {
    resumeAfterHold = timer !== null;
    stopMusic();
    held = true;
  } else {
    held = false;
    if (resumeAfterHold) startMusic();
    resumeAfterHold = false;
  }
}

function setScene(next: MusicScene): void {
  scene = next;
  active()?.setScene(next);
}

// The screens' contexts: a stack of claims, the innermost (latest) one with a scene holds; none, the menu.
let claimIds = 0;
const claims: { id: number; scene: MusicScene | null }[] = [];

function applyClaims(): void {
  for (let i = claims.length - 1; i >= 0; i--) {
    const s = claims[i]!.scene;
    if (s) return setScene(s);
  }
  setScene({ kind: 'menu' });
}

export interface MusicClaim {
  /** What is going on now in this screen (a run updates it as it goes; null leaves it to the screens below). */
  set(scene: MusicScene | null): void;
  /** The screen is gone: the one below holds again. */
  release(): void;
}

/** Claims the music's context for a screen (a run: it updates it several times a second). */
export function claimMusicScene(initial: MusicScene | null): MusicClaim {
  const claim = { id: ++claimIds, scene: initial };
  claims.push(claim);
  applyClaims();
  return {
    set(s) {
      if (!claims.includes(claim)) return;
      claim.scene = s;
      applyClaims();
    },
    release() {
      const i = claims.indexOf(claim);
      if (i < 0) return;
      claims.splice(i, 1);
      applyClaims();
    },
  };
}

/**
 * The music's context while this screen is mounted (lote 1.1: the shop, the station, the scanner, the lobby, the
 * results). Its claim is made once, when it mounts, and a change of context updates it in its place (beta 1.2: made
 * anew, it went on top of a screen mounted inside it).
 */
export function useMusicScene(next: MusicScene): void {
  const key = JSON.stringify(next);
  const live = useRef<{ key: string; claim: MusicClaim | null }>({ key, claim: null });
  useEffect(() => {
    const box = live.current;
    const claim = claimMusicScene(JSON.parse(box.key) as MusicScene);
    box.claim = claim;
    return () => {
      claim.release();
      box.claim = null;
    };
  }, []);
  useEffect(() => {
    const box = live.current;
    if (box.key === key) return;
    box.key = key;
    box.claim?.set(JSON.parse(key) as MusicScene);
  }, [key]);
}

/** The context the music plays now. */
export function musicScene(): MusicScene {
  return scene;
}

/** A short phrase in the piece's key (an OST stinger with the OST): extraction, death, a new layer, a Núcleo's fall. */
export function musicStinger(k: StingerKind): void {
  active()?.stinger(k);
}

/** What is playing (the music Ensayo). */
export function musicState(): EngineState | null {
  return gen?.state() ?? null;
}

/** Which engine plays: the OST or the generated music (null before the first start). */
export function musicKind(): 'ost' | 'generated' | null {
  return active() ? kind : null;
}

export function musicPlaying(): boolean {
  return timer !== null;
}

/**
 * The scanner's reveal in the OST (its four layers, and the mythic's when it is there), when the OST is the style:
 * the pro scanner plays them instead of its own music. Null otherwise.
 */
export function ostRevealUrls(): string[] | null {
  if (choiceNow() !== 'ost') return null;
  const lib = ostFound();
  const ids = ['base', 'rara', 'epica', 'legendaria'].map((r) => `escaner/revelado-${r}`);
  if (!ids.every((id) => lib.has(id))) return null;
  const urls = ids.map((id) => lib.file(id)!.url);
  const mythic = lib.file('escaner/revelado-mitica');
  return mythic ? [...urls, mythic.url] : urls;
}

/** A style change: the generated styles move from the next bar; to or from the OST, one engine hands over to the other. */
function restyle(): void {
  const choice = choiceNow();
  const next = choice === 'ost' ? 'ost' : 'generated';
  if (next === kind) {
    if (kind === 'generated') gen?.setChoice(choice);
    return;
  }
  const playing = timer !== null;
  if (playing) active()?.stop();
  kind = next;
  if (!playing) return;
  const e = ensure();
  if (!e) return;
  e.setScene(scene);
  e.start();
}

// Turning the music down to zero stops it; turning it up again waits for the next start.
onSettings((s) => {
  if (s.music <= 0 || s.muted) stopMusic();
});
subscribePrefs(restyle);
// A hidden tab runs its timers once a second: the music schedules further ahead so it never stutters there.
if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    const ahead = document.hidden ? 1.4 : 0.15;
    gen?.setLookahead(ahead);
    ost?.setLookahead(ahead);
  });
}
