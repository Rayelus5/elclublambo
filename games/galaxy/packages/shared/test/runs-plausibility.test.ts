import fc from 'fast-check';
import { describe, expect, test } from 'vitest';
import { checkRun, parseConfig, type RunClaim } from '../src/index';

// Plausibility of a finished run (GDD §14.7): the client simulates, so the server checks that the claim could have
// happened. A suspicious run is flagged (it will not score) and its loot is clipped to what was possible.

const cfg = parseConfig('runs', {});
const ctx = { wallSeconds: 7 * 60, layerSeconds: 300, cfg, logTicks: 6 * 3600 - 30 };
const claim = (over: Partial<RunClaim> = {}): RunClaim => ({
  outcome: 'extracted',
  ticks: 6 * 3600,
  depth: 1,
  kills: 600,
  bossKills: 1,
  level: 14,
  loot: [{ coins: 40, dust: 15 }],
  hash: '0123456789abcdef',
  ...over,
});

describe('una partida normal', () => {
  test('no lleva banderas y conserva su botín', () => {
    expect(checkRun(claim(), ctx)).toEqual({ flags: [], claim: claim(), penalized: false });
  });

  test('morir en la capa 2 antes de su jefe es normal', () => {
    const c = claim({ outcome: 'died', ticks: 9 * 3600, depth: 2, bossKills: 1, loot: [{ coins: 40, dust: 15 }, { coins: 20, dust: 5 }] });
    expect(checkRun(c, { ...ctx, wallSeconds: 10 * 60, logTicks: 9 * 3600 }).flags).toEqual([]);
  });
});

describe('banderas', () => {
  test('más tiempo de juego que tiempo real', () => {
    expect(checkRun(claim(), { ...ctx, wallSeconds: 5 * 60 }).flags).toContain('too_fast');
  });

  test('más profundidad de la que da el tiempo', () => {
    expect(checkRun(claim({ depth: 3, bossKills: 3, loot: [claim().loot[0]!, claim().loot[0]!, claim().loot[0]!] }), ctx).flags).toContain('depth_vs_time');
  });

  test('demasiadas bajas por minuto', () => {
    expect(checkRun(claim({ kills: 6 * cfg.caps.killsPerMinute + 51 }), ctx).flags).toContain('kills_rate');
  });

  test('jefes que no cuadran con la capa o con la extracción', () => {
    expect(checkRun(claim({ bossKills: 2 }), ctx).flags).toContain('boss_kills');
    expect(checkRun(claim({ bossKills: 0 }), ctx).flags).toContain('boss_kills');
    expect(checkRun(claim({ outcome: 'died', ticks: 9 * 3600, depth: 2, bossKills: 0, loot: [claim().loot[0]!, claim().loot[0]!] }), { ...ctx, wallSeconds: 600 }).flags).toContain('boss_kills');
  });

  test('una grabación que va más allá del final', () => {
    expect(checkRun(claim(), { ...ctx, logTicks: 6 * 3600 + 1 }).flags).toContain('log_mismatch');
  });

  test('botín imposible: se marca y se recorta a su tope', () => {
    const r = checkRun(claim({ kills: 100, loot: [{ coins: 10_000, dust: 9_000 }] }), ctx);
    expect(r.flags).toContain('loot_cap');
    // Tope: 100 × 0,25 + 1 × 30 + 5 = 60 monedas; 100 × 0,12 + 1 × 10 + 6 min × 30 (objetos rotos) + 5 = 207 de polvo.
    expect(r.claim.loot).toEqual([{ coins: 60, dust: 207, components: 0 }]);
  });

  test('más componentes de los que caben en el tiempo: se marca y se recortan', () => {
    // 6 minutos × 20 + 2 = 122 componentes como mucho.
    const r = checkRun(claim({ loot: [{ coins: 40, dust: 15, components: 500 }] }), ctx);
    expect(r.flags).toContain('loot_cap');
    expect(r.claim.loot[0]!.components).toBe(122);
    expect(checkRun(claim({ loot: [{ coins: 40, dust: 15, components: 30 }] }), ctx).flags).toEqual([]);
  });

  test('el botín recortado nunca supera el tope, capa a capa incluida', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 5000 }),
        fc.array(fc.record({ coins: fc.integer({ min: 0, max: 100_000 }), dust: fc.integer({ min: 0, max: 100_000 }) }), { minLength: 1, maxLength: 5 }),
        (kills, loot) => {
          const depth = loot.length;
          const c = claim({ kills, depth, bossKills: depth, loot, ticks: depth * 400 * 60 });
          const r = checkRun(c, { ...ctx, wallSeconds: depth * 500, logTicks: null });
          const coins = r.claim.loot.reduce((a, l) => a + l.coins, 0);
          const dust = r.claim.loot.reduce((a, l) => a + l.dust, 0);
          const minutes = (depth * 400) / 60;
          return coins <= kills * 0.25 + depth * 30 + 5 && dust <= kills * 0.12 + depth * 10 + minutes * 30 + 5 && r.claim.loot.every((l, i) => l.coins <= loot[i]!.coins);
        },
      ),
      { numRuns: 300 },
    );
  });
});

