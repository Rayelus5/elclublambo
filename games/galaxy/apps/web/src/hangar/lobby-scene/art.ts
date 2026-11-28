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
  ice: { motes: { colors: ['#f3f5ff', '#bfe3ff', '#9fc4e8'], wind: [-4, 6], count: 90 } },
  reef: { motes: { colors: ['#5fc9bb', '#ffd6e6', '#a6ffd9'], wind: [-1.5, -3], count: 70 } },
  forge: { motes: { colors: ['#ffc94a', '#ff9a3c', '#e8435a'], wind: [2, -8], count: 80 } },
  rift: { motes: { colors: ['#f0b8ff', '#6fe3ff', '#b39dff'], wind: [-5, 0], count: 60 } },
};

export interface BiomeImages {
  sky?: HTMLImageElement;
  pillars?: HTMLImageElement;
  landmark?: HTMLImageElement;
  flash?: HTMLImageElement;
  rocks?: HTMLImageElement;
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
