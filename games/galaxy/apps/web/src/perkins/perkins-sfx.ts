import { getSettings, sfxOut } from '../audio/mixer';

// PERKINS's sounds (tutorial v2, the approved demo): soft, short and a little echoed, «chill» like the rest of the
// game. Synthesised on the effects bus (its volume and the mute for all apply). His voice (the blip when a card
// appears, the faint tick while he types, a chip popping in, «Siguiente») follows the interface's sounds switch in
// Ajustes; the chapter's chord, the tutorial's end and the station's moments (a resource flying to the bar, collecting,
// the rushed refinery) play whenever effects do.

export type PerkinsSound = 'appear' | 'tick' | 'pop' | 'next' | 'chapter' | 'finish' | 'radio' | 'alert' | 'cut' | 'fly' | 'collect' | 'rush';

// Lote 1.1: his channel in a run (arena/hud/Comms.tsx) blips for each alert and crackles when an alert cuts his radio.
const VOICE: ReadonlySet<PerkinsSound> = new Set(['appear', 'tick', 'pop', 'next', 'radio', 'alert', 'cut']);
/** The shortest gap between two of a kind, in seconds (the typing tick above all). */
const GAP: Partial<Record<PerkinsSound, number>> = { tick: 0.05, pop: 0.06, appear: 0.15, next: 0.08, alert: 0.25, cut: 0.15 };
const last: Partial<Record<PerkinsSound, number>> = {};

/** An echo shared by every sound of a context: a short delay, fed back through a low-pass. */
const echoes = new WeakMap<AudioContext, GainNode>();
function echo(ctx: AudioContext, out: AudioNode): GainNode {
  let send = echoes.get(ctx);
  if (send) return send;
  send = ctx.createGain();
  send.gain.value = 0.5;
  const delay = ctx.createDelay();
  delay.delayTime.value = 0.19;
  const feedback = ctx.createGain();
  feedback.gain.value = 0.28;
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = 2600;
  send.connect(delay);
  delay.connect(lp);
  lp.connect(feedback);
  feedback.connect(delay);
  lp.connect(out);
  echoes.set(ctx, send);
  return send;
}

interface Bus {
  ctx: AudioContext;
  out: AudioNode;
  wet: AudioNode;
}

function tone(b: Bus, f: number, t: number, dur: number, { type = 'sine' as OscillatorType, gain = 0.05, send = 0.35, to = 0, attack = 0.006 } = {}): void {
  const o = b.ctx.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(f, t);
  if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur * 0.8);
  const g = b.ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g);
  g.connect(b.out);
  if (send) {
    const s = b.ctx.createGain();
    s.gain.value = send;
    g.connect(s);
    s.connect(b.wet);
  }
  o.start(t);
  o.stop(t + dur + 0.05);
}

/** A breath of filtered noise sweeping from one band to another. */
function air(b: Bus, t: number, dur: number, { gain = 0.02, from = 800, to = 3000, q = 1.2 } = {}): void {
  const len = Math.max(1, Math.ceil(b.ctx.sampleRate * dur));
  const buf = b.ctx.createBuffer(1, len, b.ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
  const src = b.ctx.createBufferSource();
  src.buffer = buf;
  const f = b.ctx.createBiquadFilter();
  f.type = 'bandpass';
  f.Q.value = q;
  f.frequency.setValueAtTime(from, t);
  f.frequency.exponentialRampToValueAtTime(to, t + dur);
  const g = b.ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + dur * 0.3);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(f);
  f.connect(g);
  g.connect(b.out);
  const s = b.ctx.createGain();
  s.gain.value = 0.3;
  g.connect(s);
  s.connect(b.wet);
  src.start(t);
}

const SOUNDS: Record<PerkinsSound, (b: Bus, t: number) => void> = {
  appear: (b, t) => {
    air(b, t, 0.08, { gain: 0.012, from: 2500, to: 4000 });
    tone(b, 740, t + 0.02, 0.16, { gain: 0.045, to: 1110 });
    tone(b, 1480, t + 0.09, 0.22, { gain: 0.02 });
  },
  tick: (b, t) => tone(b, 2000 + Math.random() * 500, t, 0.025, { type: 'triangle', gain: 0.008, send: 0 }),
  pop: (b, t) => tone(b, 620, t, 0.12, { gain: 0.04, to: 980, send: 0.2 }),
  next: (b, t) => {
    tone(b, 1046.5, t, 0.18, { gain: 0.04 });
    tone(b, 1318.5, t + 0.07, 0.28, { gain: 0.035 });
  },
  chapter: (b, t) => {
    [784, 987.77, 1174.66, 1567.98].forEach((f, i) => tone(b, f, t + i * 0.07, 0.5, { gain: 0.03 }));
  },
  finish: (b, t) => {
    [523.25, 659.25, 783.99, 987.77, 1174.66, 1567.98].forEach((f, i) => {
      tone(b, f, t + i * 0.075, 0.7, { gain: 0.03 });
      tone(b, f / 2, t + i * 0.075, 0.5, { type: 'triangle', gain: 0.012, send: 0.5 });
    });
  },
  radio: (b, t) => {
    air(b, t, 0.18, { gain: 0.02, from: 1200, to: 5000, q: 0.8 });
    tone(b, 880, t + 0.12, 0.12, { gain: 0.03 });
    tone(b, 1320, t + 0.19, 0.16, { gain: 0.025 });
  },
  // A short bright click with a falling chirp: something to look at, under the run's own sounds.
  alert: (b, t) => {
    air(b, t, 0.035, { gain: 0.03, from: 3200, to: 3000, q: 2.5 });
    tone(b, 1240, t, 0.07, { type: 'triangle', gain: 0.035, to: 980, send: 0.2 });
  },
  // The radio dropping out: a burst of static sweeping down.
  cut: (b, t) => air(b, t, 0.14, { gain: 0.025, from: 900, to: 300, q: 0.7 }),
  fly: (b, t) => air(b, t, 0.35, { gain: 0.018, from: 600, to: 3200 }),
  collect: (b, t) => {
    [1318.5, 1568, 1760, 2093, 2637].forEach((f, i) => tone(b, f, t + i * 0.055, 0.22, { gain: 0.028, type: 'triangle' }));
  },
  rush: (b, t) => {
    air(b, t, 1.8, { gain: 0.03, from: 300, to: 3500, q: 2 });
    tone(b, 220, t, 1.8, { type: 'sawtooth', gain: 0.012, to: 880, send: 0.2 });
    for (let i = 0; i < 10; i++) tone(b, 1200 + i * 90, t + 0.15 + i * 0.16, 0.08, { type: 'triangle', gain: 0.012, send: 0.1 });
  },
};

/** Plays one of PERKINS's sounds (nothing when muted, at zero, his voice switched off, or too soon after the last). */
export function playPerkins(kind: PerkinsSound): void {
  if (VOICE.has(kind) && !getSettings().ui) return;
  const bus = sfxOut();
  if (!bus) return;
  const { ctx, out } = bus;
  const t = ctx.currentTime;
  const gap = GAP[kind];
  if (gap !== undefined && t - (last[kind] ?? -1) < gap) return;
  last[kind] = t;
  try {
    SOUNDS[kind]({ ctx, out, wet: echo(ctx, out) }, t);
  } catch {
    // A browser without some node: silence, never an error in the tutorial.
  }
}
