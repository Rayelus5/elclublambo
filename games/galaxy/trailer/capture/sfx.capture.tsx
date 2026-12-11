import { test } from 'vitest';
import { commands } from 'vitest/browser';
import './vt';

// The game's own sound effects for the Season 3 trailer, rendered offline (no speakers, no real time): the arena's
// sounds (apps/web/src/arena/arena-sfx.ts) go through the mixer's effects bus (apps/web/src/audio/mixer.ts), which
// builds its context with `new globalThis.AudioContext()`; here that is an OfflineAudioContext. Each sound plays in
// its own slot (the context is suspended at the slot, the sound triggered, the rendering resumed: the mixer's
// rate limits see the slot's own time), then each slot is cut out, peak-normalised and saved as
// public/s3/sfx/game-<name>.wav (48 kHz, 16-bit stereo). Run it with `tools/capture.sh sfx game`.

const SR = 48000;
const SLOT = 3;

type Ev = Record<string, unknown>;
/** [file name, the events to play, the slot's length in seconds]. */
const SOUNDS: [string, Ev[], number][] = [
  ['frost', [{ t: 'frost', on: true, probe: 0 }], 1],
  ['core-crack', [{ t: 'bossDown' }], 2],
  ['core-burst', [{ t: 'coreBurst' }], 2.5],
  ['blast', [{ t: 'blast' }], 1.5],
  ['kill', [{ t: 'kill' }], 0.5],
  ['crit', [{ t: 'hit', crit: true, probe: 0 }], 0.5],
  ['coin', [{ t: 'pickup', kind: 'coin', probe: 0 }], 0.5],
  ['level', [{ t: 'levelUp', probe: 0 }], 1],
  ['dash', [{ t: 'dash', kind: 'spark', probe: 0 }], 0.8],
];
/** The Núcleo's fall: the drone over its 7 s, set every frame as the game does, then the burst. */
const FALL = 7;

let made: (OfflineAudioContext & { start(): Promise<void> }) | null = null;
const total = SOUNDS.length * SLOT + FALL + SLOT;

class Offline extends OfflineAudioContext {
  constructor() {
    super(2, Math.ceil(SR * total), SR);
    made = this as unknown as typeof made;
  }
  // The mixer calls `void ctx.resume()` on a suspended context: an offline one would refuse until it renders.
  override resume(): Promise<void> {
    return Promise.resolve();
  }
  /** The real resume, after a suspend while rendering. */
  start(): Promise<void> {
    return super.resume();
  }
}

function wav(left: Float32Array, right: Float32Array): Uint8Array {
  let peak = 0;
  for (let i = 0; i < left.length; i++) peak = Math.max(peak, Math.abs(left[i]), Math.abs(right[i]));
  const k = peak > 0 ? 0.7 / peak : 1;
  const n = left.length;
  const out = new DataView(new ArrayBuffer(44 + n * 4));
  const str = (o: number, s: string) => [...s].forEach((c, i) => out.setUint8(o + i, c.charCodeAt(0)));
  str(0, 'RIFF');
  out.setUint32(4, 36 + n * 4, true);
  str(8, 'WAVE');
  str(12, 'fmt ');
  out.setUint32(16, 16, true);
  out.setUint16(20, 1, true);
  out.setUint16(22, 2, true);
  out.setUint32(24, SR, true);
  out.setUint32(28, SR * 4, true);
  out.setUint16(32, 4, true);
  out.setUint16(34, 16, true);
  str(36, 'data');
  out.setUint32(40, n * 4, true);
  for (let i = 0; i < n; i++) {
    out.setInt16(44 + i * 4, Math.round(Math.max(-1, Math.min(1, left[i] * k)) * 32767), true);
    out.setInt16(46 + i * 4, Math.round(Math.max(-1, Math.min(1, right[i] * k)) * 32767), true);
  }
  return new Uint8Array(out.buffer);
}

async function save(path: string, bytes: Uint8Array): Promise<void> {
  const CHUNK = 384 * 1024;
  for (let o = 0; o < bytes.length; o += CHUNK) {
    let bin = '';
    const part = bytes.subarray(o, o + CHUNK);
    for (let i = 0; i < part.length; i++) bin += String.fromCharCode(part[i]);
    await commands.save(path, btoa(bin), o > 0);
  }
}

test('los sonidos del juego para el tráiler de la Temporada 3', async () => {
  (globalThis as { AudioContext?: unknown }).AudioContext = Offline;
  const { playEvents, fallSound } = await import('../../apps/web/src/arena/arena-sfx');
  const play = (evs: Ev[]) => playEvents(evs as unknown as Parameters<typeof playEvents>[0], 0);
  // The first sound builds the context (at time 0).
  play(SOUNDS[0][1]);
  const ctx = made;
  if (!ctx) throw new Error('sin contexto: el mezclador no ha creado el suyo');
  const at = (t: number, fn: () => void) =>
    ctx.suspend(t).then(() => {
      fn();
      void ctx.start();
    });
  const plans: Promise<void>[] = [];
  SOUNDS.slice(1).forEach(([, evs], i) => plans.push(at((i + 1) * SLOT, () => play(evs))));
  const fallAt = SOUNDS.length * SLOT;
  for (let f = 0; f <= FALL * 60; f++) {
    const t = fallAt + f / 60;
    plans.push(at(Math.round(t * SR / 128) * 128 / SR, () => fallSound(f < FALL * 60 ? f / (FALL * 60) : null)));
  }
  const rendered = await ctx.startRendering();
  await Promise.all(plans);
  const L = rendered.getChannelData(0);
  const R = rendered.getChannelData(1);
  const cut = (name: string, from: number, len: number) => save(`../public/s3/sfx/game-${name}.wav`, wav(L.slice(Math.round(from * SR), Math.round((from + len) * SR)), R.slice(Math.round(from * SR), Math.round((from + len) * SR))));
  for (const [i, [name, , len]] of SOUNDS.entries()) await cut(name, i * SLOT, len);
  await cut('fall', fallAt, FALL + 0.3);
});
