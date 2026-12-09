import { randomInt, randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { LANDING_NOTES_CLOSE, LANDING_NOTES_OPEN } from '@galaxy/shared';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { NOTES_TTL_MS } from '../../src/landing';
import { testApp } from '../helpers';

// The landing's «Novedades» from the database (beta 1.2, L1): the home shows the notes the players read at each moment
// (`releaseNotes`), so the panel's hides reach it, and a note dated ahead shows on its day with no deploy. The clock is
// the app's, moved past the minute the page is kept.

const INDEX = `<!doctype html><title>Galaxy Survivor</title><section id="novedades">${LANDING_NOTES_OPEN}<p>de la compilación</p>${LANDING_NOTES_CLOSE}</section>`;
const DAY = 86_400_000;
const madrid = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid', year: 'numeric', month: '2-digit', day: '2-digit' });
let offset = 0;
let landing: string;
let ctx: Awaited<ReturnType<typeof testApp>>;
const ids: string[] = [];

beforeAll(async () => {
  landing = mkdtempSync(join(tmpdir(), 'galaxy-landing-notes-'));
  writeFileSync(join(landing, 'index.html'), INDEX);
  writeFileSync(join(landing, 'routes.json'), JSON.stringify({ files: [{ route: '/', file: 'index.html', type: 'text/html; charset=utf-8' }] }));
  ctx = await testApp({ env: { LANDING_DIST: landing }, now: () => new Date(Date.now() + offset) });
});
afterAll(async () => {
  if (ids.length) await ctx.db.deleteFrom('galaxy.release_notes').where('id', 'in', ids).execute();
  await ctx.close();
  rmSync(landing, { recursive: true, force: true });
});

/** A note of the panel, above every other version so it is among the landing's three. */
async function panelNote(date: string, title: string): Promise<string> {
  const id = `portada-${randomUUID().slice(0, 8)}`;
  ids.push(id);
  const version = `${randomInt(5000, 9000)}.${randomInt(0, 999)}`;
  await ctx.db
    .insertInto('galaxy.release_notes')
    .values({ id, version, date, title, summary: 'Lo que cambia', items: JSON.stringify([{ kind: 'nuevo', text: 'Algo' }]), hidden: false, updated_by: null, updated_at: new Date() })
    .execute();
  return id;
}
const home = async () => (await ctx.app.inject({ method: 'GET', url: '/' })).body;
const later = (ms: number) => {
  offset += ms;
};

test('la portada enseña las notas visibles de cada momento: sin la que se oculta, y la de mañana desde mañana', async () => {
  const today = madrid.format(new Date());
  const tomorrow = madrid.format(new Date(Date.now() + DAY));
  const shown = await panelNote(today, 'Nota de hoy para la portada');
  await panelNote(tomorrow, 'Nota de mañana para la portada');
  const now = await home();
  expect(now).toContain('Nota de hoy para la portada');
  expect(now).not.toContain('Nota de mañana para la portada');
  expect(now).not.toContain('de la compilación');

  // Hidden in the panel: gone once the minute the page is kept is over.
  await ctx.db.updateTable('galaxy.release_notes').set({ hidden: true }).where('id', '=', shown).execute();
  later(NOTES_TTL_MS + 1000);
  expect(await home()).not.toContain('Nota de hoy para la portada');

  // Tomorrow, with no deploy, the note dated then is out.
  later(DAY);
  expect(await home()).toContain('Nota de mañana para la portada');
});
