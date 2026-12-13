import { DESKTOP_DOWNLOAD_PATH, fillLandingNotes, fillLandingSeason, LANDING_DESKTOP_LINK, LANDING_NOTES_CLOSE, LANDING_NOTES_OPEN, LANDING_SEASON_MARKS, LANDING_SEASON_MEDIA, landingNotesBlock, landingSeasonView, notesOut, RELEASE_NOTES } from '@galaxy/shared';
import { existsSync, readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { LEGAL_TOKENS, PAGES, renderSite } from '../src/render/entry';
import { skinStrips } from '../src/render/skins';
import { LEGAL_ES } from '../src/i18n/legal/es';

// The landing of galaxysurvivor.es (plan «galaxysurvivor.es», PR 4; spec docs/superpowers/specs/2026-11-17-galaxy-
// portada-design.md): every page carries its full SEO head, nothing the server's CSP would block, and the copy the
// owner chose.

// A build in December 2026: the 27.01 of Season 3 is dated 1 January and is not out yet.
const NOW = new Date('2026-12-20T12:00:00Z');
const files = renderSite({ now: NOW });
const OUT = notesOut(RELEASE_NOTES, NOW);
const byFile = (f: string) => files.find((x) => x.file === f)!;
const pages = files.filter((f) => f.type.startsWith('text/html') && f.role !== 'moved');
const ORIGIN = 'https://galaxysurvivor.es';
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- JSON-LD read back from the page
type Json = any;
const textOf = (html: string) => html.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
const all = (html: string, re: RegExp) => [...html.matchAll(re)];
const meta = (html: string, attr: 'name' | 'property', key: string) =>
  html.match(new RegExp(`<meta ${attr}="${key.replace(/[.:]/g, '\\$&')}" content="([^"]*)"`))?.[1];

test('cinco páginas indexables y un 404, cada una con su archivo', () => {
  expect(PAGES.map((p) => [p.route, p.file])).toEqual([
    ['/', 'index.html'],
    ['/aviso-legal', 'aviso-legal.html'],
    ['/privacidad', 'privacidad.html'],
    ['/cookies', 'cookies.html'],
    ['/condiciones', 'condiciones.html'],
    [null, '404.html'],
  ]);
  for (const p of PAGES) expect(byFile(p.file)).toBeDefined();
});

test('cada página tiene su cabecera de SEO completa', () => {
  for (const f of pages) {
    const h = f.body;
    expect(h, f.file).toMatch(/^<!doctype html>\n<html lang="es">/);
    expect(all(h, /<h1[\s>]/g), f.file).toHaveLength(1);
    const title = h.match(/<title>([^<]*)<\/title>/)![1]!;
    expect(title.length, f.file).toBeLessThanOrEqual(60);
    const desc = meta(h, 'name', 'description')!;
    expect(desc.length, f.file).toBeGreaterThanOrEqual(70);
    expect(desc.length, f.file).toBeLessThanOrEqual(160);
    expect(h).toContain('<meta name="viewport" content="width=device-width, initial-scale=1">');
    expect(h).toContain('<meta name="theme-color" content="#070a1c">');
    expect(h).toContain('<link rel="icon" href="/favicon.ico" sizes="48x48">');
    expect(h).toContain('<link rel="apple-touch-icon" href="/apple-touch-icon.png">');
    expect(meta(h, 'property', 'og:locale')).toBe('es_ES');
    expect(meta(h, 'property', 'og:image')).toBe(`${ORIGIN}/og/og-es-v1.jpg`);
    expect(meta(h, 'name', 'twitter:card')).toBe('summary_large_image');
    if (!f.indexable) continue;
    const canonical = h.match(/<link rel="canonical" href="([^"]+)">/)![1]!;
    expect(canonical).toBe(ORIGIN + (f.route === '/' ? '/' : f.route));
    expect(h).toContain(`<link rel="alternate" hreflang="es" href="${canonical}">`);
    expect(h).toContain(`<link rel="alternate" hreflang="x-default" href="${canonical}">`);
    expect(meta(h, 'property', 'og:url')).toBe(canonical);
    expect(meta(h, 'property', 'og:title')).toBeTruthy();
    expect(meta(h, 'property', 'og:description')).toBe(desc);
  }
});

