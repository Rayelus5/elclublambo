import { TUTORIAL_TIPS, type TutorialView } from '@galaxy/shared';
import { act, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { useState } from 'react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { copy } from '../src/copy/es';
import { parseRich } from '../src/perkins/rich';
import { richPlain } from '../src/perkins/RichText';
import { setPrefs } from '../src/settings/prefs';
import { TipHost } from '../src/tour/TipHost';
import { TIPS, tipFor } from '../src/tour/tips';
import { jsonResponse, locationOf, mockApi, renderAt } from './render';

// PERKINS's tips (tutorial v2, delivery F): out of the tour, the first visit to a screen brings one or two cards
// pointed at what matters there; «Entendido» keeps them as seen on the server, for good. Never during the tour, never
// over another window.
beforeEach(() => setPrefs({ motion: 'reduced' }));
afterEach(() => {
  vi.unstubAllGlobals();
  setPrefs({ motion: 'system' });
});

const t = copy.tour.tips;
const me = { id: 'a1', username: 'veterana', roles: [] };
const plain = (text: string) => richPlain(parseRich(text));

function api(over: Partial<TutorialView> = {}, puts: unknown[] = []) {
  const view: TutorialView = { status: 'done', chapter: 'done', gift: 0, step: null, rush: false, tips: [], stationOffer: false, replay: null, ...over };
  return mockApi({
    'GET /galaxy/api/auth/me': () => jsonResponse(200, me),
    'GET /galaxy/api/tutorial': () => jsonResponse(200, view),
    'PUT /galaxy/api/tutorial': (body) => {
      puts.push(body);
      const b = body as { action: string; id?: string };
      // As the server answers: a tip seen, the offer answered (a replay starts the station chapter).
      if (b.action === 'tip') return jsonResponse(200, { ...view, tips: [...view.tips, b.id] });
      if (b.action === 'offer') return jsonResponse(200, { ...view, stationOffer: false });
      if (b.action === 'replay') return jsonResponse(200, { ...view, status: 'active', chapter: 'station', replay: 'station', stationOffer: false });
      return jsonResponse(200, view);
    },
  });
}

/** A screen with the mark its tip points at, and the tips over it. */
function at(path: string, mark: string) {
  return renderAt(path, {
    [path]: (
      <>
        <section data-tour={mark}>{mark}</section>
        <TipHost />
      </>
    ),
  });
}
const tip = () => screen.findByRole('dialog', { name: t.name }, { timeout: 2000 });
/** The tip's card under any role (docked over another window it is a region, not a dialog). */
const shown = () => document.querySelector('.tour-card');
const wait = (ms: number) => act(() => new Promise((r) => setTimeout(r, ms)));

test('la primera vez que abres el Taller, PERKINS te da su consejo, y con «Entendido» queda visto', async () => {
  const puts: unknown[] = [];
  api({}, puts);
  at('/taller', 'workshop-upgrade');
  const card = await tip();
  expect(within(card).getByText(t.label)).toBeInTheDocument();
  expect(within(card).getByText(plain(t.taller[0]!), { selector: '.sr-only' })).toBeInTheDocument();
  // A tip is not the tutorial: nothing to skip.
  expect(within(card).queryByRole('button', { name: copy.tour.skip })).toBeNull();
  await userEvent.click(within(card).getByRole('button', { name: t.gotIt }));
  await vi.waitFor(() => expect(puts).toEqual([{ action: 'tip', id: 'taller' }]));
  expect(shown()).toBeNull();
});

// Beta 1.2, G2: a screen's tip ends with «Más en la Guía», straight to the section that explains it; following it
// counts as seen.
test('«Más en la Guía» lleva a la sección de la Guía y da el consejo por visto', async () => {
  const puts: unknown[] = [];
  api({}, puts);
  at('/taller', 'workshop-upgrade');
  const card = await tip();
  const more = within(card).getByRole('link', { name: t.more });
  expect(more).toHaveAttribute('href', '/guia/sondas/niveles');
  await userEvent.click(more);
  await vi.waitFor(() => expect(puts).toEqual([{ action: 'tip', id: 'taller' }]));
  expect(locationOf(screen.getByTestId('location')).pathname).toBe('/guia/sondas/niveles');
});

test('un consejo ya visto no vuelve a salir', async () => {
  api({ tips: ['taller'] });
  at('/taller', 'workshop-upgrade');
  await wait(900);
  expect(shown()).toBeNull();
});

test('durante el tutorial no hay consejos', async () => {
  api({ status: 'active', chapter: 'hangar' });
  at('/taller', 'workshop-upgrade');
  await wait(900);
  expect(shown()).toBeNull();
});

test('espera a que su pantalla dibuje lo que señala y a que no haya otra ventana abierta', async () => {
  api();
  // A season screen still loading (its mark comes later) with another window open over it.
  function Season() {
    const [loaded, setLoaded] = useState(false);
    const [other, setOther] = useState(true);
    return (
      <>
        {loaded ? <section data-tour="season-score" /> : null}
        <button type="button" onClick={() => setLoaded(true)}>
          Cargar
        </button>
        {other ? (
          <div role="dialog" aria-label="Otra ventana">
            <button type="button" onClick={() => setOther(false)}>
              Cerrar
            </button>
          </div>
        ) : null}
        <TipHost />
      </>
    );
  }
  renderAt('/temporada', { '/temporada': <Season /> });
  await wait(900);
  expect(shown()).toBeNull();
  await userEvent.click(screen.getByRole('button', { name: 'Cargar' }));
  await wait(900);
  expect(shown()).toBeNull();
  await userEvent.click(screen.getByRole('button', { name: 'Cerrar' }));
  expect(await tip()).toBeInTheDocument();
});

test('el Colisionador tiene dos tarjetas: «Siguiente» y luego «Entendido», y solo entonces queda visto', async () => {
  const puts: unknown[] = [];
  api({}, puts);
  at('/coleccion', 'collider-actions');
  let card = await tip();
  expect(within(card).getByText(plain(t.colisionador[0]!), { selector: '.sr-only' })).toBeInTheDocument();
  await userEvent.click(within(card).getByRole('button', { name: copy.tour.next }));
  card = await tip();
  expect(within(card).getByText(plain(t.colisionador[1]!), { selector: '.sr-only' })).toBeInTheDocument();
  expect(puts).toEqual([]);
  await userEvent.click(within(card).getByRole('button', { name: t.gotIt }));
  await vi.waitFor(() => expect(puts).toEqual([{ action: 'tip', id: 'colisionador' }]));
});

test('Escape también lo da por visto', async () => {
  const puts: unknown[] = [];
  api({}, puts);
  at('/planetario', 'planetarium-dome');
  await tip();
  await userEvent.keyboard('{Escape}');
  await vi.waitFor(() => expect(puts).toEqual([{ action: 'tip', id: 'planetario' }]));
});

// The veterans' offer (delivery G): one who finished or skipped the tutorial before the new station chapter is asked
// once, on the title screen.
const offer = copy.tour.offer;
const offered = () => screen.findByRole('dialog', { name: offer.name }, { timeout: 2000 });

test('a quien ya hizo el tutorial, PERKINS le ofrece la estación nueva en el inicio: «Ver» la empieza allí', async () => {
  const puts: unknown[] = [];
  api({ stationOffer: true }, puts);
  at('/', 'play');
  const card = await offered();
  expect(within(card).getByText(offer.label)).toBeInTheDocument();
  expect(within(card).getByText(plain(offer.text), { selector: '.sr-only' })).toBeInTheDocument();
  await userEvent.click(within(card).getByRole('button', { name: offer.see }));
  await vi.waitFor(() => expect(puts).toEqual([{ action: 'replay', chapter: 'station' }]));
  expect(locationOf(screen.getByTestId('location')).pathname).toBe('/estacion');
});

test('«Ahora no» lo guarda y no vuelve a preguntar', async () => {
  const puts: unknown[] = [];
  api({ stationOffer: true }, puts);
  at('/', 'play');
  await userEvent.click(within(await offered()).getByRole('button', { name: offer.later }));
  await vi.waitFor(() => expect(puts).toEqual([{ action: 'offer', answer: 'later' }]));
  expect(shown()).toBeNull();
});

test('sin oferta pendiente, o fuera del inicio, no pregunta nada', async () => {
  api({ stationOffer: false });
  const first = at('/', 'play');
  await wait(900);
  expect(shown()).toBeNull();
  first.unmount();
  api({ stationOffer: true, tips: ['taller'] });
  at('/taller', 'workshop-upgrade');
  await wait(900);
  expect(shown()).toBeNull();
});

// The registry against the game: every tip the server knows has its screen, and the mark it points at is drawn there.
const SRC = join(__dirname, '../src');
function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? sources(p) : /\.tsx?$/.test(f) ? [readFileSync(p, 'utf8')] : [];
  });
}

test('cada consejo del servidor tiene su pantalla, su marca dibujada en el juego y textos sin cifras del admin', () => {
  expect(TIPS.map((x) => x.id).sort()).toEqual([...TUTORIAL_TIPS].sort());
  expect(new Set(TIPS.map((x) => x.route)).size).toBe(TIPS.length);
  const code = sources(SRC).join('\n');
  for (const x of TIPS) {
    expect(x.cards.length, x.id).toBeGreaterThanOrEqual(1);
    expect(x.cards.length, x.id).toBeLessThanOrEqual(2);
    for (const c of x.cards) {
      expect(code, `${x.id}: data-tour="${c.target}"`).toContain(`data-tour="${c.target}"`);
      // How many galaxies fuse, prices, currency names: the admin changes them, so no tip writes a number.
      expect(c.text, x.id).not.toMatch(/\d/);
    }
  }
  expect(tipFor('/taller', [])?.id).toBe('taller');
  expect(tipFor('/taller', ['taller'])).toBeUndefined();
  expect(tipFor('/estacion', [])).toBeUndefined();
});
