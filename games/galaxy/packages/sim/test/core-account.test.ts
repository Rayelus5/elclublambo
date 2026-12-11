import { describe, expect, test } from 'vitest';
import {
  accountFactor,
  type BossPattern,
  type Content,
  contentSchema,
  coreAccountDamage,
  coreAccountLife,
  coreSpawnDamage,
  createSim,
  DEFAULT_CONTENT,
  IDLE,
  runSummary,
  type SectorDef,
  type Sim,
  spawnBoss,
  step,
} from '../src/index';
import { options, quietSim, run, tinyContent } from './fixtures';

// The Núcleos by the players' account level, sector by sector (beta 1.2 S2, SIM 1.25.0; the owner, 2026-12-09): a sector
// with `coreAccount` gives its Núcleos (the deep one too) its own life and DAMAGE growth per account level past
// `accountScaling.from`, each with its ceiling, so the harder sectors can grow stricter. Without it, the run plays as
// 1.24.0 did: the general rule's life (`accountScaling`, × its Núcleo weight) and no damage growth. Both are read when
// the Núcleo spawns, with the average level of the players still in the run.

type CoreAccount = NonNullable<SectorDef['coreAccount']>;
const STRICT: CoreAccount = { hpPerLevel: 0.03, hpMax: 0.75, damagePerLevel: 0.02, damageMax: 0.5 };

const levels = (...accountLevel: number[]) => ({ probes: accountLevel.map((l) => ({ probe: 'lumen', relics: [], accountLevel: l })) });

/** A quiet sim whose first sector has `coreAccount` (or none), at those account levels. */
function simWith(coreAccount: CoreAccount | null, accountLevels: number[], over?: (c: Content) => void): Sim {
  return quietSim((c) => {
    if (coreAccount) c.sectors[0]!.coreAccount = coreAccount;
    over?.(c);
  }, levels(...accountLevels));
}

