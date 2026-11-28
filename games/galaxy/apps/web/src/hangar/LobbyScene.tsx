import type { BiomeId } from '@galaxy/sim';
import { useEffect, useRef } from 'react';
import { SPRITES, spriteDataUrl } from '../arena/sprites';
import { PROBE_ART, PROBE_NOZZLE, SKIN_ART } from '../arena/sprites/probe-art';
import type { BiomeLook } from '../arena/stage/biomes';
import { type BiomeImages, loadBiomeArt, SCENE_SPEC } from './lobby-scene/art';
import { createDirector, type FleetPlan, rng, seedOf } from './lobby-scene/director';

// The lobby's living backdrop (2026-11-28, the owner: «un fondo de lobby muchísimo más currado y animado para cada
// sector»). Each sector has its own key art painted in Aseprite (hangar/lobby-scene/art.ts): its deep sky, its
// landmark (the Nebulosa's Colmena…), its layers in parallax, its flashes and its foreground rocks; a seeded director
// (lobby-scene/director.ts) plays fleets of different probes in formation at three depths, far convoys, ships out of
// warp, comets and a skirmish against the sector's own fauna. Pixel art: the canvas has ~360 rows and is scaled by a
// whole number to the screen, sprites are drawn at whole scales with all their frames. 30 frames a second, paused
// while the tab is hidden. Reduced motion: one composed still frame, drawn again when the art arrives or the size
// changes.

const ROWS = 360;
const FPS = 30;
const PANORAMA = 960;

/** What the scene shows: the sector's biome, its fauna, the player's probes (as drawn) and the seed (the sector). */
export interface SceneCast {
  biome: BiomeId;
  look: BiomeLook;
  fauna: string[];
  probes: string[];
  seed: string;
}

interface Frames {
  imgs: HTMLImageElement[];
  fps: number;
  w: number;
  h: number;
}
const FRAME_CACHE = new Map<string, Frames>();
function framesOf(id: string): Frames | null {
  const hit = FRAME_CACHE.get(id);
  if (hit) return hit;
  const def = SPRITES[id] ?? SKIN_ART[id];
  if (!def) return null;
  const imgs = def.frames.map((_, f) => {
    const img = new Image();
    img.src = spriteDataUrl(id, 1, f);
    return img;
  });
  const out = { imgs, fps: def.fps || 1, w: def.w, h: def.h };
  FRAME_CACHE.set(id, out);
  return out;
}
const ready = (img: HTMLImageElement | undefined): img is HTMLImageElement => !!img && img.complete && img.naturalWidth > 0;

interface Ship { f: Frames; sprite: string; ox: number; oy: number; scale: number; drift: number; phase: number }
interface Fleet { plan: FleetPlan; x: number; y: number; ships: Ship[] }
interface Mote { x: number; y: number; c: string; tw: number; z: number }
interface Particle { x: number; y: number; vx: number; vy: number; life: number; max: number; c: string }
interface Foe { f: Frames; a: number; r: number; speed: number; hp: number }

