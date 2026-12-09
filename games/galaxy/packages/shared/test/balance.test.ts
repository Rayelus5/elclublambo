import { expect, test } from 'vitest';
import { adminBalanceQuerySchema, adminBalanceSchema, BALANCE_BUCKETS, balanceBucketOf, balanceRange } from '../src/index';

// «Equilibrio» (beta 1.2, E1): runs grouped by sector and account level bucket, over a range of UTC days.

test('cada nivel de cuenta cae en su tramo, y sin nivel en «sin dato»', () => {
  const cases: [number | null | undefined, string][] = [
    [1, '1-4'],
    [4, '1-4'],
    [5, '5-9'],
    [9, '5-9'],
    [10, '10-14'],
    [14, '10-14'],
    [15, '15-19'],
    [19, '15-19'],
    [20, '20-29'],
    [29, '20-29'],
    [30, '30'],
    [null, 'none'],
    [undefined, 'none'],
  ];
  for (const [level, bucket] of cases) expect(balanceBucketOf(level), String(level)).toBe(bucket);
});

test('un nivel por encima del 30 cuenta como el 30, y uno raro no rompe nada', () => {
  expect(balanceBucketOf(31)).toBe('30');
  expect(balanceBucketOf(99)).toBe('30');
  expect(balanceBucketOf(0)).toBe('1-4');
  expect(balanceBucketOf(Number.NaN)).toBe('none');
});

test('los tramos van en orden, con «sin dato» al final', () => {
  expect(BALANCE_BUCKETS).toEqual(['1-4', '5-9', '10-14', '15-19', '20-29', '30', 'none']);
});

test('sin fechas, los últimos 7 días contando hoy (UTC); con una sola, la otra se completa', () => {
  const now = new Date('2026-12-09T23:30:00Z');
  expect(balanceRange({}, now)).toEqual({ from: '2026-12-03', to: '2026-12-09' });
  expect(balanceRange({ to: '2026-11-30' }, now)).toEqual({ from: '2026-11-24', to: '2026-11-30' });
  expect(balanceRange({ from: '2026-12-01' }, now)).toEqual({ from: '2026-12-01', to: '2026-12-09' });
  expect(balanceRange({ from: '2026-12-05', to: '2026-12-05' }, now)).toEqual({ from: '2026-12-05', to: '2026-12-05' });
});

test('un rango al revés o de más de un año no vale', () => {
  const now = new Date('2026-12-09T12:00:00Z');
  expect(balanceRange({ from: '2026-12-08', to: '2026-12-01' }, now)).toBeNull();
  expect(balanceRange({ from: '2025-01-01', to: '2026-12-09' }, now)).toBeNull();
  expect(balanceRange({ from: '2025-12-09', to: '2026-12-09' }, now)).toEqual({ from: '2025-12-09', to: '2026-12-09' });
});

test('la consulta: modo por defecto «all», fechas de día y nada más', () => {
  expect(adminBalanceQuerySchema.parse({})).toEqual({ mode: 'all' });
  expect(adminBalanceQuerySchema.parse({ from: '2026-12-01', to: '2026-12-07', mode: 'coop' })).toEqual({ from: '2026-12-01', to: '2026-12-07', mode: 'coop' });
  for (const bad of [{ mode: 'duo' }, { from: '2026-13-01' }, { from: '2026-02-30' }, { to: '7/12/2026' }, { period: '7d' }]) {
    expect(adminBalanceQuerySchema.safeParse(bad).success, JSON.stringify(bad)).toBe(false);
  }
});

test('la respuesta: cuotas entre 0 y 1 y como mucho 3 causas por grupo', () => {
  const group = { runs: 4, players: 3, seconds: 600, depth: 2.5, extracted: 0.5, cores: 0.75, withCore: 0.5, causes: [{ cause: 'fauna', source: 'crawler', runs: 2 }] };
  const ok = { from: '2026-12-03', to: '2026-12-09', mode: 'all', sectors: [{ id: 'outer-nebula', name: 'Nebulosa exterior', total: group, buckets: [{ bucket: '1-4', ...group }] }] };
  expect(adminBalanceSchema.parse(ok)).toEqual(ok);
  expect(adminBalanceSchema.safeParse({ ...ok, sectors: [{ ...ok.sectors[0], total: { ...group, extracted: 1.5 } }] }).success).toBe(false);
  const four = Array.from({ length: 4 }, (_, i) => ({ cause: 'shot', source: `e${i}`, runs: 1 }));
  expect(adminBalanceSchema.safeParse({ ...ok, sectors: [{ ...ok.sectors[0], total: { ...group, causes: four } }] }).success).toBe(false);
  expect(adminBalanceSchema.safeParse({ ...ok, sectors: [{ ...ok.sectors[0], total: null, buckets: [] }] }).success).toBe(true);
});
