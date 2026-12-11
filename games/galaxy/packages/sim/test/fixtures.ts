import { type Content, contentSchema, createSim, DEFAULT_CONTENT, type Harm, IDLE, type ProbeInput, type Sim, type SimOptions, step } from '../src/index';

/**
 * A quiet test world: the default catalogs, but nothing spawns on its own, the layer never ends and the probe's
 * starting weapon does nothing. Each test adds what it is about, so calibrating DEFAULT_CONTENT never breaks a
 * mechanics test. `over` edits the clone in place.
 */
export function tinyContent(over?: (c: Content) => void): Content {
  const c = structuredClone(DEFAULT_CONTENT);
  c.weapons.push({
    id: 'dud',
    name: 'Nada',
    kind: 'bolt',
    icon: 'icon-pulse',
    description: 'No dispara',
    levels: [{ damage: 0, cooldown: 1000, count: 0, pierce: 0, speed: 0, area: 0, duration: 0, range: 0, bounces: 0, knockback: 0, interval: 0 }],
  });
  c.probes = [{ ...c.probes[0]!, hp: 100, speed: 60, pickup: 30, armor: 0, regen: 0, weapon: 'dud', bonus: {}, quirk: null }];
  c.enemies.push({ id: 'dummy', name: 'Diana', family: 'swarm', sprite: 'mite', hp: 10, speed: 0, damage: 10, radius: 6, xp: 20, behavior: { kind: 'chase' } });
  const s = c.sectors[0]!;
  s.layerSeconds = 100_000;
  s.enemyHp = 1;
  s.enemyDamage = 1;
  s.coreDamage = 1;
  s.spawns = s.spawns.map((sp) => ({ ...sp, from: 1_000_000 }));
  s.waves = [];
  s.density = { ...s.density, base: 0, perMinute: 0, max: 0 };
  s.scaling = { ...s.scaling, eliteBase: 0, elitePerMinute: 0, eliteMax: 0 };
  s.drops = { ...s.drops, coin: 0, dust: 0, repair: 0, bossCoins: 0, bossDust: 0, magnet: 0, eliteMagnet: 0 };
  // No breakable props unless a test asks for them.
  c.props = { ...c.props, perChunk: 0 };
  // No abandoned satellites in the quiet tests (SIM 1.10.0): world-events.test.ts turns them on.
  c.satellites = { ...c.satellites, chances: [] };
  // Pinned: mechanics tests do not follow calibration, nor the Core's forms (Nov plan B4: boss.test.ts sets its own).
  delete s.bossCycle;
  if (s.deepBoss) s.deepBoss = { boss: s.deepBoss.boss, every: s.deepBoss.every };
  c.bosses[0]!.hp = 1800;
  c.bosses[0]!.scaling = { hpPerLayer: 0.7, damagePerLayer: 0.25 };
  // The truce of life (2026-11-18) off too: director.test.ts turns it on where it checks it.
  s.scaling = { ...s.scaling, hpPerMinute: 0.08, damagePerMinute: 0.04, hpPerLayer: 0.5, damagePerLayer: 0.2, speedPerLayer: 0.05, hpPerLevel: 0, levelFrom: 1, coreHpPerLevel: 0, coreRise: 0, hpHoldFrom: 0, hpHoldUntil: 0 };
  s.density = { ...s.density, perLayer: 0 };
  c.hitCap = 1;
  // Pinned too (2026-11-16): healing has no budget and the Static never comes, unless a test turns them on.
  c.healing = { base: 1000, perLifesteal: 0, burst: 1 };
  c.stillness = { ...c.stillness, warn: 0, hurt: 0 };
  // No in-run events either (2026-11-16): run-events.test.ts turns them on.
  c.events = { ...c.events, slots: [] };
  // Nothing on the ground expires (2026-11-22) unless a test asks: core.test.ts «objetos que caducan» turns it on.
  c.pickups = { lifeSeconds: 0, fadeSeconds: 0 };
  // Nor does the loot shrink with time (beta 1.2) unless a test asks: loot-decay.test.ts turns it on.
  c.lootDecay = { coins: [], dust: [] };
  c.weapons.find((w) => w.id === 'pulse')!.levels.forEach((l) => (l.cooldown = 0.9));
  over?.(c);
  return contentSchema.parse(c);
}

export function options(content: Content, over: Partial<SimOptions> = {}): SimOptions {
  return { seed: '424242', content, sector: content.sectors[0]!.id, probes: [{ probe: content.probes[0]!.id, relics: [] }], ...over };
}

/** Steps `n` ticks with the same input for every probe. */
export function run(sim: Sim, n: number, input: ProbeInput = IDLE): void {
  const inputs = sim.probes.map(() => input);
  for (let i = 0; i < n; i++) step(sim, inputs);
}

export function quietSim(over?: (c: Content) => void, opts: Partial<SimOptions> = {}): Sim {
  return createSim(options(tinyContent(over), opts));
}

export const move = (mx: number, my: number): ProbeInput => ({ ...IDLE, mx, my });
export const pick = (i: number): ProbeInput => ({ ...IDLE, pick: i });

/** A plain enemy hit for tests that only care how much it hurts (beta 1.2: every harm says what it is). */
export const HIT: Harm = Object.freeze({ by: 'fauna', source: null });