describe('el Núcleo según el nivel de cuenta de cada sector', () => {
  test('un contenido publicado antes, sin coreAccount, sigue valiendo y no lo inventa', () => {
    const parsed = contentSchema.parse(structuredClone(DEFAULT_CONTENT));
    expect(parsed.sectors.every((s) => s.coreAccount === undefined)).toBe(true);
    const old = structuredClone(DEFAULT_CONTENT) as unknown as { sectors: Record<string, unknown>[] };
    for (const s of old.sectors) delete s['coreAccount'];
    expect(() => contentSchema.parse(old)).not.toThrow();
  });

  test('el esquema lo acepta en un sector y pone topes como los de la regla general', () => {
    const ok = structuredClone(DEFAULT_CONTENT);
    ok.sectors[4]!.coreAccount = { hpPerLevel: 0.03, hpMax: 0.75, damagePerLevel: 0.02, damageMax: 0.5 };
    expect(contentSchema.parse(ok).sectors[4]!.coreAccount).toEqual(ok.sectors[4]!.coreAccount);
    const bad = (over: Partial<CoreAccount>) => {
      const c = structuredClone(DEFAULT_CONTENT);
      c.sectors[0]!.coreAccount = { ...STRICT, ...over };
      return contentSchema.safeParse(c).success;
    };
    expect(bad({ hpPerLevel: 0.51 })).toBe(false);
    expect(bad({ hpMax: 3.01 })).toBe(false);
    expect(bad({ damagePerLevel: 0.51 })).toBe(false);
    expect(bad({ damageMax: 2.01 })).toBe(false);
    expect(bad({ damagePerLevel: -0.01 })).toBe(false);
    expect(bad({ damageMax: 2, hpMax: 3, hpPerLevel: 0.5, damagePerLevel: 0.5 })).toBe(true);
    // A field it does not know is refused, as everywhere in the content.
    const extra = structuredClone(DEFAULT_CONTENT) as unknown as { sectors: Record<string, unknown>[] };
    extra.sectors[0]!['coreAccount'] = { ...STRICT, speedPerLevel: 1 };
    expect(contentSchema.safeParse(extra).success).toBe(false);
  });

  test('vida y daño: nada hasta el nivel from de la regla general; desde ahí, por nivel, hasta cada tope', () => {
    const { from } = DEFAULT_CONTENT.accountScaling;
    const at = (level: number) => {
      const sim = simWith(STRICT, [level]);
      return { hp: coreAccountLife(sim), damage: coreAccountDamage(sim) };
    };
    expect(at(1)).toEqual({ hp: 1, damage: 1 });
    expect(at(from)).toEqual({ hp: 1, damage: 1 });
    expect(at(from + 1).hp).toBeCloseTo(1.03, 12);
    expect(at(from + 1).damage).toBeCloseTo(1.02, 12);
    expect(at(from + 10).hp).toBeCloseTo(1.3, 12);
    expect(at(from + 10).damage).toBeCloseTo(1.2, 12);
    // Life tops out at +75 % (25 levels past from), damage at +50 % (25 levels too): past them, nothing more.
    expect(at(from + 25).hp).toBeCloseTo(1.75, 12);
    expect(at(from + 25).damage).toBeCloseTo(1.5, 12);
    expect(at(99)).toEqual(at(from + 25));
    // Each cap on its own: a lower damage ceiling stops the damage first.
    const early = simWith({ ...STRICT, damageMax: 0.1 }, [from + 20]);
    expect(coreAccountDamage(early)).toBeCloseTo(1.1, 12);
    expect(coreAccountLife(early)).toBeCloseTo(1.6, 12);
  });

  test('cuenta desde el from de la regla general, que se sigue tocando en un solo sitio', () => {
    const sim = simWith(STRICT, [20], (c) => (c.accountScaling = { ...c.accountScaling, from: 10 }));
    expect(coreAccountLife(sim)).toBeCloseTo(1.3, 12);
    expect(coreAccountDamage(sim)).toBeCloseTo(1.2, 12);
  });

  test('sin coreAccount, lo mismo que la 1.24.0: la vida de la regla general con su peso y ningún daño de más', () => {
    for (const level of [1, 5, 20, 40, 99]) {
      const sim = simWith(null, [level], (c) => (c.accountScaling = { from: 5, hpPerLevel: 0.04, hpMax: 1.2, fauna: 1, core: 0.5 }));
      expect(coreAccountLife(sim)).toBe(accountFactor(sim, 'core'));
      expect(coreAccountDamage(sim)).toBe(1);
    }
    // With it, the general rule's weight on the Núcleos no longer applies to that sector.
    const own = simWith({ ...STRICT, hpPerLevel: 0.04, hpMax: 1.2 }, [40], (c) => (c.accountScaling = { from: 5, hpPerLevel: 0.04, hpMax: 1.2, fauna: 1, core: 0.5 }));
    expect(coreAccountLife(own)).toBeCloseTo(2.2, 12);
    expect(accountFactor(own, 'core')).toBeCloseTo(1.6, 12);
  });

  test('en grupo cuenta la media de los que siguen; los caídos cuentan, los que se fueron no', () => {
    const sim = simWith(STRICT, [10, 30], (c) => (c.accountScaling = { ...c.accountScaling, from: 5 }));
    // The average, 20: 15 levels past 5.
    expect(coreAccountLife(sim)).toBeCloseTo(1.45, 12);
    expect(coreAccountDamage(sim)).toBeCloseTo(1.3, 12);
    sim.probes[1]!.life = 'left';
    expect(coreAccountLife(sim)).toBeCloseTo(1.15, 12);
    expect(coreAccountDamage(sim)).toBeCloseTo(1.1, 12);
    sim.probes[1]!.life = 'down';
    expect(coreAccountDamage(sim)).toBeCloseTo(1.3, 12);
  });

  test('el Núcleo sale con esa vida y ese daño, en el sitio de la regla general, y su suelo de coreRise no lo guarda', () => {
    const at = (coreAccount: CoreAccount | null, level: number) => {
      const sim = simWith(coreAccount, [level], (c) => (c.sectors[0]!.scaling.coreRise = 0.1));
      spawnBoss(sim);
      return sim;
    };
    const plain = at(STRICT, 1);
    const veteran = at(STRICT, 30);
    const i = (s: Sim) => s.boss!.index;
    expect(veteran.enemies.maxHp[i(veteran)]).toBeCloseTo(plain.enemies.maxHp[i(plain)]! * 1.75, 9);
    expect(veteran.enemies.damage[i(veteran)]).toBeCloseTo(plain.enemies.damage[i(plain)]! * 1.5, 9);
    expect(veteran.clocks['coreHp']).toBe(plain.clocks['coreHp']);
    // The contact damage and the multiplier its attacks use come from the same path as the calculator's.
    const def = veteran.content.bosses.find((b) => b.id === veteran.boss!.def)!;
    expect(veteran.enemies.damage[i(veteran)]).toBe(def.damage * coreSpawnDamage(veteran, def));
  });

  test('el Núcleo profundo lleva el del sector en el que sale', () => {
    const deepAt = (coreAccount: CoreAccount | null, level: number) => {
      const sim = simWith(coreAccount, [level], (c) => (c.sectors[0]!.deepBoss = { boss: 'echo-core', every: 2 }));
      sim.layer = 2;
      spawnBoss(sim);
      expect(sim.boss!.def).toBe('echo-core');
      return { hp: sim.enemies.maxHp[sim.boss!.index]!, damage: sim.enemies.damage[sim.boss!.index]! };
    };
    const base = deepAt(STRICT, 1);
    const strict = deepAt(STRICT, 30);
    expect(strict.hp).toBeCloseTo(base.hp * 1.75, 6);
    expect(strict.damage).toBeCloseTo(base.damage * 1.5, 9);
    // Another sector's values are not its own: the same deep Núcleo in a sector without them grows by the general rule.
    const general = deepAt(null, 30);
    expect(general.hp).toBeCloseTo(deepAt(null, 1).hp * accountFactor(simWith(null, [30]), 'core'), 6);
    expect(general.damage).toBe(deepAt(null, 1).damage);
  });

  test('se lee al salir: si cambia la media durante el combate, su vida y su daño se quedan', () => {
    const sim = withPattern(radial, STRICT, [30, 30]);
    const e = sim.boss!.index;
    const hp = sim.enemies.maxHp[e]!;
    const contact = sim.enemies.damage[e]!;
    const first = firstShots(sim);
    expect(first).toBeCloseTo(10 * coreSpawnDamage(sim, sim.content.bosses[0]!), 9);
    // The second player leaves and the first one's level drops: the average is now 1, which would give no factor at all.
    sim.probes[1]!.life = 'left';
    sim.probes[0]!.accountLevel = 1;
    expect(coreAccountDamage(sim)).toBe(1);
    const later = firstShots(sim);
    expect(later).toBe(first);
    expect(sim.enemies.maxHp[e]).toBe(hp);
    expect(sim.enemies.damage[e]).toBe(contact);
  });

  // Whatever the Núcleo hurts with through its own multiplier carries the factor: contact, bullets (radial, aimed, wall,
  // spiral, blink, closing, gravity, shadows), blasts (mines, barrage, rain) and beams or dashes (laser, cross, charge).
  // What it summons is fauna and grows like fauna (`accountScaling`), not here.
  const radial: BossPattern = { kind: 'radial', count: 16, speed: 160, damage: 10 };
  const PATTERNS: BossPattern[] = [
    radial,
    { kind: 'aimed', count: 3, spread: 20, speed: 160, damage: 10 },
    { kind: 'wall', count: 48, gap: 0, speed: 160, damage: 10 },
    { kind: 'spiral', duration: 2, every: 0.05, step: 23, speed: 160, damage: 10 },
    { kind: 'charge', windup: 0.3, dashSpeed: 500, dashTime: 0.8, damage: 10 },
    { kind: 'mines', count: 3, spread: 0, radius: 30, delay: 0.3, damage: 10 },
    { kind: 'blink', offset: 60, windup: 0.3, count: 16, speed: 160, damage: 10 },
    { kind: 'laser', windup: 0.3, duration: 1, sweep: 0, length: 600, width: 20, damage: 10 },
    { kind: 'closing', count: 32, radius: 120, gap: 20, delay: 0.3, speed: 120, damage: 10 },
    { kind: 'barrage', count: 16, spacing: 20, radius: 30, delay: 0.3, step: 0.05, damage: 10 },
    { kind: 'gravity', windup: 0.3, duration: 0.5, radius: 400, pull: 0, count: 32, speed: 160, damage: 10 },
    { kind: 'shadows', count: 2, offset: 80, windup: 0.3, shots: 3, spread: 20, speed: 160, damage: 10 },
    { kind: 'cross', count: 8, windup: 0.3, duration: 1, turn: 90, length: 600, width: 30, damage: 10 },
    { kind: 'rain', count: 4, step: 0.3, delay: 0.3, radius: 30, damage: 10 },
  ];

  test.each(PATTERNS.map((p) => [p.kind, p] as const))('%s: su daño lleva el factor del sector', (_kind, pattern) => {
    const hurt = (coreAccount: CoreAccount | null) => {
      const sim = withPattern(pattern, coreAccount, [30], (c) => (c.bosses[0]!.damage = 0));
      let total = 0;
      for (let t = 0; t < 6 * 60; t++) {
        step(sim, [IDLE]);
        for (const ev of sim.events) if (ev.t === 'hurt') total += ev.amount;
      }
      return total;
    };
    const base = hurt(null);
    expect(base, 'el ataque alcanza a la sonda quieta').toBeGreaterThan(0);
    // Level 30 is 25 past from: the damage's own ceiling, +50 %.
    expect(hurt(STRICT) / base).toBeCloseTo(1.5, 9);
  });

  test('el contacto también, y lo que invoca crece como la fauna', () => {
    const summon: BossPattern = { kind: 'summon', enemy: 'dummy', count: 2 };
    const spawned = (coreAccount: CoreAccount | null) => {
      const sim = withPattern(summon, coreAccount, [30]);
      const contact = sim.enemies.damage[sim.boss!.index]!;
      for (let t = 0; t < 3 * 60; t++) step(sim, [IDLE]);
      const en = sim.enemies;
      const minions: number[] = [];
      for (let i = 0; i < en.top; i++) if (en.alive[i] && !en.boss[i]) minions.push(en.damage[i]!, en.maxHp[i]!);
      return { contact, minions };
    };
    const base = spawned(null);
    const strict = spawned(STRICT);
    expect(strict.contact / base.contact).toBeCloseTo(1.5, 12);
    expect(base.minions.length).toBeGreaterThan(0);
    expect(strict.minions).toEqual(base.minions);
  });

  test('sin coreAccount, o con todo a cero y la regla general igual, la partida es idéntica bit a bit', () => {
    const play = (over?: (c: Content) => void) => {
      const content = tinyContent((c) => {
        const s = c.sectors[0]!;
        s.layerSeconds = 20;
        s.spawns = structuredClone(DEFAULT_CONTENT.sectors[0]!.spawns).map((sp) => ({ ...sp, from: 0 }));
        s.density = { ...s.density, base: 1.5, max: 1.5, cap: 40 };
        c.probes[0]!.weapon = 'pulse';
        c.accountScaling = { ...c.accountScaling, core: 0 };
        over?.(c);
      });
      const sim = createSim(options(content, levels(30)));
      sim.probes[0]!.hp = 1e9;
      run(sim, 60 * 60);
      expect(sim.boss ?? sim.bossKills).toBeTruthy();
      return runSummary(sim).hash;
    };
    const base = play();
    // The general rule gives the Núcleos nothing (weight 0); a sector whose own rule is zero plays the same.
    expect(play((c) => (c.sectors[0]!.coreAccount = { hpPerLevel: 0, hpMax: 0, damagePerLevel: 0, damageMax: 0 }))).toBe(base);
    // And a sector with damage growth does change it (the test can tell).
    expect(play((c) => (c.sectors[0]!.coreAccount = { hpPerLevel: 0, hpMax: 0, damagePerLevel: 0.02, damageMax: 0.5 }))).not.toBe(base);
  });
});

