import { describe, expect, test } from 'vitest';
import {
  bossIdAt,
  type Content,
  coreDamageAt,
  coreLifeAt,
  createSim,
  dealDamage,
  DEFAULT_CONTENT,
  DEFAULT_COOP_RULES,
  difficultyAt,
  type DifficultyPoint,
  gainXp,
  IDLE,
  lootKeep,
  type ProbeInput,
  type Sim,
  step,
  teamLevel,
} from '../src/index';
import { tinyContent } from './fixtures';

// The panel's difficulty calculator (beta 1.2, E2): what a sector's fauna and Núcleos are like at a point of a run,
// read on a throwaway sim through the run's own functions. Its proof is a real run: played forward with the same account
// levels, every enemy and every Núcleo it spawns has the life and the damage the calculator gives for that minute,
// layer and team level.

const src = { probe: 0, weapon: null, relic: null, element: null };
const coop = DEFAULT_COOP_RULES;

/** Every probe idle; a card open is answered with its first option (solo freezes until then). */
function inputs(sim: Sim, leave = -1): ProbeInput[] {
  return sim.probes.map((p) => ({ ...IDLE, ...(p.offer ? { pick: 0, offer: p.offerSeq & 255 } : {}), ...(p.index === leave ? { presence: 2 } : {}) }));
}

/** Levels a probe up to `level` through its experience, as kills would. */
function levelTo(sim: Sim, probe: number, level: number): void {
  const p = sim.probes[probe]!;
  while (p.level < level) gainXp(sim, p, p.xpNext - p.xp);
}

const point = (sim: Sim, accountLevels: number[], players: number, anomaly: string | null = null): DifficultyPoint => ({
  minute: sim.tick / 3600,
  layer: sim.layer,
  teamLevel: teamLevel(sim),
  accountLevels,
  players,
  anomaly,
  ...(players > 1 ? { coop } : {}),
});

/** Short layers whose Núcleo dies on arrival and whose beacon closes at once: the run goes deep in a few hundred ticks. */
function fastLayers(c: Content): void {
  const s = c.sectors[0]!;
  s.layerSeconds = 20;
  s.beacon = { ...s.beacon, seconds: 0.5 };
  s.enemyHp = 1.1;
  s.enemyDamage = 1.2;
  s.scaling = { ...s.scaling, hpPerLevel: 0.1, levelFrom: 3, hpLevelMax: 1000, coreHpPerLevel: 0.05, coreRise: 0.15 };
}

