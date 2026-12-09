import { describe, expect, test } from 'vitest';
import { contentSchema, dealDamage, DEFAULT_CONTENT, fireFoeBullet, gainXp, hudSnapshot, hurtProbe, IDLE, PICKUP, type Sim, spawnEnemy, step } from '../src/index';
import { move, quietSim, run, HIT } from './fixtures';

// The Núcleo's fall (lote 1.1, SIM 1.22.0): the killing blow stops the fight. For `coreFall.seconds` nothing spawns,
// nothing hurts and nothing is hurt, a wave from the Núcleo dissolves its fauna (no loot, no split, no kill), and only
// then it bursts: the chest, the magnet and the beacon of always. The probes still move, pick up and revive meanwhile.

const src = { probe: 0, weapon: null, relic: null, element: null };
const events = (sim: Sim, t: string) => sim.events.filter((e) => e.t === t);

/** Layers of 20 s, the Núcleo's chest, nothing spawning unless asked. */
function fallSim(over?: Parameters<typeof quietSim>[0]): Sim {
  const sim = quietSim((c) => {
    c.sectors[0]!.layerSeconds = 20;
    c.sectors[0]!.drops = { ...c.sectors[0]!.drops, bossCoins: 10, bossDust: 3 };
    over?.(c);
  });
  sim.probes[0]!.hp = 1e9;
  return sim;
}
function untilBoss(sim: Sim): void {
  for (let i = 0; i < 20 * 60 + 5 && !sim.boss; i++) step(sim, [IDLE]);
}
function killBoss(sim: Sim): void {
  dealDamage(sim, sim.boss!.index, 1e9, src);
}
const dummyOf = (sim: Sim) => sim.content.enemies.find((e) => e.id === 'dummy')!;
const pickups = (sim: Sim) => {
  let n = 0;
  for (let i = 0; i < sim.pickups.top; i++) if (sim.pickups.alive[i]) n++;
  return n;
};

