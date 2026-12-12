import 'pixi.js/unsafe-eval';
import { AREA, type BiomeId, type Content, ELEMENT_IDS, pickupLeft, SHOT, type Sim, type SimEvent, ticks } from '@galaxy/sim';
import { Application, BitmapFont, BitmapText, BlurFilter, Container, Graphics, RenderTexture, Sprite, Texture, TilingSprite } from 'pixi.js';
import { singularityOf } from '../../api/content-read';
import { copy } from '../../copy/es';
import { drawableId, probeFlame, probeNozzle, skinSprites } from '../sprites';
import { probeHeading, probeView } from '../sprites/rotate';
import { BAYER, buildAtlas, ditherTexture, fbm, maskTexture } from './atlas';
import { bossAnchor, bossScale } from './boss-scale';
import { createEnvironment, hashSeed, OVERLAY_MAX } from './environment';
import { baseZoom, type Camera, cameraFor, inView, type StageView, zoomSteps } from './camera';
import { pickupAlpha } from './pickup-fade';
import { createFx, reactionLabel } from './fx';
import { stagePalette, type StagePalette } from './palette';
import type { ColorVisionMode } from '../../a11y/color-vision';
import { BIOME_LOOK } from './biomes';
import { CHUNK, terrainAt } from './terrain';
import { mateMarkers } from './mates';
import { createInsetsGlide, type Insets } from './edge';
import { type Warning, warningFrom, warningProgress } from './warnings';
import { drawCoreBeam, drawCoreWarning, isCoreWarning, replicaAt } from './core-attacks';
import { type HitTone, hitboxShapes } from './hitboxes';
import { type AnomalyMark, drawAnomaly, GLITCH_CYAN, GLITCH_LILAC, GLITCH_MAGENTA, GLITCH_RED, landingAlpha, splitOffset, SPLIT_S, TEAR_GAP } from './anomaly';
import { coneEdge, createRayTextures, rayEnvelope, rayReach } from './beams';
import { createBeacon } from './beacon';
import { createZaps, crowdDim, drawElectrified, drawTether, drawZap, drawZapRing, mixColor, sparkFrame, zapColor, zapTint } from './zaps';
import { createCoreFall } from './core-fall';
import { createProbeDeath, type DeathFrame, deathTimes, type DeathVariant } from './probe-death';
import { createTexelLayer } from './texel-layer';
import { createFoeFx } from './foe-fx';
import { createWeaponFx } from './weapon-fx';

// The arena renderer (GDD §18.4, DESIGN_SYSTEM §8 quater): PixiJS only draws the simulation. It interpolates between
// ticks, follows the probe with a pixel-snapped camera capped at 21:9, and adds the juice: hit flashes, numbers,
// particles, shake, the Static's glitch on elites and the boss, warnings before every strike and the beacon. Under the
// world, the environment (environment.ts) turns the sky stormy while a Núcleo is up. Lasers fade at their tip
// (beams.ts) and every jump between enemies is a bolt with a spark on the enemy it strikes (zaps.ts). The extraction
// beacon falls from the sky and lights up its pad and its column (beacon.ts), and a Núcleo is drawn at the size of its
// body (boss-scale.ts). A Núcleo's fall (lote 1.1) is its own show over the world, and the Escarcha's ice lies on the
// ground (core-fall.ts).

export interface StageOptions {
  reduced: boolean;
  /** Extra view from a starfield relic (camera only). */
  vision: number;
  /** The probe the camera follows. */
  probe: number;
  /** My own probe (co-op; default `probe`): only its hits flash and shake the screen, even while watching another. */
  me?: number;
  /** The run seed (decoration). */
  seed: string;
  /** Keep the drawing buffer (screenshots in tests). */
  preserve?: boolean;
  /** The sector's biome: its nebula, stars, dust and rocks (default: the M3a nebula). */
  biome?: BiomeId;
  /** Co-op (multiplayer plan): every player's name by probe, shown over the teammates. */
  names?: string[];
  /** Whole steps closer than the base view the run starts at (the player's wheel, kept between runs). */
  zoom?: number;
  /** The colour-blind palette (plan «escáner pro», part C). */
  colorVision?: ColorVisionMode;
  /** The skin each probe wears, by probe (plan «skins», part C; null or absent: its own drawing). Only drawing. */
  skins?: readonly (string | null | undefined)[];
  /** Accesibilidad › «Brillo detrás de tu sonda» (the owner): a soft white glow behind my own probe. */
  probeGlow?: boolean;
  /**
   * The probe's death on screen (probe-death.ts): only the player's own runs ask for it (the solo arena and the group's),
   * never a replay or a watch; off, `die` does nothing.
   */
  deathFx?: boolean;
}

export interface Stage {
  readonly app: Application;
  render(sim: Sim, alpha: number): void;
  /** The events of one simulation step (call once per step, in order), with its tick (default: the last drawn). */
  feed(events: readonly SimEvent[], tick?: number): void;
  resize(w: number, h: number): void;
  camera(): Camera | null;
  /**
   * Where the last frame drew the world (plan del lote 1.1, PR2), shake and zoom glide included; null before the first.
   * The same object every frame, updated in place: read it, don't keep it.
   */
  view(): Readonly<StageView> | null;
  /** The mouse wheel: `steps` whole steps closer (negative: farther), within the camera's limits; it glides there. */
  zoom(steps: number): void;
  /** How many steps closer than the base view it is set to now. */
  zoomLevel(): number;
  /** Follows another probe from now on (the admin's replay of a group run switches between players). */
  follow(probe: number): void;
  /** Co-op: the screen bands the HUD covers; the teammates' arrows keep out of them (Nov plan A2 review). */
  setInsets(insets: Insets): void;
  /** Ajustes → Movimiento changed while playing (plan «escáner pro», part A): applies from the next frame. */
  setReduced(on: boolean): void;
  /** Ajustes → Visión del color changed while playing (part C): applies from the next frame. */
  setColorVision(mode: ColorVisionMode): void;
  /** Ajustes → Accesibilidad → «Brillo detrás de tu sonda» changed while playing: applies from the next frame. */
  setProbeGlow(on: boolean): void;
  /** The admin debug mode (2026-11-15): outlines every body with the radius the sim tests it with. */
  setDebug(flags: { hitboxes: boolean }): void;
  /**
   * My probe's death plays from now (probe-death.ts), where it was last drawn, with the loot of the layer it carried;
   * answers how long it lasts (s), 0 when the stage draws no deaths. `now`: the world as it is (default: the last
   * drawn). If it is well past the last drawing (the world ended while catching up), the death starts where the probe
   * is in it.
   */
  die(variant: DeathVariant, now?: Sim): number;
  /** A click or a key during a death: from its flash on it jumps to the mosaic; answers the seconds left, or null. */
  skipDeath(): number | null;
  /**
   * How far (screen pixels) the followed probe is from the field's centre this frame: the camera leans towards a
   * falling Núcleo (lote 1.1), and the mouse aims from the probe, not the centre.
   */
  aimShift(): { x: number; y: number };
  /**
   * The player's weapon effects now (beta 1.2, weapon-fx.ts): their particles alive, the budget they share and the
   * milliseconds the last frame spent drawing them.
   */
  /** The player's effects (tests): particles and their budget, hit sparks and crit stars, the time it took; the enemies' flat blasts. */
  playerFx(): { particles: number; budget: number; ms: number; sheets: number; stars: number; foeRings: number; foeBits: number };
  destroy(): void;
}

/**
 * Sprite per shot kind (systems/weapons.ts SHOT). Drawn otherwise: the beam and the lighthouse's beam (lines), a body
 * the sling threw (the enemy itself, in a grip of gravity) and a hologram (its probe's own drawing).
 */
const SHOT_SPRITE = [
  'bolt',
  'lance',
  'arc',
  'drone-bolt',
  'orb',
  'drone',
  'relic-ray',
  'jet',
  'quasar',
  'chaos',
  'reflected',
  'blade',
  'bolt',
  'missile',
  'shard',
  'mine',
  'disc',
  'turret',
  'split-shard',
  'harpoon',
  'bolt',
  'bolt',
  'bolt',
  'mortar-shell',
];
const ROTATES = new Set<number>([SHOT.bolt, SHOT.lance, SHOT.ray, SHOT.jet, SHOT.quasar, SHOT.missile, SHOT.shard, SHOT.split, SHOT.turret, SHOT.harpoon]);
/** The November arsenal's light (Nov plan B3): the lighthouse's warm beam, the hologram's cyan, the sling's lilac. */
const PHOTON = 0xffc94a;
/** A laser with no element is the arc's lilac; the lighthouse's white core is warm. */
const BEAM = 0xb39dff;
const PHOTON_CORE = 0xfff3c4;
/** Where a laser's nozzle flash sits, ahead of the probe's centre (world units), and where its tip's flare twinkles (share of its reach). */
const NOZZLE = 11;
const FLARE_AT = 0.8;
/** A lighthouse's sweep leaves faint copies of its beam behind its turn: this far apart (radians), this bright. */
const SWEEP_STEP = 0.045;
const SWEEP_GLOW = [0.42, 0.22, 0.1] as const;
const HOLO = 0x6fe3ff;
const GRAVITY = 0xb39dff;
/**
 * A mythic's singularity (plan «rareza Mítica» M2): the four tones of the mythic's iridescent frame (styles/app.css
 * --color-iris-1…4) for its ring, its motes and its burst, around a core darker than the field.
 */
const IRIS = [0xff4fd8, 0x6fe3ff, 0xffc94a, 0xb39dff] as const;
const VOID = 0x05030d;
/** Its core at full size (world units) and how long its collapse's burst lasts (systems/relics.ts COLLAPSE_SHOW_TICKS). */
const HOLE_CORE = 11;
const COLLAPSE_TICKS = 24;
const KILL_COLOR: Record<string, number> = { mite: 0xff4d6d, cell: 0xb39dff, cellet: 0xb39dff, ray: 0x6fb7ff, spitter: 0xff9a3c, shell: 0xb9bfe6 };
const STEP_RAD = (Math.PI * 2) / 4096;
/** Sprite per pickup kind after the data fragments (world/pools.ts PICKUP). */
const PICKUP_SPRITE: Record<number, string> = { 1: 'coin', 2: 'dust', 3: 'repair', 4: 'magnet', 5: 'component', 6: 'signal-ticket' };
/** How many ticks past its last drawing the world may be before my probe's death starts from the world instead. */
const STALE_DRAWING_TICKS = 12;

/** World units round the view where loose items still get a sprite (their size, the bob and the shake). */
const PICKUP_MARGIN = 24;
/** A quirk's jump glides over this long; afterimages fade over GHOST_LIFE. */
const GLIDE_S = 0.12;
const GHOST_LIFE = 0.28;
const DASH_TINT = 0x6fe3ff;
/** A frosty enemy's rime (the Escarcha, lote 1.1). */
const FROST_TINT = 0xbfe3ff;
/** Half a probe drawing (24 × 24 since part B of the plan «banda sonora, skins, perfil y entorno»): where its marks go. */
const PROBE_HALF = 12;
// The glow behind my own probe (Accesibilidad): about two and a half probes wide, at most 0.35 of white (the storm's
// cap for overlays), never a hard disc.
const GLOW_SIZE = 60;
const GLOW_ALPHA = 0.32;

/** A soft white disc, fading from the centre to nothing at its edge, drawn once for the glow. */
function glowTexture(): Texture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.45, 'rgba(255,255,255,0.55)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
  }
  return Texture.from(canvas);
}
const FONT = 'gs-dmg';
/** Reaction names: letters with Spanish accents. */
const LABEL_FONT = 'gs-react';
/** Each co-op player's colour, by probe (solar, terminal, ice, nova); the colour-blind modes swap it (palette.ts). */
export const TEAM_TINT = [0xffc94a, 0x45e3a6, 0xbfe3ff, 0xff6b7a];

/** Sprites kept per slot of a pool, made on demand and hidden when the slot is free. */
class SpritePool {
  readonly list: (Sprite | undefined)[] = [];
  constructor(private readonly layer: Container) {}
  at(i: number): Sprite {
    let s = this.list[i];
    if (!s) {
      s = new Sprite();
      this.list[i] = s;
      this.layer.addChild(s);
    }
    s.visible = true;
    return s;
  }
  hideFrom(alive: Uint8Array, top: number): void {
    for (let i = 0; i < this.list.length; i++) {
      const s = this.list[i];
      if (s && (i >= top || !alive[i])) s.visible = false;
    }
  }
}

/**
 * A laser's sprites («Rayos que se ven», 2026-11-28): its halo (tinted by its element) and white core laid along it,
 * the copies a lighthouse's sweep leaves behind, the flash at its nozzle and the flare where it breaks up (each with
 * its white-hot core). All add light.
 */
interface RaySprites {
  sweep: Sprite[];
  halo: Sprite;
  core: Sprite;
  muzzle: Sprite;
  muzzleCore: Sprite;
  flare: Sprite;
  flareCore: Sprite;
}

/** `c` moved a share `k` of the way towards white (a tint that keeps a sprite's colours readable). */
function towardWhite(c: number, k: number): number {
  const ch = (shift: number) => {
    const v = (c >> shift) & 255;
    return Math.round(v + (255 - v) * k) << shift;
  };
  return ch(16) | ch(8) | ch(0);
}

/**
 * An open arc as its own stroke: the pen moves to its start first. Without it PixiJS joins the arc to the last point
 * drawn on that Graphics (another area, another enemy), and a long line shoots across the arena.
 */
export function arcFrom<G extends Pick<Graphics, 'moveTo' | 'arc'>>(g: G, x: number, y: number, r: number, from: number, to: number): G {
  g.moveTo(x + Math.cos(from) * r, y + Math.sin(from) * r).arc(x, y, r, from, to);
  return g;
}

/** An arc drawn in dashes (a downed teammate's countdown: shape, not only colour, tells it from the revive). */
function dashedArc(g: Graphics, x: number, y: number, r: number, from: number, to: number, style: { width: number; color: number; alpha: number }): void {
  const dash = 0.42;
  const gap = 0.26;
  for (let a = from; a < to; a += dash + gap) arcFrom(g, x, y, r, a, Math.min(to, a + dash)).stroke(style);
}

/**
 * The backdrop steps back so what is played reads first: the starfield and the nebula are softly blurred, and a dark
 * veil over them lowers their light. Probes, enemies, loot, rocks and the ground's dust stay sharp above it.
 */
const BACKDROP_BLUR = 0.6;
const VEIL = { color: 0x03040e, alpha: 0.28 };

