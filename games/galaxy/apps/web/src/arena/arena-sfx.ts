import { type BeaconState, isLoot, type SimEvent } from '@galaxy/sim';
import { isPersonal } from './personal';
import { sfxOut } from '../audio/mixer';
import { deathTimes, type DeathVariant } from './stage/probe-death';

// Combat sounds (GDD §17.4), synthesised like the scanner's: short, quiet, rate-limited so a swarm never turns into
// noise, and silenced with the same mute switch; through the mixer's effects bus (M8a).

const lastAt: Record<string, number> = {};

let out: AudioNode | null = null;

function tone(kind: string, gap: number, play: (a: AudioContext, t: number) => void): void {
  const bus = sfxOut();
  if (!bus) return;
  out = bus.out;
  const t = bus.ctx.currentTime;
  if (t - (lastAt[kind] ?? -1) < gap) return;
  lastAt[kind] = t;
  play(bus.ctx, t);
}

function blip(a: AudioContext, t: number, from: number, to: number, dur: number, vol: number, type: OscillatorType = 'square'): void {
  const o = a.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(from, t);
  o.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + dur);
  const g = a.createGain();
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(out ?? a.destination);
  o.start(t);
  o.stop(t + dur + 0.02);
}

let noiseBuf: AudioBuffer | null = null;

/**
 * Filtered noise: a band that sweeps from `from` to `to` Hz (whooshes, crunches). `attack` is how long it takes to swell
 * (a whoosh that grows as something falls); by default a soft breath.
 */
function hiss(a: AudioContext, t: number, from: number, to: number, dur: number, vol: number, q = 1.2, attack = Math.min(0.04, dur / 3)): void {
  noiseBuf ??= (() => {
    const b = a.createBuffer(1, Math.floor(a.sampleRate * 0.6), a.sampleRate);
    const d = b.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return b;
  })();
  const src = a.createBufferSource();
  src.buffer = noiseBuf;
  // A long hiss (the death's rumble and breath) outlasts the buffer: it loops instead of stopping short.
  src.loop = true;
  const f = a.createBiquadFilter();
  f.type = 'bandpass';
  f.Q.value = q;
  f.frequency.setValueAtTime(from, t);
  f.frequency.exponentialRampToValueAtTime(Math.max(40, to), t + dur);
  const g = a.createGain();
  // A soft attack, so a dash breathes instead of clicking.
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + Math.min(attack, dur * 0.9));
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(f).connect(g).connect(out ?? a.destination);
  src.start(t);
  src.stop(t + dur + 0.02);
}

/** A tone that rises and swells through an opening low-pass (the probe filling with light before it bursts). */
function swell(a: AudioContext, t: number, from: number, to: number, dur: number, vol: number): void {
  const o = a.createOscillator();
  o.type = 'sawtooth';
  o.frequency.setValueAtTime(from, t);
  o.frequency.exponentialRampToValueAtTime(to, t + dur);
  const f = a.createBiquadFilter();
  f.type = 'lowpass';
  f.frequency.setValueAtTime(300, t);
  f.frequency.exponentialRampToValueAtTime(4000, t + dur);
  const g = a.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + dur * 0.95);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.05);
  o.connect(f).connect(g).connect(out ?? a.destination);
  o.start(t);
  o.stop(t + dur + 0.1);
}

/**
 * My probe's death (probe-death.ts), scheduled whole on the audio clock to its own moments: the killing hit's crack and
 * thump, a tone that rises with the charge into the flash, and the burst (a deep boom, its rumble, a dark chord and the
 * loot's tinkle), then a breath falling into silence with the mosaic. The group's fall is softer and ends on a small
 * chime; a bleed-out fizzes; a player already watching only hears the fall into silence.
 */
