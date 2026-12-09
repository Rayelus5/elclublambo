import { useEffect, useState } from 'react';
import { probeNozzle } from '../../arena/sprites';
import { probeView } from '../../arena/sprites/rotate';
import { WEAPON_FRAMES, weaponArtUrl } from '../../hangar/weapons';
import type { ArsenalKind } from '../arsenal-model';
import type { CodexArt } from '../model';
import { type Ctx, fit, fitScale, frameAt, glow, px, ring, rng } from './draw';
import { probeScale } from './probe-scale';

// The heroes of the Arsenal and the Sondas (1.1, C2; approved demo D0): a weapon's painted scene from the hangar (or its
// icon, big, in the glow of its kind) over a field of slow rings; a probe flying through the stars and turning through
// its eight headings (the arena's own drawings, probeView), the stars streaming past the other way. Still with reduced
// motion: the first frame.

type ArsenalArt = Extract<CodexArt, { kind: 'weapon' | 'probe' }>;

/** The glow of each kind of Arsenal record. */
export const ARSENAL_TONE: Record<ArsenalKind, string> = { weapon: '#ffc94a', evolution: '#ff4fd8', variant: '#6fe3ff', passive: '#45e3a6' };

/** Seconds per frame of a weapon's scene (the hangar's cards play the four in 0.6 s). */
const SCENE_FRAME = 0.15;
/** Seconds a probe keeps each heading. */
const TURN = 1.1;

const scenes = new Map<string, Promise<HTMLImageElement | null>>();
function loadScene(url: string): Promise<HTMLImageElement | null> {
  let p = scenes.get(url);
  if (!p) {
    p = new Promise((resolve) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = url;
    });
    scenes.set(url, p);
  }
  return p;
}

/** A weapon's painted scene once it loaded (null: it has none, or not yet). */
export function useArsenalScene(art: CodexArt): HTMLImageElement | null {
  const url = art.kind === 'weapon' && art.weapon ? weaponArtUrl(art.weapon) : undefined;
  const [img, setImg] = useState<{ url: string; img: HTMLImageElement } | null>(null);
  useEffect(() => {
    if (!url) return;
    let alive = true;
    void loadScene(url).then((i) => {
      if (alive && i) setImg({ url, img: i });
    });
    return () => {
      alive = false;
    };
  }, [url]);
  return img && img.url === url ? img.img : null;
}

/** Stars at seeded places, shifted by `(ox, oy)` and wrapped around the canvas. */
function stars(x: Ctx, w: number, h: number, ox: number, oy: number, s: number): void {
  const r = rng(7);
  for (let i = 0; i < 90; i++) {
    const X = (((r() * w - ox * (0.4 + (i % 3) * 0.3)) % w) + w) % w;
    const Y = (((r() * h - oy * (0.4 + (i % 3) * 0.3)) % h) + h) % h;
    const c = i % 9 === 0 ? '#bfe3ff' : i % 4 === 0 ? 'rgba(191,227,255,.55)' : 'rgba(185,191,230,.3)';
    px(x, c, X, Y, i % 9 === 0 ? s : Math.max(1, s - 1), i % 9 === 0 ? s : Math.max(1, s - 1));
  }
}

/** Where the stars are after `t` seconds of turning: the sum of each heading's travel, so they never jump. */
function travel(t: number, speed: number): [number, number] {
  const n = Math.floor(t / TURN);
  let ox = 0;
  let oy = 0;
  for (let k = 0; k <= n % 8; k++) {
    const a = (k * Math.PI) / 4;
    const d = k < n % 8 ? TURN : t - n * TURN;
    ox += Math.cos(a) * d * speed;
    oy += Math.sin(a) * d * speed;
  }
  return [ox, oy];
}