test('nada que la CSP del servidor bloquee: sin estilos ni manejadores en línea, solo JSON-LD como script', () => {
  for (const f of pages) {
    expect(f.body, f.file).not.toMatch(/\sstyle=/);
    expect(f.body, f.file).not.toMatch(/\son[a-z]+=/);
    for (const [tag] of all(f.body, /<script\b[^>]*>/g)) expect(tag, f.file).toMatch(/type="(module|application\/ld\+json)"/);
    for (const [, json] of all(f.body, /<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) {
      const data = JSON.parse(json!);
      expect(data['@context']).toBe('https://schema.org');
      expect(data['@type'] ?? data['@graph']).toBeTruthy();
    }
  }
});

test('las imágenes llevan medidas y texto alternativo; los clips no se descargan hasta que se ven', () => {
  for (const f of pages) {
    for (const [img] of all(f.body, /<img\b[^>]*>/g)) {
      expect(img, f.file).toMatch(/\swidth="\d+"/);
      expect(img, f.file).toMatch(/\sheight="\d+"/);
      expect(img, f.file).toMatch(/\salt="/);
    }
  }
  const home = byFile('index.html').body;
  const videos = all(home, /<video\b[^>]*>/g);
  expect(videos.length).toBe(6);
  for (const [v] of videos) {
    expect(v).toMatch(/\spreload="none"/);
    expect(v).toMatch(/\smuted\b/);
    expect(v).toMatch(/\sposter="[^"]+\.webp"/);
    expect(v).toMatch(/\saria-label="[^"]+"/);
  }
});

test('los enlaces internos van a páginas que existen, al juego o a un ancla de la página', () => {
  const routes = new Set(PAGES.map((p) => p.route).filter(Boolean));
  for (const f of pages) {
    const ids = new Set(all(f.body, /\sid="([^"]+)"/g).map((m) => m[1]));
    for (const [, href] of all(f.body, /<a\b[^>]*\shref="([^"]+)"/g)) {
      if (/^(https:|mailto:)/.test(href!)) continue;
      if (href!.startsWith('#')) expect(ids.has(href!.slice(1)), `${f.file} ${href}`).toBe(true);
      else if (href!.startsWith('/galaxy/')) expect(href).toMatch(/^\/galaxy\/(crear-cuenta|entrar)$/);
      else if (href === DESKTOP_DOWNLOAD_PATH) continue;
      else expect(routes.has(href!.split('#')[0]!), `${f.file} ${href}`).toBe(true);
    }
  }
});

test('los títulos de sección no llevan punto final ni símbolos', () => {
  for (const f of pages) {
    for (const [, inner] of all(f.body, /<h[1-3]\b[^>]*>([\s\S]*?)<\/h[1-3]>/g)) {
      const t = textOf(inner!);
      expect(t, f.file).not.toMatch(/[·—→]|\.$/);
    }
  }
});

test('la portada: el título, el H1 y la descripción que eligió el propietario, con «Jugar gratis» al juego', () => {
  const h = byFile('index.html').body;
  expect(h).toContain('<title>Galaxy Survivor | Roguelite de hordas gratis en el navegador</title>');
  expect(textOf(h.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/)![1]!)).toBe('Sobrevive a la Estática');
  expect(all(h, /<a\b[^>]*href="\/galaxy\/crear-cuenta"[^>]*data-play[^>]*>\s*Jugar gratis\s*<\/a>/g).length).toBeGreaterThanOrEqual(2);
  expect(h).toContain('href="/galaxy/entrar"');
  // The probe's route stops: every section anchors it; the last one docks at the station.
  expect(all(h, /<section\b[^>]*\sdata-anchor="\d+"/g).length).toBe(15);
  expect(h).toMatch(/<section\b[^>]*\sdata-dock[\s>]/);
  // The mobile notice exists for «Jugar gratis» on phones.
  expect(h).toMatch(/<dialog\b[^>]*id="desktop-only"/);
});