export function deathSound(variant: DeathVariant, reduced: boolean): void {
  const s = deathTimes(variant, reduced);
  tone(`death-${variant}`, 0.5, (a, t) => {
    if (variant === 'out') {
      hiss(a, t, 5200, 9000, s.end, 0.03, 3);
      return;
    }
    if (variant === 'solo' || variant === 'fall') {
      const soft = variant === 'fall';
      hiss(a, t, 5200, 500, 0.35, soft ? 0.06 : 0.1, 0.8);
      blip(a, t, 160, 40, 0.5, soft ? 0.08 : 0.13, 'sine');
    }
    if (Number.isFinite(s.flash)) swell(a, t + s.impact, 90, variant === 'fall' ? 330 : 660, Math.max(0.2, s.flash - s.impact), variant === 'fall' ? 0.025 : 0.045);
    if (Number.isFinite(s.flash) && !s.burst) {
      blip(a, t + s.flash, 880, 660, 0.4, 0.03, 'triangle');
      return;
    }
    if (s.burst) {
      const b = t + s.flash;
      blip(a, b, 120, 26, 1.1, 0.2, 'sine');
      blip(a, b, 80, 22, 0.8, 0.06, 'sawtooth');
      hiss(a, b, 2400, 70, 1.2, 0.15, 0.6);
      [440, 523, 659, 880].forEach((hz, k) => blip(a, b + 0.05 + k * 0.03, hz, hz * 0.98, 0.9, 0.025, 'triangle'));
      for (let k = 0; k < 7; k++) blip(a, b + 0.25 + k * 0.07, 1800 + (k % 3) * 400, 2400 + (k % 3) * 400, 0.08, 0.02, 'triangle');
    }
    if (s.end > s.mosaic) hiss(a, t + s.mosaic, 1600, 90, s.end - s.mosaic, 0.05, 0.7, 0.2);
  });
}

/** The Núcleo's fall drone (lote 1.1): a low saw and its sub through a low-pass, trembling, under one level. */
let drone: { ctx: BaseAudioContext; voices: OscillatorNode[]; lfo: OscillatorNode; filter: BiquadFilterNode; level: GainNode; saw: OscillatorNode; start: number } | null = null;
/** Without a frame for this long (a hidden tab stops them), the drone goes quiet by itself. */
const DRONE_WATCH = 0.35;

/**
 * The sound of a Núcleo's fall, set every frame from how far it has gone (0–1), or null when there is none (or the game
 * is paused): a drone that opens up (its low-pass from 200 to 4000 Hz) and trembles faster (2 to 12 Hz) as the light
 * fills the Núcleo, until it bursts. The same drone plays the whole fall; null fades it out.
 */
export function fallSound(progress: number | null): void {
  const bus = sfxOut();
  if (progress === null) {
    if (!drone) return;
    const d = drone;
    drone = null;
    const t = d.ctx.currentTime;
    d.level.gain.cancelScheduledValues(t);
    d.level.gain.setValueAtTime(Math.max(0.0001, d.level.gain.value), t);
    d.level.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);
    for (const o of [...d.voices, d.lfo]) o.stop(t + 0.15);
    return;
  }
  if (!bus) return;
  const k = Math.max(0, Math.min(1, progress));
  const a = bus.ctx;
  const t = a.currentTime;
  if (!drone) {
    const level = a.createGain();
    level.gain.setValueAtTime(0.0001, t);
    const filter = a.createBiquadFilter();
    filter.type = 'lowpass';
    filter.Q.value = 4;
    filter.frequency.setValueAtTime(200, t);
    // The tremble: an LFO on a gain between the filter and the level.
    const trem = a.createGain();
    trem.gain.setValueAtTime(0.7, t);
    const lfo = a.createOscillator();
    lfo.type = 'sine';
    lfo.frequency.setValueAtTime(2, t);
    const depth = a.createGain();
    depth.gain.setValueAtTime(0.3, t);
    lfo.connect(depth).connect(trem.gain);
    const saw = a.createOscillator();
    saw.type = 'sawtooth';
    saw.frequency.setValueAtTime(55, t);
    const sub = a.createOscillator();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(41, t);
    saw.connect(filter);
    sub.connect(filter);
    filter.connect(trem).connect(level).connect(bus.out);
    for (const o of [saw, sub, lfo]) o.start(t);
    drone = { ctx: a, voices: [saw, sub], lfo, filter, level, saw, start: t };
  }
  // Every frame renews its level for a moment only: it rises over its first 0.4 s, holds while frames come, and fades
  // out by itself when they stop (a hidden tab), so it never hums on alone.
  const g = drone.level.gain;
  const up = Math.max(t + 0.02, drone.start + 0.4);
  g.cancelScheduledValues(t);
  g.setValueAtTime(Math.max(0.0001, g.value), t);
  g.exponentialRampToValueAtTime(0.07, up);
  g.setValueAtTime(0.07, up + DRONE_WATCH);
  g.exponentialRampToValueAtTime(0.0001, up + DRONE_WATCH + 0.15);
  drone.filter.frequency.setTargetAtTime(200 + 3800 * k * k, t, 0.08);
  drone.lfo.frequency.setTargetAtTime(2 + 10 * k, t, 0.08);
  drone.saw.frequency.setTargetAtTime(55 + 55 * k, t, 0.08);
}

