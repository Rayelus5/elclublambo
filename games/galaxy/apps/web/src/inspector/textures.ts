import { PALETTES, TRAITS } from '@galaxy/engine';
import { TIERS, type PulledGalaxy, type Tier } from '@galaxy/shared';
import { backLook, drawReliefWindow, IRIS, reliefBox } from '../cards/back-art';
import { drawBrailleNormal, drawBrailleRelief, type Box } from '../cards/braille-dots';
import { copy } from '../copy/es';
import type { InspectorFaces } from './inspector-scene';

// The inspector's card faces, drawn with the 2D canvas (they become three.js textures). Same design as the CSS card
// (DESIGN_SYSTEM §7): 1000×1400 px, 1 cqw = 10 px. The front frame leaves the art window transparent, so the layers
// behind it (stars, haze, galaxy) move with parallax; the plate, the level and the finish are drawn on the frame. The
// physical card of the 3D inspector (plan «inspector 3D profesional») also takes its relief as normal maps (the braille
// finish's dots, the back's braille), the chips over its window as a layer of their own and a haze in the palette.
export const W = 1000;
export const H = 1400;
/** The art window in the face's pixels. */
export const WINDOW = { x: 50, y: 50, size: 900, r: 45 } as const;
const PLATE = { x: 50, y: 990, w: 900, h: 350, r: 45 };
const SANS = '"Fredoka", system-ui, sans-serif';

function token(name: string, fallback: string): string {
  const v = typeof getComputedStyle === 'function' ? getComputedStyle(document.documentElement).getPropertyValue(name).trim() : '';
  return v || fallback;
}
const FALLBACK_TIERS = ['#c9d0ea', '#45e3a6', '#6fb7ff', '#b39dff', '#ffc94a', '#ff4fd8'];
/** The mythic's «Vacío iridiscente»: a near black card in a frame of four turning tones (app.css, .gcard). */
const MYTHIC_VOID = '#0b0a14';
/** The tier colour as a hex from the design tokens (the fixed palette if the token is missing or not hex). */
export function tierColor(t: Tier): string {
  const v = token(`--color-tier-${t}`, '');
  return /^#[0-9a-f]{6}$/i.test(v) ? v : FALLBACK_TIERS[TIERS.indexOf(t)]!;
}

/** `hex` mixed with `with` (an rgb triple) by `t` (0 = hex, 1 = with), as an rgb() string canvases always accept. */
function mix(hex: string, withRgb: [number, number, number], t: number): string {
  const n = Number.parseInt(hex.slice(1), 16);
  const rgb = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  return `rgb(${rgb.map((c, i) => Math.round(c + (withRgb[i]! - c) * t)).join(',')})`;
}
const WHITE: [number, number, number] = [255, 255, 255];
const BLACK: [number, number, number] = [0, 0, 0];

/**
 * A face's canvas. Nothing shows it: it is drawn once and handed to WebGL as a texture (or drawn into the scanner's
 * card), so it lives in memory (`willReadFrequently`). On the GPU every one of its thousands of drawings went through
 * the GPU, and a software one (a computer without acceleration, the CI) took over a second to open a card while it
 * froze the other pages.
 */
function canvas(w = W, h = H): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d', { willReadFrequently: true })!];
}