// The Windows app (plan «Galaxy Survivor para Windows», 2026-12-13; the owner chose «Arriba y al final»): a quiet link
// under «Jugar gratis» and another at the end, written hidden; the script shows them only on a Windows computer
// (client/desktop-download.ts). Clicking downloads the installer through our own address and opens a notice that tells
// what to do with Windows' warning, since the app is not signed yet.
test('la app de Windows: un enlace bajo «Jugar gratis» y otro al final, ocultos hasta que el script ve Windows', () => {
  const h = byFile('index.html').body;
  expect(h.split(LANDING_DESKTOP_LINK)).toHaveLength(3);
  const link = LANDING_DESKTOP_LINK;
  expect(link).toMatch(/^<p class="dl-win" data-desktop hidden><a href="\/descargar\/windows" data-desktop-download>/);
  expect(textOf(link)).toBe('Descargar para Windows');
  expect(link).toMatch(/<svg\b[^>]*aria-hidden="true"/);
  // In the hero, right under its buttons; in the last section, between its buttons and its note.
  const hero = h.slice(h.indexOf('<section class="hero"'), h.indexOf('</section>', h.indexOf('<section class="hero"')));
  expect(hero.indexOf(link)).toBeGreaterThan(hero.indexOf('<div class="ctas">'));
  const final = h.slice(h.indexOf('<section class="stop center final"'));
  expect(final.indexOf(link)).toBeGreaterThan(final.indexOf('<div class="ctas">'));
  expect(final.indexOf(link)).toBeLessThan(final.indexOf('<p class="note">'));
  for (const p of pages.filter((x) => x.file !== 'index.html')) expect(p.body, p.file).not.toContain('data-desktop');
});

test('al descargar la app, un aviso cuenta qué hacer con el aviso de Windows', () => {
  const h = byFile('index.html').body;
  const d = h.match(/<dialog\b[^>]*id="desktop-download"[\s\S]*?<\/dialog>/)![0];
  expect(d).toMatch(/aria-labelledby="dl-title"/);
  expect(textOf(d.match(/<h2 id="dl-title">([\s\S]*?)<\/h2>/)![1]!)).toBe('Tu descarga ha empezado');
  expect(all(d, /<li>([\s\S]*?)<\/li>/g).map((m) => textOf(m[1]!))).toEqual([
    'Si el navegador te avisa, elige Conservar y luego Conservar de todos modos',
    'Abre el archivo que acabas de descargar',
    'Si Windows te avisa, pulsa Más información y luego Ejecutar de todas formas',
    'Inicia sesión con tu cuenta de siempre',
  ]);
  expect(textOf(d)).toContain('El aviso solo sale la primera vez. Si Windows no te deja abrirla, juega en el navegador');
  expect(d).toMatch(/<a class="[^"]*" href="\/galaxy\/crear-cuenta">Jugar en el navegador<\/a>/);
  expect(d).toMatch(/<form method="dialog"[^>]*><button class="[^"]*" value="close">Cerrar<\/button><\/form>/);
  for (const p of pages.filter((x) => x.file !== 'index.html')) expect(p.body, p.file).not.toContain('desktop-download');
});

test('las preguntas cuentan la app de Windows y por qué Windows avisa al abrirla', () => {
  const h = byFile('index.html').body;
  expect(h).toContain('<summary>¿Tengo que descargar algo?</summary><p>No. Se juega en el navegador. Si lo prefieres, descarga la app para Windows o instálalo como app desde Chrome, Edge, Brave o Firefox</p>');
  expect(h).toContain('<summary>¿Por qué Windows avisa al abrir la app?</summary><p>Porque la app todavía no lleva firma digital. Pulsa Más información y luego Ejecutar de todas formas. Solo pasa la primera vez</p>');
  expect(h.indexOf('¿Por qué Windows avisa')).toBeGreaterThan(h.indexOf('¿Tengo que descargar algo?'));
});

test('las novedades son las últimas notas de versión, con su resumen', () => {
  const h = byFile('index.html').body;
  expect(OUT.length).toBeGreaterThan(0);
  for (const n of OUT.slice(0, 3)) {
    expect(h).toContain(n.title.replace(/&/g, '&amp;'));
    expect(h).toContain(n.summary!.replace(/&/g, '&amp;'));
  }
});

