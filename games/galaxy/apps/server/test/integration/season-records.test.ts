import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { type Gift, parseConfig, tournamentRecordSchema, type TournamentState } from '@galaxy/shared';
import type { ControlledTransaction, Kysely } from 'kysely';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { runCli } from '../../src/cli';
import { createConfigService } from '../../src/config/service';
import { createDb } from '../../src/db';
import type { DB } from '../../src/db/schema';
import { allSeasons, extendSeason, importSeasons, patchScheduledSeason, saveSeasonDraft, scheduleSeason, type SeasonContext, unscheduleSeason } from '../../src/season/records';
import { recordColumns } from '../../src/tournaments/records';
import { testEnv } from '../helpers';

// Seasons as records (plan «temporadas como fichas», 2026-11-21): saved as drafts, scheduled, moved; never two at once;
// every change a revision; the first deploy imports what was live; the CLI drives it. The local DB is the user's:
// everything here runs on one transaction that is rolled back when the file ends.

let db: Kysely<DB>;
let trx: ControlledTransaction<DB>;
const actor = { id: null, label: 'test' };
const dir = mkdtempSync(join(tmpdir(), 'galaxy-seasons-'));
const file = (name: string, data: unknown) => {
  const path = join(dir, name);
  writeFileSync(path, JSON.stringify(data));
  return path;
};
const cli = async (argv: string[]) => {
  const lines: string[] = [];
  const code = await runCli(argv, { db: trx, env: testEnv(), out: (s) => lines.push(s) });
  return { code, out: lines.join('\n') };
};
const ctx: SeasonContext = { labNodes: parseConfig('lab', {}).nodes, anomalies: ['contagion', 'swarm'] };
// Far in the future, so nothing else in the database meets these windows.
const record = (id: string, startsAt: string, endsAt: string) => ({ id, name: `Prueba ${id}`, startsAt, endsAt, rules: { anomaly: 'contagion' } });
const A = record('t-a', '2091-01-31T23:00:00.000Z', '2091-02-28T23:00:00.000Z');
const B = record('t-b', '2091-02-28T23:00:00.000Z', '2091-03-31T22:00:00.000Z');

beforeAll(async () => {
  db = createDb(testEnv().DATABASE_URL, { max: 1 });
  trx = await db.startTransaction().execute();
  // Each test sees only its own seasons (only drafts can be deleted).
  await trx.updateTable('galaxy.seasons').set({ state: 'draft' }).execute();
  await trx.deleteFrom('galaxy.seasons').execute();
});
afterAll(async () => {
  await trx.rollback().execute();
  await db.destroy();
});

/** One step on a savepoint: a step that fails leaves the file's transaction usable for the next. */
async function committed<T>(fn: () => Promise<T>): Promise<T> {
  const sp = await trx.savepoint('season_step').execute();
  try {
    const out = await fn();
    await sp.releaseSavepoint('season_step').execute();
    return out;
  } catch (err) {
    await sp.rollbackToSavepoint('season_step').execute();
    throw err;
  }
}