function rounded(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

/** The mythic's frame: the iridescent ring (conic where the canvas has it) around a near black card. */
function mythicFrame(ctx: CanvasRenderingContext2D): void {
  let ring: CanvasGradient;
  if (typeof ctx.createConicGradient === 'function') {
    ring = ctx.createConicGradient(-Math.PI / 2, W / 2, H / 2);
    [...IRIS, IRIS[0]!].forEach((c, i) => ring.addColorStop(i / IRIS.length, c));
  } else {
    ring = ctx.createLinearGradient(0, 0, W, H);
    IRIS.forEach((c, i) => ring.addColorStop(i / (IRIS.length - 1), c));
  }
  rounded(ctx, 0, 0, W, H, 70);
  ctx.fillStyle = ring;
  ctx.fill();
  rounded(ctx, 22, 22, W - 44, H - 44, 52);
  ctx.fillStyle = MYTHIC_VOID;
  ctx.fill();
}

/** The tier frame with its relief: light top-left, the tier colour, dark bottom-right. */
function frame(ctx: CanvasRenderingContext2D, tc: string, tier?: Tier): void {
  if (tier === 'mythic') return mythicFrame(ctx);
  const g = ctx.createLinearGradient(0, 0, W * 0.6, H);
  g.addColorStop(0, mix(tc, WHITE, 0.3));
  g.addColorStop(0.38, tc);
  g.addColorStop(1, mix(tc, BLACK, 0.42));
  rounded(ctx, 0, 0, W, H, 70);
  ctx.fillStyle = g;
  ctx.fill();
  ctx.save();
  ctx.clip();
  ctx.fillStyle = 'rgba(255,255,255,.4)';
  ctx.fillRect(0, 0, W, 12);
  ctx.fillStyle = 'rgba(0,0,0,.24)';
  ctx.fillRect(0, H - 20, W, 20);
  ctx.restore();
}

/**
 * The braille finish's emboss: full braille cells (all eight dots) over the whole face, on the grid of
 * cards/braille-dots.ts, so the dots painted here and the normal map of drawFrontNormal land on the same pixels.
 */
export const FRAME_BRAILLE: readonly string[] = Array.from({ length: 18 }, () => '⣿'.repeat(26));
const FACE: Box = { x: 0, y: 0, w: W, h: H };

/** The emboss painted with its own light and shadow (a flat face), inside the path `clip` makes, at `alpha`. */
function paintEmboss(ctx: CanvasRenderingContext2D, colors: readonly string[], clip: () => void, alpha: number): void {
  ctx.save();
  clip();
  ctx.clip();
  ctx.globalAlpha = alpha;
  drawBrailleRelief(ctx, FRAME_BRAILLE, FACE, { colors, blanks: 0, glow: 0 });
  ctx.restore();
}

function chip(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, align: 'left' | 'right', fill: string, ink: string): void {
  ctx.font = `700 52px ${SANS}`;
  const w = ctx.measureText(text).width + 60;
  const left = align === 'left' ? x : x - w;
  rounded(ctx, left, y, w, 80, 40);
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.fillStyle = ink;
  ctx.textBaseline = 'middle';
  ctx.fillText(text, left + 30, y + 42);
}

/** How a front is drawn. */
export interface FrontOptions {
  /** The level and finish chips over the window (the 3D inspector draws them on a layer of their own: drawBadges). */
  badges?: boolean;
  /**
   * The braille finish's dots: painted with their light and shadow (`painted`, a flat face such as the pro scanner's),
   * or left to the 3D scene's own light, which raises them with drawFrontNormal (`lit`).
   */
  relief?: 'painted' | 'lit';
}

/** The level and the finish as chips, from `left` and up to `right`, at `top`. */
function badges(ctx: CanvasRenderingContext2D, g: PulledGalaxy & { level?: number }, left: number, right: number, top: number): void {
  chip(ctx, copy.card.levelShort(g.level ?? 1), left, top, 'left', 'rgba(2,3,10,.66)', token('--color-ink', '#f3f5ff'));
  if (g.finish !== 'normal') chip(ctx, copy.finishes[g.finish], right, top, 'right', g.finish === 'corrupt' ? token('--color-static', '#ff4d6d') : '#ffe7a8', g.finish === 'corrupt' ? '#fff' : '#3a1700');
}

/** The front: frame, plate, level and finish, with the art window cut out. */
export function drawFront(g: PulledGalaxy & { level?: number }, { badges: withBadges = true, relief = 'painted' }: FrontOptions = {}): HTMLCanvasElement {
  const [c, ctx] = canvas();
  const tc = tierColor(g.tier);
  frame(ctx, tc, g.tier);
  if (g.finish === 'braille' && relief === 'painted') paintEmboss(ctx, g.tier === 'mythic' ? [...IRIS] : [tc], () => rounded(ctx, 0, 0, W, H, 70), 1);
  if (g.finish === 'corrupt') {
    ctx.save();
    rounded(ctx, 0, 0, W, H, 70);
    ctx.clip();
    ctx.fillStyle = 'rgba(0,0,0,.24)';
    for (let y = 0; y < H; y += 18) ctx.fillRect(0, y, W, 6);
    ctx.fillStyle = 'rgba(255,77,109,.55)';
    ctx.fillRect(0, 0, 14, H);
    ctx.fillStyle = 'rgba(80,240,255,.4)';
    ctx.fillRect(W - 14, 0, 14, H);
    ctx.restore();
  }
  // The window: transparent, so the layers behind show through.
  ctx.save();
  ctx.globalCompositeOperation = 'destination-out';
  rounded(ctx, WINDOW.x, WINDOW.y, WINDOW.size, WINDOW.size, WINDOW.r);
  ctx.fill();
  ctx.restore();
  // The plate.
  const p = ctx.createLinearGradient(0, PLATE.y, 0, PLATE.y + PLATE.h);
  p.addColorStop(0, token('--color-panel-2', '#20234f'));
  p.addColorStop(1, token('--color-panel', '#181a3d'));
  rounded(ctx, PLATE.x, PLATE.y, PLATE.w, PLATE.h, PLATE.r);
  ctx.fillStyle = p;
  ctx.fill();
  if (g.finish === 'braille' && relief === 'painted') paintEmboss(ctx, [token('--color-panel-2', '#20234f')], () => rounded(ctx, PLATE.x, PLATE.y, PLATE.w, PLATE.h, PLATE.r), 0.35);
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = token('--color-ink', '#f3f5ff');
  ctx.font = `700 92px ${SANS}`;
  ctx.fillText(g.name, PLATE.x + 40, PLATE.y + 125, PLATE.w - 80);
  ctx.fillStyle = token('--color-ink-mute', '#8890c4');
  ctx.font = `500 50px ${SANS}`;
  ctx.fillText(g.designation, PLATE.x + 40, PLATE.y + 200);
  ctx.save();
  ctx.translate(PLATE.x + 58, PLATE.y + 272);
  ctx.rotate(Math.PI / 4);
  ctx.fillStyle = tc;
  ctx.fillRect(-16, -16, 32, 32);
  ctx.restore();
  ctx.fillStyle = tc;
  ctx.font = `700 54px ${SANS}`;
  ctx.fillText(copy.tiers[g.tier], PLATE.x + 100, PLATE.y + 290);
  if (withBadges) badges(ctx, g, 80, W - 80, 80);
  return c;
}

/** The level and finish chips alone, in the window's 900 × 900 px (the 3D inspector lays them over its glass). */
export function drawBadges(g: PulledGalaxy & { level?: number }): HTMLCanvasElement {
  const [c, ctx] = canvas(WINDOW.size, WINDOW.size);
  badges(ctx, g, 80 - WINDOW.x, W - 80 - WINDOW.x, 80 - WINDOW.y);
  return c;
}

/** A face-sized tangent-space normal map pointing straight out everywhere. */
function flatNormals(): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const [c, ctx] = canvas();
  ctx.fillStyle = 'rgb(128,128,255)';
  ctx.fillRect(0, 0, W, H);
  return [c, ctx];
}