// Scheduled notes (lote 1.1, PR7): a note dated ahead is not on the landing built before its day (Madrid); a build from
// that day on shows it, and the home's date in the sitemap follows the newest note out.
test('una nota con fecha futura no sale en la portada compilada antes de su día', () => {
  const ahead = RELEASE_NOTES.filter((n) => !OUT.includes(n));
  expect(ahead.map((n) => n.version)).toContain('27.01');
  for (const n of ahead) expect(byFile('index.html').body).not.toContain(n.summary.replace(/&/g, '&amp;'));
  const later = renderSite({ now: new Date('2027-01-01T00:30:00+01:00') });
  const home = later.find((x) => x.file === 'index.html')!.body;
  const note = RELEASE_NOTES.find((n) => n.version === '27.01')!;
  expect(home).toContain(note.summary.replace(/&/g, '&amp;'));
  expect(later.find((x) => x.file === 'sitemap.xml')!.body).toContain(`<lastmod>${note.date}</lastmod>`);
});

// Beta 1.2, L1: the server fills the «Novedades» on each request (apps/server/src/landing.ts) with the notes out then.
// The build leaves them between their markers, once, drawn by the same shared function the server uses; no other page
// has them. The cards themselves are tested in packages/shared (landing-notes).
test('las novedades van entre sus marcas, una vez y solo en la portada, como las pinta el servidor', () => {
  const h = byFile('index.html').body;
  expect(h.split(LANDING_NOTES_OPEN)).toHaveLength(2);
  expect(h.split(LANDING_NOTES_CLOSE)).toHaveLength(2);
  expect(h).toContain(landingNotesBlock(OUT));
  // Filling it with the same notes gives the same page: what the server serves before anything changes.
  expect(fillLandingNotes(h, OUT)).toBe(h);
  for (const p of pages.filter((x) => x.file !== 'index.html')) expect(p.body, p.file).not.toContain(LANDING_NOTES_OPEN);
  // scripts/finish.mjs fails the build if Vite dropped them.
  expect(byFile('index.html').keep).toEqual([LANDING_NOTES_OPEN, LANDING_NOTES_CLOSE, ...Object.values(LANDING_SEASON_MARKS).flat()]);
  expect(files.filter((f) => f.keep).map((f) => f.file)).toEqual(['index.html']);
});

test('el JSON-LD de la portada: juego gratis de 1 a 4, la web, la organización y las preguntas', () => {
  const h = byFile('index.html').body;
  const graph = JSON.parse(h.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)![1]!)['@graph'] as Record<string, unknown>[];
  const of = (t: string) => graph.find((n) => n['@type'] === t)!;
  expect(graph.map((n) => n['@type']).sort()).toEqual(['FAQPage', 'Organization', 'VideoGame', 'WebSite']);
  const game = of('VideoGame') as Json;
  expect(game.name).toBe('Galaxy Survivor');
  expect(game.url).toBe(`${ORIGIN}/`);
  expect(game.isAccessibleForFree).toBe(true);
  expect(game.offers).toMatchObject({ '@type': 'Offer', price: '0', priceCurrency: 'EUR' });
  expect(game.numberOfPlayers).toMatchObject({ minValue: 1, maxValue: 4 });
  expect(game.playMode).toEqual(['SinglePlayer', 'CoOp']);
  expect(game.inLanguage).toBe('es');
  expect(game.aggregateRating).toBeUndefined();
  expect((of('Organization') as Json).name).toBe('GALAXY SURVIVOR');
  expect((of('Organization') as Json).email).toBe('contacto@rayelus.com');
  const faq = of('FAQPage') as Json;
  expect(faq.mainEntity.length).toBeGreaterThanOrEqual(4);
  for (const q of faq.mainEntity) expect(h).toContain(q.name);
});

test('las páginas legales: migas, el titular con sus líneas que rellena el servidor, el contacto', () => {
  for (const file of ['aviso-legal.html', 'privacidad.html', 'cookies.html', 'condiciones.html']) {
    const h = byFile(file).body;
    const ld = all(h, /<script type="application\/ld\+json">([\s\S]*?)<\/script>/g).map((m) => JSON.parse(m[1]!));
    expect(ld.some((d) => d['@type'] === 'BreadcrumbList'), file).toBe(true);
    expect(h, file).toContain('GALAXY SURVIVOR');
    expect(h, file).toContain('contacto@rayelus.com');
  }
  const aviso = byFile('aviso-legal.html').body;
  for (const t of LEGAL_TOKENS) expect(aviso).toMatch(new RegExp(`<li data-legal-line="${t}">[^<]*<!--legal:${t}--></li>`));
  expect(byFile('condiciones.html').body).toMatch(/\sid="compras"/);
  expect(byFile('condiciones.html').body).toMatch(/\sid="uso"/);
});

