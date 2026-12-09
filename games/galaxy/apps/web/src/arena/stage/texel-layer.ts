import { BufferImageSource, Container, Sprite, Texture } from 'pixi.js';
import type { Brush, Raster } from './player-fx';

// The texels the player's effects draw (beta 1.2, V1; player-fx.ts): one per world unit, in tiles of 64 × 64 that the
// world's zoom scales like every sprite, so the light stays on the world's pixel grid. Each tile holds premultiplied
// light: light that adds up raises its colour and leaves its alpha (it adds onto the floor), matter laid over it raises
// its alpha (it covers the floor and the light under it). So one layer draws the additive glow and the dark heart of
// a gravity well in the demo's order. Only the tiles drawn this frame go up to the GPU; the rest hide, and the ones
// unused for a while are freed.

const TILE = 64;
/** Frames a hidden tile is kept before it is freed. */
const KEEP = 180;
/** Tile keys for tile coordinates within ±2048 (the world is far smaller). */
const keyOf = (tx: number, ty: number) => (tx + 2048) * 4096 + (ty + 2048);

interface Tile {
  tx: number;
  ty: number;
  data: Uint8ClampedArray;
  source: BufferImageSource;
  sprite: Sprite;
  /** Drawn this frame. */
  used: boolean;
  /** Frames since it was last drawn. */
  idle: number;
}

/** A layer of world texels for the player's effects: a `Raster` to draw into, and its view for the world. */
export interface TexelLayer extends Raster {
  readonly view: Container;
  /** Starts a frame: what the last one drew is wiped. */
  begin(): void;
  /** Ends a frame: the tiles drawn go up to the GPU, the others hide. */
  end(): void;
  /** Tiles drawn in the last frame (tests). */
  readonly drawn: number;
  destroy(): void;
}

/** A layer of world texels (`label` for Pixi's tree). */
export function createTexelLayer(label: string): TexelLayer {
  const view = new Container({ label });
  const tiles = new Map<number, Tile>();
  let last: Tile | null = null;
  let drawn = 0;

  const tileAt = (tx: number, ty: number): Tile => {
    if (last && last.tx === tx && last.ty === ty) {
      last.used = true;
      return last;
    }
    const key = keyOf(tx, ty);
    let t = tiles.get(key);
    if (!t) {
      const data = new Uint8ClampedArray(TILE * TILE * 4);
      const source = new BufferImageSource({ resource: data, width: TILE, height: TILE, format: 'rgba8unorm', alphaMode: 'premultiplied-alpha', scaleMode: 'nearest' });
      const sprite = new Sprite(new Texture({ source }));
      sprite.position.set(tx * TILE, ty * TILE);
      sprite.visible = false;
      view.addChild(sprite);
      t = { tx, ty, data, source, sprite, used: false, idle: 0 };
      tiles.set(key, t);
    }
    t.used = true;
    last = t;
    return t;
  };

  const add: Brush = {
    put(x, y, color, a) {
      if (a <= 0) return;
      const t = tileAt(x >> 6, y >> 6);
      const i = (((y & 63) << 6) | (x & 63)) << 2;
      const d = t.data;
      d[i] = d[i]! + ((color >> 16) & 255) * a;
      d[i + 1] = d[i + 1]! + ((color >> 8) & 255) * a;
      d[i + 2] = d[i + 2]! + (color & 255) * a;
    },
    span(x0, x1, y, step, color, a) {
      if (a <= 0 || step < 1) return;
      const r = ((color >> 16) & 255) * a;
      const g = ((color >> 8) & 255) * a;
      const b = (color & 255) * a;
      const ty = y >> 6;
      const row = (y & 63) << 6;
      for (let x = x0; x <= x1; ) {
        const tx = x >> 6;
        const d = tileAt(tx, ty).data;
        const end = Math.min(x1, (tx << 6) + 63);
        for (; x <= end; x += step) {
          const i = (row | (x & 63)) << 2;
          d[i] = d[i]! + r;
          d[i + 1] = d[i + 1]! + g;
          d[i + 2] = d[i + 2]! + b;
        }
      }
    },
  };
  const over: Brush = {
    put(x, y, color, a) {
      if (a <= 0) return;
      const t = tileAt(x >> 6, y >> 6);
      const i = (((y & 63) << 6) | (x & 63)) << 2;
      const d = t.data;
      const k = a >= 1 ? 0 : 1 - a;
      d[i] = ((color >> 16) & 255) * a + d[i]! * k;
      d[i + 1] = ((color >> 8) & 255) * a + d[i + 1]! * k;
      d[i + 2] = (color & 255) * a + d[i + 2]! * k;
      d[i + 3] = 255 * a + d[i + 3]! * k;
    },
    span(x0, x1, y, step, color, a) {
      if (a <= 0 || step < 1) return;
      const k = a >= 1 ? 0 : 1 - a;
      const r = ((color >> 16) & 255) * a;
      const g = ((color >> 8) & 255) * a;
      const b = (color & 255) * a;
      const A = 255 * a;
      const ty = y >> 6;
      const row = (y & 63) << 6;
      for (let x = x0; x <= x1; ) {
        const tx = x >> 6;
        const d = tileAt(tx, ty).data;
        const end = Math.min(x1, (tx << 6) + 63);
        for (; x <= end; x += step) {
          const i = (row | (x & 63)) << 2;
          d[i] = r + d[i]! * k;
          d[i + 1] = g + d[i + 1]! * k;
          d[i + 2] = b + d[i + 2]! * k;
          d[i + 3] = A + d[i + 3]! * k;
        }
      }
    },
  };

  return {
    view,
    add,
    over,
    get drawn() {
      return drawn;
    },
    begin() {
      last = null;
      for (const t of tiles.values()) {
        if (!t.used) continue;
        t.data.fill(0);
        t.used = false;
      }
    },
    end() {
      last = null;
      drawn = 0;
      for (const [key, t] of tiles) {
        if (t.used) {
          t.source.update();
          t.sprite.visible = true;
          t.idle = 0;
          drawn++;
          continue;
        }
        t.sprite.visible = false;
        if (++t.idle > KEEP) {
          t.sprite.destroy({ texture: true, textureSource: true });
          tiles.delete(key);
        }
      }
    },
    destroy() {
      for (const t of tiles.values()) t.sprite.destroy({ texture: true, textureSource: true });
      tiles.clear();
      view.destroy();
    },
  };
}
