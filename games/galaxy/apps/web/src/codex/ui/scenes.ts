import { spriteDef } from '../../arena/sprites';
import { type Ctx, fit, frameAt, px, ring, rng } from './draw';

// The scenes of Sucesos (1.1, C3; approved demo D0): what the arena draws with code and no sprite (a Static storm, a
// gravity well, an ambush closing, the beacon's light, the Static that catches a probe standing still, a season's
// anomaly), painted in the card's 64×44 art pixels with the game's own sprites as actors. The caller scales the context
// by whole numbers, so a pixel stays a pixel. An anomaly is painted by what it changes (its mood), never by its id.

export const SCENE_W = 64;
export const SCENE_H = 44;
const CX = 32;
const CY = 22;
const PROBE = 'probe-lumen';

/** A filled pixel disc, one row at a time. */
function disc(x: Ctx, cx: number, cy: number, r: number, c: string, sy = 1): void {
  x.fillStyle = c;
  const rr = Math.max(1, r);
  for (let dy = -Math.round(rr * sy); dy <= Math.round(rr * sy); dy++) {
    const k = dy / (rr * sy);
    const half = Math.round(Math.sqrt(Math.max(0, 1 - k * k)) * rr);
    x.fillRect(Math.round(cx - half), Math.round(cy + dy), half * 2 + 1, 1);
  }
}

const actorOr = (id: string | undefined, fallback: string) => (id && spriteDef(id) ? id : fallback);

function storm(x: Ctx, t: number): void {
  const r = rng(6);
  for (let i = 0; i < 7; i++) {
    const cx = 15 + r() * 34 + Math.sin(t * 0.7 + i) * 1.5;
    const cy = 12 + r() * 16 + Math.cos(t * 0.5 + i * 2) * 1;
    disc(x, cx, cy, 5 + r() * 5, i % 2 ? 'rgba(114,89,238,.55)' : 'rgba(255,77,109,.38)', 0.85);
  }
  const sparks = rng(Math.floor(t * 8) + 1);
  for (let i = 0; i < 18; i++) px(x, ['#ff4d6d', '#b39dff', '#f3f5ff'][i % 3]!, 12 + sparks() * 40, 8 + sparks() * 26);
  if (Math.floor(t * 2.5) % 3 === 0) {
    let lx = 30;
    for (let y = 14; y < 40; y++) {
      lx += y % 4 === 0 ? (y % 8 ? 2 : -3) : 0;
      px(x, '#f3f5ff', lx, y);
    }
  }
}

function ambush(x: Ctx, t: number, actor: string): void {
  const close = (t * 0.45) % 1;
  const R = 26 - close * 9;
  ring(x, CX, CY, R + 3, 'rgba(255,77,109,.7)', 3, 0.68);
  fit(x, PROBE, frameAt(PROBE, t), CX, CY, 14, 14);
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 + 0.3;
    fit(x, actor, frameAt(actor, t + i * 0.07), CX + Math.cos(a) * R, CY + Math.sin(a) * R * 0.68, 9, 9);
  }
}

function well(x: Ctx, t: number): void {
  for (let k = 0; k < 5; k++) {
    const r = 21 - k * 4;
    const n = Math.max(10, Math.round(r * 4));
    for (let i = 0; i < n; i += 2) {
      const a = (i / n) * Math.PI * 2 + t * (0.6 + k * 0.35);
      px(x, k >= 3 ? '#ff4d6d' : k === 2 ? '#ff6b7a' : '#7259ee', CX + Math.cos(a) * r, CY + Math.sin(a) * r * 0.8);
    }
  }
  disc(x, CX, CY, 3, '#0b0c24');
  ring(x, CX, CY, 4, '#ff4d6d', 1, 0.8);
  // Loot pulled in, spiralling.
  for (let i = 0; i < 4; i++) {
    const k = (t * 0.35 + i / 4) % 1;
    const a = i * 1.7 + k * 5;
    const r = 24 * (1 - k);
    fit(x, i % 2 ? 'dust' : 'coin', 0, CX + Math.cos(a) * r, CY + Math.sin(a) * r * 0.8, 6, 6, 1);
  }
}

function bounty(x: Ctx, t: number, actor: string): void {
  const k = (t * 0.25) % 1;
  const X = 14 + k * 30;
  const Y = CY + Math.sin(t * 3) * 2;
  for (let i = 1; i <= 3; i++) fit(x, 'coin', frameAt('coin', t + i * 0.2), X - 9 * i, Y + (i % 2 ? 4 : -3), 7, 7, 1, { alpha: 1 - i * 0.25 });
  fit(x, actor, frameAt(actor, t), X, Y, 24, 22);
  if (spriteDef('event-bounty')) fit(x, 'event-bounty', frameAt('event-bounty', t), X, Y, 40, 34, 1);
}