test('el 404 no se indexa y no está en el mapa del sitio', () => {
  const h = byFile('404.html').body;
  expect(h).toContain('<meta name="robots" content="noindex">');
  expect(byFile('404.html').indexable).toBe(false);
  expect(byFile('sitemap.xml').body).not.toContain('404');
});

test('robots.txt deja rastrear todo menos la API y apunta al mapa del sitio', () => {
  const r = byFile('robots.txt');
  expect(r.type).toBe('text/plain; charset=utf-8');
  expect(r.body).toBe(`User-agent: *\nAllow: /\nDisallow: /galaxy/api/\n\nSitemap: ${ORIGIN}/sitemap.xml\n`);
});

test('sitemap.xml: las cinco páginas indexables, con su fecha fija', () => {
  const s = byFile('sitemap.xml');
  expect(s.type).toBe('application/xml; charset=utf-8');
  const locs = all(s.body, /<loc>([^<]+)<\/loc>/g).map((m) => m[1]);
  expect(locs).toEqual(['/', '/aviso-legal', '/privacidad', '/cookies', '/condiciones'].map((p) => ORIGIN + p));
  expect(s.body).toContain(`<lastmod>${OUT[0]!.date}</lastmod>`);
  expect(s.body).toMatch(/^<\?xml version="1.0" encoding="UTF-8"\?>\n<urlset xmlns="http:\/\/www.sitemaps.org\/schemas\/sitemap\/0.9">/);
});

test('security.txt: contacto y caducidad a un año de la compilación', () => {
  const s = byFile('.well-known/security.txt');
  expect(s.body).toContain('Contact: mailto:contacto@rayelus.com');
  const expires = new Date(s.body.match(/Expires: (\S+)/)![1]!);
  expect(expires.getTime() - NOW.getTime()).toBeGreaterThan(30 * 86_400_000);
});

test('los colores de la portada son los del juego', () => {
  const css = readFileSync(new URL('../src/styles/landing.css', import.meta.url), 'utf8');
  const app = readFileSync(new URL('../../web/src/styles/app.css', import.meta.url), 'utf8');
  for (const [mine, theirs] of [['--void', '--color-void'], ['--panel', '--color-panel'], ['--lip', '--color-panel-lip'], ['--solar', '--color-solar'], ['--ice', '--color-ice'], ['--nova', '--color-nova']]) {
    const a = css.match(new RegExp(`${mine}:\\s*(#[0-9a-f]{6})`))?.[1];
    const b = app.match(new RegExp(`${theirs}:\\s*(#[0-9a-f]{6})`))?.[1];
    expect(a, mine).toBe(b);
  }
});


// The cards are the game's own (landing review, 2026-11-17): their names and texts exist in the default content.
test('las cartas de subir de nivel son armas y variantes que existen en el juego, con su texto', async () => {
  const { ES } = await import('../src/i18n/es');
  const content = readFileSync(new URL('../../../packages/sim/src/content/default.ts', import.meta.url), 'utf8');
  for (const c of ES.levelUp.cards) {
    expect(content, c.name).toMatch(new RegExp(`name: '${c.name}'`));
    expect(content, c.text).toContain(`'${c.text}'`);
  }
});

// The privacy policy says what the code keeps (landing review, 2026-11-17; apps/server/src/retention.ts and the
// galaxy.prune_retention migration): unreported chat 90 days, ordinary run recordings 30, notable runs and reported
// messages kept, the IPs and browser of each account while it exists, the e-mail Stripe asks for not kept.
test('la política de privacidad cuenta lo que de verdad se guarda', () => {
  const h = byFile('privacidad.html').body;
  expect(h).toContain('90 días');
  expect(h).toContain('30 días');
  expect(h).toMatch(/reportados se conservan/);
  expect(h).toMatch(/partidas destacadas/);
  expect(h).toMatch(/navegador/);
  expect(h).toMatch(/mientras tengas la cuenta/);
  expect(h).toMatch(/no lo guardamos/);
  expect(h).not.toContain('el tiempo necesario para resolver el reporte');
  // The Windows app downloads and updates from GitHub (plan «Galaxy Survivor para Windows»).
  expect(h).toMatch(/GitHub[^<]*solo si descargas la app para Windows/);
  expect(LEGAL_ES.privacidad.updated).toBe('2026-12-13');
});

