import { ostBarSeconds, ostEntry, ostPieceFiles, type OstTrack } from '@galaxy/shared';
import type { MusicScene, StingerKind } from './engine';
import { createFader, type Fader } from './ost/fader';
import type { OstLibrary } from './ost/library';
import { createLru } from './ost/lru';
import { likelyNext, ostLevels, ostPick, type OstPick } from './ost/pick';
import { createSettler } from './ost/settle';
import { type Grid, loopPosition, nextGridAt, transitionAt } from './ost/timing';
import type { Layer } from './styles';

// The original soundtrack's engine (lote 1.1, PR13; the composer's guide the owner approved, docs/ost/): the «OST»
// style. Loops (the shop, the station, the scanner, the lobby, the sectors, the Núcleos, the results) are decoded and
// looped sample-exact, all the layers of a piece started at the same instant so they stay locked; the decoded ones live
// in a cache of about 240 MB (the stingers kept for good), and the likely next ones (a sector's Núcleo, the stingers, the lobby's sector) are
// decoded before they are needed. The menu's long pieces are streamed (an <audio> into the graph) and take turns. A
// change of intensity moves the layers on the next bar line, at the same place in the loop, with equal-power fades; a
// change of piece settles for 400 ms (no bouncing) and crossfades on the bar line of the piece that plays, waiting 1.5 s
// at most; the shop and the market share their track. Stingers play over the bed, which ducks 8 dB; with the OST on,
// the synthesized ones never play. A Núcleo's fall plays «Núcleo cayendo» until the burst, where it is cut and «Núcleo
// derrotado» plays; extracting or falling hushes the music until the results. What is missing is covered by the OST
// first (pick.ts) and by the generated music only at the end (`fallback`).

/** A streamed piece: an <audio> (or anything that plays like one). */
export interface MediaLike {
  currentTime: number;
  readonly duration: number;
  readonly ended: boolean;
  readonly paused: boolean;
  readonly error?: unknown;
  preload: string;
  play(): Promise<void> | void;
  pause(): void;
  /** Letting go of its file once it is done with (an <audio> keeps it, buffered, while it has a src). */
  removeAttribute?(name: string): void;
  load?(): void;
}

/** The generated music, last in the chain. */
export interface FallbackEngine {
  setScene(s: MusicScene): void;
  start(): void;
  stop(): void;
  tick(): void;
  setLookahead(seconds: number): void;
}

export interface OstEngineOptions {
  library: OstLibrary;
  seed?: number;
  /** Fetches and decodes a file (the default uses fetch and the context). */
  load?: (url: string) => Promise<AudioBuffer>;
  /** A streaming element for a URL (the default, a new Audio). */
  media?: (url: string) => MediaLike | null;
  /** The decoded cache's budget in bytes. */
  cacheBytes?: number;
  fallback?: () => FallbackEngine;
  lookahead?: number;
}

export interface OstState {
  playing: boolean;
  /** What sounds: the OST, the generated music (nothing of the OST for this scene) or nothing. */
  source: 'ost' | 'generated' | 'none';
  key: string | null;
  /** The streamed piece (the menu). */
  stream: string | null;
  layers: { id: string; layer: number; level: number }[];
  bpm: number | null;
  /** The bar playing (from 0) and where in the file (s), its loop and its length. */
  bar: number;
  position: number;
  loop: { start: number; end: number } | null;
  /** A piece is loading before it can play. */
  loading: boolean;
  cachedBytes: number;
  ducked: boolean;
  filtered: boolean;
}