/**
 * The braille finish's relief as a normal map: every dot of FRAME_BRAILLE a dome (cards/braille-dots.ts), shallower
 * on the plate so its text stays clean. The 3D scene's light raises the dots, and their shadow is what reads them.
 */
export function drawFrontNormal(): HTMLCanvasElement {
  const [c, ctx] = flatNormals();
  drawBrailleNormal(ctx, FRAME_BRAILLE, FACE, { blanks: false });
  rounded(ctx, PLATE.x, PLATE.y, PLATE.w, PLATE.h, PLATE.r);
  ctx.fillStyle = 'rgba(128,128,255,.75)';
  ctx.fill();
  return c;
}

/** The back's braille as a normal map, on the same grid as its painted relief (BACK.relief), flat everywhere else. */
export function drawBackNormal(braille: string): HTMLCanvasElement {
  const [c, ctx] = flatNormals();
  drawBrailleNormal(ctx, braille, BACK.relief);
  return c;
}

/**
 * How much of a finish's light falls on the window's glass and on the plate, 0–1: the foil is in front of the whole card,
 * like a holographic card's film (the owner, 2026-11-29: «tiene que estar en primer plano»); softer on the plate, so
 * its text still reads.
 */
export const FOIL_ON_GLASS = 0.85;
export const FOIL_ON_PLATE = 0.3;

/**
 * Where the finish shader draws, and how much (its alpha): the whole frame; the window's glass at `glass` and the plate
 * at `plate`, like the film over a holographic card (the owner, 2026-11-29: «los acabados no se aprecian… tiene que
 * estar en primer plano»), but nothing over an antimatter galaxy's light paper (`glass` 0).
 */