/** `me`: my probe; a teammate's hit, level-up, pickup or dash is theirs and stays silent here (Nov plan A2). */
export function playEvents(events: readonly SimEvent[], me = 0): void {
  for (const e of events) {
    if (!isPersonal(e, me)) continue;
    switch (e.t) {
      case 'hit':
        tone('hit', 0.05, (a, t) => blip(a, t, e.crit ? 900 : 620, 300, 0.05, 0.035));
        // A jump between enemies («Rayos que se ven», 2026-11-28): a short electric crackle, a bright band of noise that
        // falls with a faint buzz under it; a crowd of jumps in one instant is one crackle.
        if (e.fx !== undefined)
          tone('zap', 0.09, (a, t) => {
            hiss(a, t, 6200, 1900, 0.07, 0.04, 4);
            blip(a, t, 1500, 520, 0.05, 0.012, 'sawtooth');
          });
        break;
      case 'kill':
        tone('kill', 0.06, (a, t) => blip(a, t, 300, 80, 0.09, 0.05, 'triangle'));
        break;
      case 'pickup':
        if (e.kind === 'xp') tone('xp', 0.04, (a, t) => blip(a, t, 1200, 1700, 0.05, 0.025, 'sine'));
        else if (e.kind === 'magnet')
          tone('magnet', 0.3, (a, t) => {
            blip(a, t, 300, 1200, 0.35, 0.05, 'sine');
            hiss(a, t, 400, 2400, 0.4, 0.05, 2);
          });
        else if (e.kind === 'component')
          tone('component', 0.06, (a, t) => {
            blip(a, t, 2400, 2100, 0.05, 0.035, 'triangle');
            blip(a, t + 0.05, 3100, 2900, 0.06, 0.03, 'triangle');
          });
        else tone('coin', 0.05, (a, t) => blip(a, t, 1500, 2300, 0.08, 0.04, 'sine'));
        break;
      case 'dash':
        tone('dash', 0.15, (a, t) => hiss(a, t, 1800, 500, e.kind === 'comet' ? 0.3 : 0.2, 0.07, 0.9));
        break;
      case 'anomaly':
        // A relic's anomaly: the ship's own «error», a crackle of static and two square steps down, then its outcome
        // (thrown aside: a zip; a freeze: an icy hiss; a strike: a zap).
        tone('anomaly', 0.25, (a, t) => {
          for (const [d, hz] of [
            [0, 3200],
            [0.035, 1400],
            [0.06, 2600],
          ] as const)
            hiss(a, t + d, hz, hz * 0.9, 0.03, 0.06, 8);
          blip(a, t + 0.02, 660, 640, 0.05, 0.03);
          blip(a, t + 0.08, 440, 420, 0.06, 0.03);
          if (e.what === 'blink') hiss(a, t + 0.05, 3000, 400, 0.14, 0.06, 1.4);
          else if (e.what === 'freeze') hiss(a, t + 0.06, 5200, 2400, 0.3, 0.05, 3);
          else blip(a, t + 0.06, 1800, 160, 0.12, 0.035, 'sawtooth');
        });
        break;
      case 'telegraph':
        // A blast's fuse (2026-11-14): beeps closer and closer together until it goes off.
        if (e.kind === 'explode') {
          const d = e.ticks / 60;
          tone('fuse', 0.3, (a, t) => [0, 0.4, 0.65, 0.82, 0.93].forEach((f) => blip(a, t + f * d, 1250, 1150, 0.05, 0.028)));
        }
        // Lote 1.1 (SIM 1.23.0): each new attack of a Núcleo has its own warning sound. A pulse: a deep hum that sinks
        // while it gathers, then a whoosh that rushes in.
        if (e.kind === 'gravity') {
          const gather = (e.arc ?? 0) / 60;
          tone('well', 0.5, (a, t) => {
            blip(a, t, 140, 55, Math.max(0.3, gather + 0.2), 0.07, 'sine');
            hiss(a, t + gather, 300, 2600, 0.45, 0.06, 1.4, 0.3);
          });
        }
        // Replicas: a shimmer, one ghostly note for each of them, rising.
        if (e.kind === 'shadows')
          tone('shadows', 0.4, (a, t) => {
            hiss(a, t, 5200, 2600, 0.22, 0.04, 6);
            for (let k = 0; k <= (e.count ?? 2); k++) blip(a, t + k * 0.07, 520 + k * 130, 500 + k * 130, 0.18, 0.025, 'triangle');
          });
        // A cross: an electric charge that climbs until it fires.
        if (e.kind === 'cross') {
          const d = e.ticks / 60;
          tone('cross', 0.5, (a, t) => {
            blip(a, t, 180, 720, Math.max(0.2, d), 0.03, 'sawtooth');
            hiss(a, t + d * 0.6, 1200, 5200, d * 0.4 + 0.05, 0.04, 3, d * 0.35);
          });
        }
        // A rain: a target's quick double ping (one for a burst of them).
        if (e.kind === 'rain')
          tone('rain', 0.18, (a, t) => {
            blip(a, t, 1650, 1600, 0.04, 0.025, 'sine');
            blip(a, t + 0.06, 1950, 1900, 0.04, 0.02, 'sine');
          });
        break;
      case 'bossCombo':
        // Lote 1.1: a Núcleo chains two attacks: two hard stabs, the second higher.
        tone('combo', 0.4, (a, t) => {
          blip(a, t, 330, 300, 0.09, 0.06, 'square');
          blip(a, t + 0.09, 495, 470, 0.14, 0.06, 'square');
          hiss(a, t + 0.09, 2400, 900, 0.16, 0.04, 2);
        });
        break;
      case 'blast':
        // It goes off: a deep thump, a crack and a rumble of debris.
        tone('blast', 0.08, (a, t) => {
          blip(a, t, 150, 36, 0.5, 0.16, 'sine');
          blip(a, t, 95, 30, 0.32, 0.05, 'sawtooth');
          hiss(a, t, 1600, 110, 0.55, 0.13, 0.7);
        });
        break;
      case 'propBreak':
        tone('prop', 0.05, (a, t) => {
          hiss(a, t, 900, 180, 0.16, 0.08, 1.6);
          blip(a, t, 220, 90, 0.1, 0.035, 'triangle');
        });
        break;
      case 'hurt':
        tone('hurt', 0.12, (a, t) => blip(a, t, 180, 60, 0.18, 0.09, 'sawtooth'));
        break;
      case 'levelUp':
        tone('level', 0.3, (a, t) => [523, 659, 784, 1047].forEach((hz, k) => blip(a, t + k * 0.06, hz, hz, 0.14, 0.05, 'triangle')));
        break;
      case 'bossSpawn':
        tone('boss', 1, (a, t) => [0, 0.45].forEach((d) => blip(a, t + d, 110, 70, 0.4, 0.09, 'sawtooth')));
        break;
      case 'bossDown':
        // Lote 1.1: the killing blow cracks and the field goes still (a bright crack over a deep thump).
        tone('coreCrack', 0.5, (a, t) => {
          hiss(a, t, 6800, 700, 0.3, 0.12, 0.8);
          blip(a, t, 190, 38, 0.55, 0.14, 'sine');
          blip(a, t, 1400, 240, 0.12, 0.03, 'sawtooth');
        });
        break;
      case 'dissolve':
        // Its fauna coming undone: a soft fizz, once for a crowd.
        tone('dissolve', 0.14, (a, t) => hiss(a, t, 3600, 8200, 0.1, 0.025, 3));
        break;
      case 'coreBurst':
        // The burst: a deep boom, its rumble, and a bright major chord shimmering over it.
        tone('coreBurst', 0.5, (a, t) => {
          blip(a, t, 130, 28, 1, 0.2, 'sine');
          blip(a, t, 85, 24, 0.7, 0.06, 'sawtooth');
          hiss(a, t, 2600, 80, 1.1, 0.16, 0.6);
          [523, 659, 784, 1047, 1319].forEach((hz, k) => blip(a, t + 0.05 + k * 0.03, hz, hz * 1.01, 0.9, 0.03, 'triangle'));
        });
        break;
      case 'frost':
        // Stepping on the Escarcha's ice: a short crunch.
        if (e.on)
          tone('frost', 0.25, (a, t) => {
            hiss(a, t, 2600, 1100, 0.09, 0.05, 2.5);
            hiss(a, t + 0.03, 5400, 3000, 0.05, 0.03, 5);
          });
        break;
      case 'beaconOpen':
        // The beacon falls from the sky (plan del lote 1.1; stage/beacon.ts): a whoosh that swells and a whistle that
        // drops as its shaft falls (0.35 s), a thump and a crunch where it lands, a tick for each segment of its pad as
        // it unfolds, and a bright chime once it is up.
        tone('beacon', 1, (a, t) => {
          hiss(a, t, 500, 4200, 0.4, 0.085, 1.1, 0.3);
          blip(a, t, 1800, 600, 0.35, 0.02, 'sine');
          blip(a, t + 0.35, 150, 45, 0.4, 0.16, 'sine');
          hiss(a, t + 0.35, 1400, 200, 0.28, 0.07, 0.8);
          for (let k = 0; k < 12; k++) blip(a, t + 0.39 + k * 0.045, 880 + k * 55, 900 + k * 55, 0.05, 0.018, 'triangle');
          blip(a, t + 0.95, 1568, 1568, 1.6, 0.055, 'sine');
          blip(a, t + 0.96, 2349, 2349, 1.2, 0.025, 'sine');
          blip(a, t + 0.97, 3136, 3136, 0.7, 0.012, 'sine');
          blip(a, t + 0.95, 784, 784, 0.5, 0.03, 'triangle');
        });
        break;
      case 'extracted':
        // The lift-off: a whoosh rising up the column and a tone sweeping up under the old bright arpeggio, then a high
        // shimmer.
        tone('extract', 1, (a, t) => {
          hiss(a, t, 300, 5200, 1, 0.09, 0.9, 0.18);
          blip(a, t, 220, 880, 0.9, 0.05, 'sine');
          [523, 784, 1047, 1568].forEach((hz, k) => blip(a, t + 0.18 + k * 0.09, hz, hz, 0.32, 0.055, 'triangle'));
          blip(a, t + 0.5, 2093, 2093, 1.2, 0.02, 'sine');
        });
        break;
      case 'worldEvent':
        // In-run events (2026-11-16): a radar ping when one comes, a bright cascade when it pays, a falling tone when
        // it is lost.
        // A hazard (2026-11-16) sounds its alarm instead: two low steps, twice.
        if (e.what === 'appear' && !isLoot(e.kind)) tone('hazard', 0.8, (a, t) => [0, 0.18, 0.36, 0.54].forEach((d, k) => blip(a, t + d, k % 2 ? 330 : 440, k % 2 ? 320 : 430, 0.14, 0.05, 'square')));
        else if (e.what === 'appear') tone('event', 0.5, (a, t) => [0, 0.16].forEach((d) => blip(a, t + d, 1320, 1240, 0.12, 0.04, 'sine')));
        else if (e.what === 'done' && isLoot(e.kind)) tone('eventDone', 0.4, (a, t) => [659, 880, 1175, 1568, 2093].forEach((hz, k) => blip(a, t + k * 0.05, hz, hz * 1.02, 0.12, 0.045, 'triangle')));
        else if (e.what === 'fail') tone('eventFail', 0.4, (a, t) => blip(a, t, 520, 220, 0.3, 0.04, 'triangle'));
        break;
      default:
        break;
    }
  }
}

