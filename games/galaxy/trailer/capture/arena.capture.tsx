import type { RunStart } from '@galaxy/shared';
import {
  botInput,
  botPick,
  type BossPattern,
  type Content,
  createSim,
  debugSummonCore,
  DEFAULT_CONTENT,
  DEFAULT_COOP_RULES,
  type EnemyDef,
  offerFor,
  onIce,
  type ProbeInput,
  type ProbeState,
  type Sim,
  spawnEnemy,
  step,
} from '@galaxy/sim';
import { createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { test } from 'vitest';
import { commands } from 'vitest/browser';
import { ArenaScreen } from '../../apps/web/src/arena/ArenaScreen';
import { setArenaZoom } from '../../apps/web/src/arena/settings';
import { createStage, type Stage, type StageOptions } from '../../apps/web/src/arena/stage/stage';
import '../../apps/web/src/styles/app.css';
import { hold, installVirtualTime, press, record, type VirtualTime } from './vt';

// Arena scenes for the trailer: the real run screen (PixiJS arena + React HUD), staged through the simulation and
// recorded at 60 fps. SCENE picks one (env VITE_SCENE), FRAMES caps the length for quick tries.

const SCENE = import.meta.env['VITE_SCENE'] ?? 'horde';
const FRAMES = Number(import.meta.env['VITE_FRAMES'] ?? 0);
// Stills (VITE_STILL=1): the enemies' white hit flash is left out of the picture. In motion it is a blink; frozen in a
// screenshot, dozens of white silhouettes. The simulation still sees it (it gates knockback); only the drawing does not.
const STILL = import.meta.env['VITE_STILL'] === '1';

function noFlashInPicture(sim: Sim): void {
  const hide = (real: Int32Array, drawer: RegExp) =>
    new Proxy(real, {
      get(t, k) {
        const v = Reflect.get(t, k, t);
        if (typeof v === 'number' && v > 0 && drawer.test(new Error().stack ?? '')) return 0;
        return typeof v === 'function' ? v.bind(t) : v;
      },
      set: (t, k, v) => Reflect.set(t, k, v, t),
    });
  sim.enemies.flashT = hide(sim.enemies.flashT as Int32Array, /drawEnemies/);
  sim.props.flashT = hide(sim.props.flashT as Int32Array, /drawProps/);
  // The admin's test-run «god» switch: no damage, so no red hurt edge on the screen (it shows nothing else).
  sim.debug = { god: true };
}

const run = (over: Partial<RunStart> = {}): RunStart => ({
  id: '00000000-0000-4000-8000-0000000000aa',
  seed: '20261112',
  sector: 'signal-rift',
  probe: 'spark',
  relics: [],
  bonuses: [],
  variant: null,
  anomaly: null,
  skin: null,
  // Under 5, so the fauna keeps its base life (accountScaling).
  accountLevel: 1,
  content: DEFAULT_CONTENT,
  contentVersion: 0,
  startedAt: '2026-11-12T19:00:00.000Z',
  ...over,
});

function fastForward(sim: Sim, ticks: number): void {
  while (sim.tick < ticks && (sim.status === 'running' || sim.status === 'choosing')) {
    const p = sim.probes[0]!;
    // The bot plays the run up to the shot, and never falls on the way (its levels recompute the stats).
    p.hp = p.stats.maxHp;
    if (sim.status === 'choosing') step(sim, [{ mx: 0, my: 0, aim: -1, pick: botPick(p.offer!) }]);
    else step(sim, [botInput(sim, 0, 99)]);
  }
}

/** Late-run power: six evolved weapons, a probe that will not fall during the shot. */
function empower(sim: Sim): void {
  const p = sim.probes[0]!;
  p.weapons = ['pulse-storm', 'solar-breath', 'asteroid-belt', 'ion-storm', 'missile-swarm', 'event-horizon'].map((id) => ({ id, level: 1, t: 0 }));
  p.level = Math.max(p.level, 38);
  // Stills show the probe's real life on the bar (keepAlive tops it up instead).
  if (STILL) return;
  p.stats.maxHp = 9999;
  p.hp = 9999;
}

/** A ring of fauna round the probe, `count` strong, between `near` and `far` world units away. */
function swarm(sim: Sim, count: number, near: number, far: number): void {
  const p = sim.probes[0]!;
  const fauna = sim.content.enemies.filter((e) => !sim.content.bosses.some((b) => b.id === e.id));
  for (let k = 0; k < count; k++) {
    const a = (k / count) * Math.PI * 2 + k * 0.37;
    const r = near + ((k * 7919) % 1000) / 1000 * (far - near);
    spawnEnemy(sim, fauna[k % fauna.length]!, p.x + Math.cos(a) * r, p.y + Math.sin(a) * r);
  }
}

async function mount(vt: VirtualTime, start: RunStart, setup: (sim: Sim) => void): Promise<Sim> {
  // Stills come some mouse-wheel steps closer (VITE_ZOOM, the zoom a player keeps for their runs), so sprites read.
  setArenaZoom(Number(import.meta.env['VITE_ZOOM'] ?? 0));
  document.body.style.margin = '0';
  const css = document.createElement('style');
  // The trailer shows the run: no PERKINS (radio lines, Comms cards, world pins), no Estática notice, no test badge.
  css.textContent = '.hud-radio, .rn-wrap, .pin-layer, .hud-static, .arena-test-badge { display: none !important; }';
  document.head.appendChild(css);
  const host = document.createElement('div');
  document.body.appendChild(host);
  let sim: Sim | null = null;
  createRoot(host).render(
    createElement(ArenaScreen, {
      run: start,
      onEnd: () => {},
      onSim: (s: Sim) => {
        if (sim) return;
        sim = s;
        setup(s);
        if (STILL) noFlashInPicture(s);
      },
    }),
  );
  // Let the renderer start (it waits on real promises and on virtual frames).
  for (let i = 0; i < 400 && !document.querySelector('.hud-hp'); i++) {
    await vt.advance(1000 / 60);
    await vt.sleep(5);
  }
  for (let i = 0; i < 30; i++) {
    await vt.advance(1000 / 60);
    await vt.settle();
  }
  return sim!;
}

/** Like `swarm`, with only the run's own sector fauna: what that sector really sends. */
function ownSwarm(sim: Sim, count: number, near: number, far: number): void {
  const p = sim.probes[0]!;
  const ids = [...new Set(sim.sector.spawns.map((sp) => sp.enemy))];
  const fauna = ids.map((id) => sim.content.enemies.find((e) => e.id === id)!);
  for (let k = 0; k < count; k++) {
    const a = (k / count) * Math.PI * 2 + k * 0.37;
    const r = near + (((k * 7919) % 1000) / 1000) * (far - near);
    spawnEnemy(sim, fauna[k % fauna.length]!, p.x + Math.cos(a) * r, p.y + Math.sin(a) * r);
  }
}

const EIGHT = [['KeyD'], ['KeyD', 'KeyS'], ['KeyS'], ['KeyS', 'KeyA'], ['KeyA'], ['KeyA', 'KeyW'], ['KeyW'], ['KeyW', 'KeyD']];

/** The boss alive now, or -1. */
function bossIndex(sim: Sim): number {
  const en = sim.enemies;
  for (let i = 0; i < en.top; i++) if (en.alive[i] && en.boss[i]) return i;
  return -1;
}

/** Keys that take the probe towards (x, y), or none when it is already within `near`. */
function towards(sim: Sim, x: number, y: number, near: number): string[] {
  const p = sim.probes[0]!;
  const dx = x - p.x;
  const dy = y - p.y;
  if (Math.hypot(dx, dy) < near) return [];
  const keys: string[] = [];
  if (Math.abs(dx) > near * 0.4) keys.push(dx > 0 ? 'KeyD' : 'KeyA');
  if (Math.abs(dy) > near * 0.4) keys.push(dy > 0 ? 'KeyS' : 'KeyW');
  return keys;
}

const keepAlive = (sim: Sim) => {
  for (const p of sim.probes) {
    // In stills the bar reads like a run going well (a little life lost), never 9999.
    p.hp = STILL ? Math.round(p.stats.maxHp * 0.84) : p.stats.maxHp;
    p.xpNext = 1e12;
  }
};

// ----- Season 3 «El Gran Frío» (src/s3/plan.ts FOOTAGE): the stage alone on a canvas the size of the window -----
// 1920×1080, or 1080×1920 with CAPTURE_PORTRAIT=1 (frames into `<id>-v`). Both shapes draw 3 screen pixels per art
// pixel: the tall one sees with a starfield relic's 0.9 of vision, which keeps the camera's zoom whole (1920 / (340 ×
// 1.9) rounds to 3) and shows 360×640 world units. Both play the very same run (the simulation never sees the
// screen), so the moments a scene finds are the same frames in both shapes. Scenes: s3-frost, s3-skins (the eight
// s3-skin-<probe>), s3-coop-a, s3-coop-b, s3-boss, or s3-all for every clip in one run (one turn of the render lock);
// VITE_ONLY=s3-frost,s3-skin-lumen keeps some of them. VITE_DRY=1 plays them without drawing or recording, only for
// their moments (capture/frames/_marks/<id>-dry.json).

const TALL = window.innerHeight > window.innerWidth;
const SHAPE = TALL ? '-v' : '';
const DRY = import.meta.env['VITE_DRY'] === '1';
const ONLY = (import.meta.env['VITE_ONLY'] ?? '') as string;
/** Half the view both shapes share at 3× (world units): 640×360 and 360×640 overlap in 360×360. */
const SHARED = 180;
/** Fauna spawned while recording comes from this far or more: past the tall frame's top and bottom (320 at 3×). */
const OFF = 370;
const S3_PROBES = ['lumen', 'bastion', 'spark', 'sentinel', 'anchor', 'prism', 'comet', 'echo'] as const;

/** Whether this run records the clip `id`. */
function runs(id: string): boolean {
  const scene = SCENE === id || SCENE === 's3-all' || (SCENE === 's3-skins' && id.startsWith('s3-skin-'));
  return scene && (!ONLY || ONLY.split(',').includes(id));
}

function drop(view: { stage: Stage; canvas: HTMLCanvasElement } | undefined): void {
  if (!view) return;
  view.stage.destroy();
  view.canvas.remove();
}

type Moment = number | number[] | [number, number][];

/** A scene's frames and moments, printed and saved under capture/frames/_marks/ for src/s3/marks-arena.json. */
async function saveMarks(id: string, frames: number, moments: Record<string, Moment>, notes: string): Promise<void> {
  const json = JSON.stringify({ frames, moments, notes });
  let bin = '';
  for (const b of new TextEncoder().encode(json)) bin += String.fromCharCode(b);
  await commands.save(`frames/_marks/${id}${SHAPE}${DRY ? '-dry' : ''}.json`, btoa(bin));
}

/**
 * The run's content: DEFAULT_CONTENT with the sim's «largest view» as tall as wide, so the director's spawns, the
 * stragglers it brings back and the rocks it lays all happen beyond the tall frame too; and the Escarcha tuned.
 */
function s3Content(frost?: Partial<NonNullable<Content['anomalies'][number]['frost']>>): Content {
  const c = structuredClone(DEFAULT_CONTENT) as Content;
  c.arena = { ...c.arena, viewW: 860, viewH: 860 };
  const a = c.anomalies.find((x) => x.id === 'frost-trail')!;
  if (frost) a.frost = { ...a.frost!, ...frost };
  return c;
}

async function s3Stage(content: Content, opts: Partial<StageOptions>): Promise<{ stage: Stage; canvas: HTMLCanvasElement }> {
  document.body.style.margin = '0';
  document.body.style.background = '#070a1c';
  const canvas = document.createElement('canvas');
  canvas.width = window.innerWidth;
  canvas.height = window.innerHeight;
  canvas.style.display = 'block';
  document.body.appendChild(canvas);
  const stage = await createStage(canvas, content, { reduced: false, vision: TALL ? 0.9 : 0, probe: 0, seed: '20261231', biome: 'ice', ...opts });
  stage.resize(window.innerWidth, window.innerHeight);
  return { stage, canvas };
}

/** One frame of the stage after a step: the red hurt flash is for playing, not for the trailer. */
function show(sim: Sim, stage: Stage | undefined): void {
  if (!stage) return;
  stage.feed(sim.events.filter((e) => e.t !== 'hurt'), sim.tick);
  stage.render(sim, 1);
}

/** `count` frames after `skip` unrecorded ones (the stage warms up), or a dry run of the same steps. */
async function roll(vt: VirtualTime, name: string, count: number, skip: number, each: (f: number) => void): Promise<void> {
  if (DRY) {
    for (let f = 0; f < skip + count; f++) each(f);
    return;
  }
  await record(vt, name, skip + count, each, skip);
}

/** The run's own fauna (the sector's species). */
function sectorFauna(sim: Sim): EnemyDef[] {
  return [...new Set(sim.sector.spawns.map((sp) => sp.enemy))].map((id) => sim.content.enemies.find((e) => e.id === id)!);
}

/**
 * `count` of the sector's fauna round (x, y), between `near` and `far` world units, over the arc `from`–`to` (radians;
 * the whole ring by default), `tough` times their life; `kinds` picks the species (repeat one for more of it).
 */
function iceRing(sim: Sim, x: number, y: number, count: number, near: number, far: number, opts: { from?: number; to?: number; tough?: number; seed?: number; kinds?: string[] } = {}): void {
  const fauna = opts.kinds ? opts.kinds.map((id) => sim.content.enemies.find((e) => e.id === id)!) : sectorFauna(sim);
  const from = opts.from ?? 0;
  const span = (opts.to ?? from + Math.PI * 2) - from;
  const seed = opts.seed ?? sim.tick;
  for (let k = 0; k < count; k++) {
    const a = from + ((k + 0.5) / count) * span + ((Math.imul(k + seed, 2654435761) >>> 0) % 1000) / 1000 * 0.3;
    const r = near + ((((k + seed) * 7919) % 1000) / 1000) * (far - near);
    const i = spawnEnemy(sim, fauna[(k + seed) % fauna.length]!, x + Math.cos(a) * r, y + Math.sin(a) * r);
    if (i >= 0 && opts.tough) {
      sim.enemies.maxHp[i] = sim.enemies.maxHp[i]! * opts.tough;
      sim.enemies.hp[i] = sim.enemies.maxHp[i]!;
    }
  }
}

function fauna(sim: Sim): number {
  const en = sim.enemies;
  let n = 0;
  for (let i = 0; i < en.top; i++) if (en.alive[i] && !en.boss[i]) n++;
  return n;
}

/** Full walk along an angle (radians). */
function walk(a: number, k = 1): ProbeInput {
  return { mx: Math.round(Math.cos(a) * 127 * k), my: Math.round(Math.sin(a) * 127 * k), aim: -1, pick: -1 };
}

/** Towards (x, y), slowing within `ease` units. */
function steer(p: ProbeState, x: number, y: number, ease = 40): ProbeInput {
  const dx = x - p.x;
  const dy = y - p.y;
  const d = Math.hypot(dx, dy);
  if (d < 4) return { mx: 0, my: 0, aim: -1, pick: -1 };
  return walk(Math.atan2(dy, dx), Math.min(1, d / ease));
}

/** The longest stretches of frames where `ok` held, longest first (inclusive [from, to]). */
function stretches(ok: boolean[], min: number): [number, number][] {
  const out: [number, number][] = [];
  let start = -1;
  for (let f = 0; f <= ok.length; f++) {
    if (f < ok.length && ok[f]) {
      if (start < 0) start = f;
    } else if (start >= 0) {
      if (f - start >= min) out.push([start, f - 1]);
      start = -1;
    }
  }
  return out.sort((a, b) => b[1] - b[0] - (a[1] - a[0]));
}

test(`escena ${SCENE}`, async () => {
  const vt = installVirtualTime();
  const held = new Set<string>();
  if (SCENE === 'horde') {
    const sim = await mount(vt, run(), (s) => {
      // A deep run: the bot plays ten minutes with late-run power, then the horde closes in.
      empower(s);
      fastForward(s, 10 * 3600 + 25 * 60);
      empower(s);
      s.probes[0]!.xpNext = 1e12;
      swarm(s, 260, 160, 460);
    });
    await record(vt, 'horde', FRAMES || 720, (f) => {
      if (f % 70 === 0) hold(EIGHT[(f / 70) % 8]!, held);
      if (f % 30 === 0) swarm(sim, 24, 260, 420);
      keepAlive(sim);
    });
  }
  if (SCENE === 'horde-still') {
    // The promo still: ten minutes into the Outer Nebula, a late-run build, and the sector's own fauna closing in
    // from every side on a probe that drifts slowly (the crowd surrounds it instead of trailing behind).
    const sectorSwarm = (sim: Sim, count: number, near: number, far: number) => {
      const p = sim.probes[0]!;
      const ids = [...new Set(sim.content.sectors.find((x) => x.id === 'outer-nebula')!.spawns.map((sp) => sp.enemy))];
      const fauna = ids.map((id) => sim.content.enemies.find((e) => e.id === id)!);
      for (let k = 0; k < count; k++) {
        const a = (k / count) * Math.PI * 2 + k * 0.37;
        const r = near + (((k * 7919) % 1000) / 1000) * (far - near);
        spawnEnemy(sim, fauna[k % fauna.length]!, p.x + Math.cos(a) * r, p.y + Math.sin(a) * r);
      }
    };
    const build = (sim: Sim) => {
      const p = sim.probes[0]!;
      p.weapons = ['pulse-storm', 'asteroid-belt', 'ion-storm', 'missile-swarm', 'solar-breath', 'crystal-crown'].map((id) => ({ id, level: 1, t: 0 }));
      p.level = Math.max(p.level, 38);
    };
    const sim = await mount(vt, run({ sector: 'outer-nebula', probe: 'spark', seed: '20261120' }), (s) => {
      build(s);
      fastForward(s, 10 * 3600 + 25 * 60);
      build(s);
      s.probes[0]!.xpNext = 1e12;
      sectorSwarm(s, 260, 230, 560);
    });
    await record(vt, 'horde-still', FRAMES || 240, (f) => {
      if (f % 90 === 0) hold(EIGHT[(f / 90) % 8]!, held);
      if (f % 45 === 0) sectorSwarm(sim, 40, 420, 560);
      keepAlive(sim);
    });
  }
  if (SCENE === 'cards') {
    // Mid-run with a maxed Pulse and its passive: the evolution comes up first and is taken.
    const sim = await mount(vt, run({ sector: 'broken-forge', probe: 'lumen' }), (s) => {
      fastForward(s, 4 * 3600);
      const p = s.probes[0]!;
      p.weapons = [{ id: 'pulse', level: 5, t: 0 }, { id: 'orbit', level: 5, t: 0 }, { id: 'lance', level: 4, t: 0 }];
      p.passives = [{ id: 'capacitor', level: 2 }, { id: 'armor', level: 2 }];
      p.stats.maxHp = 9999;
      p.hp = 9999;
      swarm(s, 90, 140, 360);
    });
    await record(vt, 'cards', FRAMES || 300, (f) => {
      if (f === 40) {
        const p = sim.probes[0]!;
        p.xpNext = 1e12;
        p.pendingLevels = 1;
        p.offer = offerFor(sim, p);
        sim.status = 'choosing';
      }
      if (f === 120) press('Digit1', '1');
      if (f === 150) press('Enter');
      if (f > 160 && f % 40 === 0) hold(EIGHT[(f / 40) % 8]!, held);
      keepAlive(sim);
    });
  }
  if (SCENE === 'boss') {
    // Up to the Núcleo's arrival with late-run power, the fight, and its fall.
    const sim = await mount(vt, run({ sector: 'hollow-reef', probe: 'bastion' }), (s) => {
      empower(s);
      while (s.phase !== 'boss' && s.tick < 20 * 3600) fastForward(s, s.tick + 60);
      empower(s);
      keepAlive(s);
    });
    // The Núcleo holds for the shot (much more life), with fauna round it; it falls on cue.
    let toughened = false;
    await record(vt, 'boss', FRAMES || 660, (f) => {
      const b = bossIndex(sim);
      if (b >= 0 && !toughened) {
        toughened = true;
        sim.enemies.maxHp[b] = sim.enemies.maxHp[b]! * 40;
        sim.enemies.hp[b] = sim.enemies.maxHp[b]!;
        if (STILL) ownSwarm(sim, 90, 240, 480);
        else swarm(sim, 160, 200, 440);
      }
      if (b >= 0 && f < 470 && sim.enemies.hp[b]! < sim.enemies.maxHp[b]! * 0.3) sim.enemies.hp[b] = sim.enemies.maxHp[b]! * 0.3;
      if (b >= 0) hold(towards(sim, sim.enemies.x[b]!, sim.enemies.y[b]! + 110, 60), held);
      if (f === 470 && b >= 0) sim.enemies.hp[b] = Math.min(sim.enemies.hp[b]!, sim.enemies.maxHp[b]! * 0.004);
      if (f % 45 === 0 && f < 470) {
        if (STILL) ownSwarm(sim, 12, 380, 480);
        else swarm(sim, 26, 260, 420);
      }
      keepAlive(sim);
    });
    // Then to the beacon, and out.
    await record(vt, 'extract', FRAMES || 660, () => {
      const bc = sim.beacon;
      if (bc) {
        hold(towards(sim, bc.x, bc.y, bc.radius * 0.4), held);
        // Inside the beacon, the extraction fills in about two seconds for the shot.
        const p = sim.probes[0]!;
        if (Math.hypot(p.x - bc.x, p.y - bc.y) < bc.radius && bc.hold < bc.holdNeeded - 75) bc.hold = bc.holdNeeded - 75;
      } else hold([], held);
      keepAlive(sim);
    });
  }
  if (SCENE === 'coop') {
    // Four probes on one horde (the stage alone, as the co-op screen draws it): names over the teammates.
    document.body.style.margin = '0';
    const canvas = document.createElement('canvas');
    canvas.width = 1920;
    canvas.height = 1080;
    canvas.style.display = 'block';
    document.body.appendChild(canvas);
    const ids = ['spark', 'bastion', 'prism', 'comet'];
    const sim = createSim({ seed: '20261113', content: DEFAULT_CONTENT, sector: 'frost-rings', probes: ids.map((probe) => ({ probe, relics: [] })), coop: DEFAULT_COOP_RULES });
    const stage = await createStage(canvas, DEFAULT_CONTENT, { reduced: false, vision: 0, probe: 0, seed: '20261113', biome: 'ice', names: ['Tú', 'nova_k', 'rigel', 'vega'] });
    stage.resize(1920, 1080);
    // Flying together: «Tú» sweeps a slow circle and the three others hold a diamond round it.
    const OFFSETS: [number, number][] = [[0, 0], [70, -40], [-70, -40], [0, 75]];
    let heading = 0;
    const towardsPoint = (i: number, x: number, y: number) => {
      const p = sim.probes[i]!;
      const dx = x - p.x;
      const dy = y - p.y;
      const d = Math.hypot(dx, dy);
      if (d < 6) return { mx: 0, my: 0, aim: -1, pick: -1 };
      const k = Math.min(1, d / 40);
      return { mx: Math.round((dx / d) * 127 * k), my: Math.round((dy / d) * 127 * k), aim: -1, pick: -1 };
    };
    const inputs = () => {
      heading += 0.006;
      const lead = sim.probes[0]!;
      const out = [{ mx: Math.round(Math.cos(heading) * 127), my: Math.round(Math.sin(heading) * 127), aim: -1, pick: -1 }];
      for (let i = 1; i < sim.probes.length; i++) out.push(towardsPoint(i, lead.x + OFFSETS[i]![0], lead.y + OFFSETS[i]![1]));
      return out;
    };
    const power = () => {
      sim.probes.forEach((p, i) => {
        p.weapons = [['pulse-storm', 'ion-storm'], ['asteroid-belt', 'solar-breath'], ['crystal-crown', 'ion-ray'], ['missile-swarm', 'event-horizon']][i]!.map((id) => ({ id, level: 1, t: 0 }));
      });
    };
    power();
    while (sim.tick < 6 * 3600) {
      keepAlive(sim);
      step(sim, sim.probes.map((_, i) => botInput(sim, i, 99)));
    }
    // Regroup round «Tú» before rolling.
    sim.probes.forEach((p, i) => {
      p.x = sim.probes[0]!.x + OFFSETS[i]![0];
      p.y = sim.probes[0]!.y + OFFSETS[i]![1];
      p.px = p.x;
      p.py = p.y;
    });
    power();
    swarm(sim, 240, 200, 470);
    await record(vt, 'coop', FRAMES || 660, (f) => {
      keepAlive(sim);
      if (f % 40 === 0) swarm(sim, 30, 260, 440);
      step(sim, inputs());
      // The red hurt flash is for playing, not for the trailer.
      stage.feed(sim.events.filter((e) => e.t !== 'hurt'), sim.tick);
      stage.render(sim, 1);
    });
  }
  if (runs('s3-frost')) {
    // The Escarcha on the ice: rimed (ice-blue) fauna laying ice that melts, Chispa escarcha flying a figure eight through
    // it, skidding over the patches (the crunch and its shards) and dashing over one. A light build, so the ice reads.
    const seed = '20261231';
    const content = s3Content({ chance: 0.85, seconds: 6 });
    const sim = createSim({ seed, content, sector: 'frost-rings', probes: [{ probe: 'spark', relics: [] }], anomaly: 'frost-trail' });
    sim.debug = { god: true };
    const p = sim.probes[0]!;
    p.weapons = [{ id: 'arc', level: 3, t: 0 }, { id: 'orbit', level: 2, t: 0 }, { id: 'lance', level: 2, t: 0 }];
    const view = DRY ? undefined : await s3Stage(content, { seed, skins: ['skin-spark-escarcha'] });
    const SKIP = 60;
    const COUNT = FRAMES || 720;
    /** Ticks per loop of the eight (a full turn one way, then one the other way). */
    const LOOP = 300;
    let heading = -Math.PI / 2;
    let turn = 1;
    // The ones that walk, so they trail ice: no shooters (they stand and fill the screen with bullets), few chargers.
    const KINDS = ['splinter', 'geode', 'splinter', 'floe', 'geode', 'splinter', 'narwhal'];
    let nextDash = 150;
    let firstIce = -1;
    const on: number[] = [];
    const off: number[] = [];
    const dashes: number[] = [];
    await roll(vt, 's3-frost' + SHAPE, COUNT, SKIP, (f) => {
      const c = f - SKIP;
      if (f === 30) iceRing(sim, p.x, p.y, 36, 95, 250, { seed: 7, kinds: KINDS });
      // No ice before the clip: the fauna comes in rimed and lays its first patches on camera.
      if (c === 0) sim.frost!.patches.length = sim.frost!.next = 0;
      if (c > 0 && c % 40 === 0 && fauna(sim) < 45) iceRing(sim, p.x, p.y, 8, OFF, OFF + 80, { kinds: KINDS });
      keepAlive(sim);
      if (f > 0 && f % LOOP === 0) turn = -turn;
      heading += (turn * Math.PI * 2) / LOOP;
      const input = walk(heading);
      // A dash over a patch: ice ahead within the dash's reach, none under the probe.
      if (c >= nextDash && p.dash.charges > 0 && p.dash.t === 0 && !onIce(sim, p.x, p.y)) {
        let ahead = false;
        for (let d = 24; d <= 84 && !ahead; d += 12) ahead = onIce(sim, p.x + Math.cos(heading) * d, p.y + Math.sin(heading) * d);
        if (ahead) input.dash = -1;
      }
      step(sim, [input]);
      for (const e of sim.events) {
        if (c < 0) break;
        if (e.t === 'frost' && e.probe === 0) (e.on ? on : off).push(c);
        if (e.t === 'dash' && e.probe === 0) {
          dashes.push(c);
          nextDash = c + 200;
        }
      }
      if (firstIce < 0 && c >= 0 && sim.frost?.patches.some((q) => Math.abs(q.x - p.x) < SHARED - 16 && Math.abs(q.y - p.y) < SHARED - 16)) firstIce = c;
      show(sim, view?.stage);
    });
    const skids = on.map((a) => [a, off.find((b) => b > a) ?? COUNT - 1] as [number, number]);
    drop(view);
    await saveMarks('s3-frost', COUNT, { firstIce, skids, dashes }, 'skids: [on, off] ice; dashes: frame the dash starts');
  }
  for (const probe of S3_PROBES) {
    // Close-ups (6×: the 24-px probe ~144 px) of each Escarcha skin flying through a light swarm on the ice, its white
    // and cyan flame behind it, its own weapon firing. One run per probe, each into its own frames folder.
    if (!runs(`s3-skin-${probe}`)) continue;
    {
      const k = S3_PROBES.indexOf(probe);
      const seed = String(20261240 + k);
      const content = s3Content();
      const sim = createSim({ seed, content, sector: 'frost-rings', probes: [{ probe, relics: [] }], anomaly: 'frost-trail' });
      sim.debug = { god: true };
      const p = sim.probes[0]!;
      p.weapons = [{ id: p.def.weapon, level: 4, t: 0 }];
      // Three wheel steps closer: 3 + 3 = 6 screen pixels per art pixel in both shapes.
      const view = DRY ? undefined : await s3Stage(content, { seed, skins: [`skin-${probe}-escarcha`], zoom: 3 });
      const SKIP = 60;
      const COUNT = FRAMES || 240;
      // Even ones fly right, odd ones left, weaving gently (a few of its eight drawings).
      const base = k % 2 === 0 ? 0 : Math.PI;
      const clear: boolean[] = [];
      // Fauna that only walks: no shooters' bullets nor chargers' warning lines across the close-up.
      const CALM = ['splinter', 'geode', 'splinter', 'floe'];
      await roll(vt, `s3-skin-${probe}${SHAPE}`, COUNT, SKIP, (f) => {
        const c = f - SKIP;
        const heading = base + 0.5 * Math.sin((f / 300) * Math.PI * 2) * (k % 2 === 0 ? -1 : 1);
        if (f === 0) iceRing(sim, p.x, p.y, 10, 120, 240, { seed: k, kinds: CALM });
        // The swarm ahead comes from beyond the close-up's frame (160 × 90 world units each side at 6×).
        if (f % 30 === 0) iceRing(sim, p.x, p.y, 3, 215, 270, { from: heading - 0.9, to: heading + 0.9, seed: f + k, kinds: CALM });
        keepAlive(sim);
        step(sim, [walk(heading)]);
        if (c >= 0) {
          const en = sim.enemies;
          let free = true;
          for (let i = 0; i < en.top && free; i++) if (en.alive[i] && Math.hypot(en.x[i]! - p.x, en.y[i]! - p.y) < en.radius[i]! + 12) free = false;
          clear.push(free);
        }
        show(sim, view?.stage);
      });
      drop(view);
      // Without a clear stretch of a second, the second with the fewest frames covered.
      let cleanest: [number, number] = [0, 59];
      let most = -1;
      for (let s = 0; s + 60 <= clear.length; s += 6) {
        const n = clear.slice(s, s + 60).filter(Boolean).length;
        if (n > most) [most, cleanest] = [n, [s, s + 59]];
      }
      const best = stretches(clear, 60).slice(0, 3);
      await saveMarks(`s3-skin-${probe}`, COUNT, { best: best.length ? best : [cleanest], clearShare: [most, 60] }, 'best: no enemy over the probe');
    }
  }
  for (const clip of ['s3-coop-a', 's3-coop-b']) {
    // Four Escarcha skins together on the ice with the Escarcha on and a big horde, flying in formation like `coop`.
    if (!runs(clip)) continue;
    const a = clip === 's3-coop-a';
    const ids = a ? ['lumen', 'bastion', 'spark', 'sentinel'] : ['anchor', 'prism', 'comet', 'echo'];
    const BUILDS: Record<string, string[]> = {
      lumen: ['pulse-storm', 'asteroid-belt'],
      bastion: ['stellar-collapse', 'solar-breath'],
      spark: ['ion-storm', 'crystal-crown'],
      sentinel: ['sentinel-swarm', 'missile-swarm'],
      anchor: ['event-horizon', 'neutron-lance'],
      prism: ['ion-ray', 'asteroid-belt'],
      comet: ['reaper-disc', 'solar-breath'],
      echo: ['defense-battery', 'missile-swarm'],
    };
    const seed = a ? '20261301' : '20261302';
    const content = s3Content({ chance: 0.3, seconds: 6 });
    const sim = createSim({ seed, content, sector: 'frost-rings', probes: ids.map((probe) => ({ probe, relics: [] })), coop: DEFAULT_COOP_RULES, anomaly: 'frost-trail' });
    sim.debug = { god: true };
    sim.probes.forEach((p) => (p.weapons = BUILDS[p.def.id]!.map((id) => ({ id, level: 1, t: 0 }))));
    const view = DRY ? undefined : await s3Stage(content, { seed, skins: ids.map((id) => `skin-${id}-escarcha`), names: ['Tú', 'nova_k', 'rigel', 'vega'] });
    // «Tú» sweeps a slow curve and the three others hold a diamond round it.
    const OFFSETS: [number, number][] = [[0, 0], [70, -40], [-70, -40], [0, 75]];
    sim.probes.forEach((p, i) => {
      p.x = OFFSETS[i]![0];
      p.y = OFFSETS[i]![1];
      p.px = p.x;
      p.py = p.y;
    });
    const SKIP = 90;
    const COUNT = FRAMES || 600;
    const TOUGH = 6;
    // Walkers (no shooters' bullet fans), and the lead at the slowest one's pace so the diamond holds.
    const HORDE = ['splinter', 'geode', 'splinter', 'floe', 'geode', 'splinter', 'splinter', 'geode', 'floe', 'narwhal'];
    const pace = (0.94 * Math.min(...sim.probes.map((q) => q.stats.speed))) / sim.probes[0]!.stats.speed;
    let heading = a ? -0.4 : Math.PI + 0.4;
    const busy: number[] = [];
    const together: boolean[] = [];
    await roll(vt, clip + SHAPE, COUNT, SKIP, (f) => {
      const c = f - SKIP;
      const lead = sim.probes[0]!;
      if (f === 0) iceRing(sim, lead.x, lead.y, 220, 150, 470, { tough: TOUGH, seed: 11, kinds: HORDE });
      // The horde keeps coming from ahead and the sides, where the group is going.
      if (f % 30 === 0 && fauna(sim) < 320) iceRing(sim, lead.x, lead.y, 34, OFF, OFF + 110, { tough: TOUGH, kinds: HORDE, from: heading - 1.9, to: heading + 1.9 });
      keepAlive(sim);
      heading += (a ? 1 : -1) * 0.005;
      const inputs = [walk(heading, pace)];
      for (let i = 1; i < sim.probes.length; i++) inputs.push(steer(sim.probes[i]!, lead.x + OFFSETS[i]![0], lead.y + OFFSETS[i]![1]));
      step(sim, inputs);
      if (c >= 0) {
        const en = sim.enemies;
        let n = 0;
        for (let i = 0; i < en.top; i++) if (en.alive[i] && Math.abs(en.x[i]! - lead.x) < SHARED && Math.abs(en.y[i]! - lead.y) < SHARED) n++;
        busy.push(n);
        together.push(sim.probes.every((q) => Math.abs(q.x - lead.x) < SHARED - 30 && Math.abs(q.y - lead.y) < SHARED - 30));
      }
      show(sim, view?.stage);
    });
    // The busiest 60-frame windows (on half-bar steps) with the four in frame.
    const windows: [number, number][] = [];
    for (let s = 0; s + 60 <= busy.length; s += 30) if (together.slice(s, s + 60).every(Boolean)) windows.push([s, s + 59]);
    const load = (w: [number, number]) => busy.slice(w[0], w[1] + 1).reduce((x, y) => x + y, 0) / 60;
    const best = windows.sort((x, y) => load(y) - load(x)).slice(0, 4);
    drop(view);
    await saveMarks(clip, COUNT, { windows: best, load: best.map((w) => Math.round(load(w))) }, 'windows: busiest 60-frame windows with all four in frame');
  }
  if (runs('s3-boss')) {
    // La Madre Glaciar (frost-rings' first Núcleo) in its last phase, playing the lote 1.1 attacks back to back: four
    // turning beams, the replicas, the gravity pulse and the rain. It holds until the kill, falls for 7 s and bursts.
    const seed = '20261320';
    const content = s3Content({ chance: 0.3, seconds: 6 });
    const glacier = content.bosses.find((b) => b.id === 'glacier')!;
    const last = glacier.phases[2]!;
    last.interval = 0.8;
    last.telegraph = 0.5;
    last.combo = { every: 1, gap: 0.55 };
    last.patterns = [
      { kind: 'cross', count: 4, windup: 0.9, duration: 1.4, turn: 60, length: 320, width: 12, damage: 14 },
      { kind: 'shadows', count: 3, offset: 140, windup: 0.8, shots: 3, spread: 28, speed: 160, damage: 10 },
      { kind: 'gravity', windup: 0.6, duration: 1.2, radius: 240, pull: 60, count: 22, speed: 125, damage: 11 },
      { kind: 'rain', count: 5, step: 0.3, delay: 0.8, radius: 32, damage: 16 },
    ] satisfies BossPattern[];
    const sim = createSim({ seed, content, sector: 'frost-rings', probes: [{ probe: 'spark', relics: [] }], anomaly: 'frost-trail' });
    sim.debug = { god: true };
    const p = sim.probes[0]!;
    p.weapons = [{ id: 'arc', level: 5, t: 0 }, { id: 'pulse', level: 3, t: 0 }, { id: 'orbit', level: 2, t: 0 }];
    const view = DRY ? undefined : await s3Stage(content, { seed, skins: ['skin-spark-escarcha'] });
    const SKIP = 140;
    const COUNT = FRAMES || 1040;
    const SUMMON = SKIP - 60;
    const PHASE = SKIP - 20;
    const KILL = SKIP + Number(import.meta.env['VITE_KILL'] ?? 530);
    const R = 110;
    let boss = -1;
    let dir = 1;
    let flipped = -99;
    let at = { x: 0, y: 0 };
    const m: Record<string, number> = {};
    const attacks: [number, number][] = [];
    const KINDS = ['cross', 'shadows', 'gravity', 'rain'];
    let lastKind = '';
    await roll(vt, 's3-boss' + SHAPE, COUNT, SKIP, (f) => {
      const c = f - SKIP;
      const en = sim.enemies;
      if (f === 10) iceRing(sim, p.x, p.y, 30, 140, 320, { seed: 3 });
      if (f === SUMMON) {
        debugSummonCore(sim);
        boss = sim.boss!.index;
        // Up and to the right, beyond both frames: it comes in at their shared corner.
        en.x[boss] = p.x + 330;
        en.y[boss] = p.y - 330;
        en.px[boss] = en.x[boss]!;
        en.py[boss] = en.y[boss]!;
        en.maxHp[boss] = en.maxHp[boss]! * 40;
        en.hp[boss] = en.maxHp[boss]!;
      }
      const up = boss >= 0 && en.alive[boss] === 1 && en.boss[boss] === 1;
      if (up && f === PHASE) en.hp[boss] = en.maxHp[boss]! * 0.24;
      if (up && f > PHASE && f < KILL && en.hp[boss]! < en.maxHp[boss]! * 0.1) en.hp[boss] = en.maxHp[boss]! * 0.1;
      if (up && f === KILL) en.hp[boss] = 1;
      if (c > 0 && c % 60 === 0 && f < KILL && fauna(sim) < 50) iceRing(sim, p.x, p.y, 8, OFF, OFF + 80);
      keepAlive(sim);
      let input: ProbeInput;
      if (up) at = { x: en.x[boss]!, y: en.y[boss]! };
      else if (sim.fall) at = { x: sim.fall.x, y: sim.fall.y };
      if (boss < 0) input = walk(-Math.PI / 4 + 0.6 * Math.sin(f / 25));
      else {
        // Circling the Núcleo, the way its beams turn (it outruns them); turning back on each rain, so the blasts fall
        // where it was going; out of the well with a dash as its ring goes off.
        const act = up ? sim.boss?.active : null;
        if (act?.kind === 'crossAim' && act.arc) dir = Math.sign(act.arc);
        const th = Math.atan2(p.y - at.y, p.x - at.x) + dir * 0.5;
        input = steer(p, at.x + Math.cos(th) * R, at.y + Math.sin(th) * R);
        if (!up) input = { ...input, mx: Math.round(input.mx * 0.5), my: Math.round(input.my * 0.5) };
        if (act?.kind === 'gravity' && act.t === 1) input = { ...walk(Math.atan2(p.y - at.y, p.x - at.x)), dash: -1 };
      }
      step(sim, [input]);
      for (const e of sim.events) {
        if (e.t === 'telegraph' && e.kind === 'rain' && f - flipped > 15) {
          dir = -dir;
          flipped = f;
        }
        if (c < 0) continue;
        if (e.t === 'telegraph' && KINDS.includes(e.kind) && !(e.kind === 'rain' && lastKind === 'rain')) attacks.push([KINDS.indexOf(e.kind), c]);
        if (e.t === 'telegraph') lastKind = e.kind;
        if (e.t === 'bossPhase') m['phase'] = c;
        if (e.t === 'bossDown') m['kill'] = c;
        if (e.t === 'coreBurst') m['burst'] = c;
        if (e.t === 'beaconOpen') m['beacon'] = c;
        if (e.t === 'dash') (m['dash'] ??= c);
      }
      const now = sim.boss?.active?.kind ?? '';
      if (c >= 0 && now === 'cross' && m['crossBurn'] === undefined) m['crossBurn'] = c;
      if (c >= 0 && now === 'gravity' && m['gravityPull'] === undefined) m['gravityPull'] = c;
      if (c >= 0 && up && m['arrival'] === undefined && Math.abs(at.x - p.x) < SHARED + 30 && Math.abs(at.y - p.y) < SHARED + 30) m['arrival'] = c;
      show(sim, view?.stage);
    });
    drop(view);
    await saveMarks('s3-boss', COUNT, { ...m, attacks }, 'attacks: [0 cross, 1 shadows, 2 gravity, 3 rain] at their warning');
  }
});
