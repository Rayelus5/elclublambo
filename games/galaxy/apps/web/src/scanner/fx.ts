import { atLeast, TIERS, type Tier } from '@galaxy/shared';
import { tierHex } from '../a11y/color-vision';
import { getPrefs } from '../settings/prefs';

// The reveal's burst (open beta), as pure data so it is tested and the stage only draws it: sparks from the card,
// confetti from rare up (raining from the top on epic and legendary), rings of light, a flash for epic and
// legendary, and a shake for legendary. The «Mítica» (plan «rareza Mítica» M1) has all of the legendary's and more, in
// the four iridescent tones of its card; and (M2) a single flash that sweeps through those four tones, twice the beams
// and a longer shake — never a brighter flash nor a stronger shake. The same pull always bursts the same way: a seeded
// generator, no Math.random.

export interface Particle {
  kind: 'spark' | 'confetti';
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** Seconds lived, and how many it lives. */
  life: number;
  max: number;
  size: number;
  color: string;
  rot: number;
  vr: number;
}

export interface Ring {
  x: number;
  y: number;
  /** Seconds after the burst it starts, and how long it grows. */
  delay: number;
  max: number;
  color: string;
}

export interface Burst {
  particles: Particle[];
  rings: Ring[];
  /** Opacity of the flash over the screen (0: none). */
  flash: number;
  /** How long the flash lasts (one rise and one fade, never a strobe). */
  flashMs: number;
  /** The tones a Mítica's flash sweeps through, once (none: the flash takes the tier's colour). */
  flashTones: readonly string[];
  shake: boolean;
  /** How long the stage shakes (0: it does not). The amplitude is the same for every tier that shakes. */
  shakeMs: number;
  /** Sets of light beams turning behind the card: 0, 1 from epic, 2 for a Mítica (twice the beams). */
  beams: number;
}

/** The four tones of a Mítica's iridescent frame (styles/app.css --color-iris-1…4), in the order they turn. */
export const IRIS_TONES = ['#ff4fd8', '#6fe3ff', '#ffc94a', '#b39dff'] as const;

/** Sets of beams behind a card of `tier`: a Mítica's are doubled (plan «rareza Mítica» M2). */
export function beamsFor(tier: Tier): number {
  return tier === 'mythic' ? 2 : atLeast(tier, 'epic') ? 1 : 0;
}

/** The legendary's shake (ms); a Mítica's lasts twice as long, with the same amplitude. */
export const SHAKE_MS = 450;
const MYTHIC_SHAKE_MS = 900;
const FLASH_MS = 700;
const MYTHIC_FLASH_MS = 900;

/** Each rarity's colours, from the tier tokens of the design system (and white). */
export const TIER_COLORS: Record<Tier, string[]> = {
  common: ['#c9d0ea', '#ffffff'],
  uncommon: ['#45e3a6', '#bfffe6', '#ffffff'],
  rare: ['#6fb7ff', '#bfe3ff', '#ffffff', '#45e3a6'],
  epic: ['#b39dff', '#e3d9ff', '#ff6b7a', '#ffffff'],
  legendary: ['#ffc94a', '#fff1b8', '#ff9d2e', '#ffffff', '#ff6b7a'],
  // Its solid colour first (it follows the colour-blind palettes), then the iridescent frame's four tones and white.
  mythic: ['#ff4fd8', '#ff4fd8', '#6fe3ff', '#ffc94a', '#b39dff', '#ffffff'],
};

const SPEC: { sparks: number; confetti: number; rings: number; flash: number }[] = [
  { sparks: 24, confetti: 0, rings: 0, flash: 0 },
  { sparks: 40, confetti: 0, rings: 1, flash: 0 },
  { sparks: 60, confetti: 40, rings: 1, flash: 0 },
  { sparks: 90, confetti: 90, rings: 2, flash: 0.35 },
  { sparks: 140, confetti: 170, rings: 3, flash: 0.7 },
  // Mythic: more than a legendary, never a brighter flash (photosensitivity).
  { sparks: 180, confetti: 220, rings: 4, flash: 0.7 },
];

/** mulberry32 seeded from a string (FNV-1a). */
function seeded(seed: string): () => number {
  let h = 0x811c9dc5;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 0x01000193) >>> 0;
  let a = h || 1;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Where a burst starts and what it is painted with, when it is not a reveal's card (the station's repair, PR8). */