const SETTLE = 0.4;
const MAX_WAIT = 1.5;
/** The guide: «sube o baja cada capa en algo más de un segundo». */
const LAYER_FADE = 1.2;
const FADE_IN = 1;
const LEAD = 0.05;
/** Stingers duck the bed 8 dB: 150 ms down, 400 ms back up. */
const DUCK = 10 ** (-8 / 20);
const DUCK_DOWN = 0.15;
const DUCK_UP = 0.4;
/** As the generated music: a pause and a Núcleo's fall. */
const DUCK_PAUSE = 0.35;
const DUCK_FALL = 0.5;
/** A cut stinger fades this fast; the music goes this slowly when a run ends. */
const CUT = 0.12;
const HUSH = 0.8;
const CACHE = 240 * 2 ** 20;
const OPEN = 20_000;

const STINGER_FILE: Record<StingerKind, string> = {
  layer: 'remates/capa',
  extract: 'remates/extraccion',
  death: 'remates/sonda-caida',
  coreFall: 'remates/nucleo-cayendo',
  coreDown: 'remates/nucleo-derrotado',
};

interface Layered {
  id: string;
  layer: number;
  fader: Fader;
  node: GainNode;
  src: AudioBufferSourceNode | null;
}

interface Track {
  key: string;
  kind: 'loop' | 'stream';
  out: GainNode;
  fader: Fader;
  /** When its position 0 sounded (a stream's is kept in step with its element). */
  origin: number;
  bar: number;
  beat: number;
  bpm: number | null;
  loop: { start: number; end: number } | null;
  /** Its length: a loop's end, a stream's duration. */
  length: number;
  layers: Layered[];
  levels: number[];
  pending: { levels: number[]; at: number } | null;
  until: number | null;
  /** A streamed piece: its element, its node, and when it is to start. */
  stream: { id: string; el: MediaLike; node: AudioNode; startAt: number; started: boolean } | null;
}

const bytesOf = (b: AudioBuffer) => b.length * b.numberOfChannels * 4;
const dbToGain = (db: number) => 10 ** (db / 20);
const same = (a: readonly number[], b: readonly number[]) => a.length === b.length && a.every((x, i) => x === b[i]);

function canStream(ctx: BaseAudioContext): boolean {
  return typeof (ctx as AudioContext).createMediaElementSource === 'function';
}

function defaultMedia(url: string): MediaLike | null {
  try {
    const el = new Audio(url);
    el.preload = 'auto';
    return el;
  } catch {
    return null;
  }
}