describe('una reclamación imposible se recorta a lo que pudo pasar', () => {
  // The review's forged finish: one minute after the start, layer 999, ten million kills and all loot in the last layer.
  const forged = (): RunClaim =>
    claim({
      ticks: 60 * 60,
      depth: 999,
      kills: 10_000_000,
      bossKills: 999,
      loot: Array.from({ length: 999 }, (_, i) => (i === 998 ? { coins: 10_000_000, dust: 10_000_000 } : { coins: 0, dust: 0 })),
    });

  test('la profundidad, las bajas y los jefes se recortan al tiempo real y el botín de capas de más se pierde', () => {
    const r = checkRun(forged(), { ...ctx, wallSeconds: 60, logTicks: 0 });
    expect(r.flags).toEqual(expect.arrayContaining(['depth_vs_time', 'kills_rate']));
    expect(r.claim.depth).toBe(1);
    expect(r.claim.loot).toEqual([{ coins: 0, dust: 0, components: 0 }]);
    expect(r.claim.bossKills).toBe(1);
    expect(r.claim.kills).toBe(cfg.caps.killsPerMinute + 50);
    expect(r.penalized).toBe(true);
  });

  test('el tiempo de juego se recorta al tiempo real con su margen', () => {
    const r = checkRun(claim({ ticks: 60 * 3600, depth: 1 }), { ...ctx, wallSeconds: 100 });
    expect(r.flags).toContain('too_fast');
    expect(r.claim.ticks).toBe((100 + cfg.caps.slackSeconds) * 60);
  });

  test('solo las banderas de trampa castigan: un botín recortado a su tope no', () => {
    expect(checkRun(claim(), ctx).penalized).toBe(false);
    expect(checkRun(claim({ kills: 100, loot: [{ coins: 10_000, dust: 9_000 }] }), ctx).penalized).toBe(false);
    expect(checkRun(claim(), { ...ctx, logTicks: 6 * 3600 + 1 }).penalized).toBe(true);
  });

  test('ninguna reclamación pasa de lo que cabe en su tiempo real', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 999 }),
        fc.integer({ min: 0, max: 60 * 3600 * 24 }),
        fc.integer({ min: 0, max: 10_000_000 }),
        fc.integer({ min: 0, max: 999 }),
        fc.integer({ min: 0, max: 24 * 3600 }),
        (depth, ticks, kills, bossKills, wall) => {
          const loot = Array.from({ length: depth }, () => ({ coins: 1000, dust: 1000 }));
          const r = checkRun(claim({ depth, ticks, kills, bossKills, loot }), { ...ctx, wallSeconds: wall, logTicks: null });
          const real = Math.min(ticks, (wall + cfg.caps.slackSeconds) * 60);
          return (
            r.claim.ticks <= real &&
            r.claim.depth <= 1 + Math.floor(real / (300 * 60)) &&
            r.claim.loot.length === r.claim.depth &&
            r.claim.kills <= cfg.caps.killsPerMinute * (real / 3600) + 50 &&
            r.claim.bossKills <= r.claim.depth
          );
        },
      ),
      { numRuns: 400 },
    );
  });
});

describe('maldición y ritmo de bajas (revisión final de M3b-1)', () => {
  test('una partida honrada con la Señal de la Estática al máximo (unas 750 bajas por minuto) no se marca como trampa', () => {
    const minutes = 30;
    const c = claim({ ticks: minutes * 3600, kills: 750 * minutes, depth: 6, bossKills: 6, loot: Array.from({ length: 6 }, () => ({ coins: 10, dust: 5 })) });
    const r = checkRun(c, { ...ctx, wallSeconds: minutes * 60 + 30, logTicks: null });
    expect(r.flags).not.toContain('kills_rate');
  });
});

// SIM 1.10.0: the abandoned satellites' signals ride the claim untouched (the server bounds them by the run's seed).
test('al recortar el botín, las señales de satélite se conservan', () => {
  const r = checkRun(claim({ loot: [{ coins: 999_999, dust: 15, signals: 1 }] }), ctx);
  expect(r.flags).toContain('loot_cap');
  expect(r.claim.loot[0]!.signals).toBe(1);
});

