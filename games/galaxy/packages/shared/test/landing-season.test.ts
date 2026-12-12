import { describe, expect, test } from 'vitest';
import {
  fillLandingSeason,
  LANDING_SEASON_MARKS,
  LANDING_SEASON_MEDIA,
  landingEventWhen,
  landingSeasonBlocks,
  landingSeasonDates,
  type LandingSeasonInput,
  landingSeasonView,
} from '../src';

// The landing's season (portada v2, PR 2; the owner chose «Portada y sección» on 2026-12-12): the hero dresses as the
// season with a countdown to its start, then «Ya disponible», and a section tells what it brings. It is built from the
// live season records and config, so the next season updates it by itself. The landing's build and the server render
// it with these same functions; the build writes no season (the evergreen hero), the server fills it per request.

const DAY = 86_400_000;
const S3 = {
  id: 'season-3',
  name: 'El Gran Frío',
  state: 'scheduled' as const,
  startsAt: '2026-12-31T23:00:00.000Z',
  endsAt: '2027-02-28T23:00:00.000Z',
  rules: { anomaly: 'frost-trail' },
  route: {
    currency: { name: 'Esquirlas' },
    steps: [
      { reward: { title: null }, gifts: [{ kind: 'galaxy', tier: 'epic' }] },
      { reward: { title: 'Caminante del hielo' }, gifts: [] },
      { reward: { title: 'Corazón de hielo' }, gifts: [] },
      { reward: { title: 'Leyenda de la Temporada 3' }, gifts: [{ kind: 'galaxy', tier: 'legendary' }] },
    ],
    shop: [
      { name: 'Lumen escarcha', reward: { skin: 'skin-lumen-escarcha' } },
      { name: 'Chispa escarcha', reward: { skin: 'skin-spark-escarcha' } },
      { name: 'Bolsa de monedas', reward: { skin: null } },
    ],
  },
};
const S2 = { ...S3, id: 'season-2', name: 'Coral', state: 'closed' as const, startsAt: '2026-11-22T23:00:00.000Z', endsAt: '2026-12-31T23:00:00.000Z', rules: { anomaly: null } };
const DRAFT = { ...S3, id: 'season-4', name: 'Borrador', state: 'draft' as const, startsAt: '2027-02-28T23:00:00.000Z', endsAt: '2027-04-30T22:00:00.000Z' };
const base = (now: string, over: Partial<LandingSeasonInput> = {}): LandingSeasonInput => ({
  now: new Date(now),
  seasons: [S2, S3, DRAFT],
  anomalies: [
    { id: 'contagion', name: 'Corrosión contagiosa', description: 'Un enemigo corroído que cae corroe a los que tiene cerca' },
    { id: 'frost-trail', name: 'Escarcha', description: 'Algunos enemigos dejan un rastro de hielo que te frena hasta que se derrite' },
  ],
  skins: [
    { id: 'skin-lumen-escarcha', rarity: 'epic', animated: true, enabled: true },
    { id: 'skin-spark-escarcha', rarity: 'epic', animated: true, enabled: true },
  ],
  events: [
    { name: 'Primer torneo', description: 'Uno viejo. Ya pasó', startsAt: '2026-11-12T23:00:00.000Z', endsAt: '2026-11-22T23:00:00.000Z' },
    { name: 'Corazones gemelos', description: 'Dos galaxias que se funden en una. Metas para jugar en grupo', startsAt: '2027-01-31T23:00:00.000Z', endsAt: '2027-02-28T23:00:00.000Z' },
    { name: 'Fuegos de Año Nuevo', description: 'Doce campanadas para estrenar el año. Metas para todo el mes', startsAt: '2026-12-31T23:00:00.000Z', endsAt: '2027-01-31T23:00:00.000Z' },
  ],
  ...over,
});
const textOf = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();