describe('fichas de temporada', () => {
  test('un borrador se guarda con su revisión, se programa y queda en la lista', async () => {
    const saved = await committed(() => saveSeasonDraft(trx, A, ctx, actor, 'Primera'));
    expect(saved).toMatchObject({ id: 't-a', state: 'draft', version: 1 });
    const again = await committed(() => saveSeasonDraft(trx, { ...A, name: 'Prueba A bis' }, ctx, actor, 'Segunda'));
    expect(again).toMatchObject({ name: 'Prueba A bis', version: 2 });
    const scheduled = await committed(() => scheduleSeason(trx, 't-a', ctx, actor, 'A su hora'));
    expect(scheduled).toMatchObject({ state: 'scheduled', version: 3 });
    const revisions = await trx.selectFrom('galaxy.season_revisions').select(['version', 'note']).where('season', '=', 't-a').orderBy('version').execute();
    expect(revisions.map((r) => r.note)).toEqual(['Primera', 'Segunda', 'A su hora']);
    await expect(committed(() => saveSeasonDraft(trx, A, ctx, actor, 'Encima'))).rejects.toMatchObject({ code: 'season_not_draft' });
  });

  test('las revisiones no se cambian ni se borran', async () => {
    await expect(committed(() => trx.updateTable('galaxy.season_revisions').set({ note: 'otra' }).where('season', '=', 't-a').execute())).rejects.toThrow(/season_revisions_append_only|permission denied/);
  });

  test('dos temporadas programadas no se solapan; seguidas sí caben', async () => {
    await committed(() => saveSeasonDraft(trx, record('t-x', '2091-02-14T23:00:00.000Z', '2091-03-14T23:00:00.000Z'), ctx, actor, 'Solapa'));
    await expect(committed(() => scheduleSeason(trx, 't-x', ctx, actor, 'Solapa'))).rejects.toMatchObject({ code: 'season_overlap' });
    await committed(() => saveSeasonDraft(trx, B, ctx, actor, 'Seguida'));
    await expect(committed(() => scheduleSeason(trx, 't-b', ctx, actor, 'Seguida'))).resolves.toMatchObject({ state: 'scheduled' });
  });

  test('alargar una temporada empuja el inicio de la siguiente en la misma transacción', async () => {
    const moved = await committed(() => extendSeason(trx, 't-a', '2091-03-07T23:00:00.000Z', { moveNext: true }, ctx, actor, 'Una semana más', new Date('2091-02-10T00:00:00.000Z')));
    expect(moved.endsAt).toBe('2091-03-07T23:00:00.000Z');
    const b = (await allSeasons(trx)).find((s) => s.id === 't-b')!;
    expect(b.startsAt).toBe('2091-03-07T23:00:00.000Z');
    // Without moving the next one, it would overlap it.
    await expect(committed(() => extendSeason(trx, 't-a', '2091-03-14T23:00:00.000Z', { moveNext: false }, ctx, actor, 'Choca', new Date('2091-02-10T00:00:00.000Z')))).rejects.toMatchObject({ code: 'season_overlap' });
  });

  test('una temporada que ya empezó no vuelve a borrador; una futura sí', async () => {
    await expect(committed(() => unscheduleSeason(trx, 't-a', actor, 'Atrás', new Date('2091-02-10T00:00:00.000Z')))).rejects.toMatchObject({ code: 'season_started' });
    await expect(committed(() => unscheduleSeason(trx, 't-b', actor, 'Atrás', new Date('2091-02-10T00:00:00.000Z')))).resolves.toMatchObject({ state: 'draft' });
  });

  test('una ficha que no vale no se guarda y dice dónde falla', async () => {
    await expect(committed(() => saveSeasonDraft(trx, { ...A, id: 't-mal', startsAt: '2091-02-01T10:00:00.000Z' }, ctx, actor, 'Mal'))).rejects.toMatchObject({ code: 'season_invalid' });
  });
});

