import type { ElementId, WeaponDef, WeaponKind } from '@galaxy/sim';
import type { ColorVisionMode } from '../../a11y/color-vision';
import { stagePalette } from './palette';
import { mixColor } from './zaps';

// The player's weapons look rich and unmistakable (beta 1.2, V1; DESIGN_SYSTEM §8 quater, «Lenguaje visual de los
// ataques»; the demo the owner approved on 2026-12-09). The owner: «que los ataques del jugador tengan visuales más
// desarrollados y profesionales, mientras que los ataques hostiles sigan siendo minimalistas». A weapon's style is pure
// data: which look draws it (player-fx.ts, weapon-fx.ts), the light of its element and its blast's size. The rules:
// - **Colours:** ice, cyan, white and Solar gold, lilac for gravity, tinted by the weapon's element. Never the enemies'
//   red. Orange only for burn, and then always with a white-hot heart.
// - **Colour vision:** an element whose colour is the palette's danger or bad (burn in protan and deutan, the near-red
//   of burn and prism elsewhere) goes towards gold, so the enemies keep their colours to themselves. Leech is the
//   enemies' red in content: its effects stay cyan and its life motes take the palette's good.
// Every kind of weapon declares its look in LOOK_BY_KIND: a new kind does not compile until it does ('polished' keeps
// the arena's own drawing: the four that were already finished, the flamethrower, the lighthouse, the beam and the arc).
// V2 (the demo's armas-b.js): the rest of the arsenal has its own look, and each evolution adds one flourish over its
// base; the volleys of mines, strikes, slings and decoys, evolved, set off a medium blast per hit and the big one only
// for the last of the volley.

/** Which drawing a weapon's effects use. 'polished': the arena's own (beams.ts, cone.ts, zaps.ts), already finished. */
export type WeaponLook =
  | 'well'
  | 'ribbon'
  | 'mortar'
  | 'missile'
  | 'bolt'
  | 'nova'
  | 'lance'
  | 'orbit'
  | 'drone'
  | 'shards'
  | 'mine'
  | 'disc'
  | 'strike'
  | 'turret'
  | 'harpoon'
  | 'sling'
  | 'decoy'
  | 'polished';
/** The shared player blast's sizes (player-fx.ts BLAST): only the big one shakes the screen, a little. */
export type BlastSize = 's' | 'm' | 'l';

/** An element's light, from its white-hot heart to its dim edge (Pixi colours). */
export interface Tones {
  core: number;
  hot: number;
  c: number;
  lo: number;
}

/** A light ramp: [the least light a band needs (0–1), its colour], hottest first (player-fx.ts heat). */
export type Ramp = readonly (readonly [number, number])[];

export interface WeaponStyle {
  look: WeaponLook;
  /** An evolution: bigger and brighter (a white ring and gold accretion, plasma, a big blast). */
  evolved: boolean;
  /** The element its effects are tinted by (null: none). */
  element: ElementId | null;
  /** Its element's light (cyan with none; the well's lilac, the event horizon's gold). */
  tones: Tones;
  /** Its look's own light: the ribbon's bands, the accretion disc's. */
  ramp: Ramp;
  /** The bright ring: the well's photon ring, the reticle's corners. */
  ring: number;
  /** The size of the blasts it sets off (a mortar's bomblets are always small). */
  blast: BlastSize;
  /** Leech: the colour of its life motes (the palette's good); null otherwise. */
  life: number | null;
  /** Plasma sheds embers instead of motes. */
  embers: boolean;
  /** Its volleys (an evolved mine, strike, sling or decoy) go off medium, the last one big. */
  volley: boolean;
  /** Every colour it may draw (the checks in weapon-style.test.ts). */
  colors: readonly number[];
}

/** Each kind's look. Every kind must declare one (the galaxy-habilidad skill). */
export const LOOK_BY_KIND: Record<WeaponKind, WeaponLook> = {
  bolt: 'bolt',
  nova: 'nova',
  lance: 'lance',
  orbit: 'orbit',
  trail: 'ribbon',
  ricochet: 'polished',
  drone: 'drone',
  beam: 'polished',
  cone: 'polished',
  radial: 'shards',
  homing: 'missile',
  mine: 'mine',
  boomerang: 'disc',
  field: 'well',
  strike: 'strike',
  turret: 'turret',
  harpoon: 'harpoon',
  sling: 'sling',
  decoy: 'decoy',
  lighthouse: 'polished',
  mortar: 'mortar',
};

/** The kind whose evolution's every blast is the big one (its shell, V1). */
const BIG_WHEN_EVOLVED = new Set<WeaponKind>(['mortar']);
/** The kinds whose evolution's volleys end in the big one (a medium blast per hit before it). */
const VOLLEY_WHEN_EVOLVED = new Set<WeaponKind>(['mine', 'strike', 'sling', 'decoy']);

