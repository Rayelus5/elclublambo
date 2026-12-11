import { adminBalanceSchema, BALANCE_LEVEL_TOPS } from '@galaxy/shared';
import { DummyDriver, Kysely, PostgresAdapter, PostgresIntrospector, PostgresQueryCompiler, sql } from 'kysely';
import { describe, expect, test } from 'vitest';
import type { DB } from '../../src/db/schema';
import { type BalanceCauseRow, type BalanceRow, balanceCsv, bucketSql, modeSql, shapeBalance } from '../../src/admin/balance';

// «Equilibrio» (beta 1.2, E1): the panel's runs by sector and account level bucket. The database groups and takes the
// medians (integration test, CI); here, the SQL pieces and how the rows become the page's figures and its CSV.

const db = new Kysely<DB>({
  dialect: {
    createAdapter: () => new PostgresAdapter(),
    createDriver: () => new DummyDriver(),
    createIntrospector: (k) => new PostgresIntrospector(k),
    createQueryCompiler: () => new PostgresQueryCompiler(),
  },
});

const row = (over: Partial<BalanceRow>): BalanceRow => ({ sector: 'outer-nebula', bucket: null, runs: 4, players: 3, seconds: 600, depth: 2, extracted: 1, cores: 3, with_core: 2, ...over });
const SECTORS = [
  { id: 'outer-nebula', name: 'Nebulosa exterior' },
  { id: 'frost', name: 'Escarcha' },
  { id: 'signal', name: 'La Señal' },
];
const shape = (rows: BalanceRow[], causes: BalanceCauseRow[] = []) => shapeBalance({ from: '2026-12-03', to: '2026-12-09', mode: 'all', sectors: SECTORS, rows, causes });

describe('el SQL', () => {
  test('el tramo sale de los mismos topes que balanceBucketOf, sin dato primero y el último abierto', () => {
    const q = sql`select ${bucketSql} as bucket from galaxy.runs`.compile(db);
    expect(q.sql).toBe(
      "select case when account_level is null then 'none' when account_level <= 4 then '1-4' when account_level <= 9 then '5-9' when account_level <= 14 then '10-14' when account_level <= 19 then '15-19' when account_level <= 29 then '20-29' else '30' end as bucket from galaxy.runs",
    );
    expect(q.parameters).toEqual([]);
    expect(BALANCE_LEVEL_TOPS.at(-1)!.max).toBeNull();
  });

  test('el modo: todas, solo las de una sonda o solo las de grupo', () => {
    const where = (m: 'all' | 'solo' | 'coop') => sql`where true ${modeSql(m)}`.compile(db).sql;
    expect(where('all')).toBe('where true ');
    expect(where('solo')).toBe('where true and coop_run_id is null');
    expect(where('coop')).toBe('where true and coop_run_id is not null');
  });
});