describe('la caída del Núcleo', () => {
  test('el golpe final la empieza: el Núcleo sale, cuenta la baja y bossDown dice dónde, quién y cuánto dura', () => {
    const sim = fallSim();
    untilBoss(sim);
    const b = sim.boss!.index;
    const x = sim.enemies.x[b]!;
    const y = sim.enemies.y[b]!;
    killBoss(sim);
    expect(sim.phase).toBe('fall');
    expect(sim.boss).toBeNull();
    expect(sim.enemies.alive[b]).toBe(0);
    expect(sim.bossKills).toBe(1);
    expect(sim.kills).toBe(1);
    expect(sim.probes[0]!.kills).toBe(1);
    expect(sim.beacon).toBeNull();
    expect(events(sim, 'bossDown')).toEqual([{ t: 'bossDown', x, y, boss: 'hive', ticks: 7 * 60 }]);
    expect(sim.fall).toEqual({ x, y, boss: 'hive', deep: false, start: sim.tick, total: 7 * 60 });
    expect(events(sim, 'beaconOpen')).toEqual([]);
  });

  test('un Núcleo profundo cae durante deepSeconds', () => {
    const sim = fallSim((c) => {
      c.sectors[0]!.deepBoss = { boss: 'hive', every: 2 };
    });
    sim.layer = 2;
    sim.loot.push({ coins: 0, dust: 0, components: 0, signals: 0 });
    untilBoss(sim);
    killBoss(sim);
    expect(sim.fall).toMatchObject({ deep: true, total: 9 * 60 });
    expect(events(sim, 'bossDown')[0]).toMatchObject({ ticks: 9 * 60 });
  });

  test('mientras cae no aparece nada, aunque toque una oleada', () => {
    const sim = fallSim((c) => {
      const s = c.sectors[0]!;
      s.spawns = [{ enemy: 'dummy', from: 0, weight: 1, group: [1, 1] }];
      s.density = { base: 3, perMinute: 0, max: 3, cap: 2000, bossFactor: 1, perLayer: 0 };
    });
    untilBoss(sim);
    killBoss(sim);
    let most = 0;
    for (let t = 0; t < 7 * 60 - 1; t++) {
      step(sim, [IDLE]);
      // The wave clears what there was; nothing new comes.
      if (t > 3 * 60) most = Math.max(most, sim.enemies.count);
    }
    expect(sim.phase).toBe('fall');
    expect(most).toBe(0);
  });

  test('mientras cae nada hace daño: ni el contacto, ni las balas, ni las explosiones avisadas, ni un golpe directo', () => {
    const sim = fallSim((c) => {
      c.coreFall = { ...c.coreFall, wave: 20 };
    });
    const p = sim.probes[0]!;
    untilBoss(sim);
    // A crowd on top of the probe, a bullet on its way and a blast warned right where it stands.
    for (let k = 0; k < 4; k++) spawnEnemy(sim, dummyOf(sim), p.x + 60 + k, p.y);
    fireFoeBullet(sim, p.x + 30, p.y, 2048, 1, 50);
    sim.blasts.push({ x: p.x, y: p.y, radius: 40, damage: 999, at: sim.tick + 30 });
    killBoss(sim);
    expect(sim.foeShots.count).toBe(0);
    expect(sim.blasts).toEqual([]);
    p.hp = 100;
    // The probe goes into the crowd, which stays (the wave is slow here): it touches it and nothing happens.
    p.x += 61;
    run(sim, 60);
    expect(sim.enemies.count).toBe(4);
    hurtProbe(sim, p, 50, HIT);
    expect(p.hp).toBe(100);
    expect(events(sim, 'hurt')).toEqual([]);
    // And nothing is hurt either.
    const e = sim.enemies.alive.findIndex((a) => a === 1);
    expect(e).toBeGreaterThanOrEqual(0);
    expect(dealDamage(sim, e, 1e9, src)).toBe(0);
    expect(sim.enemies.alive[e]).toBe(1);
  });

  test('la onda alcanza a todos según se aleja: caen sin botín, sin dividirse y sin contar como bajas', () => {
    const splitter = DEFAULT_CONTENT.enemies.find((e) => e.split)!;
    const sim = fallSim();
    const p = sim.probes[0]!;
    untilBoss(sim);
    const b = sim.boss!.index;
    const bx = sim.enemies.x[b]!;
    const by = sim.enemies.y[b]!;
    const near = spawnEnemy(sim, dummyOf(sim), bx + 100, by);
    const mid = spawnEnemy(sim, sim.content.enemies.find((e) => e.id === splitter.id)!, bx, by - 500);
    const far = spawnEnemy(sim, dummyOf(sim), bx - 5000, by);
    killBoss(sim);
    const kills = sim.kills;
    // 360 units a second: 100 units in the first 17 ticks, 500 in 84.
    run(sim, 16);
    expect(sim.enemies.alive[near]).toBe(1);
    step(sim, [IDLE]);
    expect(sim.enemies.alive[near]).toBe(0);
    expect(events(sim, 'dissolve')).toEqual([{ t: 'dissolve', x: bx, y: by, enemies: [bx + 100, by, sim.content.enemies.findIndex((e) => e.id === 'dummy')] }]);
    run(sim, 84 - 17 - 1);
    expect(sim.enemies.alive[mid]).toBe(1);
    step(sim, [IDLE]);
    expect(sim.enemies.alive[mid]).toBe(0);
    // Far beyond the wave's reach at the end: the burst takes it too.
    run(sim, 7 * 60 - 84 - 1);
    expect(sim.enemies.alive[far]).toBe(1);
    step(sim, [IDLE]);
    expect(sim.enemies.alive[far]).toBe(0);
    expect(sim.enemies.count).toBe(0);
    expect(sim.kills).toBe(kills);
    expect(p.kills).toBe(1);
    // The only pickups are the Núcleo's: its data, the chest and the magnet.
    let other = 0;
    for (let i = 0; i < sim.pickups.top; i++) if (sim.pickups.alive[i] && sim.pickups.kind[i] === PICKUP.repair) other++;
    expect(other).toBe(0);
  });

  test('no suelta botín hasta el estallido, y la baliza se abre justo a los ticks que dijo bossDown', () => {
    const sim = fallSim();
    untilBoss(sim);
    killBoss(sim);
    const at = sim.tick + 7 * 60;
    const { x, y } = sim.fall!;
    run(sim, 7 * 60 - 1);
    expect(sim.tick).toBe(at - 1);
    expect(sim.phase).toBe('fall');
    expect(pickups(sim)).toBe(0);
    expect(sim.beacon).toBeNull();
    step(sim, [IDLE]);
    expect(sim.phase).toBe('beacon');
    expect(sim.fall).toBeNull();
    expect(events(sim, 'coreBurst')).toEqual([{ t: 'coreBurst', x, y, boss: 'hive' }]);
    expect(events(sim, 'beaconOpen')).toHaveLength(1);
    const b = sim.beacon!;
    expect(b.t).toBe(60 * 60);
    expect(b.hold).toBe(0);
    let coins = 0;
    let dust = 0;
    let magnets = 0;
    for (let i = 0; i < sim.pickups.top; i++) {
      if (!sim.pickups.alive[i]) continue;
      if (sim.pickups.kind[i] === PICKUP.coin) coins += sim.pickups.value[i]!;
      if (sim.pickups.kind[i] === PICKUP.dust) dust += sim.pickups.value[i]!;
      if (sim.pickups.kind[i] === PICKUP.magnet) magnets++;
    }
    expect([coins, dust, magnets]).toEqual([10, 3, 1]);
  });

  test('mientras cae la sonda se mueve y recoge lo que hay en el suelo', () => {
    const sim = fallSim();
    const p = sim.probes[0]!;
    untilBoss(sim);
    killBoss(sim);
    const x = p.x;
    run(sim, 30, move(127, 0));
    expect(p.x).toBeGreaterThan(x + 20);
  });

  test('las cartas de subir de nivel esperan a que acabe la caída y se abren al tick siguiente del estallido', () => {
    const sim = fallSim();
    const p = sim.probes[0]!;
    untilBoss(sim);
    killBoss(sim);
    run(sim, 10);
    gainXp(sim, p, p.xpNext);
    expect(p.pendingLevels).toBe(1);
    run(sim, 7 * 60 - 10);
    expect(sim.phase).toBe('beacon');
    expect(sim.status).toBe('running');
    expect(p.offer).toBeNull();
    step(sim, [IDLE]);
    expect(sim.status).toBe('choosing');
    expect(p.offer).not.toBeNull();
  });

  test('el HUD enseña la caída con el nombre del Núcleo y cuánto le queda', () => {
    const sim = fallSim();
    untilBoss(sim);
    killBoss(sim);
    run(sim, 7 * 30);
    const hud = hudSnapshot(sim, 0);
    expect(hud.phase).toBe('fall');
    expect(hud.boss).toBeNull();
    expect(hud.fall).toEqual({ name: 'La Colmena Rota', title: 'Núcleo de la Estática', progress: 0.5 });
    run(sim, 7 * 30);
    expect(hudSnapshot(sim, 0).fall).toBeNull();
  });

  test('el contenido publicado sin coreFall trae el del código', () => {
    const { coreFall: _, ...old } = structuredClone(DEFAULT_CONTENT);
    expect(contentSchema.parse(old).coreFall).toEqual({ seconds: 7, deepSeconds: 9, wave: 360 });
  });
});

