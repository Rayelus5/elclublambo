import { ditherRing, type Paint } from './arsenal-fx';
import { ditherAt, disc, glow, ring, STAR_GOLD, STAR_HEART, streak } from './player-fx';

// The relics' phenomena in the run (beta 1.2; DESIGN_SYSTEM §8 quater, «Lenguaje visual de los ataques»): a supernova
// relic going off around its probe. The owner found its old gold ring «simple y minimalista»; it now reads as a star
// exploding, bigger and rarer than any weapon's blast, in the player's language (white, Solar gold, the element's light;
// never the enemies' red, orange only as burn's with its white heart). In order, over SUPERNOVA_LIFE seconds:
// - a white-hot flash at its heart;
// - a four-point star flare (and four short diagonals), white at the heart, gold at the tips;
// - two shock rings racing out to its reach, a white front and a gold one behind it, each trailing dithered light;
// - a halo in its element's light (gold without one) that fades slowly where it went off.
// Its sparks and debris fly out from weapon-fx.ts (the particle budget's). It never shakes the screen: it goes off too
// often. A teammate's leaves out the diagonals, the dithered light and half the halo (fewer texels, the same reading).
// Reduced motion: nothing flickers or turns here; the kit halves its particles.

/** How long a supernova's look lasts (seconds): longer than its area's 24 ticks, its halo fading after. */
export const SUPERNOVA_LIFE = 1.3;
/** The flash at its heart, the star flare, and when its halo is brightest (seconds). */
const FLASH = 0.22;
const FLARE = 0.42;
const HALO_PEAK = 0.3;

const TAU = Math.PI * 2;
const WHITE = 0xffffff;
const GOLD_DEEP = 0xc98a1e;
/** A star flare's arm: white at the heart to gold at its tips. */
const FLARE_COLS = [WHITE, STAR_HEART, STAR_GOLD] as const;
const easeOut = (k: number) => 1 - (1 - k) ** 3;
const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);

/**
 * A ring of the halo's shell with `dens` of its texels lit, its dither shifted by `phase` (so the shell's rings, a texel
 * or two apart, do not line up into bars where they run along the grid).
 */
function shell(b: Paint['over']['add'], x: number, y: number, r: number, color: number, a: number, dens: number, phase: number): void {
  if (a <= 0 || dens <= 0 || r < 1) return;
  const n = Math.ceil(TAU * r);
  const sx = phase * 5;
  const sy = phase * 3;
  for (let i = 0; i < n; i++) {
    const t = (i / n) * TAU;
    const qx = Math.round(x + Math.cos(t) * r);
    const qy = Math.round(y + Math.sin(t) * r);
    if (ditherAt(qx + sx, qy + sy) < dens) b.put(qx, qy, color, a);
  }
}

/**
 * A shock ring born `delay` seconds in, reaching `reach` after `grow` more and gone at `end`: a solid front in `front`
 * and (yours) a dithered band of `trail` inside it.
 */
function shock(p: Paint, x: number, y: number, reach: number, age: number, delay: number, grow: number, end: number, front: number, trail: number): void {
  const t = age - delay;
  if (t < 0 || age >= end) return;
  const r = reach * (0.12 + 0.88 * easeOut(clamp01(t / grow)));
  const fade = age < grow + delay ? 1 : clamp01(1 - (age - grow - delay) / (end - grow - delay));
  const a = fade * p.A;
  const b = p.over.add;
  ring(b, x, y, r, front, a, t < grow * 0.6 ? 2 : 1);
  if (!p.mine) return;
  ditherRing(b, x, y, r - 2, trail, 0.8 * a, 0.75 * fade);
  ditherRing(b, x, y, r - 3.5, trail, 0.6 * a, 0.45 * fade);
  ditherRing(b, x, y, r - 5.5, trail, 0.4 * a, 0.2 * fade);
}

/**
 * A supernova at (x, y) of reach `R` (the area's real radius), `age` seconds in: its flash, its star flare, its two shock
 * rings and its halo in `halo` (its element's light, or gold). Light that adds up, over the fauna; nothing turns or
 * flickers, so reduced motion draws it the same.
 */
export function supernovaLook(p: Paint, x: number, y: number, R: number, age: number, halo: number): void {
  if (age < 0 || age >= SUPERNOVA_LIFE || R < 4) return;
  const L = p.over.add;
  const A = p.A;
  const mine = p.mine;
  // The halo first, under the rest of its light: a dithered shell in its element's light, brightest at its rim, filling
  // in as the rings pass and fading slowly where it went off.
  if (age > 0.08) {
    const rise = clamp01((age - 0.08) / (HALO_PEAK - 0.08));
    const fall = age < HALO_PEAK ? 1 : (1 - (age - HALO_PEAK) / (SUPERNOVA_LIFE - HALO_PEAK)) ** 1.2;
    const a = rise * fall * A;
    // Its shell: dithered rings every two texels through its outer quarter, sparse inside and dense at the rim (a
    // teammate's, every four through its outer tenth).
    const from = mine ? 0.74 : 0.9;
    const stepF = (mine ? 2 : 4) / R;
    let n = 0;
    for (let f = from; f <= 1.0001; f += stepF) {
      const u = (f - from) / (1 - from);
      shell(L, x, y, R * f, halo, Math.min(1, 1.1 * a), (0.06 + 0.6 * u * u) * Math.min(1, 0.4 + a), n++);
    }
    glow(L, x, y, Math.max(3, R * (mine ? 0.2 : 0.14)), halo, 0.45 * a);
  }
  // The white-hot flash at its heart.
  if (age < FLASH) {
    const k = age / FLASH;
    const a = (1 - k) ** 1.3 * A;
    glow(L, x, y, R * (mine ? 0.45 : 0.3) * (0.6 + 0.6 * easeOut(k)), WHITE, a);
    if (mine) glow(L, x, y, R * 0.22, STAR_HEART, a);
    disc(L, x, y, Math.max(3, R * 0.12 * (1 - 0.5 * k)), WHITE, a);
  }
  // The star flare: four long arms and four short diagonals, out fast and back as it fades.
  if (age < FLARE) {
    const k = age / FLARE;
    const len = R * (0.35 + 0.6 * easeOut(Math.min(1, k * 2.5))) * (1 - 0.5 * k);
    const a = (1 - k) ** 1.2 * A;
    for (let q = 0; q < 4; q++) {
      const ang = (q * TAU) / 4;
      streak(L, x, y, ang + Math.PI, len, FLARE_COLS, a);
      // Yours: thicker at the heart (a texel either side for the first part of each arm).
      if (!mine) continue;
      const ox = -Math.sin(ang);
      const oy = Math.cos(ang);
      streak(L, x + ox, y + oy, ang + Math.PI, len * 0.45, FLARE_COLS, a * 0.8);
      streak(L, x - ox, y - oy, ang + Math.PI, len * 0.45, FLARE_COLS, a * 0.8);
    }
    if (mine) for (let q = 0; q < 4; q++) streak(L, x, y, (q * TAU) / 4 + TAU / 8 + Math.PI, len * 0.4, FLARE_COLS, a * 0.7);
  }
  // Two shock rings out to its reach: the white front first, the gold one just behind it.
  shock(p, x, y, R, age, 0, 0.3, 0.55, WHITE, STAR_HEART);
  shock(p, x, y, R * 0.94, age, 0.07, 0.42, 0.8, STAR_GOLD, GOLD_DEEP);
}