describe('las cifras', () => {
  test('los sectores siguen el orden del contenido vivo, con sus nombres; uno sin partidas sale vacío', () => {
    const b = shape([row({}), row({ bucket: '1-4' }), row({ sector: 'signal' }), row({ sector: 'signal', bucket: '30' })]);
    expect(b.sectors.map((s) => [s.id, s.name])).toEqual(SECTORS.map((s) => [s.id, s.name]));
    expect(b.sectors[1]).toEqual({ id: 'frost', name: 'Escarcha', total: null, buckets: [] });
    expect(adminBalanceSchema.parse(b)).toEqual(b);
  });

  test('un sector que ya no está en el contenido va al final, con su id como nombre', () => {
    const b = shape([row({ sector: 'old-zone' }), row({ sector: 'old-zone', bucket: 'none' }), row({ sector: 'abandoned-x' })]);
    expect(b.sectors.map((s) => s.name)).toEqual(['Nebulosa exterior', 'Escarcha', 'La Señal', 'abandoned-x', 'old-zone']);
  });

  test('los tramos van en orden y «sin dato» al final, sin importar cómo lleguen', () => {
    const b = shape(['none', '30', '5-9', '1-4', '20-29'].map((bucket) => row({ bucket })));
    expect(b.sectors[0]!.buckets.map((x) => x.bucket)).toEqual(['1-4', '5-9', '20-29', '30', 'none']);
  });

  test('cuotas y medias por partida: extracciones, Núcleos por partida y partidas con alguno', () => {
    const b = shape([row({ runs: 8, players: 5, seconds: 754.5, depth: 3, extracted: 2, cores: 6, with_core: 4 })]);
    expect(b.sectors[0]!.total).toEqual({ runs: 8, players: 5, seconds: 754.5, depth: 3, extracted: 0.25, cores: 0.75, withCore: 0.5, causes: [] });
  });

  test('las medianas pueden llegar como texto o faltar', () => {
    const b = shape([row({ seconds: '61.5', depth: null })]);
    expect(b.sectors[0]!.total).toMatchObject({ seconds: 61.5, depth: 0 });
  });

  test('las 3 causas más comunes de cada grupo, de más a menos, y el total tiene las suyas', () => {
    const causes: BalanceCauseRow[] = [
      { sector: 'outer-nebula', bucket: '1-4', cause: 'shot', source: 'spitter', runs: 2 },
      { sector: 'outer-nebula', bucket: '1-4', cause: 'fauna', source: 'crawler', runs: 5 },
      { sector: 'outer-nebula', bucket: '1-4', cause: 'static', source: null, runs: 2 },
      { sector: 'outer-nebula', bucket: '1-4', cause: 'core', source: 'eco', runs: 1 },
      { sector: 'outer-nebula', bucket: null, cause: 'fauna', source: 'crawler', runs: 9 },
      { sector: 'signal', bucket: null, cause: 'blast', source: 'bomber', runs: 1 },
    ];
    const b = shape([row({}), row({ bucket: '1-4' })], causes);
    expect(b.sectors[0]!.buckets[0]!.causes).toEqual([
      { cause: 'fauna', source: 'crawler', runs: 5 },
      { cause: 'shot', source: 'spitter', runs: 2 },
      { cause: 'static', source: null, runs: 2 },
    ]);
    expect(b.sectors[0]!.total!.causes).toEqual([{ cause: 'fauna', source: 'crawler', runs: 9 }]);
    // A sector without runs in its groups never shows causes on their own.
    expect(b.sectors[2]!.total).toBeNull();
  });
});

describe('CSV', () => {
  test('una fila por sector y tramo, con el total del sector primero; los tramos no parecen fechas', () => {
    const causes: BalanceCauseRow[] = [{ sector: 'outer-nebula', bucket: '1-4', cause: 'fauna', source: 'crawler', runs: 3 }];
    const csv = balanceCsv(shape([row({}), row({ bucket: '1-4', runs: 3, players: 1, extracted: 0, cores: 0, with_core: 0 }), row({ bucket: 'none' })], causes));
    expect(csv.startsWith('\uFEFF')).toBe(true);
    const lines = csv.slice(1).trim().split('\n');
    expect(lines[0]).toBe('sector,nombre,nivel,partidas,jugadores,mediana_segundos,mediana_capa,extraccion,nucleos_por_partida,con_nucleo,causa_1,partidas_causa_1,causa_2,partidas_causa_2,causa_3,partidas_causa_3');
    expect(lines.slice(1)).toEqual([
      'outer-nebula,Nebulosa exterior,todos,4,3,600,2,0.25,0.75,0.5,,,,,,',
      'outer-nebula,Nebulosa exterior,1 a 4,3,1,600,2,0,0,0,fauna:crawler,3,,,,',
      'outer-nebula,Nebulosa exterior,sin dato,4,3,600,2,0.25,0.75,0.5,,,,,,',
    ]);
  });

  test('un nombre de sector con comas o que parece una fórmula no rompe la hoja', () => {
    const b = shapeBalance({ from: '2026-12-03', to: '2026-12-09', mode: 'solo', sectors: [{ id: 'outer-nebula', name: '=HYPERLINK("x"), sí' }], rows: [row({})], causes: [] });
    expect(balanceCsv(b).split('\n')[1]).toBe(`outer-nebula,"'=HYPERLINK(""x""), sí",todos,4,3,600,2,0.25,0.75,0.5,,,,,,`);
  });
});