function beacon(x: Ctx, t: number): void {
  const pulse = (t * 0.8) % 1;
  disc(x, CX, 36, 18, 'rgba(69,227,166,.16)', 0.32);
  ring(x, CX, 36, 18, '#45e3a6', 1, 0.32);
  ring(x, CX, 36, 6 + pulse * 14, `rgba(191,255,230,${(0.8 * (1 - pulse)).toFixed(2)})`, 2, 0.32);
  for (let y = 3; y < 36; y++) {
    px(x, 'rgba(69,227,166,.55)', CX - 3, y);
    px(x, y % 3 ? '#bfe3ff' : '#f3f5ff', CX - 2, y, 4, 1);
    px(x, 'rgba(69,227,166,.55)', CX + 2, y);
  }
  fit(x, PROBE, frameAt(PROBE, t), CX + 12, 33 + Math.round(Math.sin(t * 2)), 12, 12);
}

function still(x: Ctx, t: number): void {
  const close = (t * 0.3) % 1;
  const R = 20 - close * 8;
  ring(x, CX, CY, 20, 'rgba(255,201,74,.55)', 3, 0.8);
  const r = rng(Math.floor(t * 8) + 3);
  for (let i = 0; i < 70; i++) {
    const a = r() * Math.PI * 2;
    const d = R + (r() - 0.5) * 6;
    px(x, ['#ff4d6d', '#7259ee', '#f3f5ff', '#ff6b7a'][Math.floor(r() * 4)]!, CX + Math.cos(a) * d, CY + Math.sin(a) * d * 0.8);
  }
  fit(x, PROBE, frameAt(PROBE, t), CX, CY, 16, 16);
}

function anomaly(x: Ctx, t: number, mood: string, actor: string): void {
  switch (mood) {
    case 'swarm': {
      const r = rng(12);
      for (let i = 0; i < 14; i++) fit(x, actor, frameAt(actor, t + i * 0.05), 8 + r() * 48 + Math.sin(t * 2 + i) * 1.5, 6 + r() * 32, 8, 8, 1);
      return;
    }
    case 'tough':
      fit(x, actorOr('shell', actor), frameAt('shell', t), CX, CY, 44, 38);
      for (let i = 0; i < 3; i++) if (Math.floor(t * 3 + i) % 3 === 0) px(x, '#f3f5ff', 20 + i * 11, 10 + (i % 2) * 18, 2, 2);
      return;
    case 'fast': {
      const id = actorOr('ram', actor);
      for (let i = 0; i < 6; i++) px(x, 'rgba(191,227,255,.6)', 4 + (i % 3) * 3 + ((t * 30) % 4), 14 + i * 3, 12, 1);
      fit(x, id, frameAt(id, t), 38, CY, 40, 30);
      return;
    }
    case 'contagion': {
      [
        [18, 23],
        [32, 15],
        [46, 26],
      ].forEach(([a, b], i) => fit(x, actor, frameAt(actor, t + i * 0.1), a!, b!, 12, 12));
      const r = rng(9 + (Math.floor(t * 4) % 3));
      for (let i = 0; i < 30; i++) px(x, i % 3 ? '#45e3a6' : '#17b07e', 10 + r() * 44, 8 + r() * 28);
      return;
    }
    case 'frost': {
      for (let i = 0; i < 24; i++) px(x, i % 2 ? '#bfe3ff' : '#f3f5ff', 6 + i * 2, 33 + Math.round(Math.sin(i * 0.9) * 2));
      fit(x, actor, frameAt(actor, t), 40, 22, 20, 18);
      for (let i = 0; i < 5; i++) {
        const k = (t * 0.6 + i / 5) % 1;
        px(x, '#bfe3ff', 14 + i * 5, 12 + k * 18);
      }
      return;
    }
    default: {
      const r = rng(Math.floor(t * 6) + 2);
      for (let i = 0; i < 9; i++) px(x, ['#ff4d6d', '#7259ee', '#f3f5ff'][i % 3]!, 12 + r() * 38, 6 + r() * 30, 2 + Math.floor(r() * 7), 1 + Math.floor(r() * 2));
      fit(x, actorOr('chaos', actor), frameAt('chaos', t), CX, CY, 22, 22);
    }
  }
}

/**
 * Paints scene `scene` at `t` seconds in art pixels (0..64 × 0..44) on `x`, already scaled by the caller; `actor` is
 * the creature it shows (the sector's fauna). A scene the Códice does not know yet shows the anomaly's glitch.
 */
export function paintEventScene(x: Ctx, scene: string, actor: string | undefined, t: number): void {
  x.imageSmoothingEnabled = false;
  const who = actorOr(actor, 'mite');
  if (scene.startsWith('anomaly-')) return anomaly(x, t, scene.slice('anomaly-'.length), who);
  switch (scene) {
    case 'storm':
      return storm(x, t);
    case 'ambush':
      return ambush(x, t, who);
    case 'well':
      return well(x, t);
    case 'bounty':
      return bounty(x, t, actorOr(actor, 'ray'));
    case 'beacon':
      return beacon(x, t);
    case 'still':
      return still(x, t);
    default:
      return anomaly(x, t, 'glitch', who);
  }
}

/** The moment a scene shows when nothing moves (reduced motion, a locked card). */
export const STILL_T = 1.3;