describe('la calculadora de dificultad', () => {
  test('la fauna y las monedas: lo mismo que ve una partida de verdad en grupo, con tregua y anomalía', () => {
    const content = tinyContent((c) => {
      fastLayers(c);
      const s = c.sectors[0]!;
      // One target at 2, 7 and 12 s of every layer; the truce holds at minute 1 (layer 3) and grows again from 1.1.
      s.waves = [2, 7, 12].map((at) => ({ at, kind: 'burst' as const, enemy: 'dummy', count: 1 }));
      s.scaling = { ...s.scaling, hpHoldFrom: 1, hpHoldUntil: 1.1, hpDoubleEvery: 0.5, hpHoldMax: 0 };
      c.lootDecay = { coins: [{ minute: 0.5, keep: 0.5 }, { minute: 1.05, keep: 0.25 }], dust: [] };
    });
    const levels = [10, 30];
    const sim = createSim({
      seed: '777',
      content,
      sector: content.sectors[0]!.id,
      anomaly: 'iron-static',
      coop,
      probes: levels.map((accountLevel) => ({ probe: content.probes[0]!.id, relics: [], accountLevel })),
    });
    for (const p of sim.probes) p.hp = 1e9;
    const dummy = content.enemies.find((e) => e.id === 'dummy')!;
    const seen = { fauna: 0, fades: 0, held: 0, rising: 0 };
    while (sim.layer <= 3 && sim.tick < 4 * 3600) {
      step(sim, inputs(sim));
      // Layer 2 starts with the team at level 6: the life per level counts from then on.
      if (sim.events.some((e) => e.t === 'layer' && e.layer === 2)) levelTo(sim, 1, 6);
      if (sim.events.some((e) => e.t === 'bossSpawn')) dealDamage(sim, sim.boss!.index, 1e12, src);
      const d = difficultyAt(content, sim.sector.id, point(sim, levels, 2, 'iron-static'));
      expect(d.coinKeep).toBe(lootKeep(sim, 'coins'));
      for (const e of sim.events) {
        if (e.t !== 'lootFade' || e.res !== 'coins') continue;
        expect(d.coinKeep).toBe(e.keep);
        seen.fades++;
      }
      const en = sim.enemies;
      for (let i = 0; i < en.top; i++) {
        if (!en.alive[i] || en.boss[i] || en.type[i] !== content.enemies.indexOf(dummy)) continue;
        expect(en.maxHp[i]).toBeCloseTo(dummy.hp * d.hp, 9);
        expect(en.damage[i]).toBeCloseTo(dummy.damage * d.damage, 9);
        const minute = sim.tick / 3600;
        if (minute >= 1 && minute < 1.1) seen.held++;
        if (minute >= 1.1) seen.rising++;
        seen.fauna++;
        en.kill(i);
      }
    }
    // Every layer's three waves were seen (two probes: one target each), with the truce both frozen and growing again.
    expect(seen.fauna).toBeGreaterThanOrEqual(3 * 3 * 2);
    expect(seen.held).toBeGreaterThan(0);
    expect(seen.rising).toBeGreaterThan(0);
    expect(seen.fades).toBe(2);
  });

  /**
   * A group goes seven layers deep and the calculator is asked at every Núcleo's arrival: it comes with the life and the
   * damage the calculator gives (beta 1.2 S2: its damage too, with the sector's own `coreAccount` when it has one).
   */
  function coreRun(coreAccount?: NonNullable<Content['sectors'][number]['coreAccount']>): void {
    const content = tinyContent((c) => {
      fastLayers(c);
      const s = c.sectors[0]!;
      s.bossCycle = ['hive', 'hive-swarm', 'hive-queen'];
      s.deepBoss = { boss: 'echo-core', every: 3, cycle: ['echo-core', 'echo-choir'] };
      if (coreAccount) s.coreAccount = coreAccount;
    });
    const levels = [10, 30, 50];
    const sim = createSim({ seed: '31337', content, sector: content.sectors[0]!.id, coop, probes: levels.map((accountLevel) => ({ probe: content.probes[0]!.id, relics: [], accountLevel })) });
    for (const p of sim.probes) p.hp = 1e9;
    const spawned: string[] = [];
    let leave = -1;
    while (sim.layer <= 7 && sim.tick < 30 * 3600) {
      step(sim, inputs(sim, leave));
      // The team levels up as it goes deeper; the third player leaves after layer 3's Núcleo.
      const layer = sim.events.find((e) => e.t === 'layer');
      if (layer?.t === 'layer') levelTo(sim, 0, 2 + layer.layer * 3);
      const spawn = sim.events.find((e) => e.t === 'bossSpawn');
      if (spawn?.t !== 'bossSpawn') continue;
      // From layer 4 on the run is scaled for the two still in, and their average.
      const still = sim.layer >= 4 ? [10, 30] : levels;
      const at = point(sim, still, still.length);
      const d = difficultyAt(content, sim.sector.id, at);
      expect(d.core).toBe(spawn.boss);
      const core = d.cores.find((c) => c.id === spawn.boss)!;
      expect(core.deep).toBe(sim.layer % 3 === 0);
      expect(sim.enemies.maxHp[sim.boss!.index]).toBeCloseTo(core.hp, 6);
      expect(coreLifeAt(content, sim.sector.id, at, spawn.boss)).toBe(core.hp);
      // Its damage: the contact, and every attack's own damage × the same multiplier.
      const def = content.bosses.find((b) => b.id === spawn.boss)!;
      expect(sim.enemies.damage[sim.boss!.index]).toBeCloseTo(def.damage * core.damage, 9);
      expect(coreDamageAt(content, sim.sector.id, at, spawn.boss)).toBe(core.damage);
      expect(d.coreDamage).toBe(core.damage);
      spawned.push(spawn.boss);
      dealDamage(sim, sim.boss!.index, 1e15, src);
      if (sim.layer === 3) leave = 2;
    }
    expect(spawned).toEqual(['hive', 'hive-swarm', 'echo-core', 'hive-queen', 'hive', 'echo-choir', 'hive-swarm']);
    expect(sim.players).toBe(2);
  }

  test('los Núcleos: cada uno sale con la vida y el daño que da la calculadora, con su forma, el suelo de coreRise y quien se va', () => {
    coreRun();
  });

  test('los Núcleos de un sector con su propio nivel de cuenta: también su vida y su daño, el profundo incluido', () => {
    coreRun({ hpPerLevel: 0.03, hpMax: 0.75, damagePerLevel: 0.02, damageMax: 0.5 });
  });

  test('el daño del Núcleo sube con el nivel de cuenta en un sector con coreAccount, y no en uno sin él', () => {
    const at = (content: Content, level: number) => difficultyAt(content, 'signal-rift', { minute: 10, layer: 2, teamLevel: 20, accountLevels: [level], players: 1 });
    const strict = structuredClone(DEFAULT_CONTENT);
    strict.sectors.find((s) => s.id === 'signal-rift')!.coreAccount = { hpPerLevel: 0.03, hpMax: 0.75, damagePerLevel: 0.02, damageMax: 0.5 };
    expect(at(strict, 30).coreDamage / at(strict, 1).coreDamage).toBeCloseTo(1.5, 12);
    expect(at(strict, 30).cores[0]!.hp / at(strict, 1).cores[0]!.hp).toBeCloseTo(1.75, 9);
    expect(at(DEFAULT_CONTENT, 30).coreDamage).toBe(at(DEFAULT_CONTENT, 1).coreDamage);
  });

  test('en solitario, también lo que ve la partida: la fauna al salir y el Núcleo', () => {
    const content = tinyContent((c) => {
      fastLayers(c);
      c.sectors[0]!.waves = [{ at: 5, kind: 'burst', enemy: 'dummy', count: 1 }];
    });
    const sim = createSim({ seed: '9', content, sector: content.sectors[0]!.id, probes: [{ probe: content.probes[0]!.id, relics: [], accountLevel: 40 }] });
    sim.probes[0]!.hp = 1e9;
    const dummy = content.enemies.find((e) => e.id === 'dummy')!;
    let checks = 0;
    while (sim.layer <= 3) {
      step(sim, inputs(sim));
      const d = difficultyAt(content, sim.sector.id, point(sim, [40], 1));
      if (sim.events.some((e) => e.t === 'layer')) levelTo(sim, 0, sim.layer * 4);
      if (sim.events.some((e) => e.t === 'bossSpawn')) {
        expect(sim.enemies.maxHp[sim.boss!.index]).toBeCloseTo(d.cores.find((c) => c.id === d.core)!.hp, 6);
        dealDamage(sim, sim.boss!.index, 1e15, src);
        checks++;
      }
      const en = sim.enemies;
      for (let i = 0; i < en.top; i++) {
        if (!en.alive[i] || en.boss[i]) continue;
        expect(en.maxHp[i]).toBeCloseTo(dummy.hp * d.hp, 9);
        en.kill(i);
        checks++;
      }
    }
    expect(checks).toBe(6);
  });

  test('en grupo cuenta la media de los que siguen: quien se fue no está en la cuenta', () => {
    const at = (accountLevels: number[]) => difficultyAt(DEFAULT_CONTENT, 'outer-nebula', { minute: 5, layer: 2, teamLevel: 10, accountLevels, players: accountLevels.length, coop });
    // Two at 10 and 30 face what two at 20 and 20 face, and not what three with a 50 faced.
    expect(at([10, 30]).hp).toBeCloseTo(at([20, 20]).hp, 12);
    expect(at([10, 30]).hp).toBeLessThan(at([10, 30, 50]).hp);
    // The group's table: four players at level 1 are the four-player life over the solo one.
    const solo = difficultyAt(DEFAULT_CONTENT, 'outer-nebula', { minute: 5, layer: 2, teamLevel: 10, accountLevels: [1], players: 1 });
    expect(at([1, 1, 1, 1]).hp / solo.hp).toBeCloseTo(coop.enemyHp[3]!, 12);
    expect(at([1, 1, 1, 1]).damage / solo.damage).toBeCloseTo(coop.enemyDamage[3]!, 12);
  });

  test('el nivel de cuenta tiene techo: pasado hpMax, más nivel no sube nada', () => {
    const { from, hpPerLevel, hpMax } = DEFAULT_CONTENT.accountScaling;
    const at = (level: number) => difficultyAt(DEFAULT_CONTENT, 'frost-rings', { minute: 3, layer: 1, teamLevel: 1, accountLevels: [level], players: 1 });
    const top = Math.ceil(from + hpMax / hpPerLevel);
    expect(at(top).hp / at(1).hp).toBeCloseTo(1 + hpMax, 12);
    expect(at(99).hp).toBe(at(top).hp);
    expect(at(top - 1).hp).toBeLessThan(at(top).hp);
    // The Núcleos have the same ceiling, by their own weight.
    const core = (level: number) => at(level).cores[0]!.hp;
    expect(core(99) / core(1)).toBeCloseTo(1 + hpMax * DEFAULT_CONTENT.accountScaling.core, 12);
  });

  test('las monedas que sueltan los enemigos: todas hasta el minuto 30, la mitad desde el 30 y una décima desde el 45', () => {
    const keep = (minute: number) => difficultyAt(DEFAULT_CONTENT, 'outer-nebula', { minute, layer: 1, teamLevel: 1, accountLevels: [1], players: 1 }).coinKeep;
    expect(keep(29)).toBe(1);
    expect(keep(29.99)).toBe(1);
    expect(keep(30)).toBe(0.5);
    expect(keep(44)).toBe(0.5);
    expect(keep(45)).toBe(0.1);
    expect(keep(90)).toBe(0.1);
  });

  test('da cada forma del sector, las profundas marcadas, y cuál sale en esa capa', () => {
    const at = (layer: number) => difficultyAt(DEFAULT_CONTENT, 'outer-nebula', { minute: 10, layer, teamLevel: 30, accountLevels: [12], players: 1 });
    const d = at(1);
    expect(d.cores.map((c) => [c.id, c.deep])).toEqual([
      ['hive', false],
      ['hive-swarm', false],
      ['hive-queen', false],
      ['echo-core', true],
      ['echo-choir', true],
      ['echo-mirror', true],
    ]);
    expect(d.core).toBe('hive');
    expect(at(4).core).toBe('echo-core');
    expect(at(5).core).toBe(bossIdAt(DEFAULT_CONTENT.sectors[0]!, 5));
    // A sector with no deep Núcleo has only its forms.
    const rift = difficultyAt(DEFAULT_CONTENT, 'signal-rift', { minute: 10, layer: 1, teamLevel: 30, accountLevels: [12], players: 1 });
    expect(rift.cores.every((c) => !c.deep)).toBe(true);
  });

  test('no toca el contenido, da lo mismo dos veces y sigue a lo publicado', () => {
    const content = structuredClone(DEFAULT_CONTENT);
    const before = JSON.stringify(content);
    const p: DifficultyPoint = { minute: 20, layer: 3, teamLevel: 35, accountLevels: [20, 8], players: 2, anomaly: 'swarm' };
    const a = difficultyAt(content, 'hollow-reef', p);
    expect(difficultyAt(content, 'hollow-reef', p)).toEqual(a);
    expect(JSON.stringify(content)).toBe(before);
    // A sector tougher in the content is tougher here, by exactly that.
    const tougher = structuredClone(content);
    const reef = tougher.sectors.find((s) => s.id === 'hollow-reef')!;
    reef.enemyHp *= 2;
    const b = difficultyAt(tougher, 'hollow-reef', p);
    expect(b.hp).toBeCloseTo(a.hp * 2, 9);
    expect(b.cores[0]!.hp).toBeCloseTo(a.cores[0]!.hp * 2, 6);
  });

  test('un sector, una anomalía o un Núcleo que no existen se dicen', () => {
    const p: DifficultyPoint = { minute: 1, layer: 1, teamLevel: 1, accountLevels: [1], players: 1 };
    expect(() => difficultyAt(DEFAULT_CONTENT, 'nowhere', p)).toThrow(RangeError);
    expect(() => difficultyAt(DEFAULT_CONTENT, 'outer-nebula', { ...p, anomaly: 'nothing' })).toThrow(RangeError);
    expect(() => coreLifeAt(DEFAULT_CONTENT, 'outer-nebula', p, 'nobody')).toThrow(RangeError);
    expect(() => coreDamageAt(DEFAULT_CONTENT, 'outer-nebula', p, 'nobody')).toThrow(RangeError);
  });
});