test('las señales de capas a las que no le dio tiempo de llegar se quedan fuera con ellas', () => {
  const r = checkRun(claim({ depth: 3, bossKills: 3, loot: [{ coins: 40, dust: 15 }, { coins: 1, dust: 1, signals: 1 }, { coins: 1, dust: 1, signals: 1 }] }), ctx);
  expect(r.claim.depth).toBeLessThan(3);
  expect(r.claim.loot.reduce((n, l) => n + (l.signals ?? 0), 0)).toBeLessThan(2);
});

// In-run events (2026-11-16): their loot is bounded from the run's seed (`eventLootUpTo`), and the server adds that bound
// to the caps — an honest run that looted its events is never cut, a forged one still is.
describe('el botín de los eventos', () => {
  test('con el límite de sus eventos, el botín de más no se recorta', () => {
    // 600 kills, a Core and 6 minutes allow 185 coins; the run's events dropped 60 more.
    const heavy = claim({ loot: [{ coins: 200, dust: claim().loot[0]!.dust, components: 0 }] });
    expect(checkRun(heavy, ctx).flags).toContain('loot_cap');
    expect(checkRun(heavy, { ...ctx, bonus: () => ({ coins: 60, dust: 20, components: 5 }) }).flags).not.toContain('loot_cap');
  });

  test('por encima de ese límite sí se recorta', () => {
    const forged = claim({ loot: [{ coins: claim().loot[0]!.coins + 500, dust: claim().loot[0]!.dust, components: 0 }] });
    expect(checkRun(forged, { ...ctx, bonus: () => ({ coins: 60, dust: 20, components: 5 }) }).flags).toContain('loot_cap');
  });

  test('el límite se pide con la profundidad que cabe en el tiempo real, no con la que dice el cliente', () => {
    const asked: number[] = [];
    checkRun(claim({ depth: 9, bossKills: 9, loot: Array.from({ length: 9 }, () => ({ coins: 1, dust: 1 })) }), {
      ...ctx,
      bonus: (depth) => {
        asked.push(depth);
        return { coins: 0, dust: 0, components: 0 };
      },
    });
    expect(asked).toEqual([2]);
  });
});


// Rewards at the level cap (SIM 1.28.0): what the cards gave travels apart in `capLoot` (and inside the bags). The
// server bounds it by the level and the time (`capLootUpTo`) and lets it through the loot caps.
describe('lo ganado al máximo de nivel', () => {
  const bound = { picks: 4, coins: 40, dust: 60, components: 20, signals: 1 };
  const capCtx = { ...ctx, capLoot: () => bound };
  // A run whose kills alone allow 600 × coinsPerKill: its bag holds that and the cards' coins on top.
  const base = claim().loot[0]!;
  const withCards = (cap: NonNullable<RunClaim['capLoot']>) => claim({ loot: [{ ...base, coins: base.coins + cap.coins, dust: base.dust + cap.dust, components: cap.components, signals: cap.signals }], capLoot: cap });

  test('lo honrado pasa sin banderas y sin recortes', () => {
    const c = withCards({ picks: 3, coins: 25, dust: 30, components: 9, signals: 1 });
    expect(checkRun(c, capCtx)).toEqual({ flags: [], claim: c, penalized: false });
  });

  test('las tarjetas cuentan para los topes del botín: lo que dan las bajas y el tiempo, más lo suyo, no se recorta', () => {
    // A bag exactly at what 600 kills, its Núcleo and 6 minutes allow, plus the cards' coins and components on top.
    const coins = Math.floor(600 * cfg.caps.coinsPerKill + cfg.caps.bossCoins + 5) + 40;
    const components = Math.floor(6 * cfg.caps.componentsPerMinute + 2) + 20;
    const full = claim({ loot: [{ coins, dust: base.dust, components }], capLoot: { picks: 4, coins: 40, dust: 0, components: 20, signals: 0 } });
    const out = checkRun(full, capCtx);
    expect(out.flags).toEqual([]);
    expect(out.claim.loot[0]).toEqual({ coins, dust: base.dust, components });
    // Without the cards' bound the same bag is clipped.
    expect(checkRun(full, ctx).flags).toEqual(expect.arrayContaining(['cap_loot', 'loot_cap']));
  });

  test('más de lo posible se recorta a lo posible y lleva la bandera, sin castigar la partida', () => {
    const forged = withCards({ picks: 9, coins: 90, dust: 135, components: 45, signals: 2 });
    const out = checkRun(forged, capCtx);
    expect(out.flags).toContain('cap_loot');
    expect(out.penalized).toBe(false);
    expect(out.claim.capLoot).toEqual({ picks: 4, coins: 40, dust: 60, components: 20, signals: 1 });
  });
});