const WHITE = 0xffffff;
const CYAN = 0x6fe3ff;
const ICE = 0xbfe3ff;
const SOLAR = 0xffc94a;
const INK = 0x0b0c24;
/** Where a colour too close to the enemies' goes (the demo's G.pfx.tones). */
const GOLD_PUSH = 0xffe08a;

/** The ion trail: white heart, ice, cyan, deep blue at its edge. */
export const ION_RAMP: Ramp = [
  [0.88, WHITE],
  [0.62, ICE],
  [0.4, 0x4cc6ee],
  [0.17, 0x1b318f],
];
/** Plasma (the evolution, without an element of its own): a white-gold heart, gold, amber and a magenta edge. */
export const PLASMA_RAMP: Ramp = [
  [0.88, 0xfffbea],
  [0.6, 0xffe08a],
  [0.33, 0xffb547],
  [0.21, 0xc43cc0],
];
export const PLASMA_TONES: Tones = { core: 0xfffbea, hot: 0xffe08a, c: 0xffb547, lo: 0xe05cff };
/** The mortar's bolide trail. */
export const BOLIDE_RAMP: Ramp = [
  [0.7, WHITE],
  [0.45, ICE],
  [0.24, CYAN],
  [0.1, 0x3a58e0],
];
/** A missile's exhaust streak: cream, gold, Solar and a dim bronze. */
export const STREAK_RAMP: Ramp = [
  [0.7, 0xfff3c4],
  [0.45, 0xffe08a],
  [0.24, SOLAR],
  [0.1, 0x8a5a12],
];
/** A split micro-missile's thin trail. */
export const MICRO_RAMP: Ramp = [
  [0.68, WHITE],
  [0.4, ICE],
  [0.16, CYAN],
];
/** Smoke, light to dark (matter, not light). */
export const SMOKE = [0xb9bfe6, 0x8890c4, 0x4b5390] as const;
/** The missile's flame and the mortar's fuse sparks. */
export const FLAME = SOLAR;
/** The dark of a well's heart and of shadows on the ground. */
export const VOID_DARK = 0x02030c;
export const VOID_DEEP = 0x010108;
/** The event horizon's lens of bent light. */
export const LENS = 0xe8ecff;

const WELL_LILAC: Tones = { core: WHITE, hot: 0xddd3ff, c: 0xb39dff, lo: 0x5a43d6 };
/** Gravity's lilac (the sling's wake and its brief well): the same light as the well's. */
export const GRAVITY_TONES = WELL_LILAC;
/** The sling's wake's deep violet sparks. */
export const GRAVITY_DEEP = 0x7259ee;
/** A harpoon chain's steel links (between the ice ones). */
export const STEEL = 0x8890c4;
/** The split fragments of a pulse storm: a gold streak (cream, gold, Solar, dim bronze). */
export const SPLIT_GOLD = [WHITE, 0xfff3c4, SOLAR, 0x8a5a12] as const;
const WELL_GOLD: Tones = { core: WHITE, hot: 0xfff1c2, c: SOLAR, lo: 0x9a6418 };

const rgbOf = (c: number) => [(c >> 16) & 255, (c >> 8) & 255, c & 255] as const;

/**
 * A colour's family for the language's checks: 'red' (hue under 15° or from 340°, the Static and the Nova), 'orange'
 * (15–33°, the Solar 2 #ff9a3c family) or 'other'. Greys, darks and pale tints (saturation under 0.35 or value under
 * 0.3) are 'other'.
 */
export function colorFamily(c: number): 'red' | 'orange' | 'other' {
  const [r, g, b] = rgbOf(c);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  if (max < 255 * 0.3 || max === 0 || (max - min) / max < 0.35) return 'other';
  const d = max - min;
  let h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  h *= 60;
  if (h < 0) h += 360;
  if (h < 15 || h >= 340) return 'red';
  if (h < 33) return 'orange';
  return 'other';
}

/** Whether `c` is within reach of the enemies' danger or bad of palette `mode` (RGB distance under 90, the demo's rule). */
export function nearEnemy(c: number, mode: ColorVisionMode): boolean {
  const pal = stagePalette(mode);
  const [r, g, b] = rgbOf(c);
  for (const e of [pal.danger, pal.bad]) {
    const [er, eg, eb] = rgbOf(e);
    if (Math.hypot(r - er, g - eg, b - eb) < 90) return true;
  }
  return false;
}

/** An element's colour for the player's light: pushed towards gold while it is the enemies' or (but burn) warm. */
function own(c: number, element: ElementId, mode: ColorVisionMode): number {
  if (!nearEnemy(c, mode)) return c;
  for (let k = 6; k <= 10; k++) {
    const out = mixColor(c, GOLD_PUSH, k / 10);
    if (!nearEnemy(out, mode) && (element === 'burn' || colorFamily(out) === 'other')) return out;
  }
  return GOLD_PUSH;
}