export function createOstEngine(ctx: BaseAudioContext, out: AudioNode, opts: OstEngineOptions) {
  const lib = opts.library;
  let lookahead = opts.lookahead ?? 0.15;
  const load =
    opts.load ??
    (async (url: string) => {
      const res = await fetch(url);
      if (!res.ok) throw new Error(`ost ${res.status}`);
      return ctx.decodeAudioData(await res.arrayBuffer());
    });
  const media = opts.media ?? defaultMedia;
  const streams = canStream(ctx);

  // The chain: tracks → bed → tone (the level-up dim) → stinger duck → scene duck (pause, fall) → master → meter → out;
  // the stingers → master (never ducked by themselves).
  const bed = ctx.createGain();
  const tone = ctx.createBiquadFilter();
  tone.type = 'lowpass';
  tone.frequency.value = OPEN;
  tone.Q.value = 0.5;
  const stingDuck = ctx.createGain();
  const sceneDuck = ctx.createGain();
  const master = ctx.createGain();
  const meterNode = ctx.createAnalyser();
  meterNode.fftSize = 2048;
  const stingBus = ctx.createGain();
  bed.connect(tone);
  tone.connect(stingDuck);
  stingDuck.connect(sceneDuck);
  sceneDuck.connect(master);
  stingBus.connect(master);
  master.connect(meterNode);
  meterNode.connect(out);
  const stingFader = createFader(stingDuck.gain, 1);
  const sceneFader = createFader(sceneDuck.gain, 1);
  const masterFader = createFader(master.gain, 0);

  const broken = new Set<string>();
  const loading = new Map<string, Promise<void>>();
  const cache = createLru<AudioBuffer>(opts.cacheBytes ?? CACHE, bytesOf);
  const playable = (id: string) => lib.has(id) && !broken.has(id) && (streams || ostEntry(id)?.kind !== 'stream');
  const settler = createSettler(SETTLE);

  let playing = false;
  let scene: MusicScene = { kind: 'menu' };
  let current: Track | null = null;
  let fading: Track[] = [];
  /** What is loading to play next (its files pinned in the cache). */
  let incoming: { key: string; ids: string[] } | null = null;
  /** The run's music after an extraction or a fall: silent until another piece is asked for. */
  let hushed: string | null = null;
  let filtered = false;
  let sceneDuckTo = 1;
  /** A stinger's duck lets go at this time (0: none); the fall's swell holds it until it is cut. */
  let duckUntil = 0;
  let falling: { src: AudioBufferSourceNode; gain: GainNode; end: number } | null = null;
  let wasFall = false;
  const stingers: AudioBufferSourceNode[] = [];
  let preloadedFor: string | null = null;
  let fallback: FallbackEngine | null = null;
  let fallbackOn = false;
  /** The Ensayo's direction: a piece and its layers on, whatever the scene says. */
  let forced: { piece: string | null; on: number[] | null } = { piece: null, on: null };

  // The menu's playlist: its pieces in an order of their own, never the same one twice in a row.
  let menuTurn = (opts.seed ?? 1) % 997;
  const nextMenu = (ids: string[], after: string | null): string => {
    let id = ids[menuTurn % ids.length]!;
    menuTurn++;
    if (id === after && ids.length > 1) {
      id = ids[menuTurn % ids.length]!;
      menuTurn++;
    }
    return id;
  };

  function ensure(id: string): void {
    if (cache.has(id) || loading.has(id) || broken.has(id)) return;
    const file = lib.file(id);
    if (!file || file.entry.kind === 'stream') return;
    const p = load(file.url).then(
      (b) => {
        // The stingers are short (some 19 MB the five) and come when nothing warns: they stay for good, or the
        // sector's pinned layers and the Núcleo's preload would push them out and a fall would sound silent.
        if (file.entry.kind === 'stinger' && !cache.has(id)) cache.pin(id);
        cache.set(id, b);
      },
      () => {
        broken.add(id);
      },
    );
    loading.set(
      id,
      p.finally(() => loading.delete(id)),
    );
  }

  /** The pick for now: the Ensayo's, or the scene's. */
  function pickNow(): OstPick | null {
    if (forced.piece) {
      const files = ostPieceFiles(forced.piece).filter((e) => playable(e.id));
      if (files.length === 0) return null;
      if (files[0]!.kind === 'stream') return { key: forced.piece, kind: 'stream', layers: [{ id: files[0]!.id, layer: 0 }], levels: [1] };
      const layers = files.map((e) => ({ id: e.id, layer: e.layer }));
      const on = forced.on;
      return { key: forced.piece, kind: 'loop', layers, levels: on ? layers.map((l) => (on.includes(l.layer) ? 1 : 0)) : layers.map(() => 1) };
    }
    return ostPick(scene, playable);
  }

  function trackInfo(t: OstTrack | undefined) {
    const bar = t ? ostBarSeconds(t) : 0;
    const bpm = t?.bpm ?? null;
    return { bar, beat: bpm ? 60 / bpm : 0, bpm, file: t?.compases ? t.compases * bar : 0, loop: t?.bucle && bar ? { start: t.bucle.desde * bar, end: t.bucle.hasta * bar } : null };
  }

  function grid(t: Track): Grid | null {
    if (!t.bar) return null;
    return { origin: t.origin, bar: t.bar, beat: t.beat };
  }

  function newOut(): { out: GainNode; fader: Fader } {
    const g = ctx.createGain();
    g.connect(bed);
    return { out: g, fader: createFader(g.gain, 0) };
  }

  function startSources(t: Track, at: number, offset: number) {
    for (const l of t.layers) {
      const buffer = cache.get(l.id);
      if (!buffer) continue;
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.loop = true;
      if (t.loop) {
        src.loopStart = t.loop.start;
        src.loopEnd = t.loop.end;
      }
      src.connect(l.node);
      src.start(at, offset);
      l.src = src;
    }
  }

  function loopTrack(p: OstPick, at: number): Track {
    const { out: o, fader } = newOut();
    const info = trackInfo(lib.file(p.layers[0]!.id)?.track);
    const layers: Layered[] = p.layers.map((l, i) => {
      const trim = ctx.createGain();
      trim.gain.value = dbToGain(lib.file(l.id)?.track.ganancia ?? 0);
      const node = ctx.createGain();
      trim.connect(node);
      node.connect(o);
      cache.pin(l.id);
      return { id: l.id, layer: l.layer, fader: createFader(node.gain, p.levels[i] ?? 0), node: trim, src: null };
    });
    const length = info.loop?.end ?? (info.file || (cache.get(p.layers[0]!.id)?.duration ?? 0));
    const t: Track = { key: p.key, kind: 'loop', out: o, fader, origin: at, bar: info.bar, beat: info.beat, bpm: info.bpm, loop: info.loop, length, layers, levels: [...p.levels], pending: null, until: null, stream: null };
    startSources(t, at, 0);
    return t;
  }

  function streamTrack(p: OstPick, at: number, after: string | null): Track | null {
    const ids = p.layers.map((l) => l.id);
    const id = nextMenu(ids, after);
    const file = lib.file(id);
    const el = file ? media(file.url) : null;
    if (!file || !el) {
      broken.add(id);
      return null;
    }
    el.preload = 'auto';
    let node: AudioNode;
    try {
      node = (ctx as AudioContext).createMediaElementSource(el as HTMLMediaElement);
    } catch {
      broken.add(id);
      return null;
    }
    const { out: o, fader } = newOut();
    node.connect(o);
    const info = trackInfo(file.track);
    return { key: p.key, kind: 'stream', out: o, fader, origin: at, bar: info.bar, beat: info.beat, bpm: info.bpm, loop: null, length: Number.isFinite(el.duration) ? el.duration : 0, layers: [], levels: [1], pending: null, until: null, stream: { id, el, node, startAt: at, started: false } };
  }

  function release(t: Track, at: number, over: number) {
    t.fader.fadeTo(0, at, over);
    t.until = at + over;
    for (const l of t.layers) {
      try {
        l.src?.stop(t.until + 0.05);
      } catch {
        // Already stopped.
      }
    }
    fading.push(t);
  }

  function retire(t: Track) {
    for (const l of t.layers) cache.unpin(l.id);
    if (t.stream) {
      const el = t.stream.el;
      if (!el.paused) el.pause();
      t.stream.node.disconnect();
      // Beta 1.2: without its src (and a load to drop what it buffered) the element lets go of the file.
      el.removeAttribute?.('src');
      el.load?.();
    }
    t.out.disconnect();
  }

  /** Starts `p` (its files are decoded, or it streams): on the bar of what plays, crossfading, or from silence. */
  function begin(p: OstPick, now: number) {
    const old = current;
    const at = old ? transitionAt(now + LEAD, grid(old), MAX_WAIT) : now + LEAD;
    const xf = old ? Math.min(2, Math.max(1, old.bar || 1.5)) : FADE_IN;
    const next = p.kind === 'stream' ? streamTrack(p, at, old?.stream?.id ?? null) : loopTrack(p, at);
    // What was loading to come next is let go either way (beta 1.2: a stream that could not start kept it pinned).
    if (incoming) for (const id of incoming.ids) cache.unpin(id);
    incoming = null;
    if (!next) return;
    next.fader.fadeTo(1, at, xf);
    if (old) release(old, at, xf);
    current = next;
  }

  /** The layers move on the next bar line, at the same place in the loop. */
  function relevel(t: Track, levels: number[], now: number) {
    const target = t.pending?.levels ?? t.levels;
    if (same(target, levels)) return;
    t.pending = { levels: [...levels], at: t.pending?.at ?? (t.bar ? nextGridAt(now + LEAD, t.origin, t.bar) : now + LEAD) };
  }

  function fallTo(on: boolean) {
    if (on === fallbackOn) return;
    fallbackOn = on;
    if (on) {
      fallback ??= opts.fallback?.() ?? null;
      fallback?.setScene(scene);
      fallback?.start();
    } else fallback?.stop();
  }

  function cutFalling(at: number) {
    if (!falling) return;
    const f = falling;
    falling = null;
    f.gain.gain.cancelScheduledValues(at);
    f.gain.gain.setValueAtTime(f.gain.gain.value, at);
    f.gain.gain.linearRampToValueAtTime(0, at + CUT);
    try {
      f.src.stop(at + CUT + 0.02);
    } catch {
      // Already over.
    }
    duckUntil = Math.max(duckUntil, at + CUT);
  }

  function tick() {
    if (!playing) return;
    const now = ctx.currentTime;
    if (fallbackOn) fallback?.tick();

    // What fades out goes once it is silent.
    fading = fading.filter((t) => {
      if (t.until !== null && now > t.until + 0.1) {
        retire(t);
        return false;
      }
      return true;
    });

    // The streamed piece starts on its time, keeps its bars in step, and hands over to the next one when it ends.
    const s = current?.stream;
    if (current && s) {
      if (!s.started && now >= s.startAt - 0.03) {
        s.started = true;
        void Promise.resolve(s.el.play()).catch(() => undefined);
      }
      if (s.started && !s.el.paused) current.origin = now - s.el.currentTime;
      if (s.el.error) broken.add(s.id);
      if ((s.el.ended || s.el.error) && current.until === null) {
        const old = current;
        current = null;
        release(old, now, 0.05);
        const p = pickNow();
        if (p?.kind === 'stream') {
          const next = streamTrack(p, now + LEAD, s.id);
          if (next) {
            next.fader.fadeTo(1, now + LEAD, 0.05);
            current = next;
          }
        }
      }
    }

    // A stinger's duck lets go after it (the fall's swell holds it until it is cut or has played out).
    if (falling && now > falling.end) falling = null;
    if (!falling && duckUntil > 0 && now >= duckUntil - lookahead) {
      stingFader.fadeTo(1, Math.max(now, duckUntil), DUCK_UP);
      duckUntil = 0;
    }
    // Out of the fall without its burst (the run ended, a page change): the swell is cut.
    const inFall = scene.kind === 'run' && !!scene.fall;
    if (falling && !inFall && wasFall) cutFalling(now);
    wasFall = inFall;

    // Which piece: the latest pick once it has held for 400 ms.
    const p = pickNow();
    const key = p?.key ?? '';
    settler.offer(forced.piece ? `ensayo:${key}` : key, now);
    const held = settler.settled(now);
    const want = held === (forced.piece ? `ensayo:${key}` : key) ? p : null;
    if (held !== null && held !== hushed) hushed = null;
    if (!p) {
      if (held === '' && current) {
        release(current, now, HUSH);
        current = null;
      }
      if (held === '') fallTo(true);
      return;
    }
    fallTo(false);
    if (!want) return;
    if (hushed !== null && want.key === hushed && !forced.piece) return;

    if (preloadedFor !== want.key + scene.kind) {
      preloadedFor = want.key + scene.kind;
      for (const id of likelyNext(scene, playable)) ensure(id);
    }

    if (current && want.key === current.key) {
      if (current.kind === 'loop') {
        const byId = new Map(want.layers.map((l, i) => [l.id, want.levels[i]!]));
        relevel(
          current,
          current.layers.map((l) => byId.get(l.id) ?? 0),
          now,
        );
      }
      if (current.pending && now >= current.pending.at - lookahead) {
        const { levels, at } = current.pending;
        current.layers.forEach((l, i) => {
          if (levels[i] !== current!.levels[i]) l.fader.fadeTo(levels[i]!, Math.max(at, now), LAYER_FADE);
        });
        current.levels = levels;
        current.pending = null;
      }
      return;
    }

    // A new piece: decode its files (the old one plays meanwhile), then start it on the bar.
    if (want.kind === 'stream') {
      begin(want, now);
      return;
    }
    const ids = want.layers.map((l) => l.id);
    if (incoming?.key !== want.key) {
      if (incoming) for (const id of incoming.ids) cache.unpin(id);
      incoming = { key: want.key, ids };
      for (const id of ids) cache.pin(id);
    }
    for (const id of ids) ensure(id);
    if (ids.every((id) => cache.has(id))) begin(want, now);
  }

  return {
    setScene(next: MusicScene) {
      scene = next;
      fallback?.setScene(next);
      if (!playing) return;
      const now = ctx.currentTime;
      const dim = next.kind === 'run' && next.choosing;
      if (dim !== filtered) {
        filtered = dim;
        tone.frequency.cancelScheduledValues(now);
        tone.frequency.setValueAtTime(tone.frequency.value, now);
        tone.frequency.linearRampToValueAtTime(dim ? 900 : OPEN, now + 0.4);
      }
      const duck = next.kind !== 'run' ? 1 : next.paused ? DUCK_PAUSE : next.fall ? DUCK_FALL : 1;
      if (duck !== sceneDuckTo) {
        sceneDuckTo = duck;
        sceneFader.fadeTo(duck, now, 0.5);
      }
    },
    start() {
      if (playing) return;
      playing = true;
      settler.reset();
      const now = ctx.currentTime;
      masterFader.fadeTo(1, now + LEAD, 0.6);
      this.setScene(scene);
    },
    stop() {
      if (!playing) return;
      playing = false;
      const now = ctx.currentTime;
      masterFader.fadeTo(0, now, 0.6);
      const gone = [current, ...fading].filter((t): t is Track => t !== null);
      for (const t of gone) {
        for (const l of t.layers) {
          try {
            l.src?.stop(now + 0.7);
          } catch {
            // Already stopped.
          }
        }
      }
      for (const src of stingers.splice(0)) {
        try {
          src.stop(now + 0.7);
        } catch {
          // Already over.
        }
      }
      falling = null;
      duckUntil = 0;
      stingFader.fadeTo(1, now + 0.7, 0.01);
      setTimeout(() => {
        for (const t of gone) retire(t);
      }, 1000);
      current = null;
      fading = [];
      if (incoming) for (const id of incoming.ids) cache.unpin(id);
      incoming = null;
      hushed = null;
      preloadedFor = null;
      settler.reset();
      if (fallbackOn) {
        fallback?.stop();
        fallbackOn = false;
      }
    },
    tick,
    setLookahead(seconds: number) {
      lookahead = Math.max(0.05, seconds);
      fallback?.setLookahead(seconds);
    },
    /**
     * A stinger over the bed (ducked 8 dB while it sounds): a new layer, the extraction and the fall (both hush the
     * music until the results), a Núcleo's fall (held until its burst) and its burst. Only the OST's own: a missing or
     * not yet decoded file is silent.
     */
    stinger(kind: StingerKind) {
      if (!playing) return;
      const now = ctx.currentTime;
      if (kind === 'coreDown') cutFalling(now);
      if ((kind === 'extract' || kind === 'death') && current) {
        hushed = current.key;
        release(current, now, HUSH);
        current = null;
      }
      const id = STINGER_FILE[kind];
      if (!playable(id)) return;
      const buffer = cache.get(id);
      if (!buffer) {
        ensure(id);
        return;
      }
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      const gain = ctx.createGain();
      gain.gain.value = dbToGain(lib.file(id)?.track.ganancia ?? 0);
      src.connect(gain);
      gain.connect(stingBus);
      const at = now + 0.01;
      src.start(at);
      stingers.push(src);
      if (stingers.length > 8) stingers.shift();
      stingFader.fadeTo(DUCK, now, DUCK_DOWN);
      duckUntil = Math.max(duckUntil, at + buffer.duration);
      if (kind === 'coreFall') falling = { src, gain, end: at + buffer.duration };
    },
    /** The Ensayo: hold a piece (`sectores/hielo`, `menu/menu-2`…) with these layers on (null: all), or let the scene decide. */
    direct(next: { piece: string | null; on?: number[] | null }) {
      forced = { piece: next.piece, on: next.on ?? null };
    },
    /** The Ensayo: jump to `before` seconds ahead of the loop point (a stream's end), to hear the seam. */
    seekBeforeLoop(before = 5) {
      const t = current;
      if (!t) return;
      const now = ctx.currentTime;
      if (t.stream) {
        t.stream.el.currentTime = Math.max(0, (t.length || t.stream.el.duration || before) - before);
        return;
      }
      const end = t.loop?.end ?? t.length;
      const offset = Math.max(t.loop?.start ?? 0, end - before);
      const at = now + LEAD;
      t.fader.fadeTo(0, now, 0.02);
      for (const l of t.layers) {
        try {
          l.src?.stop(at);
        } catch {
          // Already stopped.
        }
      }
      startSources(t, at, offset);
      t.origin = at - offset;
      t.pending = null;
      t.fader.fadeTo(1, at, 0.03);
    },
    /** The level coming out (dBFS): its RMS and its peak over the last ~40 ms. */
    meter(): { rms: number; peak: number } {
      const data = new Float32Array(meterNode.fftSize);
      meterNode.getFloatTimeDomainData(data);
      let sum = 0;
      let peak = 0;
      for (const v of data) {
        sum += v * v;
        peak = Math.max(peak, Math.abs(v));
      }
      const db = (x: number) => (x > 1e-5 ? 20 * Math.log10(x) : -100);
      return { rms: db(Math.sqrt(sum / data.length)), peak: db(peak) };
    },
    /** What is playing (the Ensayo). */
    state(): OstState {
      const now = ctx.currentTime;
      const t = current;
      const elapsed = t ? Math.max(0, now - t.origin) : 0;
      const position = !t ? 0 : t.stream ? t.stream.el.currentTime : loopPosition(elapsed, t.loop?.start ?? 0, t.loop?.end ?? (t.length || Infinity));
      return {
        playing,
        source: fallbackOn ? 'generated' : t ? 'ost' : 'none',
        key: t?.key ?? null,
        stream: t?.stream?.id ?? null,
        layers: t ? t.layers.map((l, i) => ({ id: l.id, layer: l.layer, level: (t.pending?.levels ?? t.levels)[i] ?? 0 })) : [],
        bpm: t?.bpm ?? null,
        bar: t && t.bar ? Math.floor(position / t.bar + 1e-9) : 0,
        position,
        loop: t && t.kind === 'loop' ? (t.loop ?? { start: 0, end: t.length }) : null,
        loading: incoming !== null,
        cachedBytes: cache.bytes,
        ducked: stingFader.target < 1 || falling !== null || sceneDuckTo < 1,
        filtered,
      };
    },
    dispose() {
      meterNode.disconnect();
    },
  };
}

export type OstEngine = ReturnType<typeof createOstEngine>;

/** The layers on at an intensity for a piece (the Ensayo forces them). */
export function ostLayersOn(piece: string, intensity: Layer): number[] {
  const layers = ostPieceFiles(piece).map((e) => e.layer);
  const levels = ostLevels(layers, intensity);
  return layers.filter((_, i) => levels[i] === 1);
}