export interface BurstOptions {
  /** The point it bursts from, in screen px (default: where the reveal's card lands). */
  at?: { x: number; y: number };
  /** Its colours, the first one the rings' (default: the tier's). */
  colors?: readonly string[];
}

/**
 * The burst of a pull of `tier` (seeded by the pull), for a screen of `w`×`h`, centred where the card lands; or, with
 * `opts`, from another point and in other colours, with the tier's amounts (the station's repair, lote 1.1 PR8).
 */
export function burstFor(tier: Tier, seed: string, w: number, h: number, opts: BurstOptions = {}): Burst {
  const t = TIERS.indexOf(tier);
  const spec = SPEC[t] ?? SPEC[0]!;
  const r = seeded(`${seed}:${tier}`);
  // Its tier's colour as the player sees it (the colour-blind palettes, plan «escáner pro», part C), then its accents.
  const colors = opts.colors && opts.colors.length > 0 ? [...opts.colors] : [tierHex(tier, getPrefs().colorVision), ...TIER_COLORS[tier].slice(1)];
  const pick = () => colors[Math.floor(r() * colors.length)]!;
  const cx = opts.at?.x ?? w / 2;
  const cy = opts.at?.y ?? h * 0.46;
  const particles: Particle[] = [];
  for (let i = 0; i < spec.sparks; i++) {
    const a = r() * Math.PI * 2;
    const speed = (180 + r() * 420) * (1 + t * 0.25);
    particles.push({ kind: 'spark', x: cx, y: cy, vx: Math.cos(a) * speed, vy: Math.sin(a) * speed - 140, life: 0, max: 0.6 + r() * 0.8, size: 2 + Math.floor(r() * 3), color: pick(), rot: 0, vr: 0 });
  }
  for (let i = 0; i < spec.confetti; i++) {
    // Rare: a fountain from the card. Epic and better: half of it rains from above the whole screen.
    const rain = atLeast(tier, 'epic') && i % 2 === 1;
    const a = -Math.PI / 2 + (r() - 0.5) * 1.6;
    const speed = 380 + r() * 420;
    particles.push({
      kind: 'confetti',
      x: rain ? r() * w : cx + (r() - 0.5) * 40,
      y: rain ? -20 - r() * h * 0.4 : cy,
      vx: rain ? (r() - 0.5) * 80 : Math.cos(a) * speed,
      vy: rain ? 120 + r() * 160 : Math.sin(a) * speed,
      life: 0,
      max: 2.2 + r() * 1.2,
      size: 6 + Math.floor(r() * 5),
      color: pick(),
      rot: r() * Math.PI,
      vr: (r() - 0.5) * 10,
    });
  }
  const rings: Ring[] = Array.from({ length: spec.rings }, (_, i) => ({ x: cx, y: cy, delay: i * 0.12, max: 0.8, color: colors[0]! }));
  const mythic = tier === 'mythic';
  const shakes = atLeast(tier, 'legendary');
  return {
    particles,
    rings,
    flash: spec.flash,
    flashMs: spec.flash > 0 ? (mythic ? MYTHIC_FLASH_MS : FLASH_MS) : 0,
    flashTones: mythic ? [...IRIS_TONES] : [],
    shake: shakes,
    shakeMs: shakes ? (mythic ? MYTHIC_SHAKE_MS : SHAKE_MS) : 0,
    beams: beamsFor(tier),
  };
}

/** `dt` seconds later: everything moves, sparks fall fast and slow down, confetti drifts and turns; the spent go. */
export function stepParticles(ps: readonly Particle[], dt: number): Particle[] {
  const out: Particle[] = [];
  for (const p of ps) {
    const spark = p.kind === 'spark';
    const drag = (spark ? 0.985 : 0.99) ** (dt * 60);
    const q: Particle = {
      ...p,
      life: p.life + dt,
      x: p.x + p.vx * dt,
      y: p.y + p.vy * dt,
      vx: p.vx * drag,
      vy: p.vy * (spark ? 1 : drag) + (spark ? 520 : 140) * dt,
      rot: p.rot + p.vr * dt,
    };
    if (q.life < q.max) out.push(q);
  }
  return out;
}
