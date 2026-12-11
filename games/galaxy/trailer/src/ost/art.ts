// The OST loop's sprites: 1x strips in public/ost, made by tools/ost_art.py from the brand kit (plus PERKINS).
// Ids: probe-<lumen|bastion|spark|sentinel|anchor|prism|comet|echo> (24 x 24, 4 frames), enemy-<species> (2 frames),
// boss-<núcleo> (40 x 40, 2 frames), obj-<coin|dust|disc|...>, and perkins (32 x 32, 8 frames: 0 idle, 1 blink,
// 2-4 talking, 5 thinking, 6 happy, 7 antenna off).

import { useEffect, useState } from 'react';
import { cancelRender, delayRender, staticFile } from 'remotion';
import META from './art.json';

export type SpriteId = keyof typeof META;
export interface SpriteMeta {
  w: number;
  h: number;
  frames: number;
}
export const SPRITES: Record<SpriteId, SpriteMeta> = META;
export const SPRITE_IDS = Object.keys(META) as SpriteId[];

export interface Art {
  img: Record<SpriteId, HTMLImageElement>;
}

let loading: Promise<Art> | null = null;
let loaded: Art | null = null;

async function loadOne(id: SpriteId): Promise<[SpriteId, HTMLImageElement]> {
  const img = new Image();
  img.src = staticFile(`ost/${id}.png`);
  await img.decode();
  return [id, img];
}

/** Loads every strip once per page. */
export function loadArt(): Promise<Art> {
  if (!loading) {
    loading = Promise.all(SPRITE_IDS.map(loadOne)).then((pairs) => {
      loaded = { img: Object.fromEntries(pairs) as Record<SpriteId, HTMLImageElement> };
      return loaded;
    });
  }
  return loading;
}

/**
 * The art, or null while it loads. The render waits on `handle` (delayRender): the caller releases it with
 * continueRender once it has painted a frame with the art.
 */
export function useArt(): { art: Art | null; handle: number } {
  const [handle] = useState(() => delayRender('ost-art'));
  const [art, setArt] = useState<Art | null>(loaded);
  useEffect(() => {
    if (art) return;
    let live = true;
    loadArt()
      .then((a) => live && setArt(a))
      .catch((err) => cancelRender(err));
    return () => {
      live = false;
    };
  }, [art]);
  return { art, handle };
}