describe('qué temporada enseña la portada', () => {
  test('la que llega en los próximos 45 días, con su cuenta atrás', () => {
    const v = landingSeasonView(base('2026-12-12T12:00:00Z'))!;
    expect(v.state).toBe('upcoming');
    expect(v.id).toBe('season-3');
    expect(v.number).toBe(3);
    expect(v.name).toBe('El Gran Frío');
    // 46 days before: too early for the landing.
    expect(landingSeasonView(base(new Date(Date.parse(S3.startsAt) - 46 * DAY).toISOString()))).toBeNull();
  });

  test('la que está abierta, desde su primer instante hasta el último', () => {
    expect(landingSeasonView(base('2026-12-31T23:00:00.000Z'))!.state).toBe('live');
    expect(landingSeasonView(base('2027-02-28T22:59:59.000Z'))!.state).toBe('live');
    // Once it ends nothing is shown (the borrador after it never counts).
    expect(landingSeasonView(base('2027-02-28T23:00:00.000Z'))).toBeNull();
    expect(landingSeasonView(base('2026-12-12T12:00:00Z', { seasons: [S2, { ...S3, state: 'draft' }] }))).toBeNull();
  });

  test('la que llega gana a la que sigue abierta: la Temporada 2 dura hasta el 31/12 y la 3 llega el 1/1', () => {
    // As on PRE on 12 December: the 2 still open (stretched for the Torneo Navideño), the 3 scheduled right after it.
    const open2 = { ...S2, state: 'scheduled' as const };
    const v = landingSeasonView(base('2026-12-12T12:00:00Z', { seasons: [open2, S3] }))!;
    expect([v.id, v.state]).toEqual(['season-3', 'upcoming']);
    // Further than 45 days from the next one, the open one is shown.
    const later3 = { ...S3, startsAt: '2027-03-01T00:00:00.000Z', endsAt: '2027-04-30T22:00:00.000Z' };
    const w = landingSeasonView(base('2026-12-12T12:00:00Z', { seasons: [{ ...open2, endsAt: '2027-03-01T00:00:00.000Z' }, later3] }))!;
    expect([w.id, w.state]).toEqual(['season-2', 'live']);
  });

  test('lo que trae sale de la configuración viva: anomalía, skins de la tienda, títulos, galaxia legendaria y eventos', () => {
    const v = landingSeasonView(base('2026-12-12T12:00:00Z'))!;
    expect(v.anomaly).toEqual({ id: 'frost-trail', name: 'Escarcha', description: 'Algunos enemigos dejan un rastro de hielo que te frena hasta que se derrite' });
    expect(v.currency).toBe('Esquirlas');
    expect(v.skins).toEqual([
      { art: 'lumen-escarcha', name: 'Lumen escarcha', rarity: 'epic', animated: true },
      { art: 'spark-escarcha', name: 'Chispa escarcha', rarity: 'epic', animated: true },
    ]);
    expect(v.titles).toEqual(['Caminante del hielo', 'Corazón de hielo', 'Leyenda de la Temporada 3']);
    expect(v.legendary).toBe(true);
    // Only the events inside the season, in order, each with the first sentence of its description.
    expect(v.events.map((e) => [e.name, e.tagline])).toEqual([
      ['Fuegos de Año Nuevo', 'Doce campanadas para estrenar el año'],
      ['Corazones gemelos', 'Dos galaxias que se funden en una'],
    ]);
  });

  test('sin anomalía, sin skins o con una skin apagada, la sección no se las inventa', () => {
    const v = landingSeasonView(
      base('2026-12-12T12:00:00Z', {
        anomalies: [],
        skins: [{ id: 'skin-lumen-escarcha', rarity: 'epic', animated: true, enabled: false }],
      }),
    )!;
    expect(v.anomaly).toBeNull();
    expect(v.skins).toEqual([]);
  });
});

describe('las fechas, en hora de Madrid', () => {
  test('la temporada va del primer día al último que se juega', () => {
    expect(landingSeasonDates(S3)).toEqual({ starts: 'Llega el 1 de enero', range: 'Del 1 de enero al 28 de febrero', until: 'Hasta el 28 de febrero', startDay: '1 de enero' });
  });

  test('un evento de un mes entero dice el mes; otro, sus días', () => {
    expect(landingEventWhen('2026-12-31T23:00:00.000Z', '2027-01-31T23:00:00.000Z')).toBe('En enero');
    expect(landingEventWhen('2027-01-02T23:00:00.000Z', '2027-01-09T23:00:00.000Z')).toBe('Del 3 al 9 de enero');
    expect(landingEventWhen('2027-01-27T23:00:00.000Z', '2027-02-03T23:00:00.000Z')).toBe('Del 28 de enero al 3 de febrero');
    // A one-day event is that day.
    expect(landingEventWhen('2027-01-05T23:00:00.000Z', '2027-01-06T23:00:00.000Z')).toBe('El 6 de enero');
  });
});