describe('mover el final comprueba lo que rompe (revisión de la temporada 2, 2026-11-22)', () => {
  // Years no other file uses. A step pays an event's signals: the event has to last until the season's last moment.
  const gala: Gift = { kind: 'currency', currency: 'signal:gala', amount: 3 };
  const withEvent = (endsAt: string): SeasonContext => ({ ...ctx, gifts: { cosmetics: parseConfig('cosmetics', {}), probes: ['lumen'], events: [{ id: 'gala', endsAt }] } });
  const live = withEvent('2089-03-15T23:00:00.000Z');
  const E = { ...record('t-ext', '2089-01-31T23:00:00.000Z', '2089-02-28T23:00:00.000Z'), route: { steps: [{ at: 100, gifts: [gala] }] } };
  const during = new Date('2089-02-10T00:00:00.000Z');
  /** A tournament of that season straight in its table (saved as a draft, as every one is), then in that state. */
  const tournament = async (slug: string, seasonId: string, startsAt: string, endsAt: string, state: TournamentState) => {
    const record = tournamentRecordSchema.parse({ slug, seasonId, title: `Torneo ${slug}`, startsAt, endsAt, metric: 'points' });
    await trx.insertInto('galaxy.tournaments').values(recordColumns(record)).execute();
    await trx.updateTable('galaxy.tournaments').set({ state }).where('slug', '=', slug).execute();
  };

  test('no se alarga si un regalo de la ruta deja de valer en el nuevo final', async () => {
    await committed(() => saveSeasonDraft(trx, E, live, actor, 'Con señales'));
    await committed(() => scheduleSeason(trx, 't-ext', live, actor, 'Programa'));
    // The event ends on 16 March: past it, the step would pay signals that are worth nothing.
    const refused = committed(() => extendSeason(trx, 't-ext', '2089-03-21T23:00:00.000Z', { moveNext: false }, live, actor, 'Más allá del evento', during));
    await expect(refused).rejects.toMatchObject({ code: 'season_invalid', details: { issues: [{ path: 'route.steps.0.gifts.0', message: 'gift_event_closed' }] } });
    await expect(committed(() => extendSeason(trx, 't-ext', '2089-03-07T23:00:00.000Z', { moveNext: false }, live, actor, 'Antes del evento', during))).resolves.toMatchObject({ endsAt: '2089-03-07T23:00:00.000Z' });
  });

  test('lo que ya fallaba antes de moverlo no lo frena', async () => {
    // The event was cut short after the season was scheduled: the step fails at the end it has now and at the new one.
    const cut = withEvent('2089-02-20T23:00:00.000Z');
    const moved = await committed(() => extendSeason(trx, 't-ext', '2089-03-14T23:00:00.000Z', { moveNext: false }, cut, actor, 'Una semana más', during));
    expect(moved.endsAt).toBe('2089-03-14T23:00:00.000Z');
  });

  test('no se acorta si deja fuera de sus fechas un torneo programado; un borrador no cuenta', async () => {
    await tournament('t-ext-copa', 't-ext', '2089-03-05T19:00:00.000Z', '2089-03-06T23:00:00.000Z', 'scheduled');
    await tournament('t-ext-borrador', 't-ext', '2089-03-10T19:00:00.000Z', '2089-03-12T23:00:00.000Z', 'draft');
    const cut = committed(() => extendSeason(trx, 't-ext', '2089-03-04T23:00:00.000Z', { moveNext: false }, live, actor, 'Más corta', during));
    await expect(cut).rejects.toMatchObject({ code: 'season_invalid', details: { issues: [{ path: 'endsAt', message: 'season_cuts_tournament' }] } });
    // Its end exactly at the tournament's: it still fits.
    await expect(committed(() => extendSeason(trx, 't-ext', '2089-03-06T23:00:00.000Z', { moveNext: false }, live, actor, 'Justo', during))).resolves.toMatchObject({ endsAt: '2089-03-06T23:00:00.000Z' });
  });

  test('empujar la siguiente no deja fuera un torneo suyo que ya empezó antes del nuevo inicio', async () => {
    const P = record('t-ext-p', '2090-01-31T23:00:00.000Z', '2090-02-28T23:00:00.000Z');
    const Q = record('t-ext-q', '2090-02-28T23:00:00.000Z', '2090-03-21T23:00:00.000Z');
    for (const s of [P, Q]) {
      await committed(() => saveSeasonDraft(trx, s, ctx, actor, 'Seguidas'));
      await committed(() => scheduleSeason(trx, s.id, ctx, actor, 'Seguidas'));
    }
    await tournament('t-ext-q-copa', 't-ext-q', '2090-03-02T19:00:00.000Z', '2090-03-04T23:00:00.000Z', 'running');
    const pushed = committed(() => extendSeason(trx, 't-ext-p', '2090-03-07T23:00:00.000Z', { moveNext: true }, ctx, actor, 'Una semana más', new Date('2090-02-10T00:00:00.000Z')));
    await expect(pushed).rejects.toMatchObject({ code: 'season_invalid', details: { issues: [{ path: 'endsAt', message: 'season_cuts_tournament' }] } });
    expect((await allSeasons(trx)).find((s) => s.id === 't-ext-q')?.startsAt).toBe(Q.startsAt);
  });
});

