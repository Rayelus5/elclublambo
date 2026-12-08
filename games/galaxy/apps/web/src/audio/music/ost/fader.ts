// Equal-power fades for the OST (lote 1.1, PR13): what fades out follows a cosine and what fades in a sine, so two
// pieces (or two layers) crossing keep the same loudness all the way. Drawn as short linear segments (setValueCurveAtTime
// cannot overlap other automation and throws when a fade is turned round). The fader remembers its last fade, so a
// fade turned round halfway carries on from where it was: never a jump, never a click.

const SEGMENTS = 8;

/** The value `x` (0–1) of the way from `from` to `to`: a sine on the way up, a cosine on the way down. */
export function powerShape(from: number, to: number, x: number): number {
  const k = Math.min(1, Math.max(0, x));
  if (to >= from) return from + (to - from) * Math.sin((k * Math.PI) / 2);
  return to + (from - to) * Math.cos((k * Math.PI) / 2);
}

export interface Fader {
  /** Its value at an audio time, by its last fade. */
  valueAt(t: number): number;
  /** Fades from wherever it is at `at` to `to`, over `dur` seconds. */
  fadeTo(to: number, at: number, dur: number): void;
  /** Where it ends up. */
  readonly target: number;
}

export function createFader(param: AudioParam, initial: number): Fader {
  let seg = { from: initial, to: initial, at: 0, dur: 0 };
  param.value = initial;
  const valueAt = (t: number) => (t <= seg.at ? seg.from : seg.dur <= 0 || t >= seg.at + seg.dur ? seg.to : powerShape(seg.from, seg.to, (t - seg.at) / seg.dur));
  return {
    valueAt,
    fadeTo(to, at, dur) {
      const from = valueAt(at);
      const hold = (param as AudioParam & { cancelAndHoldAtTime?: (t: number) => void }).cancelAndHoldAtTime;
      if (typeof hold === 'function') hold.call(param, at);
      else param.cancelScheduledValues(at);
      param.setValueAtTime(from, at);
      if (dur <= 0.005 || Math.abs(to - from) < 1e-6) param.setValueAtTime(to, at);
      else for (let i = 1; i <= SEGMENTS; i++) param.linearRampToValueAtTime(i === SEGMENTS ? to : powerShape(from, to, i / SEGMENTS), at + (dur * i) / SEGMENTS);
      seg = { from, to, at, dur: Math.max(0, dur) };
    },
    get target() {
      return seg.to;
    },
  };
}