/** Where the beacon's hold is: seconds left (whole, rounded up) and segments filled, of the one it belongs to. */
interface BeaconCount {
  x: number;
  y: number;
  second: number;
  segment: number;
}

/** The notes the segments ring as they fill, rising (semitones over C5: a major pentatonic over two octaves). */
const SEGMENT_STEPS = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24, 26] as const;

/** The beacon's sounds while it is held: a chime per segment filled, and a tick per second over its last ones. */
export interface BeaconClock {
  /**
   * The simulation's beacon after a step (null: none). `sound` false (co-op catching up) keeps count without sounding,
   * so nothing is owed once it is live again.
   */
  update(beacon: Pick<BeaconState, 'x' | 'y' | 't' | 'hold' | 'holdNeeded'> | null, sound?: boolean): void;
}

/**
 * The beacon's clock for one run (plan del lote 1.1, PR4; stage/beacon.ts draws the same moments): every segment of
 * its pad that fills rings a note higher, and over its last 10 s it ticks once a second, sharper over the last 3. A
 * beacon that just appeared starts counting from where it is, silent.
 */
export function createBeaconClock(): BeaconClock {
  let last: BeaconCount | null = null;
  return {
    update(beacon, sound = true) {
      if (!beacon) {
        last = null;
        return;
      }
      const second = Math.ceil(beacon.t / 60);
      const segment = beacon.holdNeeded > 0 ? Math.min(12, Math.floor((beacon.hold / beacon.holdNeeded) * 12 + 1e-6)) : 0;
      if (sound && last && last.x === beacon.x && last.y === beacon.y) {
        if (second < last.second && second >= 1 && second <= 10) {
          const sharp = second <= 3;
          tone('beaconTick', 0.4, (a, t) => blip(a, t, sharp ? 1650 : 1250, sharp ? 1550 : 1150, 0.05, 0.028));
        }
        if (segment > last.segment) {
          const hz = 523.25 * 2 ** (SEGMENT_STEPS[Math.max(0, Math.min(11, segment - 1))]! / 12);
          tone('beaconSegment', 0.1, (a, t) => {
            blip(a, t, hz, hz, 0.22, 0.03, 'triangle');
            blip(a, t, hz * 2, hz * 2, 0.14, 0.012, 'sine');
          });
        }
      }
      last = { x: beacon.x, y: beacon.y, second, segment };
    },
  };
}