describe('los bloques de la portada', () => {
  const soon = landingSeasonView(base('2026-12-12T12:00:00Z'))!;
  const live = landingSeasonView(base('2027-01-10T12:00:00Z'))!;

  test('el inicio: la temporada como título, la frase elegida, la cuenta atrás y el tráiler', () => {
    const { hero } = landingSeasonBlocks(soon, new Date('2026-12-12T12:00:00Z'));
    expect(textOf(hero.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/)![1]!)).toBe('El Gran Frío');
    expect(textOf(hero)).toContain('Temporada 3');
    expect(textOf(hero)).toContain('Galaxy Survivor, el roguelite de hordas gratis en tu navegador, estrena temporada');
    expect(textOf(hero)).toContain('Llega el 1 de enero');
    expect(hero).toContain('data-starts="2026-12-31T23:00:00.000Z"');
    // 19 days, 11 hours left at noon in Madrid on 12 December.
    expect(hero).toMatch(/data-cd="d">19</);
    expect(hero).toMatch(/data-cd="h">11</);
    expect(hero).toMatch(/<a class="lip btn btn-xl btn-solar" href="\/galaxy\/crear-cuenta" data-play>Jugar gratis<\/a>/);
    const t = LANDING_SEASON_MEDIA.seasons['season-3']!.trailer!;
    expect(hero).toContain(`href="https://www.youtube.com/watch?v=${t.youtube}"`);
    expect(hero).toContain(`data-trailer="${t.youtube}"`);
    expect(hero).toContain(`data-short="${t.short}"`);
    expect(textOf(hero)).toContain('Ver tráiler');
  });

  test('abierta: «Ya disponible» hasta su último día, sin cuenta atrás', () => {
    const { hero } = landingSeasonBlocks(live, new Date('2027-01-10T12:00:00Z'));
    expect(textOf(hero)).toContain('Ya disponible');
    expect(textOf(hero)).toContain('Hasta el 28 de febrero');
    expect(hero).not.toContain('data-starts');
  });

  test('la sección: título elegido, anomalía con su clip, skins, ruta, eventos y la tarjeta del tráiler', () => {
    const { section, nav } = landingSeasonBlocks(soon, new Date('2026-12-12T12:00:00Z'));
    expect(section).toMatch(/^<section class="[^"]*" id="temporada" data-biome="#[0-9a-f]{6}" data-anchor="\d+">/);
    expect(textOf(section.match(/<h2\b[^>]*>([\s\S]*?)<\/h2>/)![1]!)).toBe('Lo que trae El Gran Frío');
    const text = textOf(section);
    for (const s of ['Del 1 de enero al 28 de febrero', 'Nueva anomalía', 'Escarcha', 'que te frena hasta que se derrite', 'Skins de temporada', 'Lumen escarcha', 'Épica', 'Animada', 'Esquirlas', 'Caminante del hielo', 'Leyenda de la Temporada 3', 'Fuegos de Año Nuevo', 'En enero', 'Dos galaxias que se funden en una', 'Mira el tráiler', 'Se reproduce en YouTube']) {
      expect(text, s).toContain(s);
    }
    const clip = LANDING_SEASON_MEDIA.anomalies['frost-trail']!;
    expect(section).toContain(`<source src="${clip.clip}" type="video/mp4">`);
    expect(section).toContain('<img src="/skins/lumen-escarcha.png"');
    expect(nav).toBe('<a href="#temporada">Temporada</a>');
  });

  test('todo va escapado y sin nada que la CSP del servidor bloquee', () => {
    const odd = landingSeasonView(base('2026-12-12T12:00:00Z', { seasons: [{ ...S3, name: 'El <Frío> & "más"' }] }))!;
    const { hero, section } = landingSeasonBlocks(odd, new Date('2026-12-12T12:00:00Z'));
    for (const h of [hero, section]) {
      expect(h).not.toContain('<Frío>');
      expect(h).toContain('El &lt;Frío&gt; &amp; &quot;más&quot;');
      expect(h).not.toMatch(/\sstyle=|\son[a-z]+=|<script/);
    }
  });

  test('una temporada sin medios propios sale sin clip ni tráiler', () => {
    const other = landingSeasonView(base('2026-12-12T12:00:00Z', { seasons: [{ ...S3, id: 'season-9', rules: { anomaly: 'contagion' } }] }))!;
    const { hero, section } = landingSeasonBlocks(other, new Date('2026-12-12T12:00:00Z'));
    expect(hero).not.toContain('data-trailer');
    expect(section).not.toContain('data-trailer');
    expect(section).not.toContain('<video');
    expect(textOf(section)).toContain('Corrosión contagiosa');
  });
});

describe('rellenar la portada', () => {
  const page = `<header><nav>${LANDING_SEASON_MARKS.nav[0]}${LANDING_SEASON_MARKS.nav[1]}<a href="#x">X</a></nav></header><section class="hero">${LANDING_SEASON_MARKS.hero[0]}<h1>Sobrevive a la Estática</h1>${LANDING_SEASON_MARKS.hero[1]}</section>${LANDING_SEASON_MARKS.section[0]}${LANDING_SEASON_MARKS.section[1]}<footer></footer>`;
  const now = new Date('2026-12-12T12:00:00Z');

  test('sin temporada que enseñar queda la portada de siempre', () => {
    expect(fillLandingSeason(page, null, now)).toBe(page);
  });

  test('con temporada cambia el inicio, añade la sección y su enlace, y deja las marcas', () => {
    const v = landingSeasonView(base('2026-12-12T12:00:00Z'))!;
    const out = fillLandingSeason(page, v, now)!;
    const b = landingSeasonBlocks(v, now);
    expect(out).not.toContain('Sobrevive a la Estática');
    expect(out).toContain(`${LANDING_SEASON_MARKS.hero[0]}${b.hero}${LANDING_SEASON_MARKS.hero[1]}`);
    expect(out).toContain(`${LANDING_SEASON_MARKS.section[0]}${b.section}${LANDING_SEASON_MARKS.section[1]}`);
    expect(out).toContain(`${LANDING_SEASON_MARKS.nav[0]}${b.nav}${LANDING_SEASON_MARKS.nav[1]}`);
  });

  test('una página sin las marcas, o con alguna repetida, no se toca', () => {
    const v = landingSeasonView(base('2026-12-12T12:00:00Z'))!;
    expect(fillLandingSeason('<h1>x</h1>', v, now)).toBeNull();
    expect(fillLandingSeason(page + LANDING_SEASON_MARKS.hero[0], v, now)).toBeNull();
  });
});