export function LobbyScene({ cast, reduced = false }: { cast: SceneCast; reduced?: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current!;
    const ctx = canvas.getContext('2d');
    // No canvas here (a test's DOM, a blocked context): the lobby works without its backdrop.
    if (!ctx) return;
    const spec = SCENE_SPEC[cast.biome] ?? SCENE_SPEC.nebula;
    const look = cast.look;
    let art: BiomeImages = {};
    let alive = true;
    // Each visit plays its own backdrop: the sector's seed mixed with the moment the scene starts.
    const seed = seedOf(`${cast.seed}:${Math.floor(performance.timeOrigin + performance.now())}`);
    const r = rng(seed ^ 0x9e3779b9);
    const between = (a: number, b: number) => a + r() * (b - a);

    // ——— The size: ~360 rows, a whole scale; the canvas keeps its exact multiple so pixels stay square.
    let w = 640;
    let h = ROWS;
    const fit = () => {
      const parent = canvas.parentElement;
      const cw = parent?.clientWidth || canvas.clientWidth || 1280;
      const ch = parent?.clientHeight || canvas.clientHeight || 720;
      const k = Math.max(1, Math.round(ch / ROWS));
      w = Math.ceil(cw / k);
      h = Math.ceil(ch / k);
      canvas.width = w;
      canvas.height = h;
      canvas.style.width = `${w * k}px`;
      canvas.style.height = `${h * k}px`;
      ctx.imageSmoothingEnabled = false;
      if (reduced) still();
    };

    // ——— The cast.
    const pool = Object.keys(PROBE_ART);
    const director = createDirector({
      seed,
      probes: cast.probes.length ? cast.probes : ['probe-lumen'],
      pool,
      width: (id) => (SPRITES[id] ?? SKIN_ART[id])?.w ?? 24,
      flash: !!spec.flash,
    });
    const fauna = cast.fauna.map(framesOf).filter((x): x is Frames => !!x);
    const defenders = [...new Set([...cast.probes, ...pool])].slice(0, 3).map(framesOf).filter((x): x is Frames => !!x);

    // Stars of the code-painted sky (biomes without their art yet) and the motes in front.
    const stars = Array.from({ length: 220 }, () => ({ x: r(), y: r(), z: 1 + Math.floor(r() * 3), tw: r() * 6 }));
    const motes: Mote[] = Array.from({ length: spec.motes.count }, () => ({ x: r(), y: r(), c: spec.motes.colors[Math.floor(r() * spec.motes.colors.length)]!, tw: r() * 6, z: r() < 0.25 ? 2 : 1 }));
    const fleets: Fleet[] = [];
    const particles: Particle[] = [];
    const convoys: { dir: number; x: number; y: number; speed: number; count: number }[] = [];
    let comet: { x: number; y: number; vx: number; vy: number; t: number } | null = null;
    let warp: { f: Frames; x: number; y: number; t: number } | null = null;
    const flashes: { x: number; y: number; t: number }[] = [];
    let foes: Foe[] = [];
    const lasers: { x0: number; y0: number; x1: number; y1: number; t: number }[] = [];
    const drifters = Array.from({ length: spec.drifters?.count ?? 0 }, () => ({ x: r(), y: r(), phase: r() * 8, sway: r() * 6 }));
    const rocks = [0, 1, 2].map((i) => ({ v: i, x: [0.04, 0.9, 0.97][i]!, y: [0.86, 0.9, 0.7][i]!, vx: between(-0.6, -0.25), bob: r() * 6 }));
    let nextPlan = 1.2;
    let nextSwarm = 0;
    let nextLaser = 0.6;
    let nextTrail = 0;
    let t = 0;

    // Bands where each depth flies (fractions of the height): under the top bar and over the launch pad, so a fleet
    // never crosses behind the player's probe.
    const band = (depth: FleetPlan['depth'], y: number) => (depth === 'far' ? 0.1 + y * 0.22 : depth === 'mid' ? 0.15 + y * 0.18 : 0.16 + y * 0.12) * h;
    const tailOf = (fl: Fleet) => Math.max(0, ...fl.ships.map((s) => -s.ox)) + 60;

    function spawnFleet(plan: FleetPlan) {
      const ships = plan.ships.map((s) => ({ ...s, f: framesOf(s.sprite)! })).filter((s) => s.f);
      fleets.push({ plan, x: plan.dir > 0 ? -40 : w + 40, y: band(plan.depth, plan.y), ships });
    }

    const skirmish = () => ({ x: Math.round(0.655 * w), y: Math.round(0.56 * h) });
    const defenderAt = (i: number, s: { x: number; y: number }) => ({ x: s.x + Math.cos(t * 0.5 + (i * Math.PI * 2) / 3) * 40, y: s.y + Math.sin(t * 0.5 + (i * Math.PI * 2) / 3) * 16 });
    const shipAt = (fl: Fleet, s: Ship) => ({
      x: Math.round(fl.x + fl.plan.dir * s.ox + Math.sin(t * 0.7 + s.phase) * (s.drift - 1) * 30),
      y: Math.round(fl.y + s.oy + Math.sin(t * 1.6 + s.phase) * 1.2),
    });

    function burst(x: number, y: number, colors: string[], n: number, speed: number) {
      for (let i = 0; i < n; i++) {
        const a = r() * Math.PI * 2;
        const s = between(speed * 0.3, speed);
        particles.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: 0, max: between(0.35, 0.8), c: colors[Math.floor(r() * colors.length)]! });
      }
    }

    function play(dt: number) {
      nextPlan -= dt;
      if (nextPlan <= 0) {
        const { wait, plan } = director.next();
        nextPlan = wait;
        if (plan.kind === 'fleet') spawnFleet(plan);
        else if (plan.kind === 'convoy') convoys.push({ dir: plan.dir, x: plan.dir > 0 ? -30 : w + 30, y: (0.06 + plan.y * 0.3) * h, speed: plan.speed, count: plan.count });
        else if (plan.kind === 'comet' && !comet) comet = { x: plan.x * w, y: plan.y * h * 0.5, vx: plan.dir * -between(110, 170), vy: between(36, 70), t: 0 };
        else if (plan.kind === 'warp' && !warp) {
          const f = framesOf(plan.sprite);
          // Out of warp in a free part of the stage: left of the launch pad or right of it.
          const left = plan.x < 0.5;
          if (f) warp = { f, x: (left ? 0.14 + plan.x * 0.3 : 0.52 + (plan.x - 0.5) * 0.3) * w, y: (0.16 + plan.y * 0.3) * h, t: 0 };
        } else if (plan.kind === 'flash' && art.flash) flashes.push({ x: (0.08 + plan.x * 0.84) * w, y: (0.06 + plan.y * 0.38) * h, t: 0 });
      }
      for (const fl of fleets) fl.x += fl.plan.dir * fl.plan.speed * dt;
      for (let i = fleets.length - 1; i >= 0; i--) {
        const fl = fleets[i]!;
        const tail = tailOf(fl);
        if ((fl.plan.dir > 0 && fl.x - tail > w + 40) || (fl.plan.dir < 0 && fl.x + tail < -40)) fleets.splice(i, 1);
      }
      for (const c of convoys) c.x += c.dir * c.speed * dt;
      for (let i = convoys.length - 1; i >= 0; i--) if (convoys[i]!.x < -80 || convoys[i]!.x > w + 80) convoys.splice(i, 1);
      if (comet) {
        comet.t += dt;
        comet.x += comet.vx * dt;
        comet.y += comet.vy * dt;
        if (comet.t > 1.6) comet = null;
      }
      if (warp) {
        warp.t += dt;
        if (warp.t > 0.3 && warp.t < 0.32 + dt) burst(warp.x, warp.y, ['#bfe3ff', '#ffffff', '#6fe3ff'], 10, 22);
        if (warp.t > 6) warp = null;
      }
      for (let i = flashes.length - 1; i >= 0; i--) if ((flashes[i]!.t += dt) > (spec.flash?.frames ?? 6) / (spec.flash?.fps ?? 14)) flashes.splice(i, 1);
      // The skirmish: the sector's fauna swarm round a point right of the launch pad; three probes hold them off.
      nextSwarm -= dt;
      if (foes.length < 7 && nextSwarm <= 0 && fauna.length) {
        for (let i = 0; i < 4; i++) foes.push({ f: fauna[Math.floor(r() * fauna.length)]!, a: r() * Math.PI * 2, r: between(8, 22), speed: between(0.5, 1.2) * (r() < 0.5 ? 1 : -1), hp: 1 + Math.floor(r() * 4) });
        nextSwarm = between(3, 5);
      }
      for (const f of foes) f.a += f.speed * dt;
      nextLaser -= dt;
      if (nextLaser <= 0 && foes.length && defenders.length) {
        const s = skirmish();
        const d = defenderAt(Math.floor(r() * defenders.length), s);
        const target = foes[Math.floor(r() * foes.length)]!;
        const tx = s.x + Math.cos(target.a) * target.r;
        const ty = s.y + Math.sin(target.a) * target.r * 0.6;
        lasers.push({ x0: d.x, y0: d.y, x1: tx, y1: ty, t: 0 });
        target.hp--;
        if (target.hp <= 0) {
          burst(tx, ty, ['#ff4d6d', '#ffc94a', '#ffffff'], 12, 24);
          foes = foes.filter((f) => f !== target);
        }
        nextLaser = between(0.18, 0.55);
      }
      for (let i = lasers.length - 1; i >= 0; i--) if ((lasers[i]!.t += dt) > 0.14) lasers.splice(i, 1);
      // Engine trails at a steady rate, whatever the screen's refresh.
      nextTrail -= dt;
      if (nextTrail <= 0) {
        nextTrail = 0.07;
        for (const fl of fleets) {
          if (fl.plan.depth === 'far') continue;
          for (const s of fl.ships) {
            const p = shipAt(fl, s);
            const back = -fl.plan.dir * ((PROBE_NOZZLE[s.sprite] ?? 8) + 2) * s.scale;
            particles.push({ x: p.x + back, y: p.y, vx: -fl.plan.dir * between(6, 14), vy: between(-2, 2), life: 0, max: between(0.4, 0.8), c: r() < 0.5 ? '#ffc94a' : '#ff9a3c' });
          }
        }
      }
      for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i]!;
        p.life += dt;
        if (p.life > p.max) {
          particles.splice(i, 1);
          continue;
        }
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vx *= 0.97;
        p.vy *= 0.97;
      }
      for (const m of motes) {
        m.x += (spec.motes.wind[0] * m.z * dt) / w;
        m.y += (spec.motes.wind[1] * m.z * dt) / h;
        if (m.x < 0) m.x += 1;
        if (m.x > 1) m.x -= 1;
        if (m.y < 0) m.y += 1;
        if (m.y > 1) m.y -= 1;
      }
      if (spec.drifters) {
        for (const d of drifters) {
          d.x += (spec.drifters.speed[0] * dt) / w;
          d.y += (spec.drifters.speed[1] * dt) / h;
          if (d.x < -0.05) d.x += 1.1;
          if (d.x > 1.05) d.x -= 1.1;
          if (d.y < -0.05) d.y += 1.1;
          if (d.y > 1.05) d.y -= 1.1;
        }
      }
      for (const rk of rocks) {
        rk.x += (rk.vx * dt) / w;
        if (rk.x < -0.08) rk.x = 1.06;
      }
    }

    // ——— Drawing.
    const frameOf = (f: Frames) => f.imgs[Math.floor(t * f.fps) % f.imgs.length];
    function sprite(f: Frames, x: number, y: number, scale: number, flip: boolean, alpha = 1) {
      const img = frameOf(f);
      if (!ready(img)) return;
      const sw = f.w * scale;
      const sh = f.h * scale;
      ctx!.globalAlpha = alpha;
      if (flip) {
        ctx!.save();
        ctx!.translate(Math.round(x + sw / 2), Math.round(y - sh / 2));
        ctx!.scale(-1, 1);
        ctx!.drawImage(img, 0, 0, sw, sh);
        ctx!.restore();
      } else ctx!.drawImage(img, Math.round(x - sw / 2), Math.round(y - sh / 2), sw, sh);
      ctx!.globalAlpha = 1;
    }
    function strip(img: HTMLImageElement, frames: number, i: number, x: number, y: number, alpha = 1) {
      const fw = img.naturalWidth / frames;
      ctx!.globalAlpha = alpha;
      ctx!.drawImage(img, (i % frames) * fw, 0, fw, img.naturalHeight, Math.round(x), Math.round(y), fw, img.naturalHeight);
      ctx!.globalAlpha = 1;
    }

    function drawSky(pan: number) {
      ctx!.fillStyle = '#03040c';
      ctx!.fillRect(0, 0, w, h);
      const base = (PANORAMA - w) / 2;
      const top = h - ROWS;
      if (ready(art.sky)) {
        const x = -Math.round(base + pan * 0.35);
        ctx!.drawImage(art.sky, x, top);
        // Wider than the art (an ultra-wide screen): the sky repeats on each side.
        if (x > 0) ctx!.drawImage(art.sky, x - PANORAMA, top);
        if (x + PANORAMA < w) ctx!.drawImage(art.sky, x + PANORAMA, top);
      } else {
        // No art yet for this biome: the nebula painted in code, breathing.
        const blobs = [
          { x: 0.3 + Math.sin(t * 0.05) * 0.05, y: 0.4, r: 0.55, c: look.nebula[0] },
          { x: 0.75 + Math.cos(t * 0.04) * 0.05, y: 0.3, r: 0.45, c: look.nebula[1] },
          { x: 0.55, y: 0.85 + Math.sin(t * 0.03) * 0.04, r: 0.5, c: look.nebula[2] },
        ];
        for (const b of blobs) {
          const g = ctx!.createRadialGradient(b.x * w, b.y * h, 0, b.x * w, b.y * h, b.r * Math.max(w, h));
          g.addColorStop(0, b.c);
          g.addColorStop(1, 'rgba(7,10,28,0)');
          ctx!.globalAlpha = 0.9;
          ctx!.fillStyle = g;
          ctx!.fillRect(0, 0, w, h);
        }
        ctx!.globalAlpha = 1;
      }
      // Stars that twinkle over the painted ones (and are all the stars of a code-painted sky).
      for (const st of stars) {
        const tw = 0.5 + 0.5 * Math.sin(t * 2 + st.tw);
        const a = art.sky ? (st.z === 3 ? 0.55 * tw : 0) : st.z === 3 ? 0.9 : 0.35 * tw + 0.15;
        if (a <= 0.02) continue;
        ctx!.globalAlpha = a;
        ctx!.fillStyle = st.z === 3 ? look.stars[0] : look.stars[1];
        ctx!.fillRect(Math.floor((((st.x * w - pan * 0.2 * st.z) % w) + w) % w), Math.floor(st.y * h), 1, 1);
      }
      ctx!.globalAlpha = 1;
    }

    function drawFleets(depth: FleetPlan['depth']) {
      const alpha = depth === 'far' ? 0.55 : 1;
      for (const fl of fleets) {
        if (fl.plan.depth !== depth) continue;
        for (const s of fl.ships) {
          const p = shipAt(fl, s);
          // The flame behind its nozzle, flickering.
          if (depth !== 'far') {
            const nz = ((PROBE_NOZZLE[s.sprite] ?? 8) + 1) * s.scale;
            const len = (2 + Math.floor(Math.abs(Math.sin(t * 22 + s.phase)) * 3)) * s.scale;
            const fx = p.x - fl.plan.dir * nz;
            ctx!.fillStyle = '#ffc94a';
            ctx!.fillRect(fl.plan.dir > 0 ? fx - len : fx, p.y - s.scale, len, Math.max(1, 2 * s.scale - 1));
            ctx!.fillStyle = '#fff3c4';
            ctx!.fillRect(fl.plan.dir > 0 ? fx - Math.ceil(len / 2) : fx, p.y - Math.floor(s.scale / 2), Math.ceil(len / 2), s.scale);
          }
          sprite(s.f, p.x, p.y, s.scale, fl.plan.dir < 0, alpha);
        }
      }
    }

    function draw() {
      const pan = reduced ? 0 : Math.sin(t * 0.025) * 14;
      drawSky(pan);
      // Far convoys: engine lights in a V, tiny and slow.
      for (const c of convoys) {
        for (let i = 0; i < c.count; i++) {
          const rank = Math.ceil(i / 2);
          const x = Math.round(c.x - c.dir * rank * 4);
          const y = Math.round(c.y + (i % 2 ? -1 : 1) * rank * 2);
          ctx!.fillStyle = i === 0 ? '#f3f5ff' : '#bfe3ff';
          ctx!.globalAlpha = 0.85;
          ctx!.fillRect(x, y, 1, 1);
          ctx!.globalAlpha = 0.3;
          ctx!.fillRect(x - c.dir * 2, y, 2, 1);
        }
        ctx!.globalAlpha = 1;
      }
      // The biome's breathing light (an aurora, shafts of light…), slowly drifting.
      if (ready(art.breathe)) {
        const b = reduced ? 0.8 : 0.62 + 0.38 * Math.sin(t * 0.9) * Math.sin(t * 0.37 + 1);
        ctx!.globalAlpha = Math.max(0.2, b);
        ctx!.drawImage(art.breathe, -Math.round((PANORAMA - w) / 2 + pan * 0.45 + Math.sin(t * 0.11) * 6), h - ROWS);
        ctx!.globalAlpha = 1;
      }
      // The landmark, alive.
      const L = spec.landmark;
      if (L && ready(art.landmark)) {
        const fw = art.landmark.naturalWidth / L.frames;
        strip(art.landmark, L.frames, reduced ? 0 : Math.floor(t * L.fps), L.at[0] * w - fw / 2 - pan * 0.6, L.at[1] * h);
      }
      // The biome's flashes (lightning deep in the clouds, a glint on the ice…).
      if (spec.flash && ready(art.flash)) {
        const fw = art.flash.naturalWidth / spec.flash.frames;
        const fh = art.flash.naturalHeight;
        ctx!.globalCompositeOperation = 'lighter';
        for (const fl of flashes) strip(art.flash, spec.flash.frames, Math.floor(fl.t * spec.flash.fps), fl.x - fw / 2 - pan * 0.4, fl.y - fh / 2, 0.9);
        ctx!.globalCompositeOperation = 'source-over';
      }
      drawFleets('far');
      // Creatures adrift (the Arrecife's medusas…), each on its own beat and swaying.
      const D = spec.drifters;
      if (D && ready(art.drifter)) {
        const fw = art.drifter.naturalWidth / D.frames;
        const fh = art.drifter.naturalHeight;
        for (const d of drifters) {
          const x = d.x * w + Math.sin(t * 0.6 + d.sway) * 4 - pan * 0.7;
          const y = (D.band[0] + d.y * (D.band[1] - D.band[0])) * h;
          strip(art.drifter, D.frames, reduced ? 0 : Math.floor(t * D.fps + d.phase), x - fw / 2, y - fh / 2, 0.92);
        }
      }
      // The layers in front of the deep, in parallax.
      if (ready(art.front)) ctx!.drawImage(art.front, -Math.round((PANORAMA - w) / 2 + pan), h - ROWS);
      drawFleets('mid');
      // The skirmish.
      const s = skirmish();
      for (const f of foes) sprite(f.f, s.x + Math.cos(f.a) * f.r, s.y + Math.sin(f.a) * f.r * 0.6, 1, Math.cos(f.a) > 0, 0.95);
      defenders.forEach((d, i) => {
        const p = defenderAt(i, s);
        sprite(d, p.x, p.y, 1, p.x > s.x, 0.95);
      });
      for (const l of lasers) {
        ctx!.strokeStyle = '#6fe3ff';
        ctx!.lineWidth = 1;
        ctx!.globalAlpha = 1 - l.t / 0.14;
        ctx!.beginPath();
        ctx!.moveTo(Math.floor(l.x0) + 0.5, Math.floor(l.y0) + 0.5);
        ctx!.lineTo(Math.floor(l.x1) + 0.5, Math.floor(l.y1) + 0.5);
        ctx!.stroke();
        ctx!.fillStyle = '#ffffff';
        ctx!.fillRect(Math.floor(l.x1), Math.floor(l.y1), 1, 1);
      }
      ctx!.globalAlpha = 1;
      // A ship out of warp: a streak, a flash ring, then it drifts on and fades.
      if (warp) {
        const k2 = warp.t;
        if (k2 < 0.25) {
          ctx!.fillStyle = '#bfe3ff';
          ctx!.globalAlpha = 0.9;
          const len = Math.ceil(70 * (1 - k2 * 4));
          ctx!.fillRect(Math.floor(warp.x - len), Math.floor(warp.y), len, 1);
        } else if (k2 < 0.45) {
          const rr = (k2 - 0.25) * 60;
          ctx!.globalAlpha = 1 - (k2 - 0.25) / 0.2;
          ctx!.fillStyle = '#ffffff';
          for (let a = 0; a < 16; a++) ctx!.fillRect(Math.round(warp.x + Math.cos((a / 16) * Math.PI * 2) * rr), Math.round(warp.y + Math.sin((a / 16) * Math.PI * 2) * rr * 0.7), 1, 1);
        }
        ctx!.globalAlpha = 1;
        if (k2 > 0.25) sprite(warp.f, warp.x + (k2 - 0.25) * 12, warp.y, 1, false, Math.max(0, Math.min(1, (6 - k2) / 1.2)));
      }
      // A comet.
      if (comet) {
        for (let i = 0; i < 18; i++) {
          ctx!.globalAlpha = (1 - i / 18) * Math.max(0, 1 - comet.t / 1.6);
          ctx!.fillStyle = i < 2 ? '#ffffff' : look.stars[0];
          ctx!.fillRect(Math.floor(comet.x - (comet.vx * i) / 150), Math.floor(comet.y - (comet.vy * i) / 150), 1, 1);
        }
        ctx!.globalAlpha = 1;
      }
      // Trails and sparks.
      for (const p of particles) {
        ctx!.globalAlpha = 1 - p.life / p.max;
        ctx!.fillStyle = p.c;
        ctx!.fillRect(Math.floor(p.x), Math.floor(p.y), 1, 1);
      }
      ctx!.globalAlpha = 1;
      // Motes drifting in front.
      for (const m of motes) {
        ctx!.globalAlpha = (m.z === 2 ? 0.8 : 0.45) * (0.55 + 0.45 * Math.sin(t * 1.3 + m.tw));
        ctx!.fillStyle = m.c;
        ctx!.fillRect(Math.floor(m.x * w), Math.floor(m.y * h), m.z, 1);
      }
      ctx!.globalAlpha = 1;
      drawFleets('near');
      // Foreground rocks at the edges, drifting.
      if (spec.rocks && ready(art.rocks)) for (const rk of rocks) strip(art.rocks, spec.rocks.frames, rk.v, rk.x * w - 20, rk.y * h - 16 + Math.sin(t * 0.4 + rk.bob) * 2);
    }

    // Reduced motion: a still frame with a fleet in view and the skirmish set out.
    function still() {
      t = 8;
      if (!fleets.length) {
        for (let i = 0; i < 20; i++) {
          const { plan } = director.next();
          if (plan.kind === 'fleet' && plan.depth === 'mid') {
            spawnFleet(plan);
            fleets[0]!.x = w * 0.42;
            fleets[0]!.y = h * 0.21;
            break;
          }
        }
      }
      if (!foes.length && fauna.length) for (let i = 0; i < 5; i++) foes.push({ f: fauna[i % fauna.length]!, a: (i / 5) * Math.PI * 2, r: 10 + i * 3, speed: 0, hp: 1 });
      draw();
    }

    fit();
    const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(fit) : null;
    if (canvas.parentElement) ro?.observe(canvas.parentElement);
    void loadBiomeArt(cast.biome).then((a) => {
      if (!alive) return;
      art = a;
      if (reduced) still();
    });
    // The sprites decode on their own; a still frame is drawn again once they have.
    if (reduced) {
      const imgs = [...fauna, ...defenders, ...fleets.flatMap((f) => f.ships.map((s) => s.f))].flatMap((f) => f.imgs);
      void Promise.all(imgs.map((i) => i.decode().catch(() => undefined))).then(() => alive && still());
    }

    let raf = 0;
    let last = performance.now();
    let acc = 0;
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      acc += dt;
      if (acc < 1 / FPS) return;
      const step = Math.min(acc, 0.1);
      acc = 0;
      t += step;
      play(step);
      draw();
    };
    const visibility = () => {
      cancelAnimationFrame(raf);
      if (!document.hidden && !reduced) {
        last = performance.now();
        raf = requestAnimationFrame(loop);
      }
    };
    if (!reduced) raf = requestAnimationFrame(loop);
    document.addEventListener('visibilitychange', visibility);
    return () => {
      alive = false;
      cancelAnimationFrame(raf);
      ro?.disconnect();
      document.removeEventListener('visibilitychange', visibility);
    };
  }, [cast, reduced]);

  return <canvas ref={ref} className="lobby-scene" aria-hidden="true" />;
}