describe('la CLI de temporadas', () => {
  test('season-import guarda un borrador (también desde un lote de ops-bundle), season-schedule lo programa y season-list lo enseña', async () => {
    const r = await cli(['season-import', file('t.json', { temporada: record('t-cli', '2092-01-31T23:00:00.000Z', '2092-02-29T23:00:00.000Z') }), '--reason', 'Desde la carpeta']);
    expect(r.code, r.out).toBe(0);
    expect(r.out).toContain('borrador');
    const s = await cli(['season-schedule', 't-cli', '--reason', 'A su hora']);
    expect(s.code, s.out).toBe(0);
    const list = await cli(['season-list']);
    expect(list.out).toMatch(/t-cli\s+Prueba t-cli\s+programada/);
    expect((await cli(['season-show', 't-cli'])).out).toContain('"state": "scheduled"');
  });

  test('con temporadas como fichas, publish-config y check-config rechazan la temporada a la antigua', async () => {
    const r = await cli(['publish-config', 'season', file('s.json', { name: 'Otra' }), '--reason', 'A la antigua']);
    expect(r.code).toBe(1);
    expect(r.out).toContain('season-import');
    const c = await cli(['check-config', file('b.json', { seasonRoute: { currency: { name: 'X', perPoint: 1, dustRate: 1 } } })]);
    expect(c.code).toBe(1);
    expect(c.out).toContain('season-import');
  });

  test('check-config comprueba la temporada de un lote junto a las programadas', async () => {
    const ok = await cli(['check-config', file('ok.json', { temporada: record('t-chk', '2093-01-31T23:00:00.000Z', '2093-02-28T23:00:00.000Z') })]);
    expect(ok.out).toContain('Temporada t-chk');
    const bad = await cli(['check-config', file('bad.json', { temporada: { ...record('t-chk', '2093-01-31T23:00:00.000Z', '2093-02-28T23:00:00.000Z'), rules: { anomaly: 'no-existe' } } })]);
    expect(bad.code).toBe(1);
    expect(bad.out).toContain('season_anomaly_unknown');
  });

  // Lote 1.1 (PR7): a season with a new anomaly travels with the content that brings it (Season 3 and Escarcha). The
  // record is imported after the batch's keys are published, so it is checked over what they would leave live.
  test('check-config comprueba la temporada sobre lo que deja el lote: la anomalía nueva de su content vale', async () => {
    const anomalies = parseConfig('content', {}).anomalies;
    const content = { anomalies: [...anomalies, { ...anomalies[0]!, id: 't-frio', name: 'Frío de prueba' }] };
    const season = { ...record('t-frio', '2094-01-31T23:00:00.000Z', '2094-02-28T23:00:00.000Z'), rules: { anomaly: 't-frio' } };
    const alone = await cli(['check-config', file('solo.json', { temporada: season })]);
    expect(alone.out).toContain('season_anomaly_unknown');
    const batch = await cli(['check-config', file('lote.json', { content, temporada: season })]);
    expect(batch.out).not.toContain('season_anomaly_unknown');
    expect(batch.out).toContain('Temporada t-frio');
  });
});

describe('corregir una temporada programada (season-patch)', () => {
  test('se corrige su ruta y su nombre con revisión y auditoría; una ya empezada no cambia su inicio ni su id', async () => {
    const S = record('t-patch', '2096-01-31T23:00:00.000Z', '2096-02-28T23:00:00.000Z');
    await committed(() => saveSeasonDraft(trx, S, ctx, actor, 'Prepara'));
    await committed(() => scheduleSeason(trx, 't-patch', ctx, actor, 'Programa'));
    const started = new Date('2096-02-10T00:00:00.000Z');
    const fixed = await committed(() => patchScheduledSeason(trx, 't-patch', { ...S, name: 'Corregida', route: { currency: { name: 'Fichas', perPoint: 1, dustRate: 1 } } }, ctx, actor, 'Precio mal puesto', started));
    expect(fixed).toMatchObject({ name: 'Corregida', state: 'scheduled', version: 3 });
    expect(fixed.route.currency.name).toBe('Fichas');
    await expect(committed(() => patchScheduledSeason(trx, 't-patch', { ...S, startsAt: '2096-02-01T23:00:00.000Z' }, ctx, actor, 'Mueve', started))).rejects.toMatchObject({ code: 'season_started' });
    await expect(committed(() => patchScheduledSeason(trx, 't-patch', { ...S, id: 't-otra' }, ctx, actor, 'Otro id', started))).rejects.toMatchObject({ code: 'season_invalid' });
    const r = await cli(['season-patch', 't-patch', file('p.json', { ...S, name: 'Desde la CLI' }), '--reason', 'Otra corrección']);
    expect(r.code, r.out).toBe(0);
  });

  test('no se programa una temporada que ya acabó ni con el id de una archivada; no se alarga una que ya acabó', async () => {
    await committed(() => saveSeasonDraft(trx, record('t-past', '2020-01-31T23:00:00.000Z', '2020-02-29T23:00:00.000Z'), ctx, actor, 'Pasada'));
    await expect(committed(() => scheduleSeason(trx, 't-past', ctx, actor, 'Programa'))).rejects.toMatchObject({ code: 'season_invalid' });
    await trx.insertInto('galaxy.season_archive').values({ season: 't-used', name: 'Usada', starts_at: '2019-01-01T00:00:00.000Z', ends_at: '2019-02-01T00:00:00.000Z' }).execute();
    await committed(() => saveSeasonDraft(trx, record('t-used', '2097-01-31T23:00:00.000Z', '2097-02-28T23:00:00.000Z'), ctx, actor, 'Repite id'));
    await expect(committed(() => scheduleSeason(trx, 't-used', ctx, actor, 'Programa'))).rejects.toMatchObject({ code: 'season_invalid' });
    await expect(committed(() => extendSeason(trx, 't-a', '2091-04-30T22:00:00.000Z', { moveNext: false }, ctx, actor, 'Tarde', new Date('2091-03-20T00:00:00.000Z')))).rejects.toMatchObject({ code: 'season_invalid' });
  });

  test('una temporada programada o cerrada no se borra (solo los borradores)', async () => {
    await expect(committed(() => trx.deleteFrom('galaxy.seasons').where('id', '=', 't-a').execute())).rejects.toThrow(/seasons_keep_history|permission denied/);
  });
});