function paintProbe(x: Ctx, w: number, h: number, t: number, sprite: string): void {
  const s = Math.max(1, Math.round(h / 140));
  const sx = Math.round(w * 0.73);
  const sy = Math.round(h * 0.52);
  const heading = Math.floor(t / TURN) % 8;
  const angle = (heading * Math.PI) / 4;
  const [ox, oy] = travel(t, 70 * s);
  stars(x, w, h, ox, oy, s);
  glow(x, sx, sy, Math.min(h, 200), '#bfe3ff', 0.2);
  // Turned on a diagonal it is taller than flying flat, its flame behind it: room for about 28 art pixels of height. One
  // scale for every probe and skin (1.2, P1), so the smallest drawings are not the biggest heroes.
  const sc = Math.max(1, Math.min(7, Math.floor((h * 0.7) / 28), probeScale(w * 0.28, h * 0.5)));
  // The thruster's flame, behind it, flickering.
  const back = probeNozzle(sprite) * sc;
  const flame = ['#ffffff', '#ffc94a', '#ff9a3c', '#ff6b7a'];
  for (let i = 0; i < 4; i++) {
    const k = back + (i * 2 + 1) * sc + ((Math.floor(t * 14) + i) % 2) * sc;
    const size = Math.max(1, sc * (i < 2 ? 2 : 1));
    px(x, flame[i]!, sx - Math.cos(angle) * k - size / 2, sy - Math.sin(angle) * k - size / 2, size, size);
  }
  const view = probeView(sprite, angle);
  const bob = Math.round(Math.sin(t * 1.6) * sc * 0.5);
  fit(x, view.id, frameAt(view.id, t), sx, sy + bob, 0, 0, sc, { flip: view.flip === -1 });
}

function paintWeapon(x: Ctx, w: number, h: number, t: number, art: Extract<ArsenalArt, { kind: 'weapon' }>, scene: HTMLImageElement | null): void {
  const s = Math.max(1, Math.round(h / 140));
  const sx = Math.round(w * 0.73);
  const sy = Math.round(h * 0.5);
  const tone = ARSENAL_TONE[art.tone] ?? ARSENAL_TONE.weapon;
  stars(x, w, h, t * 6 * s, 0, s);
  glow(x, sx, sy, Math.min(h * 0.9, 230), tone, 0.24);
  // Three slow rings of dots around it.
  for (let i = 0; i < 3; i++) {
    const r = h * (0.2 + i * 0.1) + Math.sin(t * 0.8 + i) * s * 2;
    x.save();
    x.globalAlpha = 0.5 - i * 0.12;
    ring(x, sx, sy, r, tone, 3 + i * 2, 0.62, s);
    x.restore();
  }
  if (scene) {
    const fw = Math.floor(scene.width / WEAPON_FRAMES);
    const sc = Math.max(1, Math.min(7, Math.floor((h * 0.7) / scene.height)));
    const f = Math.floor(t / SCENE_FRAME) % WEAPON_FRAMES;
    const dw = fw * sc;
    const dh = scene.height * sc;
    const left = Math.round(sx - dw / 2);
    const top = Math.round(sy - dh / 2);
    x.fillStyle = tone;
    x.globalAlpha = 0.5;
    x.fillRect(left - s * 2, top - s * 2, dw + s * 4, dh + s * 4);
    x.globalAlpha = 1;
    x.imageSmoothingEnabled = false;
    x.drawImage(scene, f * fw, 0, fw, scene.height, left, top, dw, dh);
    return;
  }
  const sc = Math.min(fitScale(art.sprite, w * 0.26, h * 0.5), 9);
  const bob = Math.round(Math.sin(t * 1.6) * sc * 0.4);
  fit(x, art.sprite, frameAt(art.sprite, t), sx, sy + bob, 0, 0, sc);
}

/** Paints an Arsenal or Sondas hero over its dark background, at `t` seconds (0 with reduced motion). */
export function paintArsenalHero(x: Ctx, w: number, h: number, t: number, art: ArsenalArt, scene: HTMLImageElement | null): void {
  if (art.kind === 'probe') paintProbe(x, w, h, t, art.sprite);
  else paintWeapon(x, w, h, t, art, scene);
}
