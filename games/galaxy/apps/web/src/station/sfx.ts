import { getSettings, sfxOut } from '../audio/mixer';
import { tone } from '../audio/synth';
import { LIGHTUP } from './lightup';

// The station's repair (lote 1.1, PR8; the approved demo): a power-up synth (a low hum that rises while the lights come
// on, then a filtered sweep as the band of light wipes the room in) and a note for each light, in C major pentatonic
// and higher as they go, so they are always in tune with the level-up's chord that crowns it (workshop/sfx.ts
// `playLevelUp`). On the effects bus (its volume and the mute apply), synthesised.

/** C major pentatonic from G4 up: the lights climb it. */
const PENTA = [392, 440, 523.25, 587.33, 659.25, 783.99, 880, 1046.5, 1174.66, 1318.51, 1567.98, 1760, 2093];

/** A voice that swells in (`attack` s), glides from `from` to `to` Hz and fades, through a low-pass that opens. */
function swell(ctx: AudioContext, out: AudioNode, t: number, { from, to, dur, vol, attack, type = 'sawtooth', lp = [400, 3000] }: { from: number; to: number; dur: number; vol: number; attack: number; type?: OscillatorType; lp?: [number, number] }): void {
  const o = ctx.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(from, t);
  o.frequency.exponentialRampToValueAtTime(to, t + dur * 0.9);
  const f = ctx.createBiquadFilter();
  f.type = 'lowpass';
  f.frequency.setValueAtTime(lp[0], t);
  f.frequency.exponentialRampToValueAtTime(lp[1], t + dur * 0.9);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(vol, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(f).connect(g).connect(out);
  o.start(t);
  o.stop(t + dur + 0.02);
}

/** A breath of noise through a band-pass that sweeps up (the band of light). */
function whoosh(ctx: AudioContext, out: AudioNode, t: number, dur: number, vol: number): void {
  const len = Math.max(1, Math.floor(ctx.sampleRate * dur));
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
  const src = ctx.createBufferSource();
  src.buffer = buf;
  const f = ctx.createBiquadFilter();
  f.type = 'bandpass';
  f.Q.value = 1.5;
  f.frequency.setValueAtTime(900, t);
  f.frequency.exponentialRampToValueAtTime(7000, t + dur);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(vol, t + dur * 0.2);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(f).connect(g).connect(out);
  src.start(t);
}

/** The repair starting: the hum while the lights come on, then the sweep with the band of light (at `LIGHTUP.sweep`). */
export function playPowerUp(): void {
  const bus = sfxOut();
  if (!bus || getSettings().muted) return;
  const { ctx, out } = bus;
  const t = ctx.currentTime;
  swell(ctx, out, t, { from: 55, to: 110, dur: 1.5, vol: 0.045, attack: 0.3, lp: [180, 700] });
  const s = t + LIGHTUP.sweep;
  swell(ctx, out, s, { from: 160, to: 1320, dur: 0.6, vol: 0.05, attack: 0.08, lp: [500, 5200] });
  whoosh(ctx, out, s, 0.6, 0.04);
}

/** The `i`-th light turning on: a short square blip and its octave, a step up the pentatonic each time. */
export function playLightOn(i: number): void {
  const bus = sfxOut();
  if (!bus || getSettings().muted) return;
  const { ctx, out } = bus;
  const t = ctx.currentTime;
  const hz = PENTA[Math.max(0, Math.min(PENTA.length - 1, i))]!;
  tone(ctx, out, t, hz, hz, 0.07, 0.035, 'square');
  tone(ctx, out, t + 0.01, hz * 2, hz * 2, 0.12, 0.02, 'sine');
}