/** The debug mode's collision outlines by kind: the probe and its pickup reach, foes, shots and ground. */
const HITBOX_COLOR: Record<HitTone, number> = {
  probe: 0x6dff8e,
  pickup: 0x3f8f55,
  enemy: 0xff5a5a,
  boss: 0xff2fb1,
  shot: 0x6fe3ff,
  foe: 0xffa13d,
  area: 0xffe066,
  prop: 0xb0a48a,
  beacon: 0xffffff,
  blast: 0xff7a1a,
};

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export async function createStage(canvas: HTMLCanvasElement, content: Content, given: StageOptions): Promise<Stage> {
  // Its own copy: some options change while playing (setReduced), and the caller's object stays as it was.
  const opts: StageOptions = { ...given };
  // The meaningful colours (danger, good, the players, the elements), swapped live by Ajustes → Visión del color.
  let pal: StagePalette = stagePalette(opts.colorVision ?? 'none');
  const app = new Application();
  await app.init({
    canvas,
    width: canvas.clientWidth || canvas.width || 1280,
    height: canvas.clientHeight || canvas.height || 720,
    background: '#070a1c',
    antialias: false,
    resolution: 1,
    roundPixels: true,
    preference: 'webgl',
    preserveDrawingBuffer: opts.preserve ?? false,
    autoStart: false,
    sharedTicker: false,
  });
  app.stage.eventMode = 'none';
  // The page's CSS owns the canvas's cursor (the game's sight, ui/cursor.ts): Pixi would write `cursor: inherit` on it.
  app.renderer.events.cursorStyles.default = '';
  try {
    await document.fonts?.load('700 16px Fredoka');
  } catch {
    // The numbers fall back to the system font.
  }
  BitmapFont.install({
    name: FONT,
    style: { fontFamily: 'Fredoka, system-ui, sans-serif', fontSize: 18, fontWeight: '700', fill: '#ffffff', stroke: { color: '#0b0c24', width: 4 } },
    chars: [['0', '9']],
    resolution: 1,
  });
  BitmapFont.install({
    name: LABEL_FONT,
    style: { fontFamily: 'Fredoka, system-ui, sans-serif', fontSize: 15, fontWeight: '700', fill: '#ffffff', stroke: { color: '#0b0c24', width: 4 } },
    chars: [['a', 'z'], ['A', 'Z'], ['0', '9'], 'áéíóúÁÉÍÓÚñÑüÜ _-'],
    resolution: 1,
  });

  // The atlas carries the skins this run draws, and no others.
  const atlas = buildAtlas(skinSprites(opts.skins ?? []));
  const inAtlas = (id: string) => Object.hasOwn(atlas.frames, id);
  /** What probe `i` is drawn as: its skin, or its own drawing (a skin with no art falls back to it). */
  const drawingOf = (i: number, def: { sprite: string }): string => {
    const skin = opts.skins?.[i];
    return skin && atlas.frames[skin] ? skin : drawableId(def.sprite, 'probe-lumen', inAtlas);
  };
  const look = BIOME_LOOK[opts.biome ?? 'nebula'];
  let w = app.renderer.width;
  let h = app.renderer.height;

  // Ground (screen space, at the camera's zoom): a sparse starfield in three brightnesses over the void, and a slow
  // nebula of seamless noise, dithered in deep violet and blue at very low contrast so sprites always pop.
  const starTex = ditherTexture(256, 256, (x, y) => {
    const r = ((Math.imul(x, 73856093) ^ Math.imul(y, 19349663)) >>> 0) % 10000;
    if (r < 6) return look.stars[0];
    if (r < 20) return look.stars[1];
    if (r < 46) return look.stars[2];
    return null;
  });
  // The nebula's bright and mid tones, kept as a grey mask: the Núcleo's storm tints its own cloud in that shape.
  const cloudGrey = new Uint8Array(512 * 512);
  const nebulaTex = ditherTexture(512, 512, (x, y) => {
    // Domain-warped noise: no visible lattice when it tiles.
    const wx = x + (fbm(x, y, 512, 91) - 0.5) * 140;
    const wy = y + (fbm(x + 37, y + 11, 512, 92) - 0.5) * 140;
    const n = fbm(wx, wy, 512, 7);
    const t = BAYER[(y % 4) * 4 + (x % 4)]! / 16;
    if (n > 0.66 && t < (n - 0.66) * 4) {
      cloudGrey[y * 512 + x] = 255;
      return look.nebula[0];
    }
    if (n > 0.56 && t < (n - 0.56) * 3) {
      cloudGrey[y * 512 + x] = 150;
      return look.nebula[1];
    }
    if (n < 0.3 && t < (0.3 - n) * 2) return look.nebula[2];
    return null;
  });
  const cloudTex = maskTexture(512, 512, cloudGrey);
  const ground = new TilingSprite({ texture: starTex, width: w, height: h });
  const nebula = new TilingSprite({ texture: nebulaTex, width: w, height: h });
  // The storm (environment.ts): its cloud over the nebula, and two faint copies of the stars pulled towards the Core.
  const cloud = new TilingSprite({ texture: cloudTex, width: w, height: h, visible: false });
  const starEchoes = [0, 1].map(() => new TilingSprite({ texture: starTex, width: w, height: h, visible: false }));
  const backdrop = new Container({ label: 'backdrop' });
  backdrop.addChild(nebula, cloud, ground, ...starEchoes);
  backdrop.filters = [new BlurFilter({ strength: BACKDROP_BLUR, quality: 2 })];
  const veil = new Graphics({ label: 'veil' });
  // Painted opaque, its opacity on the Graphics: the storm darkens it without repainting.
  const paintVeil = () => veil.clear().rect(0, 0, w, h).fill({ color: VEIL.color, alpha: 1 });
  paintVeil();
  veil.alpha = VEIL.alpha;
  // The environment's own drawing (waves, vignette, a biome's touch), in art pixels, over the veil and under the world.
  const sky = new Graphics({ label: 'storm' });
  // Light that adds up, like the beams: a warm ember over the blue void glows instead of going olive.
  sky.blendMode = 'add';
  const env = createEnvironment(hashSeed(opts.seed));
  /** Where the Core was last seen (world units): the storm's waves leave from there while it fades. */
  let lastBoss: { x: number; y: number } | null = null;
  const world = new Container({ label: 'world' });
  const decor = new Container();
  // Breakable props (SIM 1.7.0) over the ground, with their life bars and glints.
  const propLayer = new Container();
  const propMarks = new Graphics();
  // In-run events (2026-11-16): their areas on the ground, and the bounty hunter's mark over the enemies.
  const eventFloor = new Graphics({ label: 'events' });
  const eventMarks = new Container({ label: 'eventMarks' });
  const pickups = new Container({ label: 'pickups' });
  const areas = new Graphics({ label: 'areas' });
  // Light that adds up (beams, flames, blasts): glows on the dark field instead of muddying it.
  const beams = new Graphics({ label: 'beams' });
  beams.blendMode = 'add';
  // «Rayos que se ven» (2026-11-28): each laser as sprites along it (beams.ts), adding light too; the jumps' bolts and
  // the struck enemies' rings (zaps.ts) over the fauna, and their sparks over the shots.
  const rays = new Container({ label: 'rays' });
  const zapLayer = new Graphics({ label: 'zaps' });
  zapLayer.blendMode = 'add';
  const sparkLayer = new Container({ label: 'sparks' });
  const warnings = new Graphics();
  const marks = new Graphics();
  const enemies = new Container({ label: 'enemies' });
  const probes = new Container({ label: 'probes' });
  // A dash's afterimages, under the probes.
  const ghostLayer = new Container();
  // The probes' own shots, the foes' bullets apart (over the probes: you see what hits you).
  const shots = new Container({ label: 'shots' });
  const foeShots = new Container({ label: 'foeShots' });
  const particles = new Container({ label: 'particles' });
  // A relic's anomaly (a negative glitch): its static, tear and bolts, over the shots and under the probes.
  const glitchFx = new Graphics({ label: 'anomaly' });
  // A soft white glow behind my own probe (Accesibilidad, off by default), right under the probes.
  const glowLayer = new Container({ label: 'probeGlow' });
  const glow = new Sprite(glowTexture());
  glow.anchor.set(0.5);
  glow.width = glow.height = GLOW_SIZE;
  glow.alpha = GLOW_ALPHA;
  glow.visible = false;
  glowLayer.addChild(glow);
  // Your probe goes over its own abilities (the owner: shots, beams, blasts and sparks never cover it); only the foes'
  // bullets go over it.
  // «La Estática te alcanza» (2026-11-16): the ring of the area where my probe stands still, under the probes.
  const stillRing = new Graphics({ label: 'still' });
  // The admin debug mode's collisions (2026-11-15), over everything in the world.
  const hitboxes = new Graphics({ label: 'hitboxes' });
  let showHitboxes = false;
  // A Núcleo's fall (lote 1.1): its show over the fauna and under the probes, its white-outs over the world; the
  // Escarcha's ice on the ground.
  const fall = createCoreFall({
    atlas,
    biome: opts.biome ?? 'nebula',
    reduced: opts.reduced,
    bossLook: (id) => {
      const b = content.bosses.find((x) => x.id === id);
      return b ? { sprite: drawableId(b.sprite, 'hive', inAtlas), radius: b.radius } : null;
    },
    enemySprite: (t) => drawableId(content.enemies[t]?.sprite ?? 'mite', 'mite', inAtlas),
    zoom: () => cam?.zoom ?? 1,
  });
  let aimShift = { x: 0, y: 0 };
  // The extraction beacon (plan del lote 1.1): its pad on the ground, under the fauna; its column and motes over the
  // fauna and the shots, under the probes (they stay readable inside its light).
  const beacon = createBeacon(atlas.pixel, { reduced: opts.reduced, shake: (amount) => fx.shake(amount) });
  // The player's weapons (beta 1.2, V1; weapon-fx.ts): their looks in world texels, one layer on the floor under the
  // fauna (wells, ribbons, reticles, shadows) and one over the fauna and the beams, under the shots and the probes
  // (bolides, exhausts, blasts, sparks). Only my own probe's blasts shake the screen.
  const fxUnder = createTexelLayer('playerFxUnder');
  const fxOver = createTexelLayer('playerFxOver');
  const weaponFx = createWeaponFx({
    reduced: opts.reduced,
    colorVision: opts.colorVision ?? 'none',
    shake: (amount) => fx.shake(amount),
    probeArt: (i) => {
      const p = lastSim?.probes[i];
      return p ? atlas.defs[drawingOf(i, p.def)] : undefined;
    },
  });
  // The enemies' blasts are flat (V2): a ring in the palette's danger and a few square texels, drawn with the light.
  const foeFx = createFoeFx({ reduced: opts.reduced });
  let fxMs = 0;
  world.addChild(decor, fall.ice, eventFloor, beacon.floor, propLayer, propMarks, pickups, areas, fxUnder.view, warnings, marks, stillRing, enemies, eventMarks, ghostLayer, beams, rays, fxOver.view, zapLayer, shots, sparkLayer, particles, glitchFx, fall.layer, beacon.light, glowLayer, probes, foeShots, hitboxes);
  const numbers = new Container();
  // Co-op: arrows at the field's edge towards teammates off screen (Nov plan A2), with their names, under the labels.
  // Out of `numbers`: they point from the screen's edge, so a death's lean never moves them.
  const mates = new Container({ label: 'mates' });
  const mateArrows = new Graphics({ label: 'mateArrows' });
  mates.addChild(mateArrows);
  const bars = new Graphics();
  const hurtFlash = new Graphics();
  // My probe's death (probe-death.ts): the probe and its light over the world, unfiltered while the world drains to
  // black (the same transform as the world), and the vignette, the flash and the black over everything.
  const death = createProbeDeath({ atlas, reduced: opts.reduced, webgl: app.renderer.name === 'webgl', shake: (amount) => fx.shake(amount) });
  app.stage.addChild(backdrop, veil, sky, world, death.layer, fall.flash, mates, numbers, bars, hurtFlash, death.screen);
  // The death's filters compiled now, under the loading screen, not on the frame its drain starts (a hitch there).
  // Only a head start: if it fails (a context lost while loading), they compile on that frame as before.
  if (death.mosaic) {
    const warm = new Sprite(Texture.WHITE);
    warm.filters = [death.filter, death.mosaic.filter];
    try {
      const into = RenderTexture.create({ width: 4, height: 4 });
      app.renderer.render({ container: warm, target: into });
      into.destroy(true);
    } catch {
      // The run plays without the head start.
    }
    warm.filters = [];
    warm.destroy();
  }
  const backdropFilters = backdrop.filters ? [...backdrop.filters] : [];
  /** The layers the death drains (with the backdrop): on while it plays, off after (never a pass for nothing). */
  const drained = [veil, sky, world, mates, numbers, hurtFlash];
  let draining = false;
  let mosaicOn = false;
  /** How each probe was drawn last (its drawing, frame, mirror and place): a death starts from there. */
  const looks: ({ id: string; frame: number; flip: number; x: number; y: number } | undefined)[] = [];

  const enemyPool = new SpritePool(enemies);
  const glitchA = new SpritePool(enemies);
  const glitchB = new SpritePool(enemies);
  const pickupPool = new SpritePool(pickups);
  const propPool = new SpritePool(propLayer);
  // Abandoned satellites (SIM 1.10.0), drifting over the props.
  const satPool = new SpritePool(propLayer);
  // In-run events (2026-11-16): the abandoned ship and the supply capsule over the props, the bounty mark on its layer.
  const eventPool = new SpritePool(propLayer);
  const bountyPool = new SpritePool(eventMarks);
  // The hazards' meteors falling onto their circles (over the enemies), in their sector's look.
  const meteorPool = new SpritePool(eventMarks);
  /** Lote 1.1: the ghosts of a Núcleo's replicas while they take aim (its own sprite, faint and violet). */
  const replicaPool = new SpritePool(ghostLayer);
  let sectorId = 'outer-nebula';
  const ghostSprites: Sprite[] = [];
  /** Dashes being drawn: a quirk's jump glides from where it took off; every dash leaves afterimages. */
  const glides = new Map<number, { fx: number; fy: number; tx: number; ty: number; t0: number; dur: number }>();
  /** `shake`: how far (px) the afterimage jumps from side to side (an anomaly's split copies; 0 for a dash's). */
  const ghosts: { x: number; y: number; at: number; life: number; id: string; flip: number; tint: number; shake: number }[] = [];
  /** Anomalies being drawn (anomaly.ts), when the last one tore the field, and a counter for their jitter. */
  const anomalyMarks: AnomalyMark[] = [];
  let lastTearAt = -Infinity;
  let anomalyCount = 0;
  // A thrown probe's red and cyan copies, under it (one of each per probe).
  const splitA = new SpritePool(ghostLayer);
  const splitB = new SpritePool(ghostLayer);
  const shotPool = new SpritePool(shots);
  const foePool = new SpritePool(foeShots);
  const probePool = new SpritePool(probes);
  const particleSprites: Sprite[] = [];
  const numberTexts: BitmapText[] = [];
  const labelTexts: BitmapText[] = [];
  const tagTexts: BitmapText[] = [];
  const mateTexts: BitmapText[] = [];
  // The HUD's bands for the teammates' arrows, gliding when a panel comes or goes (PERKINS's card, PR3 del lote 1.1).
  const markerInsets = createInsetsGlide();
  /** Where the teammates were drawn this frame (their names go over them). */
  const tagAt: { i: number; x: number; y: number }[] = [];
  const pipPool = new SpritePool(enemies);
  const starA = new SpritePool(enemies);
  const starB = new SpritePool(enemies);
  let lastProbe = { x: 0, y: 0 };
  let lastSim: Sim | null = null;
  /** The tick the last frame drew (the world may have stepped on since: a catch-up draws once after many steps). */
  let drawnTick = 0;

  const dustDots = [0, 1, 2, 3, 4, 5].map((v) =>
    ditherTexture(3, 4, (x, y) => (((v + 1) >> (x + y * 2)) & 1 && (x === 0 || x === 2) ? look.dust : null)),
  );
  const chunks = new Map<string, Container>();

  const fx = createFx(opts.reduced);
  const zaps = createZaps();
  /** Each arc in flight (by shot slot): where its tether starts, the heading it had (a turn is a bounce), its hops. */
  const arcTethers = new Map<number, { gen: number; x: number; y: number; angle: number; hops: number }>();
  const rayTex = createRayTextures();
  /** Each laser's sprites, by shot slot, and when the shot in that slot (its generation) first showed. */
  const raySprites: (RaySprites | undefined)[] = [];
  const rayBorn = new Map<number, { gen: number; at: number }>();
  const rayUsed: number[] = [];
  /** The sparks on struck enemies: a tinted body and a white core each. */
  const sparkSprites: { body: Sprite; core: Sprite }[] = [];
  const warns: Warning[] = [];
  /** The simulation tick of the last frame drawn (feeds without a tick use it). */
  let lastTick = 0;
  // The simulation's last new tick and when it came: the thrusters only fire while it advances (not paused).
  let seenTick = -1;
  let tickAt = 0;
  let frameDt = 0;
  let hurtAlpha = 0;
  /** A teammate just hit: its sprite turns red until this clock time (my own hits flash the screen instead). */
  const hurtBlink = new Map<number, number>();
  let last = performance.now();
  let clock = 0;
  let cam: Camera | null = null;
  /** Where the last frame drew the world (the world cards read it right after the frame). */
  const shown: StageView = { zoom: 1, posX: 0, posY: 0, w: 0, h: 0, camX: 0, camY: 0, bars: 0 };
  let drawn = false;
  // The player's zoom: the steps asked for, and the value drawn now (it glides there in a few frames).
  let closer = Math.max(0, Math.round(opts.zoom ?? 0));
  let shownCloser = closer;
  const clampCloser = () => {
    closer = Math.min(Math.max(0, closer), zoomSteps(baseZoom(h, opts.vision)));
  };

  function enemySprite(sim: Sim, i: number): string {
    const t = sim.enemies.type[i]!;
    return sim.enemies.boss[i] ? drawableId(content.bosses[t]?.sprite ?? 'hive', 'hive', inAtlas) : drawableId(content.enemies[t]?.sprite ?? 'mite', 'mite', inAtlas);
  }

  /**
   * A death's camera (probe-death.ts): it leans in on the dying probe and tilts, around where the probe is on screen
   * now, gliding it towards the field's centre; the world, the death's own layer and the labels move together. The
   * world cards (`view()`) follow the zoom; the small tilt they do not.
   */
  function lens(f: DeathFrame | null, zoom: number, originX: number, originY: number, shake: { x: number; y: number }): void {
    const at = death.at();
    shown.lens = !!f && !!at && (f.zoom !== 1 || f.tilt !== 0);
    if (!f || !at || (f.zoom === 1 && f.tilt === 0)) {
      world.pivot.set(0, 0);
      world.rotation = 0;
      numbers.pivot.set(0, 0);
      numbers.position.set(0, 0);
      numbers.scale.set(1);
      numbers.rotation = 0;
    } else {
      // Where the probe sits on screen without the shake; the shake goes back on after the lean (fully leaned in,
      // the centre would swallow it).
      const px = world.position.x - shake.x + at.x * zoom;
      const py = world.position.y - shake.y + at.y * zoom;
      const lean = Math.min(1, (f.zoom - 1) * 2.5);
      const qx = Math.round(px + (originX - px) * lean) + shake.x;
      const qy = Math.round(py + (originY - py) * lean) + shake.y;
      const z = zoom * f.zoom;
      world.pivot.set(at.x, at.y);
      world.position.set(qx, qy);
      world.scale.set(z);
      world.rotation = f.tilt;
      numbers.pivot.set(px + shake.x, py + shake.y);
      numbers.position.set(qx, qy);
      numbers.scale.set(f.zoom);
      numbers.rotation = f.tilt;
      shown.zoom = z;
      shown.posX = qx - z * at.x;
      shown.posY = qy - z * at.y;
    }
    death.layer.pivot.copyFrom(world.pivot);
    death.layer.position.copyFrom(world.position);
    death.layer.scale.copyFrom(world.scale);
    death.layer.rotation = world.rotation;
  }

  /** The death's filters: the world drained while it plays, the whole screen in mosaic at its end; none after. */
  function drainFor(f: DeathFrame | null): void {
    const drain = !!f && (f.grey > 0.001 || f.light < 0.999);
    if (drain !== draining) {
      draining = drain;
      backdrop.filters = drain ? [...backdropFilters, death.filter] : backdropFilters;
      for (const layer of drained) layer.filters = drain ? [death.filter] : [];
    }
    const mosaic = !!f && f.mosaic > 0 && !!death.mosaic;
    if (mosaic !== mosaicOn) {
      mosaicOn = mosaic;
      app.stage.filters = mosaic ? [death.mosaic!.filter] : [];
    }
  }

  function frameOf(id: string, offset = 0): number {
    const def = atlas.defs[id];
    if (!def || def.fps === 0) return 0;
    return Math.floor(clock * def.fps + offset) % def.frames.length;
  }

  function syncChunks(c: Camera): void {
    const x0 = Math.floor((c.x - c.worldW / 2) / CHUNK) - 1;
    const x1 = Math.floor((c.x + c.worldW / 2) / CHUNK) + 1;
    const y0 = Math.floor((c.y - c.worldH / 2) / CHUNK) - 1;
    const y1 = Math.floor((c.y + c.worldH / 2) / CHUNK) + 1;
    const keep = new Set<string>();
    for (let cy = y0; cy <= y1; cy++) {
      for (let cx = x0; cx <= x1; cx++) {
        const key = cx + ':' + cy;
        keep.add(key);
        if (chunks.has(key)) continue;
        const box = new Container();
        for (const d of terrainAt(cx, cy, opts.seed, opts.biome)) {
          // Clouds live in the nebula layer; rocks are the sim's breakable props now (drawProps). The chunks carry only
          // the braille dust, faint so nothing on the ground looks like something to pick up or break.
          if (d.kind !== 'dust') continue;
          const s = new Sprite(dustDots[d.variant]!);
          s.anchor.set(0.5);
          s.position.set(Math.round(d.x), Math.round(d.y));
          s.scale.set(d.scale);
          s.alpha = 0.32;
          box.addChild(s);
        }
        chunks.set(key, box);
        decor.addChild(box);
      }
    }
    for (const [key, box] of chunks) {
      if (keep.has(key)) continue;
      box.destroy({ children: true });
      chunks.delete(key);
    }
  }

  function drawAreas(sim: Sim): void {
    const a = sim.areas;
    // While the run advances (not paused on a card or a menu): the singularities' motes only fall then.
    const live = sim.status === 'running' && clock - tickAt < 0.1;
    areas.clear();
    beams.clear();
    for (let i = 0; i < a.top; i++) {
      // The player's wells, ribbons, strikes, bomblets and blasts, and a supernova relic's, have their own look
      // (weapon-fx.ts).
      if (!a.alive[i] || weaponFx.ownsArea(i)) continue;
      const x = a.x[i]!;
      const y = a.y[i]!;
      const r = a.radius[i]!;
      const kind = a.kind[i]!;
      const t = a.ttl[i]!;
      if (kind === AREA.nova) {
        const k = Math.max(0, Math.min(1, t / 18));
        areas.circle(x, y, r * (1 - k * 0.25)).stroke({ width: 2, color: 0xbfe3ff, alpha: k });
      } else if (kind === AREA.pulsar) {
        const k = Math.max(0, Math.min(1, t / 16));
        areas.circle(x, y, r * (1 - k * 0.3)).stroke({ width: 2, color: 0x6fe3ff, alpha: k });
      } else if (kind === AREA.trail) {
        const fade = Math.min(1, t / 30);
        areas.circle(x, y, r).fill({ color: 0x7259ee, alpha: 0.12 * fade }).stroke({ width: 1, color: 0xb39dff, alpha: 0.3 * fade });
      } else if (kind === AREA.cone) {
        // A flamethrower: a warm wedge with a hotter, flickering tongue inside.
        const mid = a.angle[i]! * STEP_RAD;
        const half = (a.arc[i]! * STEP_RAD) / 2;
        const flick = opts.reduced ? 0.75 : 0.65 + 0.2 * Math.sin(clock * 40 + i);
        // Its body out to 70 % of its reach, then its far edge breaks up into a dither (beams.ts coneEdge: as bright as
        // the body where it starts, fewer dots the farther out) instead of a hard rim; its sides fade with it.
        beams.moveTo(x, y).arc(x, y, r * 0.7, mid - half, mid + half).closePath().fill({ color: 0xff6a1a, alpha: 0.06 });
        for (const side of [mid - half, mid + half]) beams.moveTo(x, y).lineTo(x + Math.cos(side) * r * 0.7, y + Math.sin(side) * r * 0.7).stroke({ width: 1, color: 0xff9a3c, alpha: 0.3 });
        for (const d of coneEdge(x, y, r, mid, half)) beams.rect(Math.round(d.x), Math.round(d.y), 1, 1);
        beams.fill({ color: 0xff6a1a, alpha: 0.24 });
        // Tongues of flame of different lengths, flickering out of phase, each fading out in steps at its tip.
        for (let k = -2; k <= 2; k++) {
          const ta = mid + k * half * 0.38;
          const len = r * (opts.reduced ? 0.8 : 0.5 + 0.45 * Math.abs(Math.sin(clock * 9 + k * 1.7 + i)));
          const tw = half * 0.22;
          fadingWedge(x, y, len, ta - tw, ta + tw, 0xff9a3c, 0.2);
        }
        fadingWedge(x, y, r * flick * 0.6, mid - half * 0.45, mid + half * 0.45, 0xffc94a, 0.26);
        fadingWedge(x, y, r * flick * 0.3, mid - half * 0.25, mid + half * 0.25, 0xfff0c0, 0.3);
      } else if (kind === AREA.field) {
        // A gravity well: a deep violet disc with arcs spiralling in.
        areas.circle(x, y, r).fill({ color: 0x3a2a9a, alpha: 0.2 }).stroke({ width: 1, color: 0x7259ee, alpha: 0.6 });
        for (let k = 0; k < 3; k++) {
          const a0 = (opts.reduced ? 0 : clock * 2.4) + (k * Math.PI * 2) / 3;
          arcFrom(areas, x, y, r * (0.35 + 0.2 * k), a0, a0 + 1.6).stroke({ width: 2, color: 0xb39dff, alpha: 0.55 });
        }
        areas.circle(x, y, 3).fill({ color: 0x0b0c24, alpha: 0.9 });
      } else if (kind === AREA.strike) {
        // The orbital strike's warning: a red reticle that tightens until the blast.
        const k = opts.reduced ? 1 : 0.85 + 0.15 * Math.sin(clock * 20);
        areas.circle(x, y, r * k).stroke({ width: 1, color: 0xff4d6d, alpha: 0.9 });
        areas.circle(x, y, r * 0.35).fill({ color: 0xff4d6d, alpha: 0.18 });
        for (const [dx, dy] of [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
        ] as const) {
          areas.moveTo(x + dx * r * 0.55, y + dy * r * 0.55).lineTo(x + dx * r * 1.15, y + dy * r * 1.15).stroke({ width: 2, color: 0xff6b7a, alpha: 0.9 });
        }
      } else if (kind === AREA.blast) {
        const k = Math.max(0, Math.min(1, t / 12));
        beams.circle(x, y, r * (1.1 - 0.4 * k)).fill({ color: 0xffc94a, alpha: 0.18 * k }).stroke({ width: 2, color: 0xff9a3c, alpha: k });
      } else if (kind === AREA.bomblet) {
        // A cluster bomblet (Nov plan B3): a small charge whose ring closes in, blinking faster just before it blows.
        const k = Math.max(0, Math.min(1, t / 30));
        const blink = opts.reduced ? 0.8 : t < 12 ? (Math.sin(clock * 40) > 0 ? 1 : 0.3) : 0.6 + 0.3 * Math.sin(clock * 14);
        areas.circle(x, y, r).stroke({ width: 1, color: 0xff9a3c, alpha: 0.5 });
        areas.circle(x, y, Math.max(1, r * k)).stroke({ width: 1, color: 0xffc94a, alpha: 0.85 });
        areas.rect(x - 1, y - 1, 2, 2).fill({ color: 0xffc94a, alpha: blink });
      } else if (kind === AREA.singularity) {
        drawSingularity(x, y, r, t, i * 65536 + a.gen[i]!, live);
      } else if (kind === AREA.collapse) {
        drawCollapse(x, y, r, t);
      } else if (kind === AREA.slowField) {
        areas.circle(x, y, r).fill({ color: 0x6fb7ff, alpha: 0.12 }).stroke({ width: 1, color: 0x6fb7ff, alpha: 0.5 });
      } else if (kind === AREA.aura) {
        const arc = a.arc[i]!;
        if (arc > 0) {
          const mid = a.angle[i]! * STEP_RAD;
          const half = (arc * STEP_RAD) / 2;
          areas.moveTo(x, y).arc(x, y, r, mid - half, mid + half).closePath().fill({ color: pal.good, alpha: 0.12 }).stroke({ width: 1, color: pal.good, alpha: 0.4 });
        } else {
          areas.circle(x, y, r).fill({ color: pal.good, alpha: 0.08 }).stroke({ width: 1, color: pal.good, alpha: 0.35 });
        }
      }
    }
    // Evolution rings around the probe.
    for (const ring of fx.rings) {
      if (ring.fill) areas.circle(ring.x, ring.y, ring.radius).fill({ color: ring.color, alpha: ring.alpha * 0.8 });
      else areas.circle(ring.x, ring.y, ring.radius).stroke({ width: 3, color: ring.color, alpha: ring.alpha });
    }
  }

  /**
   * A slice of flame on the light layer whose tip fades in steps (2026-11-28: no hard rim): full `alpha` to 72 % of
   * `len`, half to 88 %, a quarter to its end (three slices from (x, y) whose light adds up).
   */
  function fadingWedge(x: number, y: number, len: number, a0: number, a1: number, color: number, alpha: number): void {
    beams.moveTo(x, y).arc(x, y, len, a0, a1).closePath().fill({ color, alpha: alpha * 0.25 });
    beams.moveTo(x, y).arc(x, y, len * 0.88, a0, a1).closePath().fill({ color, alpha: alpha * 0.25 });
    beams.moveTo(x, y).arc(x, y, len * 0.72, a0, a1).closePath().fill({ color, alpha: alpha * 0.5 });
  }

  /**
   * A mythic's singularity while it pulls (plan «rareza Mítica» M2): over its reach a faint violet well with arcs in its
   * four tones winding in towards it; a core darker than the field (under the fauna it swallows) in a dark halo, that
   * opens fast and shrinks just before it collapses; its rings of light turning round it over the fauna, and motes
   * spiralling in while the run advances. With reduced motion: no motes, the rings and arcs still and soft, the core at
   * its size.
   */
  function drawSingularity(x: number, y: number, reach: number, ttl: number, key: number, live: boolean): void {
    const total = Math.max(1, ticks(singularityOf(content).seconds));
    const k = Math.max(0, Math.min(1, 1 - (ttl - 2) / total));
    const calm = opts.reduced;
    const grow = calm ? 1 : Math.min(1, k / 0.1);
    const shrink = calm || k < 0.85 ? 1 : 1 - ((k - 0.85) / 0.15) * 0.5;
    const core = HOLE_CORE * grow * shrink;
    areas.circle(x, y, reach).fill({ color: 0x1a0d3a, alpha: 0.16 }).stroke({ width: 1, color: IRIS[3], alpha: 0.2 });
    for (let q = 0; q < 4; q++) {
      // Each arc slides from the edge of its reach into the core, brightening, and starts again.
      const f = calm ? (q + 0.5) / 4 : (clock * 0.9 + q / 4) % 1;
      const rr = core + (reach - core) * (1 - f);
      const a0 = (calm ? 0 : -clock * 2.4) + (q * Math.PI) / 2 + f * 2.5;
      arcFrom(areas, x, y, rr, a0, a0 + 0.9 + f * 0.6).stroke({ width: 1.5, color: IRIS[q]!, alpha: 0.2 + 0.4 * f });
    }
    areas.circle(x, y, core * 1.9).fill({ color: VOID, alpha: 0.35 });
    areas.circle(x, y, core).fill({ color: VOID, alpha: 0.97 });
    // Light that adds up over the fauna it pulls in: a violet and a magenta glow, and two rings in its tones turning
    // opposite ways round the core.
    beams.circle(x, y, core * 2.4).fill({ color: IRIS[3], alpha: calm ? 0.05 : 0.08 });
    beams.circle(x, y, core * 1.5).fill({ color: IRIS[0], alpha: calm ? 0.06 : 0.1 });
    const spin = calm ? 0 : clock * 5;
    for (let q = 0; q < 4; q++) {
      const a0 = spin + (q * Math.PI) / 2;
      arcFrom(beams, x, y, core + 2, a0, a0 + Math.PI / 2 - 0.1).stroke({ width: 3, color: IRIS[q]!, alpha: calm ? 0.6 : 1 });
      const b0 = -spin * 0.6 + (q * Math.PI) / 2 + Math.PI / 4;
      arcFrom(beams, x, y, core * 1.6 + 2, b0, b0 + Math.PI / 2 - 0.5).stroke({ width: 1.5, color: IRIS[(q + 1) % 4]!, alpha: calm ? 0.35 : 0.65 });
    }
    if (!calm && live) fx.swirl(key, x, y, reach, frameDt, IRIS);
  }

  /**
   * Its collapse: an iridescent ring bursting out to its blast with a brief light at its heart (plus the sparks fed by
   * its event). With reduced motion it does not grow: a soft ring where it hit, fading.
   */
  function drawCollapse(x: number, y: number, blast: number, ttl: number): void {
    const k = Math.max(0, Math.min(1, ttl / COLLAPSE_TICKS));
    if (opts.reduced) {
      for (let q = 0; q < 4; q++) arcFrom(beams, x, y, blast * 0.7, (q * Math.PI) / 2, ((q + 1) * Math.PI) / 2 - 0.12).stroke({ width: 2, color: IRIS[q]!, alpha: 0.5 * k });
      return;
    }
    const rad = blast * (0.2 + 0.85 * Math.sqrt(1 - k));
    beams.circle(x, y, rad).fill({ color: 0xffffff, alpha: 0.12 * k * k });
    const spin = clock * 3;
    for (let q = 0; q < 4; q++) {
      const a0 = spin + (q * Math.PI) / 2;
      arcFrom(beams, x, y, rad, a0, a0 + Math.PI / 2 - 0.12).stroke({ width: 3, color: IRIS[q]!, alpha: k });
      arcFrom(beams, x, y, rad * 0.6, -a0, -a0 + Math.PI / 2 - 0.2).stroke({ width: 1, color: IRIS[(q + 2) % 4]!, alpha: 0.6 * k });
    }
  }

  /** `now`: simulation time in ticks, with the frame's fraction (warnings wait while the simulation stops). */
  function drawWarnings(now: number, sim: Sim): void {
    warnings.clear();
    let meteors = 0;
    let replicas = 0;
    for (let i = warns.length - 1; i >= 0; i--) {
      const wv = warns[i]!;
      const k = warningProgress(wv, now);
      if (k === null) {
        warns.splice(i, 1);
        continue;
      }
      const pulse = opts.reduced ? 0.4 : 0.3 + 0.2 * Math.sin(clock * 18);
      // A charge and a lance warn with their line; a blink, like a blast, with the circle where it lands. A Core's laser
      // and closing ring (Nov plan B4) draw their own.
      if (isCoreWarning(wv)) {
        drawCoreWarning(warnings, wv, k, pulse, opts.reduced ? 0 : clock, pal);
        // Lote 1.1: a replica is the Núcleo's own sprite, faint and violet, fading in where it stands.
        if (wv.kind === 'shadows' && sim.boss) {
          const id = enemySprite(sim, sim.boss.index);
          const box = atlas.box(id);
          const zoom = box ? bossScale(box, sim.enemies.radius[sim.boss.index]!, cam?.zoom ?? 1) : 1;
          for (let j = 0; j < wv.count; j++) {
            const at = replicaAt(wv, j);
            const r = replicaPool.at(replicas++);
            r.texture = atlas.frames[id]![frameOf(id, j * 0.5)]!;
            if (box) {
              const an = bossAnchor(atlas.defs[id]!, box);
              r.anchor.set(an.x, an.y);
            } else r.anchor.set(0.5);
            r.scale.set(zoom);
            r.position.set(Math.round(at.x), Math.round(at.y));
            r.tint = 0xb39dff;
            r.alpha = opts.reduced ? 0.55 : 0.3 + 0.35 * k + 0.1 * Math.sin(clock * 20 + j);
          }
        }
      } else if (wv.kind === 'charge' || wv.kind === 'lance') {
        const a = wv.angle * STEP_RAD;
        const ex = wv.x + Math.cos(a) * wv.radius;
        const ey = wv.y + Math.sin(a) * wv.radius;
        warnings.moveTo(wv.x, wv.y).lineTo(ex, ey).stroke({ width: 10, color: pal.danger, alpha: pulse });
        warnings.moveTo(wv.x, wv.y).lineTo(wv.x + (ex - wv.x) * k, wv.y + (ey - wv.y) * k).stroke({ width: 2, color: pal.bad, alpha: 0.9 });
      } else if (wv.kind === 'burst') {
        warnings.circle(wv.x, wv.y, wv.radius * (2.2 - 1.2 * k)).stroke({ width: 2, color: pal.danger, alpha: 0.7 });
      } else if (wv.kind === 'meteor') {
        // A meteor of the hazards (2026-11-16): its circle fills as it comes down from the sky onto it.
        const blink = opts.reduced ? 0.85 : 0.55 + 0.4 * Math.abs(Math.sin(clock * (6 + 20 * k)));
        warnings.circle(wv.x, wv.y, wv.radius).stroke({ width: 2, color: pal.danger, alpha: blink });
        warnings.circle(wv.x, wv.y, wv.radius * k).fill({ color: pal.danger, alpha: 0.12 + 0.2 * k });
        const own = `event-meteor-${sectorId}`;
        const id = atlas.frames[own] ? own : 'event-meteor-outer-nebula';
        const s = meteorPool.at(meteors++);
        s.texture = atlas.frames[id]![frameOf(id)]!;
        s.anchor.set(0.5, 0.75);
        const fall = (1 - k) * 160;
        s.position.set(Math.round(wv.x + fall * 0.35), Math.round(wv.y - fall));
        s.alpha = 0.6 + 0.4 * k;
      } else if (wv.kind === 'explode') {
        // A blast on its way (a volatile elite's corpse, a Core's mine; 2026-11-14): its whole reach drawn bold, blinking
        // faster as the fuse burns, and filling up until it goes off.
        const blink = opts.reduced ? 0.85 : 0.5 + 0.45 * Math.abs(Math.sin(clock * (5 + 26 * k)));
        warnings.circle(wv.x, wv.y, wv.radius).stroke({ width: 2.5, color: pal.danger, alpha: blink });
        warnings.circle(wv.x, wv.y, wv.radius * k).fill({ color: pal.danger, alpha: 0.16 + 0.22 * k });
      } else {
        warnings.circle(wv.x, wv.y, wv.radius).stroke({ width: 1, color: pal.danger, alpha: 0.8 });
        warnings.circle(wv.x, wv.y, wv.radius * k).fill({ color: pal.danger, alpha: 0.25 });
      }
    }
    meteorPool.hideFrom(new Uint8Array(Math.max(1, meteors)).fill(1), meteors);
    replicaPool.hideFrom(new Uint8Array(Math.max(1, replicas)).fill(1), replicas);
  }

  function drawEnemies(sim: Sim, alpha: number): void {
    const en = sim.enemies;
    marks.clear();
    const glitchOn = !opts.reduced && clock % 0.8 < 0.08;
    for (let i = 0; i < en.top; i++) {
      if (!en.alive[i]) continue;
      const id = enemySprite(sim, i);
      const x = Math.round(lerp(en.px[i]!, en.x[i]!, alpha));
      const y = Math.round(lerp(en.py[i]!, en.y[i]!, alpha));
      const s = enemyPool.at(i);
      const flash = en.flashT[i]! > 0;
      const fr = frameOf(id, i * 0.37);
      s.texture = (flash ? atlas.white[id] : atlas.frames[id])![fr]!;
      // A Núcleo is drawn at the size of its body (boss-scale.ts, plan del lote 1.1): its opaque box fills 2r in whole
      // screen pixels, anchored on that box's centre. Its ring and its glitch copies follow the same scale.
      const box = en.boss[i] ? atlas.box(id) : null;
      const k = box ? bossScale(box, en.radius[i]!, cam?.zoom ?? 1) : 1;
      if (box) {
        const a = bossAnchor(atlas.defs[id]!, box);
        s.anchor.set(a.x, a.y);
      } else s.anchor.set(0.5);
      s.position.set(x, y);
      const def = content.enemies[en.type[i]!];
      const facingLeft = Math.cos(en.facing[i]! * STEP_RAD) < 0;
      s.scale.set(en.boss[i] ? k : facingLeft ? -1 : 1, en.boss[i] ? k : 1);
      if (en.elite[i] && !en.boss[i]) s.scale.set((facingLeft ? -1 : 1) * 1.25, 1.25);
      // A Core away in its blink is a faint ghost until it lands (its mark is on the ground).
      const away = en.boss[i] === 1 && sim.boss?.active?.kind === 'blink';
      s.alpha = away ? 0.2 : en.fuseT[i]! > 0 ? 0.5 + 0.5 * Math.sin(clock * 30) : en.hackT[i]! > 0 ? 0.75 : 1;
      s.tint = en.hackT[i]! > 0 ? 0xffc94a : opts.reduced && (en.elite[i] || en.boss[i]) ? 0xffd0dc : 0xffffff;
      // Struck by a jump (zaps.ts): its hit flash in the jump's colour, then electrified (flickering, fading) for half a
      // second; the spark follows it as it moves.
      const zapped = zaps.sparks.length > 0 ? zaps.zappedAt(x, y, en.radius[i]! + 3, clock) : null;
      if (zapped !== null) {
        zapped.x = x;
        zapped.y = y;
        zapped.r = en.radius[i]!;
        const k = zapTint(clock - zapped.at, opts.reduced);
        if (k > 0) s.tint = mixColor(s.tint, towardWhite(zapped.color, flash ? 0.35 : 0.5), k);
      }
      // A frosty enemy of the Escarcha (lote 1.1): pale, as if rimed.
      if (en.frost[i]) s.tint = mixColor(s.tint, FROST_TINT, 0.45);
      const special = en.elite[i]! > 0 || en.boss[i] === 1;
      // Its danger ring hugs what is drawn: a Núcleo's half-size is its scaled box's, an elite's its body's.
      const half = box ? (Math.max(box.w, box.h) * k) / 2 : en.radius[i]!;
      if (special) marks.circle(x, y + half * 0.6, half + 2).stroke({ width: 1, color: pal.danger, alpha: 0.55 });
      // Any shield shows: elites' own and the one a corruptor lends.
      if (en.shield[i]! > 0) marks.circle(x, y, en.radius[i]! + 4).stroke({ width: 1, color: 0xbfe3ff, alpha: 0.8 });
      drawStates(sim, i, x, y);
      if (def && !en.boss[i] && def.behavior.kind === 'armored') {
        const mid = en.facing[i]! * STEP_RAD;
        const half = ((def.behavior.arc / 360) * Math.PI * 2) / 2;
        arcFrom(marks, x, y, en.radius[i]! + 3, mid - half, mid + half).stroke({ width: 2, color: en.corrT[i]! > 0 ? (pal.element['corrosion'] ?? 0x45e3a6) : 0xb9bfe6, alpha: 0.9 });
      }
      for (const [pool, tint, dx] of [
        [glitchA, 0xff4d6d, -1],
        [glitchB, 0x6fe3ff, 1],
      ] as const) {
        if (special && glitchOn) {
          const g = pool.at(i);
          g.texture = atlas.white[id]![fr]!;
          g.anchor.copyFrom(s.anchor);
          g.position.set(x + dx * k, y);
          g.scale.copyFrom(s.scale);
          g.tint = tint;
          g.alpha = 0.7;
          enemies.setChildIndex(g, Math.max(0, enemies.getChildIndex(s)));
        } else if (pool.list[i]) pool.list[i]!.visible = false;
      }
    }
    enemyPool.hideFrom(en.alive, en.top);
    glitchA.hideFrom(en.alive, en.top);
    glitchB.hideFrom(en.alive, en.top);
    // A dead enemy's mark and stun stars go with it (they would linger until the slot is reused).
    pipPool.hideFrom(en.alive, en.top);
    starA.hideFrom(en.alive, en.top);
    starB.hideFrom(en.alive, en.top);
  }

  /** An enemy's element mark (a tinted drop), stun (twinkling stars) and shatter (cracks around it). */
  function drawStates(sim: Sim, i: number, x: number, y: number): void {
    const en = sim.enemies;
    const top = y - en.radius[i]! - 5;
    if (en.markT[i]! > 0 && en.mark[i]! > 0) {
      const pip = pipPool.at(i);
      const element = ELEMENT_IDS[en.mark[i]! - 1] ?? '';
      pip.texture = (atlas.frames[`mark-${element}`] ?? atlas.frames['mark-pip']!)[0]!;
      pip.anchor.set(0.5);
      pip.position.set(x, top);
      pip.tint = pal.element[element] ?? 0xffffff;
      pip.alpha = Math.min(1, en.markT[i]! / 30);
    } else if (pipPool.list[i]) pipPool.list[i]!.visible = false;
    for (const [pool, phase] of [
      [starA, 0],
      [starB, Math.PI],
    ] as const) {
      if (en.freezeT[i]! > 0) {
        const s = pool.at(i);
        const a = (opts.reduced ? 0 : clock * 5) + phase;
        s.texture = atlas.frames['stun-star']![frameOf('stun-star', i + phase)]!;
        s.anchor.set(0.5);
        s.position.set(Math.round(x + Math.cos(a) * (en.radius[i]! + 2)), Math.round(top - 2 + Math.sin(a) * 2));
      } else if (pool.list[i]) pool.list[i]!.visible = false;
    }
    if (en.vulnT[i]! > 0) {
      const r = en.radius[i]! + 3;
      for (let k = 0; k < 4; k++) {
        const a = (k * Math.PI) / 2 + 0.6;
        const cx = x + Math.cos(a) * r;
        const cy = y + Math.sin(a) * r;
        marks.moveTo(cx, cy).lineTo(cx + Math.cos(a + 0.9) * 3, cy + Math.sin(a + 0.9) * 3).lineTo(cx + Math.cos(a) * 3, cy + Math.sin(a) * 3).stroke({ width: 1, color: 0xbfe3ff, alpha: 0.9 });
      }
    }
  }

  function drawProps(sim: Sim, alpha: number): void {
    const pr = sim.props;
    const rocks = BIOME_LOOK[opts.biome ?? 'nebula'].props;
    propMarks.clear();
    for (let i = 0; i < pr.top; i++) {
      if (!pr.alive[i]) continue;
      const id = rocks[pr.look[i]!] ?? rocks[0];
      const s = propPool.at(i);
      const flash = pr.flashT[i]! > 0;
      s.texture = (flash ? atlas.white[id] : atlas.frames[id])![0]!;
      s.anchor.set(0.5);
      const x = Math.round(pr.x[i]!);
      const y = Math.round(pr.y[i]!);
      s.position.set(x, y);
      const half = Math.ceil((atlas.defs[id]?.h ?? 12) / 2);
      const k = pr.maxHp[i]! > 0 ? Math.max(0, pr.hp[i]! / pr.maxHp[i]!) : 1;
      if (k < 1) {
        // A small red life bar once it has been hit, and cracks as it weakens.
        const bw = Math.max(12, Math.round(pr.radius[i]! * 2));
        const bx = x - Math.round(bw / 2);
        const by = y - half - 4;
        propMarks.rect(bx - 1, by - 1, bw + 2, 4).fill({ color: 0x0b0c24, alpha: 0.85 });
        propMarks.rect(bx, by, Math.max(1, Math.round(bw * k)), 2).fill({ color: pal.danger });
        if (k < 0.66) propMarks.moveTo(x - 3, y - 3).lineTo(x, y).lineTo(x - 1, y + 3).stroke({ width: 1, color: 0x0b0c24, alpha: 0.9 });
        if (k < 0.33) propMarks.moveTo(x + 3, y - 2).lineTo(x + 1, y + 1).lineTo(x + 4, y + 3).stroke({ width: 1, color: 0x0b0c24, alpha: 0.9 });
      } else if (!opts.reduced) {
        // A glint now and then says "this one can be broken".
        const phase = (clock * 0.45 + i * 0.37) % 1;
        if (phase < 0.06) propMarks.rect(x + Math.round(pr.radius[i]! / 2), y - half + 1, 1, 1).fill({ color: 0xf3f5ff, alpha: 1 - phase / 0.06 });
      }
    }
    propPool.hideFrom(pr.alive, pr.top);
    drawSatellites(sim, alpha);
    drawEvents(sim, alpha);
  }

  /**
   * The in-run events (2026-11-16): the abandoned ship in its sector's look, with its area dashed on the ground and the
   * looting going round it in gold; the supply capsule falling onto its green target, then waiting; the gold mark on the
   * bounty hunter.
   */
  function drawEvents(sim: Sim, alpha: number): void {
    eventFloor.clear();
    sectorId = sim.sector.id;
    const T = sim.content.events;
    const en = sim.enemies;
    let n = 0;
    let m = 0;
    for (const ev of sim.world.active) {
      if (ev.kind === 'bounty') {
        const e = ev.enemy;
        if (e < 0 || !en.alive[e] || en.gen[e] !== ev.enemyGen) continue;
        const s = bountyPool.at(m++);
        s.texture = atlas.frames['event-bounty']![frameOf('event-bounty')]!;
        s.anchor.set(0.5);
        // Its frame round the hunter, whatever its size.
        s.scale.set(Math.max(1, (en.radius[e]! * 2 + 8) / 13));
        s.position.set(Math.round(lerp(en.px[e]!, en.x[e]!, alpha)), Math.round(lerp(en.py[e]!, en.y[e]!, alpha)));
        continue;
      }
      const x = Math.round(ev.x);
      const y = Math.round(ev.y);
      // The hazards are drawn on the ground, no sprite of their own (the meteors fall with their warnings).
      if (ev.kind === 'meteors') continue;
      if (ev.kind === 'storm') {
        drawStorm(x, y, T.storm.radius);
        continue;
      }
      if (ev.kind === 'well') {
        drawWell(x, y, T.well.radius, T.well.core);
        continue;
      }
      if (ev.kind === 'ambush') {
        // The ring that is about to close: dashed red round the probe, tightening as the warning runs out.
        const k = 1 - ev.progress / Math.max(1, T.ambush.warn * 60);
        const spin = opts.reduced ? 0 : clock * 1.2;
        const pulse = opts.reduced ? 0.85 : 0.55 + 0.4 * Math.abs(Math.sin(clock * 10));
        dashedArc(eventFloor, x, y, T.ambush.distance * (1.25 - 0.25 * k), spin, spin + Math.PI * 2, { width: 3, color: pal.danger, alpha: pulse });
        continue;
      }
      const s = eventPool.at(n++);
      s.anchor.set(0.5);
      s.alpha = 1;
      if (ev.kind === 'wreck') {
        const own = `event-wreck-${sim.sector.id}`;
        const id = atlas.frames[own] ? own : 'event-wreck-outer-nebula';
        s.texture = atlas.frames[id]![frameOf(id)]!;
        s.position.set(x, y);
        const r = T.wreck.radius;
        const spin = opts.reduced ? 0 : clock * 0.4;
        dashedArc(eventFloor, x, y, r, spin, spin + Math.PI * 2, { width: 1.5, color: 0xffc94a, alpha: 0.55 });
        const k = Math.min(1, ev.progress / Math.max(1, T.wreck.hold * 60));
        if (k > 0) arcFrom(eventFloor, x, y, r, -Math.PI / 2, -Math.PI / 2 + k * Math.PI * 2).stroke({ width: 3, color: 0xffc94a, alpha: 0.95 });
      } else {
        // Landing: it comes down from above onto a target that closes in; landed, a soft ring says «touch it».
        const k = ev.progress > 0 ? ev.progress / Math.max(1, T.capsule.warn * 60) : 0;
        s.texture = atlas.frames['event-capsule']![frameOf('event-capsule')]!;
        s.position.set(x, Math.round(y - k * 90));
        s.alpha = k > 0 ? 0.55 + 0.45 * (1 - k) : 1;
        const r = T.capsule.radius + (k > 0 ? 18 * k : 2);
        const pulse = opts.reduced ? 0.8 : 0.55 + 0.35 * Math.abs(Math.sin(clock * (k > 0 ? 8 : 3)));
        eventFloor.circle(x, y, r).stroke({ width: k > 0 ? 2 : 1.5, color: 0x45e3a6, alpha: pulse });
      }
    }
    eventPool.hideFrom(new Uint8Array(Math.max(1, n)).fill(1), n);
    bountyPool.hideFrom(new Uint8Array(Math.max(1, m)).fill(1), m);
  }

  /** A Static storm: a violet cloud with its edge crackling, sparks jumping inside. */
  function drawStorm(x: number, y: number, r: number): void {
    const spin = opts.reduced ? 0 : clock * 0.8;
    eventFloor.circle(x, y, r).fill({ color: 0x8e2bb3, alpha: 0.16 });
    dashedArc(eventFloor, x, y, r, spin, spin + Math.PI * 2, { width: 2, color: 0xe05cff, alpha: 0.8 });
    // As many sparks as it is big (a spark every 10 units of radius), each a little longer in a bigger cloud.
    const sparks = Math.max(7, Math.round(r / 10));
    for (let k = 0; k < sparks; k++) {
      const a = spin * 3 + (k * Math.PI * 2) / sparks;
      const r0 = r * (0.15 + 0.7 * Math.abs(Math.sin((opts.reduced ? 1 : clock * 3) + k * 1.7)));
      const r1 = r0 + Math.max(10, r * 0.09);
      eventFloor.moveTo(x + Math.cos(a) * r0, y + Math.sin(a) * r0).lineTo(x + Math.cos(a + 0.2) * r1, y + Math.sin(a + 0.2) * r1).stroke({ width: 1.5, color: 0xf3f5ff, alpha: 0.7 });
    }
  }

  /** A gravity well: rings that close in towards a dark heart with a bright rim (its harmful core). */
  function drawWell(x: number, y: number, r: number, core: number): void {
    const t = opts.reduced ? 0.5 : (clock * 0.6) % 1;
    for (let k = 0; k < 3; k++) {
      const f = (t + k / 3) % 1;
      eventFloor.circle(x, y, core + (r - core) * (1 - f)).stroke({ width: 1.5, color: 0x6fe3ff, alpha: 0.15 + 0.45 * f });
    }
    eventFloor.circle(x, y, core).fill({ color: 0x03040e, alpha: 0.85 });
    eventFloor.circle(x, y, core).stroke({ width: 2, color: 0xb39dff, alpha: 0.95 });
  }

  /** The abandoned satellites (SIM 1.10.0): drifting, a white flash when hit, and their life bar once damaged. */
  function drawSatellites(sim: Sim, alpha: number): void {
    const list = sim.world.satellites;
    const shown = new Uint8Array(Math.max(1, list.length));
    list.forEach((sat, k) => {
      shown[k] = 1;
      const s = satPool.at(k);
      const fr = frameOf('satellite');
      s.texture = (sat.flashT > 0 ? atlas.white['satellite'] : atlas.frames['satellite'])![fr]!;
      s.anchor.set(0.5);
      const x = Math.round(lerp(sat.px, sat.x, alpha));
      const y = Math.round(lerp(sat.py, sat.y, alpha));
      s.position.set(x, y);
      const k01 = sat.maxHp > 0 ? Math.max(0, sat.hp / sat.maxHp) : 1;
      if (k01 < 1) {
        const bw = 20;
        const bx = x - bw / 2;
        const by = y - 10;
        propMarks.rect(bx - 1, by - 1, bw + 2, 4).fill({ color: 0x0b0c24, alpha: 0.85 });
        propMarks.rect(bx, by, Math.max(1, Math.round(bw * k01)), 2).fill({ color: 0x6fe3ff });
      }
    });
    satPool.hideFrom(shown, list.length);
  }

  function drawGhosts(): void {
    let k = 0;
    for (let g = ghosts.length - 1; g >= 0; g--) {
      const gh = ghosts[g]!;
      const age = clock - gh.at;
      if (age > gh.life) {
        ghosts.splice(g, 1);
        continue;
      }
      if (age < 0) continue;
      let s = ghostSprites[k];
      if (!s) {
        s = new Sprite();
        s.anchor.set(0.5);
        ghostSprites.push(s);
        ghostLayer.addChild(s);
      }
      s.visible = true;
      s.texture = atlas.white[gh.id]?.[0] ?? atlas.pixel;
      s.tint = gh.tint;
      // An anomaly's copies jump from side to side, in steps (still with reduced motion).
      const jump = gh.shake > 0 && !opts.reduced ? (Math.floor(age * 20) % 2 ? gh.shake : -gh.shake) : 0;
      s.position.set(Math.round(gh.x + jump), Math.round(gh.y));
      s.scale.set(gh.flip, 1);
      s.alpha = 0.5 * (1 - age / gh.life);
      k++;
    }
    for (; k < ghostSprites.length; k++) ghostSprites[k]!.visible = false;
  }

  /** A dash from (fx, fy) to (tx, ty): afterimages along the way (over `seconds`), sparks at both ends. */
  function dashTrail(sim: Sim | null, probe: number, fx0: number, fy0: number, tx: number, ty: number, seconds: number): void {
    const p = sim?.probes[probe];
    // The afterimages show the probe as it faced when it dashed.
    const drawing = p ? drawingOf(probe, p.def) : 'probe-lumen';
    const { id, flip } = p ? probeView(drawing, probeHeading(p)) : { id: 'probe-lumen', flip: 1 };
    // A skin with its own flame dashes in its colour (plan «skins», C2).
    const tint = probeFlame(drawing)?.dash ?? DASH_TINT;
    if (!opts.reduced) {
      const n = 5;
      for (let k = 0; k < n; k++) {
        const f = k / (n - 1);
        ghosts.push({ x: fx0 + (tx - fx0) * f, y: fy0 + (ty - fy0) * f, at: clock + seconds * f, life: GHOST_LIFE, id, flip, tint, shake: 0 });
      }
    }
    fx.burst(fx0, fy0, tint, 6, 40);
    fx.burst(tx, ty, 0xf3f5ff, 8, 55);
  }

  /**
   * Loose items. Thousands may lie on the ground (2026-11-22), so only those near the view get a sprite. A data fragment
   * or a kit about to expire warns (pickupAlpha), on the same count of ticks the simulation uses (pickupLeft). A slot's
   * sprite is reused by the next pickup in it, so its alpha is set every frame.
   */
  function drawPickups(sim: Sim, alpha: number, c: Camera): void {
    const pk = sim.pickups;
    const fade = ticks(sim.content.pickups.fadeSeconds);
    for (let i = 0; i < pk.top; i++) {
      if (!pk.alive[i]) continue;
      const x = Math.round(lerp(pk.px[i]!, pk.x[i]!, alpha));
      const y = Math.round(lerp(pk.py[i]!, pk.y[i]!, alpha));
      if (!inView(c, x, y, PICKUP_MARGIN)) {
        const off = pickupPool.list[i];
        if (off) off.visible = false;
        continue;
      }
      const kind = pk.kind[i]!;
      const v = pk.value[i]!;
      const id = kind === 0 ? (v >= 25 ? 'xp-25' : v >= 5 ? 'xp-5' : 'xp-1') : (PICKUP_SPRITE[kind] ?? 'repair');
      const s = pickupPool.at(i);
      s.texture = atlas.frames[id]![frameOf(id, i * 0.21)]!;
      s.anchor.set(0.5);
      const bob = pk.magnet[i] || opts.reduced ? 0 : Math.round(Math.sin(clock * 4 + i) * 1);
      s.position.set(x, y + bob);
      s.alpha = pickupAlpha(pickupLeft(sim, i) - alpha, fade, opts.reduced);
    }
    pickupPool.hideFrom(pk.alive, pk.top);
  }

  /** When the shot in slot `i` (generation `gen`) first showed, on the stage's clock: a laser lights up from there. */
  function bornAt(i: number, gen: number): number {
    const b = rayBorn.get(i);
    if (b && b.gen === gen) return b.at;
    rayBorn.set(i, { gen, at: clock });
    return clock;
  }

  function raySet(i: number): RaySprites {
    let r = raySprites[i];
    if (!r) {
      const make = (ax = 0) => {
        const s = new Sprite();
        s.anchor.set(ax, 0.5);
        s.blendMode = 'add';
        rays.addChild(s);
        return s;
      };
      const muzzleAx = atlas.defs['fx-muzzle']?.anchor[0] ?? 0.5;
      r = { sweep: SWEEP_GLOW.map(() => make()), halo: make(), core: make(), muzzle: make(muzzleAx), muzzleCore: make(muzzleAx), flare: make(0.5), flareCore: make(0.5) };
      raySprites[i] = r;
    }
    return r;
  }

  /**
   * A laser out of (x0, y0) along `a` (radians): its texture `full` long and `width` wide with `coreRows` of white core,
   * shown out to `shown` (it shoots out as it appears), tinted `color` with a `coreTint` core, at `env` of its light
   * (lighting up, dimming) and `flick` for its halo; its nozzle's flash `nozzle` units out. `sweep`: a lighthouse's
   * copies behind its turn.
   */
  function drawRay(i: number, x0: number, y0: number, a: number, full: number, shown: number, width: number, coreRows: number, color: number, coreTint: number, env: number, flick: number, nozzle: number, sweep: boolean): void {
    const r = raySet(i);
    rayUsed.push(i);
    const tex = rayTex.get(full, width, coreRows);
    const stretch = shown / Math.max(1, Math.round(full));
    const lay = (s: Sprite, texture: Texture, rot: number, tint: number, al: number) => {
      s.visible = al > 0.01 && stretch > 0.01;
      s.texture = texture;
      s.position.set(x0, y0);
      s.rotation = rot;
      s.scale.set(stretch, 1);
      s.tint = tint;
      s.alpha = Math.min(1, al);
    };
    r.sweep.forEach((s, k) => lay(s, tex.halo, a - (k + 1) * SWEEP_STEP, color, sweep ? env * flick * SWEEP_GLOW[k]! : 0));
    lay(r.halo, tex.halo, a, color, env * flick);
    lay(r.core, tex.core, a, coreTint, env * 0.95);
    // The flash at the nozzle, turned with the beam, and the flare where it breaks up, twinkling.
    const cos = Math.cos(a);
    const sin = Math.sin(a);
    const spot = (s: Sprite, id: string, x: number, y: number, rot: number, tint: number, al: number, offset: number) => {
      const frames = atlas.frames[id];
      s.visible = !!frames && al > 0.01;
      if (!frames) return;
      s.texture = frames[frameOf(id, offset)]!;
      s.position.set(Math.round(x), Math.round(y));
      s.rotation = rot;
      s.tint = tint;
      s.alpha = Math.min(1, al);
    };
    const nx = x0 + cos * nozzle;
    const ny = y0 + sin * nozzle;
    spot(r.muzzle, 'fx-muzzle', nx, ny, a, color, env * 0.9, i * 0.7);
    spot(r.muzzleCore, 'fx-muzzle-core', nx, ny, a, 0xffffff, env, i * 0.7);
    const flareX = x0 + cos * shown * FLARE_AT;
    const flareY = y0 + sin * shown * FLARE_AT;
    spot(r.flare, 'fx-flare', flareX, flareY, 0, color, env * 0.7, i * 1.3);
    spot(r.flareCore, 'fx-flare-core', flareX, flareY, 0, 0xffffff, env * 0.6, i * 1.3);
  }

  /** Lasers not drawn this frame (their shot is gone, or its slot holds another kind now) leave nothing behind. */
  function hideRays(): void {
    const used = new Set(rayUsed);
    raySprites.forEach((r, i) => {
      if (!r || used.has(i)) return;
      for (const s of [...r.sweep, r.halo, r.core, r.muzzle, r.muzzleCore, r.flare, r.flareCore]) s.visible = false;
    });
    rayUsed.length = 0;
  }

  /** The jumps between enemies (zaps.ts): their bolts and rings on the light layer, the sparks over them. */
  function drawZaps(): void {
    zaps.update(clock);
    const dim = crowdDim(zaps.bolts.length);
    for (const b of zaps.bolts) drawZap(zapLayer, b, clock - b.at, opts.reduced, dim);
    const body = atlas.frames['fx-spark'];
    const core = atlas.frames['fx-spark-core'];
    let k = 0;
    for (const s of zaps.sparks) {
      const age = clock - s.at;
      drawZapRing(zapLayer, s, age, opts.reduced);
      drawElectrified(zapLayer, s, age, opts.reduced);
      const f = sparkFrame(age);
      if (f < 0 || !body || !core) continue;
      let sp = sparkSprites[k];
      if (!sp) {
        sp = { body: new Sprite(), core: new Sprite() };
        sp.body.anchor.set(0.5);
        sp.core.anchor.set(0.5);
        sparkLayer.addChild(sp.body, sp.core);
        sparkSprites.push(sp);
      }
      sp.body.visible = true;
      sp.core.visible = true;
      sp.body.texture = body[f]!;
      sp.core.texture = core[f]!;
      sp.body.tint = s.color;
      sp.body.position.set(Math.round(s.x), Math.round(s.y));
      sp.core.position.set(Math.round(s.x), Math.round(s.y));
      k++;
    }
    for (; k < sparkSprites.length; k++) {
      sparkSprites[k]!.body.visible = false;
      sparkSprites[k]!.core.visible = false;
    }
  }

  function drawShots(sim: Sim, alpha: number): void {
    const s = sim.shots;
    // Wakes only while the run advances (not under a level-up card).
    const live = sim.status === 'running' && clock - tickAt < 0.1;
    for (let i = 0; i < s.top; i++) {
      if (!s.alive[i]) continue;
      const kind = s.kind[i]!;
      // A mortar's bolide and a swarm's micro-missiles are drawn whole in light (weapon-fx.ts).
      if (weaponFx.ownsShot(i)) {
        if (shotPool.list[i]) shotPool.list[i]!.visible = false;
        continue;
      }
      if (drawNovember(sim, i, kind, alpha, live)) continue;
      if (kind === SHOT.beam) {
        // A beam (beams.ts): its halo in its element's colour and a white core, from the probe along its aim, breaking
        // up at its tip; it shoots out of the nozzle as it appears and dims over its last ticks.
        if (shotPool.list[i]) shotPool.list[i]!.visible = false;
        const a = s.angle[i]! * STEP_RAD;
        const x0 = lerp(s.px[i]!, s.x[i]!, alpha);
        const y0 = lerp(s.py[i]!, s.y[i]!, alpha);
        const color = pal.element[ELEMENT_IDS[s.element[i]! - 1] ?? ''] ?? BEAM;
        const age = clock - bornAt(i, s.gen[i]!);
        const env = rayEnvelope(age, s.ttl[i]! + 1 - alpha);
        const reach = s.reach[i]!;
        const shown = reach * rayReach(age, opts.reduced);
        const flick = opts.reduced ? 0.7 : 0.64 + 0.14 * Math.sin(clock * 50 + i);
        drawRay(i, x0, y0, a, reach, shown, s.radius[i]! * 2 + 2, 2, color, 0xffffff, env, flick, NOZZLE, false);
        if (live && env > 0.5) fx.drift(i, x0 + Math.cos(a) * shown * 0.95, y0 + Math.sin(a) * shown * 0.95, a, frameDt, color, shown * 0.2);
        continue;
      }
      const id = SHOT_SPRITE[kind] ?? 'bolt';
      const sp = shotPool.at(i);
      sp.texture = atlas.frames[id]![frameOf(id, i)]!;
      sp.anchor.set(0.5);
      // A slot a hologram used keeps nothing of it.
      sp.tint = 0xffffff;
      sp.alpha = 1;
      sp.scale.set(1);
      // A missile weaves a little across its course, with its exhaust (weapon-fx.ts).
      const weave = weaponFx.weave(i);
      const along = s.angle[i]! * STEP_RAD;
      sp.position.set(Math.round(lerp(s.px[i]!, s.x[i]!, alpha) - Math.sin(along) * weave), Math.round(lerp(s.py[i]!, s.y[i]!, alpha) + Math.cos(along) * weave));
      sp.rotation = ROTATES.has(kind)
        ? s.angle[i]! * STEP_RAD
        : kind === SHOT.blade
          ? s.reach[i]! * STEP_RAD + Math.PI / 2
          : kind === SHOT.disc && !opts.reduced
            ? clock * 14
            : 0;
      if (kind === SHOT.arc) {
        // The arc flies tethered by a bolt to where it jumped from (2026-11-28, the owner: «casi no se aprecia»): the
        // probe that fired it, then each enemy it bounced off (where the bolt of that bounce ends), so its flight from
        // one to the next is seen. A turn of its heading is a bounce. And a few motes behind it.
        const color = pal.element[ELEMENT_IDS[s.element[i]! - 1] ?? ''] ?? pal.element['shock'] ?? BEAM;
        const ax = lerp(s.px[i]!, s.x[i]!, alpha);
        const ay = lerp(s.py[i]!, s.y[i]!, alpha);
        let tether = arcTethers.get(i);
        if (!tether || tether.gen !== s.gen[i]) {
          tether = { gen: s.gen[i]!, x: s.px[i]!, y: s.py[i]!, angle: s.angle[i]!, hops: 0 };
          arcTethers.set(i, tether);
        } else if (tether.angle !== s.angle[i]) {
          const hop = zaps.endNear(s.x[i]!, s.y[i]!, 24);
          tether.x = hop ? hop.x1 : s.px[i]!;
          tether.y = hop ? hop.y1 : s.py[i]!;
          tether.angle = s.angle[i]!;
          tether.hops++;
        }
        drawTether(zapLayer, tether.x, tether.y, ax, ay, color, i * 7919 + s.gen[i]! * 31 + tether.hops, Math.floor(clock * 24), opts.reduced);
        if (live) fx.trail(i, ax, ay, color, frameDt);
      }
    }
    shotPool.hideFrom(s.alive, s.top);
    for (const [i, t] of arcTethers) if (!s.alive[i] || s.gen[i] !== t.gen || s.kind[i] !== SHOT.arc) arcTethers.delete(i);
    const f = sim.foeShots;
    for (let i = 0; i < f.top; i++) {
      if (!f.alive[i]) continue;
      const sp = foePool.at(i);
      sp.texture = atlas.frames['foe-bullet']![frameOf('foe-bullet', i)]!;
      sp.anchor.set(0.5);
      sp.position.set(Math.round(lerp(f.px[i]!, f.x[i]!, alpha)), Math.round(lerp(f.py[i]!, f.y[i]!, alpha)));
    }
    foePool.hideFrom(f.alive, f.top);
  }

  /**
   * The November arsenal's shots (Nov plan B3); true when drawn whole. The harpoon adds its line and goes on to its
   * sprite; the lighthouse's beam, the thrown body, the hologram and the lobbed shell are drawn here.
   */
  function drawNovember(sim: Sim, i: number, kind: number, alpha: number, live: boolean): boolean {
    const s = sim.shots;
    const x = lerp(s.px[i]!, s.x[i]!, alpha);
    const y = lerp(s.py[i]!, s.y[i]!, alpha);
    const hide = () => {
      if (shotPool.list[i]) shotPool.list[i]!.visible = false;
    };
    if (kind === SHOT.harpoon) {
      // Its magnetic line back to the probe, with beads of light running along it (its chain, when weapon-fx.ts draws it).
      const owner = sim.probes[s.owner[i]!];
      if (owner && !weaponFx.dresses(i)) {
        const ox = lerp(owner.px, owner.x, alpha);
        const oy = lerp(owner.py, owner.y, alpha);
        beams.moveTo(ox, oy).lineTo(x, y).stroke({ width: 1, color: HOLO, alpha: 0.6 });
        for (let k = 0; k < 3; k++) {
          const f = ((opts.reduced ? 0 : clock * 1.8) + k / 3) % 1;
          beams.rect(Math.round(ox + (x - ox) * f) - 1, Math.round(oy + (y - oy) * f) - 1, 2, 2).fill({ color: 0xf3f5ff, alpha: 0.75 });
        }
      }
      return false;
    }
    if (kind === SHOT.photon) {
      // The lighthouse's beam (beams.ts): a long thin ray of warm light out of the probe (which stays in sight), a warm
      // white core, faint copies of itself behind its turn, and its tip breaking up into motes, never a hard end. Its
      // turning angle (fractional) keeps it smooth between ticks.
      hide();
      const len = Math.hypot(s.tx[i]! - s.x[i]!, s.ty[i]! - s.y[i]!);
      const a = s.reach[i]! * STEP_RAD;
      const cos = Math.cos(a);
      const sin = Math.sin(a);
      const color = pal.element[ELEMENT_IDS[s.element[i]! - 1] ?? ''] ?? PHOTON;
      const flick = opts.reduced ? 0.62 : 0.55 + 0.1 * Math.sin(clock * 37 + i);
      const age = clock - bornAt(i, s.gen[i]!);
      const env = rayEnvelope(age, Infinity);
      const full = Math.max(8, len - 8);
      const shown = full * rayReach(age, opts.reduced);
      drawRay(i, x + cos * 8, y + sin * 8, a, full, shown, s.radius[i]! + 3, 1, color, PHOTON_CORE, env, flick, 1, true);
      if (live) fx.drift(i, x + cos * (8 + shown * 0.95), y + sin * (8 + shown * 0.95), a, frameDt, color, shown * 0.2);
      return true;
    }
    if (kind === SHOT.sling) {
      // A thrown body: the enemy flies by itself; two arcs of gravity turn around it and it leaves a lilac wake.
      hide();
      const r = s.radius[i]! + 3;
      const spin = opts.reduced ? 0 : clock * 9;
      arcFrom(beams, x, y, r, spin, spin + 2).stroke({ width: 2, color: GRAVITY, alpha: 0.85 });
      arcFrom(beams, x, y, r, spin + Math.PI, spin + Math.PI + 2).stroke({ width: 2, color: GRAVITY, alpha: 0.85 });
      if (live) fx.trail(i, x, y, GRAVITY, frameDt);
      return true;
    }
    if (kind === SHOT.decoy) {
      // A hologram: its probe's own drawing, see-through and cyan, scanlines running down it and the reach of its lure
      // faint on the ground; it flickers white when it is about to blow (beta 1.2: never the enemies' red).
      const owner = sim.probes[s.owner[i]!];
      const view = probeView(owner ? drawingOf(s.owner[i]!, owner.def) : 'probe-lumen', s.angle[i]! * STEP_RAD);
      const sp = shotPool.at(i);
      sp.texture = atlas.frames[view.id]![frameOf(view.id)]!;
      sp.anchor.set(0.5);
      sp.position.set(Math.round(x), Math.round(y));
      sp.rotation = 0;
      sp.scale.set(view.flip, 1);
      const ending = s.ttl[i]! < 30 && (opts.reduced || Math.sin(clock * 30) > 0);
      sp.tint = ending ? 0xf3f5ff : HOLO;
      sp.alpha = opts.reduced ? 0.55 : 0.42 + 0.14 * Math.sin(clock * 11 + i);
      // Its scanlines and its lure's reach (or its projector, cone and scanline from weapon-fx.ts).
      if (weaponFx.dresses(i)) return true;
      const half = Math.ceil((atlas.defs[view.id]?.h ?? 16) / 2);
      for (let k = 0; k < 3; k++) {
        const ly = Math.round(y - half + ((opts.reduced ? k * 5 : clock * 18 + k * 6) % (half * 2)));
        beams.moveTo(x - half + 2, ly).lineTo(x + half - 2, ly).stroke({ width: 1, color: HOLO, alpha: 0.22 });
      }
      areas.circle(x, y, s.reach[i]!).stroke({ width: 1, color: HOLO, alpha: 0.07 });
      return true;
    }
    if (kind === SHOT.shell) {
      // A lobbed shell: its shadow runs along the ground while the shell rises and falls on its arc (its flight's
      // progress), towards a ring that closes on where it will land.
      const life = Math.max(1, s.life[i]!);
      const t = Math.max(0, Math.min(1, (life - s.ttl[i]! - 1 + alpha) / life));
      const span = life * Math.hypot(s.vx[i]!, s.vy[i]!);
      const lift = Math.min(70, span * 0.35) * 4 * t * (1 - t);
      marks.ellipse(x, y, 4, 2).fill({ color: 0x03040e, alpha: 0.45 });
      marks.circle(s.tx[i]!, s.ty[i]!, s.reach[i]! * (1.15 - 0.15 * t)).stroke({ width: 1, color: 0xff9a3c, alpha: 0.25 + 0.5 * t });
      const sp = shotPool.at(i);
      sp.texture = atlas.frames['mortar-shell']![frameOf('mortar-shell', i)]!;
      sp.anchor.set(0.5);
      sp.position.set(Math.round(x), Math.round(y - lift));
      sp.rotation = 0;
      sp.tint = 0xffffff;
      sp.alpha = 1;
      sp.scale.set(1);
      if (live) fx.trail(i, x, y - lift, 0xb9bfe6, frameDt);
      return true;
    }
    return false;
  }

  function drawProbes(sim: Sim, alpha: number): void {
    const flags = new Uint8Array(sim.probes.length);
    // My dying probe is the death's to draw (or gone).
    const hidden = death.hides();
    const coop = sim.coop;
    tagAt.length = 0;
    glow.visible = false;
    sim.probes.forEach((p, i) => {
      // Co-op: a fallen probe stays on the ground (to be revived) and an away one shows as a ghost.
      const shown = (p.alive || (coop !== null && (p.life === 'down' || p.life === 'away'))) && i !== hidden;
      flags[i] = shown ? 1 : 0;
      if (!shown) return;
      const s = probePool.at(i);
      // Eight ways (open beta): where it moves, also with manual aim (the mouse only steers the shots), as one of the
      // drawings turned for up, down and the diagonals, or mirrored for the left side.
      const drawing = drawingOf(i, p.def);
      const view = probeView(drawing, probeHeading(p));
      s.texture = atlas.frames[view.id]![frameOf(view.id)]!;
      s.anchor.set(0.5);
      const at = glided(i, lerp(p.px, p.x, alpha), lerp(p.py, p.y, alpha));
      const x = Math.round(at.x);
      // Lifting off up the beacon's column with the extraction (beacon.ts): drawn higher and higher, only the drawing.
      const y = Math.round(at.y) + beacon.rise(i);
      s.position.set(x, y);
      looks[i] = { id: view.id, frame: frameOf(view.id), flip: view.flip, x, y };
      // Thrown by an anomaly: it tunes in, in steps, with its red and cyan copies coming together under it.
      const thrown = anomalyMarks.findLast((m) => m.e.probe === i && m.e.what === 'blink');
      const thrownAge = thrown ? clock - thrown.at : Infinity;
      const split = thrown ? splitOffset(thrown, thrownAge, opts.reduced) : 0;
      for (const [pool, tint, side] of [
        [splitA, GLITCH_RED, -1],
        [splitB, GLITCH_CYAN, 1],
      ] as const) {
        if (split > 0 && p.alive) {
          const c = pool.at(i);
          c.texture = atlas.white[view.id]?.[frameOf(view.id)] ?? atlas.pixel;
          c.anchor.set(0.5);
          c.position.set(x + side * split, y);
          c.scale.set(view.flip, 1);
          c.tint = tint;
          c.alpha = 0.7 * (1 - thrownAge / SPLIT_S);
        } else if (pool.list[i]) pool.list[i]!.visible = false;
      }
      // My own probe's glow, under it, where it is drawn (Accesibilidad; off by default).
      if (i === (opts.me ?? opts.probe)) {
        glow.position.set(x, y);
        glow.visible = !!opts.probeGlow;
      }
      s.scale.set(view.flip, 1);
      s.tint = (hurtBlink.get(i) ?? 0) > clock ? pal.hurt : 0xffffff;
      // Its thruster while it moves and the run advances, out of the nozzle of the drawing shown (snapped to its
      // eight ways, so the puffs leave the turbine itself).
      if (p.alive && p.moving && sim.status === 'running' && clock - tickAt < 0.1 && !(coop && (p.life === 'down' || p.life === 'away'))) {
        fx.thrust(i, x, y, Math.round(probeHeading(p) / (Math.PI / 4)) * (Math.PI / 4), frameDt, probeNozzle(drawing), probeFlame(drawing) ?? undefined);
      }
      if (coop && i !== opts.probe) {
        // A teammate: its colour under it, and its name over it (drawn with the labels).
        marks.ellipse(x, y + PROBE_HALF, PROBE_HALF + 1, 3).stroke({ width: 2, color: pal.team[i % pal.team.length]!, alpha: 0.8 });
        tagAt.push({ i, x, y });
      }
      if (coop && p.life === 'down') {
        // Fallen: grey on the ground, its countdown in red, a teammate's revive filling in green, and the reach.
        s.tint = 0x8890c4;
        s.alpha = 0.6;
        const left = Math.max(0, p.downT / Math.max(1, coop.downSeconds * 60));
        const revive = Math.min(1, p.reviveT / Math.max(1, coop.reviveSeconds * 60));
        marks.circle(x, y, coop.reviveRadius).stroke({ width: 1, color: pal.good, alpha: 0.22 });
        // The countdown is dashed and the revive solid with a «+» at its head: told apart by shape, not only colour.
        if (left > 0) dashedArc(marks, x, y, PROBE_HALF + 4, -Math.PI / 2, -Math.PI / 2 + left * Math.PI * 2, { width: 2, color: pal.danger, alpha: 0.9 });
        if (revive > 0) {
          const end = -Math.PI / 2 + revive * Math.PI * 2;
          arcFrom(marks, x, y, PROBE_HALF + 8, -Math.PI / 2, end).stroke({ width: 3, color: pal.good, alpha: 0.95 });
          const hx = x + Math.cos(end) * (PROBE_HALF + 8);
          const hy = y + Math.sin(end) * (PROBE_HALF + 8);
          marks.moveTo(hx - 3, hy).lineTo(hx + 3, hy).moveTo(hx, hy - 3).lineTo(hx, hy + 3).stroke({ width: 2, color: 0xf3f5ff, alpha: 0.95 });
        }
        return;
      }
      if (coop && p.life === 'away') {
        s.alpha = 0.3;
        return;
      }
      // Invulnerable: a soft shimmer, not a hard blink.
      s.alpha = p.invulnT > 0 ? (opts.reduced ? 0.75 : 0.72 + 0.28 * Math.sin(clock * 14)) : 1;
      if (thrown) s.alpha *= landingAlpha(thrownAge, opts.reduced);
      if (p.invulnT > 0) marks.circle(x, y, PROBE_HALF + 2).stroke({ width: 1, color: DASH_TINT, alpha: opts.reduced ? 0.35 : 0.25 + 0.2 * Math.sin(clock * 14) });
      if (p.shield > 0) marks.circle(x, y, PROBE_HALF + 3).stroke({ width: 1, color: 0xbfe3ff, alpha: 0.7 });
      if (i === opts.probe) lastProbe = { x, y };
    });
    probePool.hideFrom(flags, flags.length);
    splitA.hideFrom(flags, flags.length);
    splitB.hideFrom(flags, flags.length);
  }

  /**
   * Where probe `i` is drawn: at (x, y), or on its way there while a jump that lands at once in the sim (a quirk's
   * dash, an anomaly's throw) glides, eased out. The camera follows the same point, so it never jumps either.
   */
  function glided(i: number, x: number, y: number): { x: number; y: number } {
    const gl = glides.get(i);
    if (!gl) return { x, y };
    const k = (clock - gl.t0) / gl.dur;
    if (k >= 1 || opts.reduced) {
      glides.delete(i);
      return { x, y };
    }
    const e = 1 - (1 - k) * (1 - k);
    return { x: gl.fx + (gl.tx - gl.fx) * e + (x - gl.tx), y: gl.fy + (gl.ty - gl.fy) * e + (y - gl.ty) };
  }

  /** The anomalies going off (anomaly.ts), dropped once over. */
  function drawAnomalies(): void {
    glitchFx.clear();
    for (let i = anomalyMarks.length - 1; i >= 0; i--) {
      if (!drawAnomaly(glitchFx, anomalyMarks[i]!, clock - anomalyMarks[i]!.at, opts.reduced)) anomalyMarks.splice(i, 1);
    }
  }

  /** A relic's anomaly went off: its glitch, sparks and (mine) a word over the probe and a small jolt. */
  function anomalyFx(e: Extract<SimEvent, { t: 'anomaly' }>): void {
    const mine = e.probe === (opts.me ?? opts.probe);
    const tear = mine && !opts.reduced && clock - lastTearAt >= TEAR_GAP;
    if (tear) lastTearAt = clock;
    anomalyCount = (anomalyCount + 1) | 0;
    anomalyMarks.push({ e, at: clock, mine, tear, seed: Math.imul(anomalyCount, 2654435761) });
    const n = mine ? 1 : 0.5;
    if (e.what === 'blink') {
      glides.set(e.probe, { fx: e.fx, fy: e.fy, tx: e.tx, ty: e.ty, t0: clock, dur: GLIDE_S });
      // Where it was: its red and cyan copies, left behind, jumping; where it lands: static.
      const p = lastSim?.probes[e.probe];
      const drawing = p ? drawingOf(e.probe, p.def) : 'probe-lumen';
      const { id, flip } = p ? probeView(drawing, probeHeading(p)) : { id: 'probe-lumen', flip: 1 };
      if (!opts.reduced) {
        ghosts.push({ x: e.fx - 2, y: e.fy, at: clock, life: 0.3, id, flip, tint: GLITCH_RED, shake: 2 });
        ghosts.push({ x: e.fx + 2, y: e.fy, at: clock, life: 0.3, id, flip, tint: GLITCH_CYAN, shake: 2 });
      }
      fx.burst(e.fx, e.fy, GLITCH_LILAC, Math.round(8 * n), 50);
      fx.burst(e.tx, e.ty, GLITCH_MAGENTA, Math.round(10 * n), 70);
      fx.burst(e.tx, e.ty, GLITCH_RED, Math.round(4 * n), 40);
      fx.burst(e.tx, e.ty, GLITCH_CYAN, Math.round(4 * n), 40);
    } else if (e.what === 'freeze') {
      fx.burst(e.fx, e.fy, GLITCH_LILAC, Math.round(12 * n), 90);
      fx.burst(e.fx, e.fy, GLITCH_CYAN, Math.round(6 * n), 60);
    } else {
      for (let t = 0; t + 1 < e.targets.length; t += 2) {
        fx.burst(e.targets[t]!, e.targets[t + 1]!, GLITCH_MAGENTA, Math.round(6 * n), 60);
        fx.burst(e.targets[t]!, e.targets[t + 1]!, GLITCH_CYAN, Math.round(3 * n), 40);
      }
    }
    if (mine) {
      fx.label(e.tx, e.ty - PROBE_HALF - 4, copy.arena.anomaly, GLITCH_MAGENTA);
      fx.shake(2);
    }
  }

  function drawParticles(): void {
    let k = 0;
    for (const p of fx.particles) {
      let s = particleSprites[k];
      if (!s) {
        s = new Sprite(atlas.pixel);
        particleSprites.push(s);
        particles.addChild(s);
      }
      s.visible = true;
      s.tint = p.color;
      s.position.set(Math.round(p.x), Math.round(p.y));
      s.scale.set(p.size);
      s.alpha = 1 - p.age / p.life;
      k++;
    }
    for (; k < particleSprites.length; k++) particleSprites[k]!.visible = false;
  }

  function drawNumbers(c: Camera, originX: number, originY: number): void {
    let k = 0;
    for (const n of fx.numbers) {
      let t = numberTexts[k];
      if (!t) {
        t = new BitmapText({ text: '0', style: { fontFamily: FONT, fontSize: 18 } });
        t.anchor.set(0.5);
        numberTexts.push(t);
        numbers.addChild(t);
      }
      t.visible = true;
      t.text = String(Math.max(1, Math.round(n.value)));
      t.tint = n.crit ? 0xffc94a : 0xffffff;
      t.scale.set(n.crit ? 1.25 : 1);
      t.alpha = n.alpha;
      t.position.set(Math.round(originX + (n.x - c.x) * c.zoom), Math.round(originY + (n.y - c.y) * c.zoom));
      k++;
    }
    for (; k < numberTexts.length; k++) numberTexts[k]!.visible = false;
    let j = 0;
    for (const l of fx.labels) {
      let t = labelTexts[j];
      if (!t) {
        t = new BitmapText({ text: ' ', style: { fontFamily: LABEL_FONT, fontSize: 15 } });
        t.anchor.set(0.5);
        labelTexts.push(t);
        numbers.addChild(t);
      }
      t.visible = true;
      t.text = l.text;
      t.tint = l.color;
      t.alpha = l.alpha;
      t.position.set(Math.round(originX + (l.x - c.x) * c.zoom), Math.round(originY + (l.y - c.y) * c.zoom));
      j++;
    }
    for (; j < labelTexts.length; j++) labelTexts[j]!.visible = false;
    // Co-op: the teammates' names over their probes.
    let g = 0;
    for (const at of tagAt) {
      const name = opts.names?.[at.i];
      if (!name) continue;
      let t = tagTexts[g];
      if (!t) {
        t = new BitmapText({ text: ' ', style: { fontFamily: LABEL_FONT, fontSize: 15 } });
        t.anchor.set(0.5, 1);
        tagTexts.push(t);
        numbers.addChild(t);
      }
      t.visible = true;
      t.text = name;
      t.tint = pal.team[at.i % pal.team.length]!;
      t.scale.set(1);
      t.position.set(Math.round(originX + (at.x - c.x) * c.zoom), Math.round(originY + (at.y - PROBE_HALF - 6 - c.y) * c.zoom));
      g++;
    }
    for (; g < tagTexts.length; g++) tagTexts[g]!.visible = false;
  }

  /** Co-op: an arrow in each off-screen teammate's colour, their name inward and a life bar under it. */
  function drawMates(sim: Sim, c: Camera): void {
    mateArrows.clear();
    let g = 0;
    if (sim.coop) {
      for (const m of mateMarkers(sim.probes, c, { width: w, height: h, bars: c.bars }, opts.me ?? opts.probe, markerInsets.at(performance.now()))) {
        const team = pal.team[m.index % pal.team.length]!;
        const tint = m.state === 'down' ? pal.danger : team;
        const alpha = m.state === 'away' ? 0.4 : m.state === 'down' && !opts.reduced ? 0.55 + 0.45 * Math.sin(clock * 10) : 1;
        const ux = Math.cos(m.angle);
        const uy = Math.sin(m.angle);
        const bx0 = m.x - ux * 6;
        const by0 = m.y - uy * 6;
        mateArrows
          .poly([m.x + ux * 12, m.y + uy * 12, bx0 - uy * 9, by0 + ux * 9, bx0 + uy * 9, by0 - ux * 9])
          .fill({ color: tint, alpha })
          .stroke({ width: 2, color: 0x0b0c24, alpha: alpha * 0.9 });
        let t = mateTexts[g];
        if (!t) {
          t = new BitmapText({ text: ' ', style: { fontFamily: LABEL_FONT, fontSize: 15 } });
          mateTexts.push(t);
          mates.addChild(t);
        }
        t.visible = true;
        t.text = opts.names?.[m.index] ?? '';
        t.tint = team;
        t.alpha = m.state === 'away' ? 0.5 : 1;
        // The name sits inward from the arrow, never past the screen's edge.
        t.anchor.set(0.5 + 0.5 * ux, 0.5 + 0.5 * uy);
        t.position.set(Math.round(m.x - ux * 20), Math.round(m.y - uy * 20));
        const left = t.position.x - t.anchor.x * t.width;
        const top = t.position.y - t.anchor.y * t.height;
        const bx = Math.round(left + (t.width - 34) / 2);
        const by = Math.round(top + t.height + 3);
        mateArrows.rect(bx, by, 34, 4).fill({ color: 0x0b0c24, alpha: 0.85 * (m.state === 'away' ? 0.5 : 1) });
        const low = m.hp <= 0.3;
        const pulse = low && !opts.reduced ? 0.55 + 0.45 * Math.sin(clock * 9) : 1;
        if (m.hp > 0) mateArrows.rect(bx, by, Math.max(1, Math.round(34 * m.hp)), 4).fill({ color: low ? pal.bad : pal.good, alpha: (m.state === 'away' ? 0.5 : 1) * pulse });
        // The 30 % line: a low life reads by where the bar ends, not only by its colour.
        mateArrows.rect(bx + 10, by - 1, 1, 6).fill({ color: 0xf3f5ff, alpha: 0.75 });
        g++;
      }
    }
    for (; g < mateTexts.length; g++) mateTexts[g]!.visible = false;
  }

  /**
   * «La Estática te alcanza» (2026-11-16): around where my probe stopped, a dashed amber ring once it is warned, and a
   * crackling red one while the Static hurts it (steady with reduced motion).
   */
  function drawStill(sim: Sim): void {
    stillRing.clear();
    const p = sim.probes[opts.probe];
    const s = sim.content.stillness;
    if (!p || !p.alive || s.hurt <= 0) return;
    const t = p.still.t;
    const hurt = t >= s.hurt * 60;
    if (!hurt && !(s.warn > 0 && t >= s.warn * 60)) return;
    const { x, y } = p.still;
    const r = s.radius;
    const spin = opts.reduced ? 0 : clock * (hurt ? 1.6 : 0.6);
    const color = hurt ? 0xff4d6d : 0xffc94a;
    const pulse = opts.reduced ? 0.85 : 0.65 + 0.3 * Math.abs(Math.sin(clock * (hurt ? 9 : 3)));
    dashedArc(stillRing, x, y, r, spin, spin + Math.PI * 2, { width: 2, color, alpha: pulse });
    if (!hurt) return;
    // The crackle: short sparks jumping across the ring.
    for (let k = 0; k < 10; k++) {
      const a = spin * 2 + (k * Math.PI * 2) / 10 + (opts.reduced ? 0 : Math.sin(clock * 23 + k) * 0.2);
      const r0 = r - 4 - (opts.reduced ? 2 : 4 * Math.abs(Math.sin(clock * 31 + k * 1.3)));
      stillRing.moveTo(x + Math.cos(a) * r0, y + Math.sin(a) * r0).lineTo(x + Math.cos(a + 0.05) * (r + 4), y + Math.sin(a + 0.05) * (r + 4)).stroke({ width: 1.5, color: 0xffd1db, alpha: pulse });
    }
  }

  function drawHitboxes(sim: Sim, alpha: number): void {
    if (!showHitboxes) return;
    hitboxes.clear();
    for (const h of hitboxShapes(sim, alpha)) {
      const color = HITBOX_COLOR[h.tone];
      if (h.kind === 'circle') {
        hitboxes.circle(h.x, h.y, h.r).stroke({ width: 1, color, alpha: 0.9 });
      } else {
        // A pie slice from its centre (an open arc would need arcFrom).
        const { x, y } = h;
        hitboxes.moveTo(x, y).arc(x, y, h.r, h.angle - h.arc / 2, h.angle + h.arc / 2).closePath().stroke({ width: 1, color, alpha: 0.9 });
      }
    }
  }

  function drawBars(c: Camera): void {
    bars.clear();
    hurtFlash.clear();
    if (c.bars > 0) {
      bars.rect(0, 0, c.bars, h).fill({ color: 0x05060f });
      bars.rect(w - c.bars, 0, c.bars, h).fill({ color: 0x05060f });
      for (let y = 0; y < h; y += 4) {
        bars.rect(0, y, c.bars, 1).fill({ color: 0x141a3d, alpha: 0.5 });
        bars.rect(w - c.bars, y, c.bars, 1).fill({ color: 0x141a3d, alpha: 0.5 });
      }
      bars.rect(c.bars - 2, 0, 2, h).fill({ color: 0x0b0c24 });
      bars.rect(w - c.bars, 0, 2, h).fill({ color: 0x0b0c24 });
    }
    if (hurtAlpha > 0.01) {
      const edge = Math.round(Math.min(w, h) * 0.04);
      const left = c.bars;
      const right = w - c.bars;
      hurtFlash.rect(left, 0, right - left, edge).fill({ color: 0xff4d6d, alpha: hurtAlpha });
      hurtFlash.rect(left, h - edge, right - left, edge).fill({ color: 0xff4d6d, alpha: hurtAlpha });
      hurtFlash.rect(left, 0, edge, h).fill({ color: 0xff4d6d, alpha: hurtAlpha });
      hurtFlash.rect(right - edge, 0, edge, h).fill({ color: 0xff4d6d, alpha: hurtAlpha });
    }
  }

  /** The Core in the enemy pool (its boss flag), between ticks; null when there is none. */
  function bossAt(sim: Sim, alpha: number): { x: number; y: number } | null {
    const en = sim.enemies;
    for (let i = 0; i < en.top; i++) {
      if (en.alive[i] && en.boss[i]) return { x: lerp(en.px[i]!, en.x[i]!, alpha), y: lerp(en.py[i]!, en.y[i]!, alpha) };
    }
    return null;
  }

  /**
   * The environment's frame (environment.ts): its own drawing in art pixels on the sky layer, and its touch on the
   * backdrop (the storm cloud over the nebula, the light of the nebula and the stars, the veil, the stars' pull).
   */
  function drawEnvironment(sim: Sim, alpha: number, c: Camera, originX: number, originY: number, dt: number): void {
    const boss = bossAt(sim, alpha);
    if (boss) lastBoss = boss;
    else if (sim.phase === 'waves') lastBoss = null;
    const anchor = boss ?? (sim.phase === 'beacon' || sim.phase === 'fall' ? lastBoss : null);
    // Art pixels: screen pixels ÷ zoom (the shake stays with the world; the sky holds still).
    const ox = (originX - Math.round(c.x * c.zoom)) / c.zoom;
    const oy = (originY - Math.round(c.y * c.zoom)) / c.zoom;
    sky.clear();
    sky.scale.set(c.zoom);
    const touch = env.frame(
      sim,
      dt,
      {
        left: c.bars / c.zoom,
        width: c.worldW,
        height: c.worldH,
        boss: anchor ? { x: ox + anchor.x, y: oy + anchor.y } : null,
        danger: pal.danger,
        biome: opts.biome ?? 'nebula',
        reduced: opts.reduced,
      },
      sky,
    );
    nebula.alpha = touch.light;
    ground.alpha = touch.light;
    cloud.visible = touch.cloud > 0;
    cloud.alpha = touch.cloud;
    cloud.tint = touch.color;
    veil.alpha = VEIL.alpha + (OVERLAY_MAX - VEIL.alpha) * touch.veil;
    // The stars pulled towards the Core: each copy scaled about its point, so the farthest stars move the most.
    const pull = touch.pull;
    starEchoes.forEach((echo, k) => {
      echo.visible = pull !== null && pull.px > 0.05;
      if (!pull || !echo.visible) return;
      const bx = pull.x * c.zoom;
      const by = pull.y * c.zoom;
      const far = Math.max(1, ...[c.bars, w - c.bars].flatMap((x) => [Math.hypot(x - bx, by), Math.hypot(x - bx, h - by)]));
      const s = 1 - (pull.px * c.zoom * (k + 1)) / 2 / far;
      echo.position.copyFrom(ground.position);
      echo.width = ground.width;
      echo.height = ground.height;
      echo.tileScale.set(c.zoom * s);
      echo.tilePosition.set(bx + (c.bars + ground.tilePosition.x - bx) * s - c.bars, by + (ground.tilePosition.y - by) * s);
      echo.alpha = touch.light * (0.45 / (k + 1)) * Math.min(1, pull.px / 2);
    });
  }

  /** An arc shot in flight right at (x, y) (within its reach of an enemy's body): the bounce there was its own. */
  function arcAt(x: number, y: number): boolean {
    const s = lastSim?.shots;
    if (!s) return false;
    for (const i of arcTethers.keys()) {
      if (!s.alive[i] || s.kind[i] !== SHOT.arc) continue;
      if (Math.abs(s.x[i]! - x) <= 24 && Math.abs(s.y[i]! - y) <= 24) return true;
    }
    return false;
  }

  return {
    app,
    feed(events, tick = lastTick) {
      for (const e of events) {
        switch (e.t) {
          case 'hit':
            fx.number(e.x, e.y - 8, e.amount, e.crit);
            // Every hit's spark in its weapon's light, and a gold star on a crit (V2, weapon-fx.ts).
            weaponFx.hit(e.x, e.y, e.element, e.crit);
            // A jump from another enemy (2026-11-28): its bolt, and a spark on the one it struck. A jump in one tick grows
            // from where it jumped; an arc's bounce does not (its tether already flew it there).
            if (e.fx !== undefined && e.fy !== undefined) zaps.add(e.fx, e.fy, e.x, e.y, zapColor(pal.element, e), clock, !arcAt(e.x, e.y));
            break;
          case 'kill':
            fx.burst(e.x, e.y, KILL_COLOR[e.enemy] ?? 0xff4d6d, e.elite ? 16 : 8, e.elite ? 90 : 60);
            break;
          case 'hurt':
            if (e.probe === (opts.me ?? opts.probe)) {
              fx.shake(Math.min(6, 3 + e.amount / 6));
              hurtAlpha = opts.reduced ? 0.25 : 0.45;
            } else hurtBlink.set(e.probe, clock + 0.18);
            break;
          case 'telegraph':
            warns.push(warningFrom(e, tick));
            break;
          case 'support':
            // A healer's pulse in Terminal green, a corruptor's in lilac.
            fx.ring(e.x, e.y, e.effect === 'heal' ? 0x45e3a6 : 0xb39dff);
            break;
          case 'blink':
            fx.burst(e.fx, e.fy, 0xb39dff, 8, 50);
            fx.burst(e.tx, e.ty, 0xe05cff, 12, 80);
            break;
          case 'blast':
            // An enemy blast going off (a Core's mine, a volatile elite): flat, as everything of the enemy's (beta 1.2,
            // V2, foe-fx.ts): one ring in the palette's danger out to its reach and a few square texels. No flash, no
            // glow, no shake: those are the player's.
            foeFx.blast(e.x, e.y, e.radius, pal.danger, pal.bad);
            break;
          case 'bossDown':
            // Lote 1.1: the killing blow starts the Núcleo's fall (core-fall.ts); it bursts at `coreBurst`. What was
            // warned is gone with it (sim systems/fall.ts): its replicas, its well, its marks.
            warns.length = 0;
            fall.feed(e);
            fx.shake(7);
            break;
          case 'dissolve':
            fall.feed(e);
            break;
          case 'coreBurst':
            fall.feed(e);
            fx.shake(10);
            break;
          case 'frost': {
            // Stepping onto the Escarcha's ice: a puff of shards under my probe.
            const at = lastSim?.probes[e.probe];
            if (e.on && at && e.probe === (opts.me ?? opts.probe)) {
              fx.burst(at.x, at.y + 4, 0xbfe3ff, 8, 40);
              fx.burst(at.x, at.y + 4, 0xffffff, 3, 30);
            }
            break;
          }
          case 'element':
            fx.burst(e.x, e.y, pal.element[e.element] ?? 0xffffff, 2, 30);
            break;
          case 'reaction': {
            const l = reactionLabel(content, e.id);
            fx.label(e.x, e.y - 12, l.text, l.color);
            fx.burst(e.x, e.y, l.color, 12, 80);
            break;
          }
          case 'evolve': {
            // The gold ring on whoever evolved (a teammate's too), not always on the camera's probe.
            const at = lastSim?.probes[e.probe] ?? lastProbe;
            fx.ring(at.x, at.y, 0xffc94a);
            fx.burst(at.x, at.y, 0xffc94a, 24, 90);
            break;
          }
          case 'pickup':
            if (e.kind === 'magnet') {
              const at = lastSim?.probes[e.probe] ?? lastProbe;
              fx.ring(at.x, at.y, 0x45e3a6);
              fx.burst(at.x, at.y, 0x45e3a6, 18, 90);
            }
            break;
          case 'evade': {
            // Fase cuántica (Nov plan B2): the hit went through; a cyan word over the probe says so.
            const at = lastSim?.probes[e.probe] ?? lastProbe;
            fx.label(at.x, at.y - PROBE_HALF - 4, copy.arena.evaded, 0x6fe3ff);
            break;
          }
          case 'satellite':
            // A satellite breaking: a burst of cyan and white and a ring, where its signal falls.
            if (e.what === 'break') {
              fx.burst(e.x, e.y, 0x6fe3ff, 18, 80);
              fx.burst(e.x, e.y, 0xf3f5ff, 8, 50);
              fx.ring(e.x, e.y, 0x6fe3ff);
            }
            break;
          case 'propBreak':
            fx.burst(e.x, e.y, parseInt(look.dust.slice(1), 16), 12, 70);
            fx.burst(e.x, e.y, 0xf3f5ff, 4, 40);
            break;
          case 'singularity':
            // A mythic's singularity collapsing (plan «rareza Mítica» M2): sparks in its four tones (none with reduced
            // motion, where the burst only fades), and a small shake when it is mine.
            if (e.what === 'collapse') {
              if (!opts.reduced) for (const c of IRIS) fx.burst(e.x, e.y, c, 8, 110);
              if (e.probe === (opts.me ?? opts.probe)) fx.shake(3);
            }
            break;
          case 'anomaly':
            anomalyFx(e);
            break;
          case 'dash':
            if (e.ticks === 0) glides.set(e.probe, { fx: e.fx, fy: e.fy, tx: e.tx, ty: e.ty, t0: clock, dur: GLIDE_S });
            dashTrail(lastSim, e.probe, e.fx, e.fy, e.tx, e.ty, e.ticks > 0 ? e.ticks / 60 : GLIDE_S);
            break;
          default:
            break;
        }
      }
    },
    render(sim, alpha) {
      const now = performance.now();
      const elapsed = (now - last) / 1000;
      const real = Math.min(0.1, elapsed);
      last = now;
      // A death keeps time with the screens' timers that wait for it (a slow frame never makes it fall behind; a
      // second at most, after a hidden tab). My probe standing up mid-fall, or back at a new layer, ends it.
      const playing = death.playing();
      const mine = sim.probes[opts.me ?? opts.probe];
      if ((playing === 'fall' && mine?.life !== 'down') || (playing === 'out' && mine?.life !== 'out')) death.stop();
      // Its slow motion slows the effects' time (the sim has stopped, or runs on its own in a group).
      const dying = death.advance(Math.min(1, elapsed));
      const dt = real * (dying?.timeScale ?? 1);
      clock += dt;
      frameDt = dt;
      if (sim.tick !== seenTick) {
        seenTick = sim.tick;
        tickAt = clock;
      }
      const p = sim.probes[opts.probe] ?? sim.probes[0]!;
      const probeAt = glided(opts.probe, lerp(p.px, p.x, alpha), lerp(p.py, p.y, alpha));
      const focus = fall.focus(probeAt);
      clampCloser();
      shownCloser = opts.reduced || Math.abs(closer - shownCloser) < 0.02 ? closer : shownCloser + (closer - shownCloser) * (1 - Math.exp(-dt * 16));
      const c = cameraFor(w, h, focus, opts.vision, shownCloser);
      cam = c;
      aimShift = { x: (probeAt.x - focus.x) * c.zoom, y: (probeAt.y - focus.y) * c.zoom };
      const shake = fx.update(dt);
      hurtAlpha *= 0.88;
      const originX = Math.round(c.bars + (c.worldW * c.zoom) / 2);
      const originY = Math.round(h / 2);
      world.scale.set(c.zoom);
      world.position.set(originX - Math.round(c.x * c.zoom) + shake.x, originY - Math.round(c.y * c.zoom) + shake.y);
      shown.zoom = c.zoom;
      shown.posX = world.position.x;
      shown.posY = world.position.y;
      shown.w = w;
      shown.h = h;
      shown.camX = c.x;
      shown.camY = c.y;
      shown.bars = c.bars;
      lens(dying, c.zoom, originX, originY, shake);
      drawn = true;
      for (const [layer, speed] of [
        [ground, 0.5],
        [nebula, 0.25],
        [cloud, 0.25],
      ] as const) {
        layer.position.set(c.bars, 0);
        layer.width = Math.round(c.worldW * c.zoom);
        layer.height = h;
        layer.tileScale.set(c.zoom);
        layer.tilePosition.set(-Math.round(c.x * speed * c.zoom), -Math.round(c.y * speed * c.zoom));
      }
      drawEnvironment(sim, alpha, c, originX, originY, dt);
      syncChunks(c);
      lastSim = sim;
      drawnTick = sim.tick;
      drawProps(sim, alpha);
      const fxStart = performance.now();
      fxUnder.begin();
      fxOver.begin();
      weaponFx.frame({
        sim,
        alpha,
        clock,
        dt,
        live: sim.status === 'running' && clock - tickAt < 0.1,
        me: opts.me ?? opts.probe,
        under: fxUnder,
        over: fxOver,
        view: cam ? { x: cam.x, y: cam.y, w: cam.worldW, h: cam.worldH } : undefined,
      });
      foeFx.frame(dt, fxOver.over);
      fxUnder.end();
      fxOver.end();
      fxMs = performance.now() - fxStart;
      drawAreas(sim);
      lastTick = sim.tick;
      drawWarnings(sim.tick + alpha, sim);
      drawCoreBeam(beams, sim, opts.reduced, clock);
      drawEnemies(sim, alpha);
      drawPickups(sim, alpha, c);
      beacon.draw({ sim, alpha, cam: c, clock, dt, live: sim.status === 'running' && clock - tickAt < 0.1, good: pal.good, danger: pal.danger });
      zapLayer.clear();
      drawShots(sim, alpha);
      hideRays();
      drawZaps();
      drawGhosts();
      drawProbes(sim, alpha);
      drawParticles();
      fall.draw(sim, alpha, dt, { x: c.x - c.worldW / 2, y: c.y - c.worldH / 2, w: c.worldW, h: c.worldH }, { w, h });
      drawAnomalies();
      drawStill(sim);
      drawHitboxes(sim, alpha);
      drawNumbers(c, originX + shake.x, originY + shake.y);
      drawMates(sim, c);
      drawBars(c);
      drainFor(dying);
      death.draw({ w, h }, c.zoom);
      app.render();
    },
    resize(nw, nh) {
      w = Math.max(1, Math.floor(nw));
      h = Math.max(1, Math.floor(nh));
      app.renderer.resize(w, h);
      paintVeil();
    },
    camera: () => cam,
    view: () => (drawn ? shown : null),
    zoom(steps) {
      closer += Math.round(steps);
      clampCloser();
    },
    zoomLevel: () => closer,
    follow: (probe: number) => {
      opts.probe = probe;
    },
    setInsets(insets) {
      markerInsets.set(insets);
    },
    setReduced(on) {
      opts.reduced = on;
      fx.setReduced(on);
      fall.setReduced(on);
      beacon.setReduced(on);
      weaponFx.setReduced(on);
      foeFx.setReduced(on);
      death.setReduced(on);
    },
    setColorVision(mode) {
      opts.colorVision = mode;
      pal = stagePalette(mode);
      weaponFx.setColorVision(mode);
    },
    setProbeGlow(on) {
      opts.probeGlow = on;
    },
    setDebug(flags) {
      showHitboxes = flags.hitboxes;
      if (!showHitboxes) hitboxes.clear();
    },
    die(variant, now) {
      if (!opts.deathFx) return 0;
      const me = opts.me ?? opts.probe;
      const look = looks[me];
      if (!look && variant !== 'watch') return 0;
      const world = now ?? lastSim;
      // What spills out is what the death costs: half the run's loot (GDD §5, «morir = 50 %»).
      let coins = 0;
      let dust = 0;
      for (const l of world?.loot ?? []) {
        coins += l.coins;
        dust += l.dust;
      }
      const p = world?.probes[me];
      const id = look?.id ?? '';
      // A drawing more than a moment old (the world ended while catching up) is not where the probe is any more.
      const at = now && p && now.tick - drawnTick > STALE_DRAWING_TICKS ? { x: Math.round(p.x), y: Math.round(p.y) } : { x: look?.x ?? 0, y: look?.y ?? 0 };
      death.start({
        variant,
        probe: me,
        x: at.x,
        y: at.y,
        texture: atlas.frames[id]?.[look?.frame ?? 0] ?? atlas.pixel,
        white: atlas.white[id]?.[look?.frame ?? 0] ?? atlas.pixel,
        flip: look?.flip ?? 1,
        def: atlas.defs[id] ?? (p ? atlas.defs[drawingOf(me, p.def)] : undefined),
        coins: coins / 2,
        dust: dust / 2,
      });
      return deathTimes(variant, opts.reduced).end;
    },
    skipDeath: () => death.skip(),
    aimShift: () => aimShift,
    playerFx: () => ({ particles: weaponFx.particles, budget: weaponFx.budget, ms: fxMs, sheets: weaponFx.sheets, stars: weaponFx.stars, foeRings: foeFx.rings, foeBits: foeFx.bits }),
    destroy() {
      for (const box of chunks.values()) box.destroy({ children: true });
      chunks.clear();
      atlas.destroy();
      rayTex.destroy();
      fall.destroy();
      death.destroy();
      beacon.destroy();
      weaponFx.clear();
      foeFx.clear();
      fxUnder.destroy();
      fxOver.destroy();
      // Fonts are global to PixiJS: a second run would otherwise warn and keep the old pages (M3a minor 4).
      BitmapFont.uninstall(FONT);
      BitmapFont.uninstall(LABEL_FONT);
      starTex.destroy(true);
      nebulaTex.destroy(true);
      cloudTex.destroy(true);
      for (const t of dustDots) t.destroy(true);
      app.destroy({ removeView: false }, { children: true });
    },
  };
}