const CYAN_TONES: Tones = { core: WHITE, hot: mixColor(CYAN, WHITE, 0.55), c: CYAN, lo: mixColor(CYAN, INK, 0.5) };

/** An element's light for palette `mode` (the demo's G.pfx.tones): none and leech are cyan; burn keeps a white-hot heart. */
export function tonesOf(element: ElementId | null, mode: ColorVisionMode): Tones {
  if (!element || element === 'leech') return CYAN_TONES;
  if (element === 'pure') return { core: WHITE, hot: WHITE, c: 0xe6ebff, lo: 0x8890c4 };
  const c = own(stagePalette(mode).element[element] ?? CYAN, element, mode);
  if (element === 'burn') return { core: 0xfffbea, hot: 0xffe08a, c, lo: mixColor(c, 0x5a1d10, 0.45) };
  return { core: WHITE, hot: mixColor(c, WHITE, 0.55), c, lo: mixColor(c, INK, 0.5) };
}

/** A ramp from an element's tones (the ribbon's, the demo's RIBBON). */
export function rampOf(t: Tones): Ramp {
  return [
    [0.7, t.core],
    [0.46, t.hot],
    [0.24, t.c],
    [0.1, t.lo],
  ];
}

/**
 * A weapon's style: its look (by kind), whether it is an evolution, the element it carries (the weapon's, or what its
 * shot or area says) and the colour-vision palette. Pure and cheap; the stage keeps one per weapon, element and palette.
 */
export function weaponStyleOf(weapon: Pick<WeaponDef, 'id' | 'kind'>, evolved: boolean, element: ElementId | null, mode: ColorVisionMode): WeaponStyle {
  const look = LOOK_BY_KIND[weapon.kind] ?? 'polished';
  const el = element ?? null;
  let tones = tonesOf(el, mode);
  let ramp: Ramp = rampOf(tones);
  let ring = tones.hot;
  let embers = false;
  const extra: number[] = [];
  if (look === 'well') {
    // Gravity's lilac without an element, the element's light with one; the evolution's white ring and gold accretion.
    if (evolved) tones = WELL_GOLD;
    else if (!el || el === 'leech') tones = WELL_LILAC;
    ring = evolved ? WHITE : !el || el === 'leech' ? 0xece6ff : tones.hot;
    ramp = [
      [0.74, tones.core],
      [0.52, tones.hot],
      [0.3, tones.c],
      [0.13, tones.lo],
    ];
    extra.push(WHITE, LENS, VOID_DARK, VOID_DEEP);
  } else if (look === 'ribbon') {
    // Plasma (the evolution burns: its own white-gold heart, amber and magenta edge, as the demo); another element
    // tints it like the ion trail.
    embers = evolved;
    if (evolved && (!el || el === 'burn' || el === 'pure' || el === 'leech')) {
      tones = PLASMA_TONES;
      ramp = PLASMA_RAMP;
    } else if (!el || el === 'leech') ramp = ION_RAMP;
    extra.push(WHITE, ICE, CYAN);
  } else if (look === 'mortar') {
    ramp = el && el !== 'leech' ? rampOf(tones) : BOLIDE_RAMP;
    ring = WHITE;
    extra.push(WHITE, ICE, FLAME, VOID_DARK);
  } else if (look === 'missile') {
    ramp = STREAK_RAMP;
    extra.push(...MICRO_RAMP.map(([, c]) => c), ...SMOKE, FLAME, 0x3a58e0, CYAN);
  } else if (look === 'sling' && (!el || el === 'leech')) {
    // Gravity's lilac, like the well's.
    tones = WELL_LILAC;
    ramp = rampOf(tones);
    ring = tones.hot;
    extra.push(WHITE, ICE, GRAVITY_DEEP, VOID_DARK);
  } else if (look !== 'polished') {
    // The kit's ice, cyan and white over the element's light; the pulse storm's gold fragments; the harpoon's steel.
    extra.push(WHITE, ICE, CYAN, 0x3a58e0, 0x1b318f);
    if (look === 'bolt') extra.push(...SPLIT_GOLD);
    if (look === 'harpoon') extra.push(STEEL);
    if (look === 'disc' || look === 'nova' || look === 'sling') extra.push(VOID_DARK);
  }
  const blast: BlastSize = evolved && BIG_WHEN_EVOLVED.has(weapon.kind) ? 'l' : 'm';
  const volley = evolved && VOLLEY_WHEN_EVOLVED.has(weapon.kind);
  const life = el === 'leech' ? stagePalette(mode).good : null;
  const colors = [tones.core, tones.hot, tones.c, tones.lo, ring, ...ramp.map(([, c]) => c), ...extra, ...(life === null ? [] : [life])];
  return { look, evolved, element: el, tones, ramp, ring, blast, life, embers, volley, colors };
}