describe('la importación del primer despliegue', () => {
  test('la temporada viva pasa a ficha programada con su ruta, sus misiones y su árbol; una archivada, a cerrada', async () => {
    await trx.updateTable('galaxy.seasons').set({ state: 'draft' }).execute();
    await trx.deleteFrom('galaxy.seasons').execute();
    const base = createConfigService(trx, { ttlMs: 0 });
    const live = { id: 'imp-live', name: 'Viva', startsAt: '2094-01-31T23:00:00.000Z', endsAt: '2094-02-28T23:00:00.000Z', anomaly: 'contagion' };
    await base.publish('season', live, actor, 'Para importar');
    await base.publish('seasonRoute', { currency: { name: 'Fragmentos', perPoint: 0.5, dustRate: 3 } }, actor, 'Para importar');
    await trx
      .insertInto('galaxy.season_archive')
      .values({ season: 'imp-old', name: 'Vieja', starts_at: '2093-12-31T23:00:00.000Z', ends_at: '2094-02-10T23:00:00.000Z', closed_at: new Date('2094-01-20T00:00:00.000Z') })
      .execute();
    expect(await importSeasons(trx, base)).toBe('imported');
    const all = await allSeasons(trx);
    const viva = all.find((s) => s.id === 'imp-live')!;
    expect(viva).toMatchObject({ state: 'scheduled', startsAt: live.startsAt, endsAt: live.endsAt });
    expect(viva.route.currency.name).toBe('Fragmentos');
    expect(viva.missions).toEqual((await base.get('missions')).season);
    // Closed early: its end is cut at its close, so it does not overlap the live one.
    expect(all.find((s) => s.id === 'imp-old')).toMatchObject({ state: 'closed', endsAt: '2094-01-20T00:00:00.000Z' });
    expect(await importSeasons(trx, base)).toBe('present');
  });

  test('la temporada viva entra programada con sus fechas aunque ya estuviera en el archivo', async () => {
    await trx.updateTable('galaxy.seasons').set({ state: 'draft' }).execute();
    await trx.deleteFrom('galaxy.seasons').execute();
    const base = createConfigService(trx, { ttlMs: 0 });
    const live = { id: 'imp-arch', name: 'Archivada viva', startsAt: '2098-01-31T23:00:00.000Z', endsAt: '2098-02-28T23:00:00.000Z', anomaly: 'contagion' };
    await base.publish('season', live, actor, 'Para importar');
    await trx.insertInto('galaxy.season_archive').values({ season: 'imp-arch', name: 'Archivada viva', starts_at: live.startsAt, ends_at: live.endsAt, closed_at: new Date('2098-02-05T00:00:00.000Z') }).execute();
    expect(await importSeasons(trx, base)).toBe('imported');
    expect((await allSeasons(trx)).find((s) => s.id === 'imp-arch')).toMatchObject({ state: 'scheduled', endsAt: live.endsAt });
  });

  test('si ya hay otras fichas (un borrador o una importada a mano) pero no la viva, la importa igual', async () => {
    await trx.updateTable('galaxy.seasons').set({ state: 'draft' }).execute();
    await trx.deleteFrom('galaxy.seasons').execute();
    await committed(() => saveSeasonDraft(trx, record('t-first', '2099-03-31T22:00:00.000Z', '2099-04-30T22:00:00.000Z'), ctx, actor, 'Antes que la importación'));
    const base = createConfigService(trx, { ttlMs: 0 });
    await base.publish('season', { id: 'imp-late', name: 'Tardía', startsAt: '2099-01-31T23:00:00.000Z', endsAt: '2099-02-28T23:00:00.000Z', anomaly: 'contagion' }, actor, 'Para importar');
    expect(await importSeasons(trx, base)).toBe('imported');
    const all = await allSeasons(trx);
    expect(all.map((s) => s.id)).toEqual(expect.arrayContaining(['imp-late', 't-first']));
    expect(all.find((s) => s.id === 'imp-late')).toMatchObject({ state: 'scheduled' });
    expect(all.find((s) => s.id === 't-first')).toMatchObject({ state: 'draft' });
  });
});