export function drawMask({ glass = FOIL_ON_GLASS, plate = FOIL_ON_PLATE }: { glass?: number; plate?: number } = {}): HTMLCanvasElement {
  const [c, ctx] = canvas(250, 350);
  rounded(ctx, 0, 0, 250, 350, 18);
  ctx.fillStyle = '#fff';
  ctx.fill();
  ctx.globalCompositeOperation = 'destination-out';
  rounded(ctx, WINDOW.x / 4, WINDOW.y / 4, WINDOW.size / 4, WINDOW.size / 4, WINDOW.r / 4);
  ctx.fill();
  rounded(ctx, PLATE.x / 4, PLATE.y / 4, PLATE.w / 4, PLATE.h / 4, PLATE.r / 4);
  ctx.fill();
  ctx.globalCompositeOperation = 'source-over';
  if (glass > 0) {
    rounded(ctx, WINDOW.x / 4, WINDOW.y / 4, WINDOW.size / 4, WINDOW.size / 4, WINDOW.r / 4);
    ctx.fillStyle = `rgba(255,255,255,${glass})`;
    ctx.fill();
  }
  if (plate > 0) {
    rounded(ctx, PLATE.x / 4, PLATE.y / 4, PLATE.w / 4, PLATE.h / 4, PLATE.r / 4);
    ctx.fillStyle = `rgba(255,255,255,${plate})`;
    ctx.fill();
  }
  return c;
}

/**
 * The back's layout in the 1000 × 1400 texture (1 cqw = 10 px, as the DOM back in app.css): the relief window and the
 * box its dots fill, the plate, the seal and where the name's baseline starts.
 */
export const BACK = (() => {
  const win = { x: 175, y: 52, size: 650, r: 50 };
  const plate = { x: 50, y: 732, w: 900, h: 618, r: 45 };
  const head = { top: plate.y + 24, h: 120 };
  return {
    window: win,
    relief: reliefBox(win.x, win.y, win.size),
    plate,
    head,
    seal: { cx: plate.x + 40 + 53, cy: head.top + head.h / 2, r: 53 },
    name: { x: plate.x + 40 + 106 + 26, y: head.top + 58 },
  };
})();

/** `text` cut with an ellipsis to fit `max` px in the context's font. */
function fitText(ctx: CanvasRenderingContext2D, text: string, max: number): string {
  if (ctx.measureText(text).width <= max) return text;
  let lo = 0;
  let hi = text.length;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (ctx.measureText(`${text.slice(0, mid).trimEnd()}…`).width <= max) lo = mid;
    else hi = mid - 1;
  }
  return `${text.slice(0, lo).trimEnd()}…`;
}