// The notice on the old address (the owner, 2026-11-17: «que se muestre un popup únicamente diciendo que el dominio se
// ha renovado»): the server shows it to browsers opening a page of pre.elclub.party/galaxy, with the button to the same
// path on galaxysurvivor.es ({{href}}, filled and escaped by the server). It is served on the old host, where only
// /galaxy reaches the game: its CSS lives at /galaxy/mudanza.css and its fonts at /galaxy/fonts.
test('el aviso de la mudanza: su título, su botón al dominio nuevo y nada que la CSP bloquee', () => {
  const moved = files.find((f) => f.role === 'moved')!;
  expect(moved.route).toBeNull();
  expect(moved.indexable).toBe(false);
  const h = moved.body;
  expect(h).toMatch(/^<!doctype html>\n<html lang="es">/);
  expect(h).toContain('<title>Galaxy Survivor se ha mudado</title>');
  expect(textOf(h.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/)![1]!)).toBe('Galaxy Survivor se ha mudado');
  expect(h).toContain('<meta name="robots" content="noindex">');
  expect(h).toContain('<link rel="canonical" href="{{href}}">');
  expect(h).toMatch(/<a class="[^"]*" href="\{\{href\}\}">Ir a galaxysurvivor\.es<\/a>/);
  expect(h).toContain('Tu cuenta, tus galaxias y tu progreso siguen intactos');
  expect(h).toContain('<link rel="stylesheet" href="/galaxy/mudanza.css">');
  // Nothing from the site root: on the old host, / is another website.
  for (const [, url] of all(h, /\s(?:href|src)="([^"]+)"/g)) expect(url, url).toMatch(/^(\/galaxy\/|\{\{href\}\})/);
  expect(h).not.toMatch(/\sstyle=|\son[a-z]+=|<script/);
  const css = byFile('moved.css');
  expect(css.route).toBe('/galaxy/mudanza.css');
  expect(css.type).toBe('text/css; charset=utf-8');
  expect(css.body).toContain("url('/galaxy/fonts/bungee-latin.woff2')");
});

// Portada v2, PR 1: the four frost corners of the hero are in the page, decoration only; the CSS shows them in winter.
test('el inicio lleva las cuatro esquinas de escarcha, solo como decoración', () => {
  const h = byFile('index.html').body;
  const hero = h.slice(h.indexOf('<section class="hero"'), h.indexOf('</section>', h.indexOf('<section class="hero"')));
  const corners = all(hero, /<div class="wi-frost wi-(tl|tr|bl|br)" aria-hidden="true"><\/div>/g).map((m) => m[1]);
  expect(corners).toEqual(['tl', 'tr', 'bl', 'br']);
});

// The hero says only what the game is (the owner, 2026-11-17: the rest «es información innecesaria», and the tags go).
test('el inicio solo dice qué es el juego: una frase y sin etiquetas', () => {
  const h = byFile('index.html').body;
  const hero = h.slice(h.indexOf('<section class="hero"'), h.indexOf('</section>', h.indexOf('<section class="hero"')));
  expect(textOf(hero.match(/<p class="lead">([\s\S]*?)<\/p>/)![1]!)).toBe('Un roguelite de hordas gratis en tu navegador');
  expect(hero).not.toContain('class="facts"');
});

// Portada v2, PR 2: the season. The build writes the evergreen hero and no season between three pairs of markers; the
// server fills them on each request (packages/shared landing-season, apps/server/src/landing.ts).
const SEASON = {
  id: 'season-3',
  name: 'El Gran Frío',
  state: 'scheduled' as const,
  startsAt: '2026-12-31T23:00:00.000Z',
  endsAt: '2027-02-28T23:00:00.000Z',
  rules: { anomaly: 'frost-trail' },
  route: {
    currency: { name: 'Esquirlas' },
    steps: [{ reward: { title: 'Caminante del hielo' }, gifts: [{ kind: 'galaxy', tier: 'legendary' }] }],
    shop: ['lumen', 'bastion', 'spark', 'sentinel', 'anchor', 'prism', 'comet', 'echo'].map((p) => ({ name: `${p} escarcha`, reward: { skin: `skin-${p}-escarcha` } })),
  },
};
const seasonHome = (now: Date) => {
  const view = landingSeasonView({
    now,
    seasons: [SEASON],
    anomalies: [{ id: 'frost-trail', name: 'Escarcha', description: 'Algunos enemigos dejan un rastro de hielo que te frena hasta que se derrite' }],
    skins: SEASON.route.shop.map((i) => ({ id: i.reward.skin, rarity: 'epic' as const, animated: true, enabled: true })),
    events: [{ name: 'Fuegos de Año Nuevo', description: 'Doce campanadas para estrenar el año', startsAt: SEASON.startsAt, endsAt: '2027-01-31T23:00:00.000Z' }],
  })!;
  return { view, html: fillLandingSeason(byFile('index.html').body, view, now)! };
};

