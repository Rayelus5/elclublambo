import type { BiomeId } from '@galaxy/sim';

// The lobby's per-sector key art (2026-11-28): painted in Aseprite by art/lobby/paint-<bioma>.lua, one folder per
// biome under hangar/lobby-art/. Only the chosen sector's images load (each file is its own lazy URL), and a biome
// still without its art falls back to the painted-in-code sky.

const FILES = import.meta.glob('../lobby-art/*/*.png', { query: '?no-inline', import: 'default' }) as Record<string, () => Promise<string>>;

/** How a biome's art plays: its frames, its beat, where its landmark stands (fractions of the view). */
export interface SceneSpec {
  landmark?: { frames: number; fps: number; at: [number, number] };
  flash?: { frames: number; fps: number };
  rocks?: { frames: number };
  /** Creatures or debris adrift between the deep and the front layer (the Arrecife's medusas…): their frames, beat,
   *  how many, their speed (art px per second) and the band of the view they keep to. */
  drifters?: { frames: number; fps: number; count: number; speed: [number, number]; band: [number, number] };
  /** The motes that drift in front: their colours and their wind (art px per second). */
  motes: { colors: string[]; wind: [number, number]; count: number };
}

export const SCENE_SPEC: Record<BiomeId, SceneSpec> = {
  nebula: {
    landmark: { frames: 8, fps: 5, at: [0.665, 0.06] },
    flash: { frames: 6, fps: 14 },
    rocks: { frames: 3 },
    motes: { colors: ['#e06aa8', '#a8409a', '#6a46b8', '#bfe3ff'], wind: [-3, -1.2], count: 70 },
  },
  ice: {
    landmark: { frames: 8, fps: 4, at: [0.665, 0.03] },
    flash: { frames: 6, fps: 12 },
    rocks: { frames: 3 },
    motes: { colors: ['#f3f5ff', '#d6f0ff', '#a6d8ff'], wind: [-4, 7], count: 110 },
  },
  reef: {
    landmark: { frames: 8, fps: 5, at: [0.665, 0.02] },
    flash: { frames: 6, fps: 10 },
    rocks: { frames: 3 },
    drifters: { frames: 6, fps: 7, count: 7, speed: [-1.5, -5], band: [0.04, 0.62] },
    motes: { colors: ['#5fc9bb', '#ffd6e6', '#a6ffd9'], wind: [-1.5, -3], count: 80 },
  },
  forge: {
    // The Yunque's hammer hangs from the top of the view: its strip starts at the very top.
    landmark: { frames: 8, fps: 6, at: [0.665, 0] },
    flash: { frames: 6, fps: 12 },
    rocks: { frames: 3 },
    drifters: { frames: 8, fps: 6, count: 5, speed: [3, -1.5], band: [0.08, 0.6] },
    motes: { colors: ['#ffc94a', '#ff9a3c', '#e8435a'], wind: [2, -8], count: 90 },
  },
  rift: {
    landmark: { frames: 8, fps: 5, at: [0.665, 0.03] },
    flash: { frames: 6, fps: 14 },
    rocks: { frames: 3 },
    drifters: { frames: 6, fps: 10, count: 8, speed: [-6, 0], band: [0.05, 0.66] },
    motes: { colors: ['#f0b8ff', '#6fe3ff', '#b39dff'], wind: [-5, 0], count: 60 },
  },
};

export interface BiomeImages {
  sky?: HTMLImageElement;
  /** The layer in front of the deep (the Nebulosa's pillars, the Escarcha's ice spires…). */
  front?: HTMLImageElement;
  /** A layer of light that breathes over the sky (the Escarcha's aurora, the Arrecife's shafts of light…). */
  breathe?: HTMLImageElement;
  landmark?: HTMLImageElement;
  flash?: HTMLImageElement;
  rocks?: HTMLImageElement;
  drifter?: HTMLImageElement;
}

async function image(url: string): Promise<HTMLImageElement> {
  const img = new Image();
  img.src = url;
  await img.decode();
  return img;
}

/** The biome's images, decoded; the ones it does not have are left out. */
export async function loadBiomeArt(biome: BiomeId): Promise<BiomeImages> {
  const out: BiomeImages = {};
  const prefix = `../lobby-art/${biome}/`;
  await Promise.all(
    Object.entries(FILES)
      .filter(([path]) => path.startsWith(prefix))
      .map(async ([path, load]) => {
        const name = path.slice(prefix.length).replace(/\.png$/, '') as keyof BiomeImages;
        try {
          out[name] = await image(await load());
        } catch {
          // A file that fails to load: the scene goes on without it.
        }
      }),
  );
  return out;
}

/** One layer of a biome's art as an image URL (the Códice's sector cards, 1.1 C1), or undefined when it has none. */
export async function biomeLayerUrl(biome: BiomeId, layer: keyof BiomeImages): Promise<string | undefined> {
  const load = FILES[`../lobby-art/${biome}/${layer}.png`];
  return load ? load() : undefined;
}