// Lote 1.1's deferred minors (A1, A4; SIM 1.24.0): the killing blow can land in the middle of a tick. Nothing fired or
// made after it in that tick (another weapon's orbs, a nova's ring, another probe's shot) may hang frozen through the
// fall, and the Static's count does not carry across it.
describe('el tick del golpe final', () => {
  const arm = (sim: Sim, p: number, ids: string[]) => {
    sim.probes[p]!.weapons = ids.map((id) => ({ id, level: 1, t: 0 }));
  };
  /** The Núcleo right by the first probe, one hit from falling. */
  const weak = (sim: Sim) => {
    const b = sim.boss!.index;
    sim.enemies.x[b] = sim.probes[0]!.x + 20;
    sim.enemies.y[b] = sim.probes[0]!.y;
    sim.enemies.hp[b] = 1;
  };

  test('lo que la sonda crea después del golpe en ese mismo tick no se queda congelado durante la caída', () => {
    const sim = fallSim();
    untilBoss(sim);
    // The ring of the nova kills it; the orbs of the next weapon would come after.
    arm(sim, 0, ['nova', 'orbit']);
    weak(sim);
    step(sim, [IDLE]);
    expect(sim.phase).toBe('fall');
    expect(sim.shots.count).toBe(0);
    expect(sim.areas.count).toBe(0);
    run(sim, 60);
    expect(sim.shots.count).toBe(0);
    expect(sim.areas.count).toBe(0);
  });

  test('después del golpe nadie más dispara en ese tick', () => {
    const sim = quietSim(
      (c) => {
        c.sectors[0]!.layerSeconds = 20;
      },
      { probes: [0, 1].map(() => ({ probe: 'lumen', relics: [] })) },
    );
    for (const p of sim.probes) p.hp = 1e9;
    for (let i = 0; i < 20 * 60 + 5 && !sim.boss; i++) step(sim, [IDLE, IDLE]);
    arm(sim, 0, ['nova']);
    arm(sim, 1, ['nova']);
    sim.probes[1]!.x = sim.probes[0]!.x + 400;
    weak(sim);
    step(sim, [IDLE, IDLE]);
    const down = sim.events.findIndex((e) => e.t === 'bossDown');
    expect(down).toBeGreaterThanOrEqual(0);
    // The killing nova's own `fire` comes after it; the second probe's never does.
    const second = sim.probes[1]!;
    expect(sim.events.slice(down).filter((e) => e.t === 'fire' && e.x === second.x && e.y === second.y)).toEqual([]);
    expect(sim.areas.count).toBe(0);
  });

  test('la cuenta de la Estática vuelve a cero al empezar la caída, y su aviso se apaga', () => {
    const sim = fallSim((c) => {
      c.stillness = { radius: 56, warn: 8, hurt: 12, damage: 0.02, growth: 0.02, max: 0.15 };
      c.sectors[0]!.layerSeconds = 30;
    });
    for (let i = 0; i < 30 * 60 + 5 && !sim.boss; i++) step(sim, [IDLE]);
    const p = sim.probes[0]!;
    // It stood still long enough to be warned.
    p.still = { x: p.x, y: p.y, t: 9 * 60 };
    killBoss(sim);
    expect(p.still).toEqual({ x: p.x, y: p.y, t: 0 });
    expect(events(sim, 'static')).toEqual([{ t: 'static', probe: 0, what: 'stop' }]);
    // After the fall it counts from zero: no harm for a while.
    run(sim, 7 * 60 + 2);
    expect(p.still.t).toBeLessThan(60);
  });
});
