// The landing's live deep space (portada v2, PR 1; the owner chose «Espacio profundo vivo» on 2026-12-12 and approved
// the mock-up): one canvas behind the page, drawn at a third of the screen's pixels and scaled up pixelated like the
// game. Three layers of stars that twinkle with a little parallax, pixel nebulae that take the colour of the section
// on screen, far galaxies turning on the braille grid, and the odd shooting star. In winter (client/winter-window.ts)
// a second canvas lets a few flakes of snow fall behind the content.
//
// It costs well under 2 ms a frame at 1920 (scripts/check.mjs measures it): ~30 frames a second, nothing while the tab
// is hidden, the nebulae tinted again only when their colour moves. With reduced motion it draws one still frame, and
// no snow. Without JavaScript the CSS sky (.sky) stays; this one fades in over it once its first frame is ready.

import { braille, flakeCount, SKY_PX, SNOW_PX, starCount } from './sky-math';

export interface Sky {
  /** The colour of the section on screen (#rrggbb), which the nebulae ease towards. */
  biome(hex: string): void;
}

type RGB = [number, number, number];
interface Star { x: number; y: number; layer: 0 | 1 | 2; phase: number; speed: number; warm: boolean }
interface Galaxy { pts: { r: number; a: number; b: number }[]; color: string; x: number; y: number; depth: number; spin: number; tilt: number }
interface Flake { x: number; y: number; v: number; sway: number; phase: number; big: boolean; style: string }

const VOID = '#070a1c';
const FPS = 30;
const rnd = (a: number, b: number) => a + Math.random() * (b - a);
const wrap = (v: number, p: number) => ((v % p) + p) % p;
const hexToRgb = (h: string): RGB => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) || 0) as RGB;

// The stars' colours by layer and brightness, built once: far ones bluish and dim, near ones white, a few warm.
const STAR_STYLE = {
  far: [0.35, 0.7].map((a) => `rgba(160,180,255,${a})`),
  near: [0.3, 0.65, 1].map((a) => `rgba(235,240,255,${a})`),
  warm: [0.3, 0.35, 0.65, 0.7, 1].map((a) => `rgba(255,214,140,${a})`),
};

/**
 * The nebulae: value noise that wraps sideways (its width is a multiple of every octave's cell, so sliding it never
 * shows a seam), cut into three faint levels with a 4×4 ordered dither at their edges. White; tinted when drawn.
 */