/** A sim in front of a Núcleo whose only attack is `pattern`, the probe standing where it began. */
function withPattern(pattern: BossPattern, coreAccount: CoreAccount | null, accountLevels: number[], over?: (c: Content) => void): Sim {
  const sim = simWith(coreAccount, accountLevels, (c) => {
    c.sectors[0]!.layerSeconds = 1;
    c.bosses[0]!.phases = [{ below: 1, interval: 1, telegraph: 0.2, speed: 0.01, patterns: [pattern] }];
    over?.(c);
  });
  for (const p of sim.probes) p.hp = 1e9;
  sim.rng.combat.chance = () => false;
  for (let i = 0; i < 70 && !sim.boss; i++) step(sim, sim.probes.map(() => IDLE));
  return sim;
}

/** Steps until the Núcleo fires bullets, and gives the damage of the first one; the rest are cleared. */
function firstShots(sim: Sim): number {
  const fs = sim.foeShots;
  for (let i = 0; i < fs.top; i++) if (fs.alive[i]) fs.kill(i);
  for (let t = 0; t < 3 * 60; t++) {
    step(sim, sim.probes.map(() => IDLE));
    for (let i = 0; i < fs.top; i++) if (fs.alive[i]) return fs.damage[i]!;
  }
  throw new Error('no_shots');
}