/** `hex` with an alpha, as rgba(). */
function alpha(hex: string, a: number): string {
  const n = Number.parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

/** A row of small dots (the braille-dot rules and leaders of the back). */
function dotRow(ctx: CanvasRenderingContext2D, x0: number, x1: number, y: number, step: number, r: number, fill: string): void {
  ctx.fillStyle = fill;
  ctx.beginPath();
  for (let x = x0 + step / 2; x <= x1 - step / 2 + 0.01; x += step) {
    ctx.moveTo(x + r, y);
    ctx.arc(x, y, r, 0, Math.PI * 2);
  }
  ctx.fill();
}

/** A domed rivet of the tier's metal. */
function rivet(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, tc: string): void {
  const g = ctx.createRadialGradient(x - r * 0.25, y - r * 0.3, 0, x, y, r);
  g.addColorStop(0, '#ffffff');
  g.addColorStop(0.25, mix(tc, WHITE, 0.55));
  g.addColorStop(0.85, mix(tc, BLACK, 0.55));
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
}

/** The seal: a coin of the tier's metal (the mythic's four tones) with a milled edge and the six-dot mark domed in it. */
function seal(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, tc: string, mythic: boolean): void {
  ctx.save();
  let rim: CanvasGradient;
  if (mythic && typeof ctx.createConicGradient === 'function') {
    rim = ctx.createConicGradient(-Math.PI / 2, cx, cy);
    [...IRIS, IRIS[0]].forEach((c, i) => rim.addColorStop(i / IRIS.length, c));
  } else {
    rim = ctx.createLinearGradient(cx - r * 0.64, cy - r * 0.77, cx + r * 0.64, cy + r * 0.77);
    rim.addColorStop(0, mix(tc, WHITE, 0.6));
    rim.addColorStop(0.48, tc);
    rim.addColorStop(1, mix(tc, BLACK, 0.5));
  }
  ctx.shadowColor = mythic ? 'rgba(255,79,216,.5)' : alpha(tc, 0.45);
  ctx.shadowBlur = 30;
  ctx.fillStyle = rim;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  // The milled edge.
  ctx.save();
  ctx.strokeStyle = 'rgba(0,0,0,.3)';
  ctx.lineWidth = (2 * Math.PI * r) / 30 / 3;
  ctx.beginPath();
  for (let i = 0; i < 30; i++) {
    const a = (i / 30) * Math.PI * 2;
    ctx.moveTo(cx + Math.cos(a) * r * 0.76, cy + Math.sin(a) * r * 0.76);
    ctx.lineTo(cx + Math.cos(a) * r * 0.99, cy + Math.sin(a) * r * 0.99);
  }
  ctx.stroke();
  ctx.restore();
  const disc = ctx.createRadialGradient(cx, cy, 0, cx, cy, r * 0.75);
  disc.addColorStop(0, mythic ? '#1a1433' : '#10133a');
  disc.addColorStop(1, mythic ? '#07060d' : '#070820');
  ctx.fillStyle = disc;
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.75, 0, Math.PI * 2);
  ctx.fill();
  // The mark (apps/web/public/favicon.svg, a 16-unit box at 74 % of the coin).
  const unit = (2 * r * 0.74) / 16;
  const at = (v: number) => (v - 8) * unit;
  const solar = token('--color-solar', '#ffc94a');
  const ice = token('--color-ice', '#bfe3ff');
  const marks: [number, number, string][] = [
    [5, 4, solar],
    [5, 8, solar],
    [11, 8, solar],
    [11, 4, ice],
    [5, 12, ice],
    [11, 12, ice],
  ];
  const layers = [
    ['rgba(0,0,0,.55)', 0.35, 0.45, 1.55],
    [null, 0, 0, 1.45],
    ['rgba(255,255,255,.7)', -0.45, -0.5, 0.55],
  ] as const;
  for (const [fill, dx, dy, rr] of layers) {
    for (const [x, y, colour] of marks) {
      ctx.fillStyle = fill ?? colour;
      ctx.beginPath();
      ctx.arc(cx + at(x + dx), cy + at(y + dy), rr * unit, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

/**
 * The back (DESIGN_SYSTEM §7), as the DOM back draws it: the tier frame with an engraved rule and rivets, the seed's own
 * braille at 48 columns embossed as dots in a recessed window (cards/braille-dots.ts, never a font: the dots fill their
 * box and never leave it), and the plate with the seal, the name in light ink (legible on every tier, the mythic's void
 * too), the rarity and the nine traits on braille-dot leaders, each cut with an ellipsis if it does not fit. `inverted`:
 * the galaxy's palette is the antimatter's, so its relief is dark ink on light paper.
 */
export function drawBack(g: PulledGalaxy, braille: string, inverted = false): HTMLCanvasElement {
  const [c, ctx] = canvas();
  const tc = tierColor(g.tier);
  const mythic = g.tier === 'mythic';
  const ink = token('--color-ink', '#f3f5ff');
  const mute = token('--color-ink-mute', '#8890c4');
  frame(ctx, tc, g.tier);

  // A light sweep across the metal.
  ctx.save();
  rounded(ctx, 0, 0, W, H, 70);
  ctx.clip();
  const sheen = ctx.createLinearGradient(0, 0, W, H * 0.62);
  sheen.addColorStop(0.18, 'rgba(255,255,255,0)');
  sheen.addColorStop(0.3, 'rgba(255,255,255,.2)');
  sheen.addColorStop(0.42, 'rgba(255,255,255,0)');
  sheen.addColorStop(0.64, 'rgba(255,255,255,0)');
  sheen.addColorStop(0.72, 'rgba(255,255,255,.1)');
  sheen.addColorStop(0.8, 'rgba(255,255,255,0)');
  ctx.globalCompositeOperation = 'soft-light';
  ctx.fillStyle = sheen;
  ctx.fillRect(0, 0, W, H);
  ctx.restore();

  // The engraved rule and its rivets.
  ctx.save();
  ctx.lineWidth = 3.5;
  ctx.strokeStyle = 'rgba(255,255,255,.26)';
  rounded(ctx, 24.5, 24.5, W - 46, H - 46, 54);
  ctx.stroke();
  ctx.strokeStyle = mythic ? '#000' : mix(tc, BLACK, 0.6);
  ctx.globalAlpha = mythic ? 0.45 : 0.75;
  rounded(ctx, 22.75, 22.75, W - 45.5, H - 45.5, 54);
  ctx.stroke();
  ctx.restore();
  for (const [x, y] of [
    [46, 46],
    [W - 46, 46],
    [46, H - 46],
    [W - 46, H - 46],
  ] as const) {
    rivet(ctx, x, y, 12, mythic ? '#d9c8ff' : tc);
  }

  // The window: a bezel of the tier's metal, recessed, with the relief on its paper.
  const win = BACK.window;
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,.4)';
  ctx.shadowBlur = 22;
  ctx.shadowOffsetY = 14;
  rounded(ctx, win.x - 12, win.y - 12, win.size + 24, win.size + 24, win.r + 12);
  ctx.fillStyle = mythic ? 'rgba(255,255,255,.16)' : mix(tc, WHITE, 0.3);
  ctx.fill();
  ctx.restore();
  ctx.save();
  if (mythic) {
    ctx.shadowColor = 'rgba(255,79,216,.35)';
    ctx.shadowBlur = 50;
  }
  rounded(ctx, win.x - 7, win.y - 7, win.size + 14, win.size + 14, win.r + 7);
  ctx.fillStyle = mythic ? '#1a1030' : mix(tc, BLACK, 0.55);
  ctx.fill();
  ctx.restore();
  ctx.save();
  rounded(ctx, win.x, win.y, win.size, win.size, win.r);
  ctx.clip();
  drawReliefWindow(ctx, win.x, win.y, win.size, braille, backLook(g.tier, tc, inverted, IRIS.map((v, i) => token(`--color-iris-${i + 1}`, v))));
  // The edge's shadow on the paper: a wide stroke around the window, only its shadow falls inside.
  ctx.shadowColor = inverted ? 'rgba(60,40,20,.4)' : 'rgba(0,0,0,.6)';
  ctx.shadowBlur = 24;
  ctx.shadowOffsetY = 13;
  ctx.lineWidth = 60;
  ctx.strokeStyle = '#000';
  rounded(ctx, win.x - 30, win.y - 30, win.size + 60, win.size + 60, win.r + 30);
  ctx.stroke();
  ctx.restore();

  // The plate.
  const pl = BACK.plate;
  const p = ctx.createLinearGradient(0, pl.y, 0, pl.y + pl.h);
  p.addColorStop(0, mythic ? '#17142a' : token('--color-panel-2', '#20234f'));
  p.addColorStop(1, mythic ? '#0f0d1c' : token('--color-panel', '#181a3d'));
  rounded(ctx, pl.x, pl.y, pl.w, pl.h, pl.r);
  ctx.fillStyle = p;
  ctx.fill();
  ctx.save();
  rounded(ctx, pl.x, pl.y, pl.w, pl.h, pl.r);
  ctx.clip();
  ctx.fillStyle = mythic ? 'rgba(255,255,255,.08)' : 'rgba(255,255,255,.1)';
  ctx.fillRect(pl.x, pl.y, pl.w, 8);
  ctx.fillStyle = 'rgba(0,0,0,.3)';
  ctx.fillRect(pl.x, pl.y + pl.h - 10, pl.w, 10);
  ctx.restore();

  // The head: the seal, the name, the designation and the rarity, over a rule of dots.
  const right = pl.x + pl.w - 40;
  seal(ctx, BACK.seal.cx, BACK.seal.cy, BACK.seal.r, tc, mythic);
  ctx.textBaseline = 'alphabetic';
  ctx.font = `700 66px ${SANS}`;
  ctx.fillStyle = ink;
  ctx.fillText(fitText(ctx, g.name, right - BACK.name.x), BACK.name.x, BACK.name.y);
  const subY = BACK.head.top + 108;
  ctx.font = `700 40px ${SANS}`;
  const tierName = copy.tiers[g.tier];
  const tierW = ctx.measureText(tierName).width;
  if (mythic) {
    const iris = ctx.createLinearGradient(right - tierW, 0, right, 0);
    IRIS.forEach((col, i) => iris.addColorStop(i / (IRIS.length - 1), col));
    ctx.fillStyle = iris;
  } else {
    ctx.fillStyle = tc;
  }
  ctx.fillText(tierName, right - tierW, subY);
  ctx.save();
  ctx.translate(right - tierW - 30, subY - 14);
  ctx.rotate(Math.PI / 4);
  ctx.fillStyle = mythic ? IRIS[0] : tc;
  ctx.fillRect(-10, -10, 20, 20);
  ctx.restore();
  ctx.font = `600 40px ${SANS}`;
  ctx.fillStyle = mute;
  ctx.fillText(fitText(ctx, g.designation, right - tierW - 60 - BACK.name.x), BACK.name.x, subY);
  const ruleY = BACK.head.top + BACK.head.h + 14;
  dotRow(ctx, pl.x + 40, right, ruleY, 16, 2.8, mythic ? 'rgba(255,79,216,.75)' : alpha(tc, 0.75));

  // The traits, each value fitted to its row.
  const keys = TRAITS.drawOrder.filter((k) => g.traits[k] !== undefined);
  const top = ruleY + 18;
  const bottom = pl.y + pl.h - 22;
  const rowH = Math.min(56, (bottom - top) / Math.max(keys.length, 1));
  const names = copy.traitValues as Record<string, Record<string, string>>;
  const leader = mythic ? 'rgba(255,79,216,.5)' : alpha(tc, 0.5);
  keys.forEach((k, i) => {
    const y = top + rowH * (i + 0.72);
    const label = copy.traitNames[k] ?? k;
    ctx.font = `500 38px ${SANS}`;
    ctx.fillStyle = mute;
    const labelW = ctx.measureText(label).width;
    ctx.fillText(label, pl.x + 40, y);
    ctx.font = `600 38px ${SANS}`;
    ctx.fillStyle = ink;
    const value = fitText(ctx, names[k]?.[g.traits[k]!] ?? g.traits[k]!, right - (pl.x + 40 + labelW + 60));
    const valueW = ctx.measureText(value).width;
    ctx.fillText(value, right - valueW, y);
    dotRow(ctx, pl.x + 40 + labelW + 12, right - valueW - 12, y - 11, 14, 2.6, leader);
  });
  return c;
}

/** A deep starfield behind the galaxy, seeded by the galaxy so it is always the same one. */
export function drawStarfield(seed: string): HTMLCanvasElement {
  const [c, ctx] = canvas(512, 512);
  const g = ctx.createRadialGradient(256, 256, 20, 256, 256, 380);
  g.addColorStop(0, '#0a0d22');
  g.addColorStop(1, '#020309');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 512, 512);
  let s = Number(BigInt(seed) % 2147483647n) || 7;
  const rand = () => (s = (s * 48271) % 2147483647) / 2147483647;
  for (let i = 0; i < 260; i++) {
    const r = rand() < 0.92 ? 0.8 : 1.8;
    ctx.fillStyle = `rgba(${190 + rand() * 60},${200 + rand() * 50},255,${0.25 + rand() * 0.6})`;
    ctx.beginPath();
    ctx.arc(rand() * 512, rand() * 512, r, 0, Math.PI * 2);
    ctx.fill();
  }
  return c;
}

/** `#rrggbb` as linear-ish luminance 0–1 (sRGB weights on the raw channels: enough to sort tones). */
function brightness(hex: string): number {
  const n = Number.parseInt(hex.slice(1, 7), 16);
  return (0.2126 * ((n >> 16) & 255) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255)) / 255;
}

/**
 * The nebula haze behind the galaxy, in its palette's tones (`#rrggbb`), seeded by the galaxy: soft clouds that fade
 * before the square's edges. On a dark window they are light added to space; on an antimatter galaxy's paper, a pale
 * wash. Only gradients, never `ctx.filter`, so a canvas that cannot blur still has it.
 */
export function drawHaze(seed: string, tones: readonly string[], inverted: boolean): HTMLCanvasElement {
  const size = 512;
  const [c, ctx] = canvas(size, size);
  // On dark space the near-black stops add nothing; on paper the near-white ones show nothing.
  const usable = tones.filter((t) => (inverted ? brightness(t) < 0.85 && brightness(t) > 0.2 : brightness(t) > 0.12));
  const pick = usable.length > 0 ? usable : tones.length > 0 ? [...tones] : ['#6fb7ff'];
  let s = Number(BigInt(seed) % 2147483646n) + 1;
  const rand = () => (s = (s * 48271) % 2147483647) / 2147483647;
  ctx.globalCompositeOperation = inverted ? 'source-over' : 'lighter';
  for (let i = 0; i < 16; i++) {
    const x = size * (0.18 + rand() * 0.64);
    const y = size * (0.18 + rand() * 0.64);
    const r = size * (0.12 + rand() * 0.26);
    const tone = pick[Math.floor(rand() * pick.length)]!;
    const a = inverted ? 0.05 + rand() * 0.07 : 0.08 + rand() * 0.12;
    const cloud = ctx.createRadialGradient(x, y, 0, x, y, r);
    cloud.addColorStop(0, alpha(tone, a));
    cloud.addColorStop(0.55, alpha(tone, a * 0.45));
    cloud.addColorStop(1, alpha(tone, 0));
    ctx.fillStyle = cloud;
    ctx.fillRect(0, 0, size, size);
  }
  const fade = ctx.createRadialGradient(size / 2, size / 2, size * 0.3, size / 2, size / 2, size / 2);
  fade.addColorStop(0, 'rgba(0,0,0,1)');
  fade.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.globalCompositeOperation = 'destination-in';
  ctx.fillStyle = fade;
  ctx.fillRect(0, 0, size, size);
  return c;
}

/** The palette's tones of `g` as `#rrggbb`: its stops from the least dense to the densest, then its accent. */
export function paletteTones(g: PulledGalaxy): string[] {
  const spec = PALETTES.get(g.traits['palette'] ?? '');
  return spec ? [...spec.stops, spec.accent].map((h) => `#${h.toLowerCase()}`) : [];
}

/**
 * Everything the 3D inspector draws a card with but its galaxy image (and that image's glow): the faces, their relief,
 * the chips, the finish's mask, the haze and what the scene needs to know of the galaxy. `braille` is the seed's
 * 48-column text; `inverted`, an antimatter palette.
 */
export function inspectorFaces(g: PulledGalaxy & { level?: number }, braille: string, { inverted, reduced }: { inverted: boolean; reduced: boolean }): Omit<InspectorFaces, 'galaxy' | 'glow'> {
  const tones = paletteTones(g);
  return {
    front: drawFront(g, { badges: false, relief: 'lit' }),
    badges: drawBadges(g),
    frontNormal: g.finish === 'braille' ? drawFrontNormal() : undefined,
    back: drawBack(g, braille, inverted),
    backNormal: drawBackNormal(braille),
    mask: drawMask({ glass: inverted ? 0 : FOIL_ON_GLASS }),
    haze: drawHaze(g.seed, tones, inverted),
    tones,
    seed: g.seed,
    tier: g.tier,
    tierColor: tierColor(g.tier),
    finish: g.finish,
    reduced,
    inverted,
  };
}

/**
 * The galaxy for the inspector's window, faded to nothing before the edges of its square (a radial fall-off from 62 % to
 * 98 % of its half-size), so tilting never shows a square behind the frame (M6d-1, the owner's request).
 */
export function featherGalaxy(src: HTMLCanvasElement): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = src.width;
  c.height = src.height;
  const ctx = c.getContext('2d')!;
  ctx.drawImage(src, 0, 0);
  const r = c.width / 2;
  const fade = ctx.createRadialGradient(r, c.height / 2, r * 0.62, r, c.height / 2, r * 0.98);
  fade.addColorStop(0, 'rgba(0,0,0,1)');
  fade.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.globalCompositeOperation = 'destination-in';
  ctx.fillStyle = fade;
  ctx.fillRect(0, 0, c.width, c.height);
  return c;
}

/** A blurred, faded copy of the galaxy: its glow, a layer nearer the glass than the galaxy itself, for depth. */
export function glowGalaxy(src: HTMLCanvasElement): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = src.width;
  c.height = src.height;
  const ctx = c.getContext('2d')!;
  ctx.filter = `blur(${Math.round(src.width / 40)}px)`;
  ctx.drawImage(src, 0, 0);
  ctx.filter = 'none';
  return featherGalaxy(c);
}