function makeNebula(w: number, h: number): HTMLCanvasElement {
  const cw = Math.ceil((w * 2) / 48) * 48;
  const c = document.createElement('canvas');
  c.width = cw;
  c.height = h;
  const ctx = c.getContext('2d');
  if (!ctx) return c;
  const octaves = ([[48, 0.55], [24, 0.27], [12, 0.13], [6, 0.05]] as const).map(([cell, amp]) => {
    const gw = cw / cell;
    const gh = Math.ceil(h / cell) + 2;
    return { cell, amp, gw, gh, g: Float32Array.from({ length: gw * gh }, Math.random) };
  });
  const smooth = (t: number) => t * t * (3 - 2 * t);
  const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
  const ALPHA = [0, 26, 48, 74];
  const img = ctx.createImageData(cw, h);
  for (let py = 0; py < h; py++) {
    for (let px = 0; px < cw; px++) {
      let f = 0;
      for (const o of octaves) {
        const fx = px / o.cell;
        const fy = py / o.cell;
        const ix = Math.floor(fx);
        const iy = Math.floor(fy);
        const tx = smooth(fx - ix);
        const ty = smooth(fy - iy);
        const at = (i: number, j: number) => o.g[(j % o.gh) * o.gw + (i % o.gw)]!;
        const a = at(ix, iy) + (at(ix + 1, iy) - at(ix, iy)) * tx;
        const b = at(ix, iy + 1) + (at(ix + 1, iy + 1) - at(ix, iy + 1)) * tx;
        f += (a + (b - a) * ty) * o.amp;
      }
      const v = Math.max(0, (f - 0.5) / 0.32) * 3 + BAYER[(py & 3) * 4 + (px & 3)]! / 16 - 0.5;
      const i = (py * cw + px) * 4;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = 255;
      img.data[i + 3] = ALPHA[Math.max(0, Math.min(3, Math.floor(v)))]!;
    }
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

/** A spiral of dots (two or three arms and a bright core), drawn on the braille grid as it turns. */
function makeGalaxy(color: RGB, size: number): Galaxy {
  const arms = 2 + Math.floor(Math.random() * 2);
  const pts = [];
  for (let i = 0; i < 420; i++) {
    const t = Math.pow(Math.random(), 0.8);
    pts.push({ r: 3 + t * size, a: (i % arms) * ((Math.PI * 2) / arms) + t * 4.2 + rnd(-0.3, 0.3) * (1 - t * 0.5), b: rnd(0.45, 1) * (1 - t * 0.45) * 0.75 });
  }
  for (let i = 0; i < 60; i++) pts.push({ r: rnd(0, size * 0.16), a: rnd(0, Math.PI * 2), b: 0.75 });
  return { pts, color: `rgb(${color.join(',')})`, x: 0, y: 0, depth: 0, spin: rnd(0.025, 0.045) * (Math.random() < 0.5 ? -1 : 1), tilt: rnd(0.5, 0.75) };
}

/** The live sky behind the landing (and its snow in winter): one still frame with reduced motion, paused while hidden. */
export function startSky(opts: { reduce: MediaQueryList; winter: boolean }): Sky {
  const root = document.documentElement;
  const sky = document.createElement('canvas');
  sky.className = 'sky-canvas';
  sky.setAttribute('aria-hidden', 'true');
  const ctx = sky.getContext('2d');
  if (!ctx) return { biome: () => undefined };
  document.body.prepend(sky);
  const snowCanvas = opts.winter ? document.createElement('canvas') : null;
  const sctx = snowCanvas?.getContext('2d') ?? null;
  if (snowCanvas) {
    snowCanvas.className = 'wi-snow';
    snowCanvas.setAttribute('aria-hidden', 'true');
    sky.after(snowCanvas);
  }

  let W = 0;
  let H = 0;
  let screenW = 0;
  let stars: Star[] = [];
  let galaxies: Galaxy[] = [];
  let nebula: HTMLCanvasElement | null = null;
  // The nebulae tinted with the current colour; tinted again only when the colour moves.
  const tinted = document.createElement('canvas');
  const tctx = tinted.getContext('2d');
  let lastTint = '';
  const color: RGB = hexToRgb('#3346b8');
  let target: RGB = [...color];
  let shoot: { x: number; y: number; age: number } | null = null;
  let nextShoot = 4;
  let flakes: Flake[] = [];
  let SW = 0;
  let SH = 0;

  const still = () => opts.reduce.matches;

  /** A new sky for a new width (the nebulae and the stars); a taller screen only grows the canvas. */
  function build() {
    const w = Math.ceil(innerWidth / SKY_PX);
    const h = Math.ceil(innerHeight / SKY_PX);
    const fresh = innerWidth !== screenW || !nebula || h > nebula.height;
    screenW = innerWidth;
    W = w;
    H = h;
    sky.width = W;
    sky.height = H;
    if (fresh) {
      stars = Array.from({ length: starCount(W, H) }, () => {
        const layer = Math.random() < 0.6 ? 0 : Math.random() < 0.75 ? 1 : 2;
        return { x: rnd(0, W), y: rnd(0, H * 3), layer, phase: rnd(0, 6.28), speed: rnd(0.6, 2.2), warm: Math.random() < 0.12 } as Star;
      });
      galaxies = [makeGalaxy([255, 201, 74], 44), makeGalaxy([111, 183, 255], 36), makeGalaxy([179, 157, 255], 52)];
      galaxies.forEach((g, i) => {
        g.x = W * [0.12, 0.88, 0.3][i]!;
        g.y = H * [0.34, 0.7, 1.9][i]!;
        g.depth = [0.05, 0.08, 0.06][i]!;
      });
      nebula = makeNebula(W, Math.ceil(H * 1.15));
      tinted.width = nebula.width;
      tinted.height = nebula.height;
      lastTint = '';
    }
    if (snowCanvas) {
      SW = Math.ceil(innerWidth / SNOW_PX);
      SH = Math.ceil(innerHeight / SNOW_PX);
      snowCanvas.width = SW;
      snowCanvas.height = SH;
      if (fresh) {
        flakes = Array.from({ length: flakeCount(innerWidth, innerHeight) }, () => ({
          x: rnd(0, SW),
          y: rnd(0, SH),
          v: rnd(5, 13),
          sway: rnd(0.4, 1.2),
          phase: rnd(0, 6.28),
          big: Math.random() < 0.25,
          style: `rgba(242,249,255,${rnd(0.45, 0.85).toFixed(2)})`,
        }));
      }
    }
  }

  function draw(t: number, scroll: number) {
    if (!ctx || !nebula || !tctx) return;
    const sy = scroll / SKY_PX;
    for (let i = 0; i < 3; i++) color[i] = still() ? target[i]! : color[i]! + (target[i]! - color[i]!) * 0.06;
    ctx.fillStyle = VOID;
    ctx.fillRect(0, 0, W, H);
    // The nebulae slide slowly sideways, and a little with the scroll.
    const tint = color.map(Math.round).join(',');
    if (tint !== lastTint) {
      lastTint = tint;
      tctx.globalCompositeOperation = 'source-over';
      tctx.clearRect(0, 0, tinted.width, tinted.height);
      tctx.drawImage(nebula, 0, 0);
      tctx.globalCompositeOperation = 'source-in';
      tctx.fillStyle = `rgb(${tint})`;
      tctx.fillRect(0, 0, tinted.width, tinted.height);
    }
    const off = Math.floor(wrap(t * 0.0012 + sy * 0.03, tinted.width));
    ctx.drawImage(tinted, -off, 0);
    if (tinted.width - off < W) ctx.drawImage(tinted, tinted.width - off, 0);
    // Stars at three depths, twinkling in steps.
    const parallax = [0.04, 0.1, 0.22];
    for (const s of stars) {
      const y = wrap(s.y - sy * parallax[s.layer]!, H * 3);
      if (y >= H) continue;
      const tw = Math.sin(t * 0.001 * s.speed + s.phase);
      const x = Math.floor(s.x);
      const yy = Math.floor(y);
      if (s.layer === 0) ctx.fillStyle = s.warm ? STAR_STYLE.warm[tw > 0.6 ? 3 : 1]! : STAR_STYLE.far[tw > 0.6 ? 1 : 0]!;
      else ctx.fillStyle = s.warm ? STAR_STYLE.warm[tw > 0.3 ? 4 : tw > -0.4 ? 2 : 0]! : STAR_STYLE.near[tw > 0.3 ? 2 : tw > -0.4 ? 1 : 0]!;
      ctx.fillRect(x, yy, 1, 1);
      if (s.layer === 2 && tw > 0.85) {
        ctx.fillRect(x - 1, yy, 3, 1);
        ctx.fillRect(x, yy - 1, 1, 3);
      }
    }
    // Far galaxies turning; they come round again further down the page.
    const period = H * 2.4;
    for (const g of galaxies) {
      const gy = wrap(g.y - sy * g.depth + 60, period) - 60;
      if (gy > H + 60) continue;
      const rot = t * 0.001 * g.spin;
      ctx.fillStyle = g.color;
      for (const p of g.pts) {
        const a = p.a + rot;
        const [x, y] = braille(g.x + Math.cos(a) * p.r, gy + Math.sin(a) * p.r * g.tilt);
        ctx.globalAlpha = p.b * 0.55;
        ctx.fillRect(x, y, 1, 1);
      }
      ctx.globalAlpha = 1;
    }
    // Now and then a shooting star.
    if (still()) return;
    if (!shoot && t / 1000 > nextShoot) {
      shoot = { x: rnd(W * 0.2, W), y: rnd(0, H * 0.4), age: 0 };
      nextShoot = t / 1000 + rnd(7, 14);
    }
    if (shoot) {
      shoot.age += 1;
      for (let k = 0; k < 14; k++) {
        ctx.fillStyle = `rgba(230,240,255,${((1 - k / 14) * (1 - shoot.age / 40)).toFixed(2)})`;
        ctx.fillRect(Math.round(shoot.x - shoot.age * 3 + k), Math.round(shoot.y + shoot.age * 1.5 - k / 2), 1, 1);
      }
      if (shoot.age > 40) shoot = null;
    }
  }

  function snow(dt: number, t: number) {
    if (!sctx) return;
    sctx.clearRect(0, 0, SW, SH);
    if (still()) return;
    for (const f of flakes) {
      f.y += f.v * dt;
      f.x += Math.sin(t * 0.0006 * f.sway + f.phase) * 0.12;
      if (f.y > SH + 2) {
        f.y = -2;
        f.x = rnd(0, SW);
      }
      sctx.fillStyle = f.style;
      const size = f.big ? 2 : 1;
      sctx.fillRect(Math.round(f.x), Math.round(f.y), size, size);
    }
  }

  // The loop: ~30 frames a second, nothing while the tab is hidden; with reduced motion, a still frame when needed.
  let raf = 0;
  let last = 0;
  let acc = 0;
  const t0 = performance.now();
  function frame(now: number) {
    raf = requestAnimationFrame(frame);
    if (document.hidden) {
      last = now;
      return;
    }
    acc += Math.min(0.1, (now - (last || now)) / 1000);
    last = now;
    if (acc < 1 / FPS) return;
    const t = now - t0;
    draw(t, scrollY);
    snow(acc, t);
    acc = 0;
  }
  function run() {
    cancelAnimationFrame(raf);
    if (still()) {
      draw(0, 0);
      snow(0, 0);
      return;
    }
    last = 0;
    raf = requestAnimationFrame(frame);
  }

  let resizeTimer = 0;
  addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = window.setTimeout(() => {
      build();
      if (still()) draw(0, 0);
    }, 150);
  });
  opts.reduce.addEventListener('change', run);

  // The nebulae take a moment to make: do it when the browser is free, then fade the canvas in over the CSS sky.
  const begin = () => {
    build();
    draw(0, still() ? 0 : scrollY);
    root.classList.add('sky-on');
    run();
  };
  if ('requestIdleCallback' in window) requestIdleCallback(begin, { timeout: 400 });
  else setTimeout(begin, 60);

  return {
    biome(hex: string) {
      const next = hexToRgb(hex);
      if (next.every((v, i) => v === target[i])) return;
      target = next;
      if (still() && nebula) draw(0, 0);
    },
  };
}
