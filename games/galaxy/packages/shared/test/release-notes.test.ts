import { describe, expect, test } from 'vitest';
import { compareVersions, LAST_BETA_NOTE, nextNoteVersion, noteOut, notesOut, noteShelf, readSinceBeta, RELEASE_NOTES, releaseNoteSchema, versionLabel } from '../src';

// «Notas de versión» (plan «notas de versión»): what changed in the game, version by version, from the open beta on.
// The notes written in the code must be valid, in order (the newest first) and never repeat an id or a version.

describe('las notas de versión del código', () => {
  test('cada nota es válida', () => {
    for (const note of RELEASE_NOTES) expect(releaseNoteSchema.safeParse(note).success, note.id).toBe(true);
  });

  test('van de la más nueva a la más antigua, sin repetir versión ni id', () => {
    for (let i = 1; i < RELEASE_NOTES.length; i++) {
      const [newer, older] = [RELEASE_NOTES[i - 1]!, RELEASE_NOTES[i]!];
      expect(compareVersions(newer.version, older.version), `${newer.version} antes que ${older.version}`).toBeGreaterThan(0);
      expect(newer.date >= older.date, `${newer.id} no es anterior a ${older.id}`).toBe(true);
    }
    expect(new Set(RELEASE_NOTES.map((n) => n.id)).size).toBe(RELEASE_NOTES.length);
  });

  // The owner, 2026-12-05: the beta's 69 notes (1.0 to 1.68) become a single 1.0, the newest changes first.
  test('empiezan en la 1.0, que resume toda la beta hasta el 5 de diciembre', () => {
    const first = RELEASE_NOTES.at(-1)!;
    expect(first).toMatchObject({ version: '1.0', date: '2026-12-05' });
    expect(RELEASE_NOTES.filter((n) => n.date <= '2026-12-05')).toEqual([first]);
  });

  // The owner, 2026-12-10: «todo lo que se haga en un mismo día debe quedar en una única nota de versión».
  test('una sola nota por día', () => {
    const days = RELEASE_NOTES.map((n) => n.date);
    expect(days.filter((d, i) => days.indexOf(d) !== i)).toEqual([]);
  });

  test('los textos siguen el estilo del juego: sin punto final ni símbolos en los títulos', () => {
    for (const note of RELEASE_NOTES) {
      expect(note.title, note.id).not.toMatch(/[.·:—→]|\/\//);
      expect(note.summary, note.id).not.toMatch(/\.$/);
      for (const item of note.items) expect(item.text, note.id).not.toMatch(/\.$/);
    }
  });
});

// The owner (2026-11-14): the beta's notes under «BETA»; from 2027, year › month › vYY.NN, numbered through the year.
describe('las categorías y la numeración', () => {
  test('las 1.x son de la BETA; desde 2027 van por su año y su mes', () => {
    expect(noteShelf({ version: '1.22', date: '2026-11-13' })).toEqual({ kind: 'beta' });
    expect(noteShelf({ version: '1.40', date: '2026-12-30' })).toEqual({ kind: 'beta' });
    expect(noteShelf({ version: '27.01', date: '2027-01-02' })).toEqual({ kind: 'month', year: 2027, month: 1 });
    expect(noteShelf({ version: '27.09', date: '2027-02-14' })).toEqual({ kind: 'month', year: 2027, month: 2 });
    for (const note of RELEASE_NOTES) if (note.date < '2027-01-01') expect(noteShelf(note), note.id).toEqual({ kind: 'beta' });
  });

  test('la siguiente versión: la beta sigue con 1.x hasta 2026; en 2027 empieza en 27.01 y sigue todo el año', () => {
    expect(nextNoteVersion([], '2026-11-10')).toBe('1.0');
    expect(nextNoteVersion(['1.22', '1.9'], '2026-12-31')).toBe('1.23');
    // 1.4 and 1.5 joined the 1.3 on 2026-12-10, after some players had opened them: the next one skips their numbers.
    expect(nextNoteVersion(['1.0', '1.1', '1.2', '1.3'], '2026-12-11')).toBe('1.6');
    expect(nextNoteVersion(['1.22'], '2027-01-01')).toBe('27.01');
    expect(nextNoteVersion(['1.22', '27.01', '27.07'], '2027-02-03')).toBe('27.08');
    expect(nextNoteVersion(['27.12'], '2028-01-05')).toBe('28.01');
    expect(versionLabel('27.01')).toBe('v27.01');
    // The new ones still come after the beta's, as numbers.
    expect(compareVersions('27.01', '1.40')).toBeGreaterThan(0);
    expect(compareVersions('27.10', '27.09')).toBeGreaterThan(0);
  });
});

// Scheduled notes (lote 1.1, PR7): a note dated ahead ships in a deploy and stays hidden until its day starts in Madrid,
// so the 27.01 announcing Season 3 appears on 1 January by itself.
describe('las notas con fecha futura', () => {
  const note = (id: string, version: string, date: string) => ({ id, version, date, title: `Nota ${version}`, summary: '', items: [{ kind: 'nuevo' as const, text: 'Algo' }] });
  const list = [note('v27-01-x', '27.01', '2027-01-01'), note('v1-1-x', '1.1', '2026-12-08'), note('v1-0-x', '1.0', '2026-12-05')];

  test('salen el día de su fecha a las 00:00 de Madrid, ni un minuto antes', () => {
    // 31/12 at 23:59:59 in Madrid (22:59:59Z): still hidden; at 00:00 (23:00Z), out.
    expect(noteOut(list[0]!, new Date('2026-12-31T22:59:59.999Z'))).toBe(false);
    expect(noteOut(list[0]!, new Date('2026-12-31T23:00:00.000Z'))).toBe(true);
    expect(noteOut(list[0]!, new Date('2027-03-01T10:00:00.000Z'))).toBe(true);
    // Summer time: the day starts at 22:00Z the day before.
    expect(noteOut(note('v27-30-x', '27.30', '2027-07-01'), new Date('2027-06-30T21:59:59.000Z'))).toBe(false);
    expect(noteOut(note('v27-30-x', '27.30', '2027-07-01'), new Date('2027-06-30T22:00:00.000Z'))).toBe(true);
  });

  test('los jugadores solo leen las que ya han salido, en su orden', () => {
    expect(notesOut(list, new Date('2026-12-20T12:00:00.000Z')).map((n) => n.id)).toEqual(['v1-1-x', 'v1-0-x']);
    expect(notesOut(list, new Date('2027-01-01T00:30:00.000+01:00')).map((n) => n.id)).toEqual(['v27-01-x', 'v1-1-x', 'v1-0-x']);
    expect(notesOut(list, new Date('2026-12-06T12:00:00.000Z')).map((n) => n.id)).toEqual(['v1-0-x']);
  });

  // Against today, not a fixed day: every 1.x written after that day would otherwise count as scheduled (1.2, P1).
  test('las del código con fecha futura nunca son de la beta', () => {
    const ahead = RELEASE_NOTES.filter((n) => !noteOut(n, new Date()));
    for (const n of ahead) expect(noteShelf(n).kind, n.id).toBe('month');
  });

  // Season 3 «El Gran Frío» starts on 1 January 2027 at 00:00 in Madrid: its note is the year's first, 27.01.
  test('la 27.01 anuncia la Temporada 3 y sale sola el 1 de enero', () => {
    const n = RELEASE_NOTES.find((x) => x.version === '27.01')!;
    expect(n).toMatchObject({ id: 'v27-01-gran-frio', date: '2027-01-01' });
    expect(nextNoteVersion(RELEASE_NOTES.filter((x) => x !== n).map((x) => x.version), n.date)).toBe('27.01');
    expect(noteOut(n, new Date('2026-12-31T22:59:59.999Z'))).toBe(false);
    expect(noteOut(n, new Date('2026-12-31T23:00:00.000Z'))).toBe(true);
    expect(n.items.map((i) => i.text).join(' ')).toMatch(/El Gran Frío/);
  });
});

// The beta's numbers changed under the players' marker: «seen up to 1.68» must not hide the next 1.1.
describe('lo leído antes de juntar la beta', () => {
  test('quien había abierto la última nota de la beta ya ha leído la 1.0; quien no, todavía no', () => {
    expect(LAST_BETA_NOTE).toBe('1.68');
    expect(readSinceBeta('1.68')).toBe('1.0');
    expect(readSinceBeta('1.67')).toBeNull();
    expect(readSinceBeta('1.9')).toBeNull();
    expect(readSinceBeta(null)).toBeNull();
    expect(readSinceBeta(undefined)).toBeNull();
    expect(readSinceBeta('beta')).toBeNull();
  });
});

describe('las versiones', () => {
  test('se comparan como números, no como texto', () => {
    expect(compareVersions('1.10', '1.9')).toBeGreaterThan(0);
    expect(compareVersions('2.0', '1.12')).toBeGreaterThan(0);
    expect(compareVersions('1.4', '1.4')).toBe(0);
    expect(compareVersions('1.3', '1.4')).toBeLessThan(0);
  });

  test('una nota sin cambios, con fecha o versión mal escritas, o con un tipo desconocido no vale', () => {
    const ok = { id: 'v9-9-prueba', version: '9.9', date: '2026-12-01', title: 'Prueba', summary: '', items: [{ kind: 'nuevo', text: 'Algo' }] };
    expect(releaseNoteSchema.safeParse(ok).success).toBe(true);
    expect(releaseNoteSchema.safeParse({ ...ok, items: [] }).success).toBe(false);
    expect(releaseNoteSchema.safeParse({ ...ok, date: '1/12/2026' }).success).toBe(false);
    expect(releaseNoteSchema.safeParse({ ...ok, date: '2026-02-31' }).success).toBe(false);
    expect(releaseNoteSchema.safeParse({ ...ok, date: '2026-13-01' }).success).toBe(false);
    expect(releaseNoteSchema.safeParse({ ...ok, version: 'v9' }).success).toBe(false);
    expect(releaseNoteSchema.safeParse({ ...ok, items: [{ kind: 'secreto', text: 'x' }] }).success).toBe(false);
    expect(releaseNoteSchema.safeParse({ ...ok, id: 'Con Espacios' }).success).toBe(false);
  });
});