test('las marcas de la temporada van una vez y solo en la portada; sin temporada queda el inicio de siempre', () => {
  const h = byFile('index.html').body;
  for (const [open, close] of Object.values(LANDING_SEASON_MARKS)) {
    expect(h.split(open), open).toHaveLength(2);
    expect(h.split(close), close).toHaveLength(2);
  }
  expect(fillLandingSeason(h, null, NOW)).toBe(h);
  const [heroOpen, heroClose] = LANDING_SEASON_MARKS.hero;
  expect(textOf(h.slice(h.indexOf(heroOpen), h.indexOf(heroClose)))).toContain('Sobrevive a la Estática');
  // The menu's link goes inside the nav, the section right after the hero.
  const nav = h.slice(h.indexOf('<nav'), h.indexOf('</nav>'));
  expect(nav).toContain(LANDING_SEASON_MARKS.nav[0]);
  expect(h.indexOf(LANDING_SEASON_MARKS.section[0])).toBeGreaterThan(h.indexOf('<section class="hero"'));
  expect(h.indexOf(LANDING_SEASON_MARKS.section[0])).toBeLessThan(h.indexOf('id="hangar"'));
  for (const p of pages.filter((x) => x.file !== 'index.html')) expect(p.body, p.file).not.toContain(heroOpen);
});

test('con una temporada, la portada que sirve el servidor cumple lo mismo que la compilada', () => {
  for (const now of [NOW, new Date('2027-01-10T12:00:00Z')]) {
    const { html } = seasonHome(now);
    expect(all(html, /<h1[\s>]/g)).toHaveLength(1);
    expect(textOf(html.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/)![1]!)).toBe('El Gran Frío');
    expect(html).not.toMatch(/\sstyle=|\son[a-z]+=/);
    const ids = new Set(all(html, /\sid="([^"]+)"/g).map((m) => m[1]));
    for (const [, href] of all(html, /<a\b[^>]*\shref="(#[^"]+)"/g)) expect(ids.has(href!.slice(1)), href).toBe(true);
    for (const [, inner] of all(html, /<h[1-3]\b[^>]*>([\s\S]*?)<\/h[1-3]>/g)) expect(textOf(inner!)).not.toMatch(/[·—→]|\.$/);
    // The season's hero keeps the Windows app's link under its buttons, like the evergreen one.
    const [heroOpen, heroClose] = LANDING_SEASON_MARKS.hero;
    expect(html.slice(html.indexOf(heroOpen), html.indexOf(heroClose))).toContain(LANDING_DESKTOP_LINK);
    expect(html.split(LANDING_DESKTOP_LINK)).toHaveLength(3);
    for (const [v] of all(html, /<video\b[^>]*>/g)) {
      expect(v).toMatch(/\spreload="none"/);
      expect(v).toMatch(/\smuted\b/);
      expect(v).toMatch(/\saria-label="[^"]+"/);
    }
  }
});

test('los medios de cada temporada y las tiras de sus skins existen en la portada', () => {
  const pub = (path: string) => new URL(`../public${path}`, import.meta.url);
  for (const c of Object.values(LANDING_SEASON_MEDIA.anomalies)) for (const f of [c.clip, c.poster]) expect(existsSync(pub(f)), f).toBe(true);
  for (const s of Object.values(LANDING_SEASON_MEDIA.seasons)) if (s.trailer) expect(existsSync(pub(s.trailer.poster)), s.trailer.poster).toBe(true);
  // The skins come from the game's art (the build draws them at /skins).
  const { view } = seasonHome(NOW);
  const strips = new Set(skinStrips().map((s) => s.file));
  for (const s of view.skins) expect(strips.has(`${s.art}.png`), s.art).toBe(true);
});
