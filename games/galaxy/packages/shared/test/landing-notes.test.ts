import { describe, expect, test } from 'vitest';
import { fillLandingNotes, LANDING_NOTES_CLOSE, LANDING_NOTES_OPEN, landingNoteCards, landingNoteLabel, landingNotesBlock, longDateEs, type ReleaseNote } from '../src';

// The landing's «Novedades» (beta 1.2, L1): the landing's build and the server render them with these same functions,
// so the page the server fills on each request is the one the build wrote, with the notes out at that moment.

const note = (v: string, over: Partial<ReleaseNote> = {}): ReleaseNote => ({
  id: `v${v.replace('.', '-')}-x`,
  version: v,
  date: '2026-12-05',
  title: `Título ${v}`,
  summary: `Resumen ${v}`,
  items: [1, 2, 3, 4, 5].map((i) => ({ kind: 'nuevo' as const, text: `Cambio ${v} n${i} & más` })),
  ...over,
});

describe('las tarjetas de novedades', () => {
  // The owner, 2026-12-05: the beta's notes became a single 1.0. Three or more, the newest three side by side; a lone
  // one takes the row and tells its first changes, so the section does not stand half empty.
  test('tres notas van en fila y la cuarta no sale; una sola ocupa la fila con sus primeros cambios', () => {
    const many = landingNoteCards([note('1.3'), note('1.2'), note('1.1'), note('1.0')], (v) => `v${v}`);
    expect(many).toMatch(/^<div class="notes">/);
    for (const v of ['1.3', '1.2', '1.1']) expect(many).toContain(`Título ${v}`);
    expect(many).not.toContain('Título 1.0');
    expect(many).not.toContain('<li>');
    const lone = landingNoteCards([note('1.0')], (v) => `v${v}`);
    expect(lone).toMatch(/^<div class="notes lone">/);
    expect(lone).toContain('<li>Cambio 1.0 n4 &amp; más</li>');
    expect(lone).not.toContain('n5');
  });

  test('cada tarjeta dice su versión y su día en español', () => {
    expect(longDateEs('2026-12-09')).toBe('9 de diciembre de 2026');
    expect(landingNoteLabel('1.2', '2026-12-09')).toBe('Versión 1.2, 9 de diciembre de 2026');
    expect(landingNoteCards([note('27.01', { date: '2027-01-01' }), note('1.2'), note('1.1')])).toContain('<small>Versión 27.01, 1 de enero de 2027</small>');
  });

  // The panel can correct any note: its text is the admin's, never HTML, and the server's CSP allows no inline style.
  test('el texto va escapado y sin estilos en línea', () => {
    const evil = note('1.9', { title: '<script>alert(1)</script>', summary: '" onmouseover="x', items: [{ kind: 'nuevo', text: '<img src=x onerror=y>' }] });
    for (const html of [landingNoteCards([evil]), landingNoteCards([evil, note('1.8'), note('1.7')])]) {
      expect(html).not.toMatch(/<script|<img|" onmouseover|style=|<style/);
      expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    }
  });
});

describe('el bloque de novedades de la portada', () => {
  const page = (block: string) => `<!doctype html><main><section id="novedades"><h2>Novedades</h2>${block}</section><section id="preguntas">$&</section></main>`;

  test('la portada lo lleva entre sus marcas, y se puede rellenar una y otra vez', () => {
    const built = page(landingNotesBlock([note('1.1'), note('1.0')]));
    expect(built.split(LANDING_NOTES_OPEN)).toHaveLength(2);
    expect(built.split(LANDING_NOTES_CLOSE)).toHaveLength(2);
    const now = fillLandingNotes(built, [note('27.01', { date: '2027-01-01' }), note('1.1'), note('1.0')])!;
    expect(now).toBe(page(landingNotesBlock([note('27.01', { date: '2027-01-01' }), note('1.1'), note('1.0')])));
    expect(now).toContain('Título 27.01');
    // Only the block changes: the rest of the page stays byte for byte, a `$&` in it included.
    expect(now.endsWith('<section id="preguntas">$&</section></main>')).toBe(true);
    // Filled again with fewer notes, it loses the one taken away.
    expect(fillLandingNotes(now, [note('1.1'), note('1.0')])).toBe(built);
  });

  test('un texto con patrones de reemplazo o con las marcas no rompe la página', () => {
    const built = page(landingNotesBlock([note('1.0')]));
    const tricky = note('1.5', { title: `$' $& $$ ${LANDING_NOTES_CLOSE} ${LANDING_NOTES_OPEN}` });
    const out = fillLandingNotes(built, [tricky])!;
    expect(out).toContain("$&#39; $&amp; $$ &lt;!--/notes--&gt; &lt;!--notes--&gt;");
    expect(out.split(LANDING_NOTES_OPEN)).toHaveLength(2);
    expect(fillLandingNotes(out, [note('1.0')])).toBe(built);
  });

  test('sin sus marcas, o con ellas repetidas o al revés, no se toca', () => {
    expect(fillLandingNotes('<main>sin novedades</main>', [note('1.0')])).toBeNull();
    expect(fillLandingNotes(`${LANDING_NOTES_CLOSE}x${LANDING_NOTES_OPEN}`, [note('1.0')])).toBeNull();
    expect(fillLandingNotes(`${LANDING_NOTES_OPEN}a${LANDING_NOTES_CLOSE}${LANDING_NOTES_OPEN}b${LANDING_NOTES_CLOSE}`, [note('1.0')])).toBeNull();
    expect(fillLandingNotes(`${LANDING_NOTES_OPEN}a`, [note('1.0')])).toBeNull();
  });
});
