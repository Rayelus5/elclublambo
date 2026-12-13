import { type Rarity, SKIN_PROBES, skinParts } from '../cosmetics/catalog';
import type { SeasonState } from './season-record';
import { LANDING_DESKTOP_LINK } from '../landing-desktop';

// The season on the landing (portada v2, PR 2; the owner chose «Portada y sección» and the titles on 2026-12-12, after
// approving the mock-up). While a season is open, or one starts within 45 days, the hero dresses as it (its name, a
// countdown to its start, then «Ya disponible») and a section tells what it brings: its anomaly, the skins of its shop,
// the titles and the legendary galaxy of its route, and its events. Everything comes from the live season records and
// config, so the next season shows by itself. The landing's build writes no season (its evergreen hero) between three
// pairs of markers; the server (apps/server/src/landing.ts) fills them on each request with these same functions.
// Everything is escaped and carries no inline style (the server's CSP).

/** Where the season's three blocks start and end in the home page (HTML comments the landing's build keeps). */
export const LANDING_SEASON_MARKS = {
  nav: ['<!--season-nav-->', '<!--/season-nav-->'],
  hero: ['<!--season-hero-->', '<!--/season-hero-->'],
  section: ['<!--season-->', '<!--/season-->'],
} as const;

/** How long before its start a season takes the landing. */
export const LANDING_SEASON_LEAD_DAYS = 45;

interface Clip {
  clip: string;
  poster: string;
}
interface Trailer {
  /** The YouTube video (16:9) and its Short (9:16, for phones held upright). */
  youtube: string;
  short: string;
  poster: string;
}
/**
 * The media the landing has for a season and its anomaly, at fixed versioned names under the landing's
 * public/static/season (the server cannot know the build's hashes; a new file gets a new version). A season or an
 * anomaly with none shows without clip or trailer.
 */
export const LANDING_SEASON_MEDIA: { anomalies: Readonly<Record<string, Clip>>; seasons: Readonly<Record<string, { trailer?: Trailer }>> } = {
  anomalies: {
    'frost-trail': { clip: '/static/season/frost-trail-v1.mp4', poster: '/static/season/frost-trail-v1.webp' },
  },
  seasons: {
    'season-3': { trailer: { youtube: 'BplLUfiuIM8', short: '1YjlwP1uPtY', poster: '/static/season/trailer-s3-v1.webp' } },
  },
};

/** What the server reads of a season record (a `SeasonRow` fits). */
export interface LandingSeasonRecord {
  id: string;
  name: string;
  state: SeasonState;
  startsAt: string;
  endsAt: string;
  rules: { anomaly: string | null };
  route: {
    currency: { name: string };
    steps: readonly { reward: { title: string | null }; gifts?: readonly { kind: string; tier?: string }[] }[];
    shop: readonly { name: string; reward: { skin: string | null } }[];
  };
}
export interface LandingSeasonInput {
  now: Date;
  /** Every season record (drafts are skipped here). */
  seasons: readonly LandingSeasonRecord[];
  /** The live `content.anomalies`. */
  anomalies: readonly { id: string; name: string; description: string }[];
  /** The live `cosmetics.skins`. */
  skins: readonly { id: string; rarity: Rarity; animated: boolean; enabled: boolean }[];
  /** The live `events.list`. */
  events: readonly { name: string; description: string; startsAt: string; endsAt: string }[];
}

/** What the landing tells of a season: its state, dates, anomaly, shop skins, route and events, all from live data. */
export interface LandingSeasonView {
  state: 'upcoming' | 'live';
  id: string;
  number: number;
  name: string;
  startsAt: string;
  endsAt: string;
  anomaly: { id: string; name: string; description: string } | null;
  currency: string;
  /** The skins of its shop: `art` is the strip's name, `<probe>-<line>` (the landing serves them at /skins). */
  skins: { art: string; name: string; rarity: Rarity; animated: boolean }[];
  titles: string[];
  legendary: boolean;
  events: { name: string; tagline: string; startsAt: string; endsAt: string }[];
}

const DAY = 86_400_000;

/**
 * The season the landing shows at `now`: the next one when it starts within 45 days (it takes the landing from the open
 * one, which its players already know: on 12 December the Season 2 was still open and the landing had to announce the
 * 3), else the open one; null otherwise.
 */
export function landingSeasonView(input: LandingSeasonInput): LandingSeasonView | null {
  const t = input.now.getTime();
  const counted = input.seasons.filter((s) => s.state !== 'draft').sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt));
  const open = counted.find((s) => s.state === 'scheduled' && Date.parse(s.startsAt) <= t && t < Date.parse(s.endsAt));
  const next = counted.find((s) => s.state === 'scheduled' && Date.parse(s.startsAt) > t && Date.parse(s.startsAt) - t <= LANDING_SEASON_LEAD_DAYS * DAY);
  const s = next ?? open;
  if (!s) return null;
  const digits = /(\d+)$/.exec(s.id);
  const anomaly = s.rules.anomaly ? (input.anomalies.find((a) => a.id === s.rules.anomaly) ?? null) : null;
  const skins = s.route.shop.flatMap((item) => {
    const id = item.reward.skin;
    const parts = id ? skinParts(id) : null;
    const skin = id ? input.skins.find((k) => k.id === id && k.enabled) : undefined;
    return parts && skin ? [{ art: `${parts.probe}-${parts.line}`, name: item.name, rarity: skin.rarity, animated: skin.animated }] : [];
  });
  const start = Date.parse(s.startsAt);
  const end = Date.parse(s.endsAt);
  const events = input.events
    .filter((e) => Date.parse(e.startsAt) < end && Date.parse(e.endsAt) > start)
    .sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt))
    .map((e) => ({ name: e.name, tagline: e.description.split(/\.\s/)[0]!.replace(/\.$/, ''), startsAt: e.startsAt, endsAt: e.endsAt }));
  return {
    state: s === open ? 'live' : 'upcoming',
    id: s.id,
    number: digits ? Number(digits[1]) : counted.indexOf(s) + 1,
    name: s.name,
    startsAt: s.startsAt,
    endsAt: s.endsAt,
    anomaly: anomaly ? { id: anomaly.id, name: anomaly.name, description: anomaly.description } : null,
    currency: s.route.currency.name,
    skins,
    titles: s.route.steps.flatMap((step) => (step.reward.title ? [step.reward.title] : [])),
    legendary: s.route.steps.some((step) => (step.gifts ?? []).some((g) => g.kind === 'galaxy' && g.tier === 'legendary')),
    events,
  };
}

// Dates as Madrid reads them.
const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const PARTS = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Madrid', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', hourCycle: 'h23' });
function madrid(ms: number) {
  const p = Object.fromEntries(PARTS.formatToParts(new Date(ms)).map((x) => [x.type, x.value]));
  return { m: Number(p['month']), d: Number(p['day']), midnight: Number(p['hour']) === 0 && Number(p['minute']) === 0 };
}
const dayMonth = (ms: number) => {
  const { m, d } = madrid(ms);
  return `${d} de ${MONTHS[m - 1]}`;
};

/** A season's dates on the landing; the last day is the last one played (its end is the next midnight). */
export function landingSeasonDates(s: { startsAt: string; endsAt: string }) {
  const startDay = dayMonth(Date.parse(s.startsAt));
  const lastDay = dayMonth(Date.parse(s.endsAt) - 1);
  return { starts: `Llega el ${startDay}`, range: `Del ${startDay} al ${lastDay}`, until: `Hasta el ${lastDay}`, startDay };
}

/** When an event runs: «En enero» for a whole month, «El 6 de enero» for one day, else its days. */
export function landingEventWhen(startsAt: string, endsAt: string): string {
  const a = madrid(Date.parse(startsAt));
  const b = madrid(Date.parse(endsAt));
  if (a.d === 1 && a.midnight && b.d === 1 && b.midnight && b.m === (a.m % 12) + 1) return `En ${MONTHS[a.m - 1]}`;
  const last = madrid(Date.parse(endsAt) - 1);
  if (last.m === a.m && last.d === a.d) return `El ${a.d} de ${MONTHS[a.m - 1]}`;
  return last.m === a.m ? `Del ${a.d} al ${last.d} de ${MONTHS[a.m - 1]}` : `Del ${a.d} de ${MONTHS[a.m - 1]} al ${last.d} de ${MONTHS[last.m - 1]}`;
}

const ESC: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ESC[c]!);
const RARITY: Record<Rarity, string> = { common: 'Común', rare: 'Rara', epic: 'Épica', legendary: 'Legendaria' };

// Pixel icons, drawn with paths (no inline style).
const ICON = {
  flake: '<svg class="ss-flake" viewBox="0 0 9 9" aria-hidden="true"><path d="M4 0h1v9H4zM0 4h9v1H0zM1 1h1v1H1zM7 1h1v1H7zM1 7h1v1H1zM7 7h1v1H7zM2 2h1v1H2zM6 2h1v1H6zM2 6h1v1H2zM6 6h1v1H6z"/></svg>',
  play: '<svg class="ss-play" viewBox="0 0 10 12" aria-hidden="true"><path d="M0 0h2v1h2v1h2v1h2v1h2v4H8v1H6v1H4v1H2v1H0z"/></svg>',
  prev: '<svg viewBox="0 0 8 10" aria-hidden="true"><path d="M6 0h2v2H6v2H4v2h2v2h2v2H6V8H4V6H2V4h2V2h2z"/></svg>',
  next: '<svg viewBox="0 0 8 10" aria-hidden="true"><path d="M0 0h2v2h2v2h2v2H4v2H2v2H0V8h2V6h2V4H2V2H0z"/></svg>',
  pause: '<svg class="i-pause" viewBox="0 0 8 10" aria-hidden="true"><path d="M1 0h2v10H1zM5 0h2v10H5z"/></svg><svg class="i-play" viewBox="0 0 8 10" aria-hidden="true"><path d="M0 0h2v1h2v1h2v1h2v4H6v1H4v1H2v1H0z"/></svg>',
  star: '<svg viewBox="0 0 27 27" aria-hidden="true"><path d="M13 0h1v27h-1zM0 13h27v1H0zM3 3h1v1H3zM4 4h1v1H4zM5 5h1v1H5zM22 3h1v1h-1zM21 4h1v1h-1zM20 5h1v1h-1zM3 23h1v1H3zM4 22h1v1H4zM5 21h1v1H5zM22 23h1v1h-1zM21 22h1v1h-1zM20 21h1v1h-1zM11 2h1v1h-1zM15 2h1v1h-1zM12 3h1v1h-1zM14 3h1v1h-1zM11 24h1v1h-1zM15 24h1v1h-1zM12 23h1v1h-1zM14 23h1v1h-1zM2 11h1v1H2zM2 15h1v1H2zM3 12h1v1H3zM3 14h1v1H3zM24 11h1v1h-1zM24 15h1v1h-1zM23 12h1v1h-1zM23 14h1v1h-1z"/></svg>',
};

const watch = (id: string) => `https://www.youtube.com/watch?v=${id}`;
const trailerAttrs = (t: Trailer) => `href="${watch(t.youtube)}" data-trailer="${t.youtube}" data-short="${t.short}" target="_blank" rel="noopener"`;
const pad = (n: number) => String(n).padStart(2, '0');

function hero(v: LandingSeasonView, now: Date, trailer: Trailer | undefined): string {
  const dates = landingSeasonDates(v);
  const live = `<p class="ss-live"${v.state === 'upcoming' ? ' hidden' : ''}><span class="ss-badge">Ya disponible</span><small>${esc(dates.until)}</small></p>`;
  let soon = '';
  if (v.state === 'upcoming') {
    const left = Math.max(0, Date.parse(v.startsAt) - now.getTime());
    const units: [string, number, string][] = [
      ['d', Math.floor(left / DAY), 'días'],
      ['h', Math.floor(left / 3_600_000) % 24, 'horas'],
      ['m', Math.floor(left / 60_000) % 60, 'min'],
      ['s', Math.floor(left / 1000) % 60, 's'],
    ];
    const tiles = units.map(([k, n, label]) => `<span class="ss-cd-t"><b data-cd="${k}">${pad(n)}</b><small>${label}</small></span>`).join('');
    soon = `<div class="ss-soon" data-starts="${esc(v.startsAt)}"><p class="ss-starts">${esc(dates.starts)}</p><div class="ss-cd" role="timer" aria-label="${esc(`Cuenta atrás hasta el ${dates.startDay}`)}">${tiles}</div></div>`;
  }
  const watchIt = trailer ? `<a class="lip btn btn-xl btn-ice" ${trailerAttrs(trailer)}>${ICON.play}Ver tráiler</a>` : '';
  return `<div class="wrap ss-hero">
<span class="ss-chip">${ICON.flake}Temporada ${v.number}</span>
<h1 class="ss-title"><span class="ss-title-t">${esc(v.name)}</span></h1>
<p class="lead">Galaxy Survivor, el roguelite de hordas gratis en tu navegador, estrena temporada</p>
${soon}${live}
<div class="ctas"><a class="lip btn btn-xl btn-solar" href="/galaxy/crear-cuenta" data-play>Jugar gratis</a>${watchIt}</div>
${LANDING_DESKTOP_LINK}
</div>`;
}

function skinsPanel(v: LandingSeasonView): string {
  if (!v.skins.length) return '';
  const tags = (s: LandingSeasonView['skins'][number]) => [RARITY[s.rarity], ...(s.animated ? ['Animada'] : [])];
  const first = v.skins[0]!;
  const probes = new Set(v.skins.map((s) => s.art.split('-')[0]));
  const lead = probes.size === SKIN_PROBES.length ? 'Una para cada sonda, en la tienda de temporada' : 'En la tienda de temporada';
  const pick = v.skins
    .map((s, i) => `<button type="button" class="lip ss-opt" aria-pressed="${i === 0}" data-name="${esc(s.name)}" data-tags="${esc(tags(s).join('|'))}"><span class="ss-spr"><img src="/skins/${esc(s.art)}.png" height="24" alt="${esc(s.name)}"></span></button>`)
    .join('');
  return `<div class="lip panel ss-skins" data-skins>
<div class="ss-stage" aria-hidden="true">${ICON.star}<span class="ss-spr ss-big"><img src="/skins/${esc(first.art)}.png" height="24" alt=""></span></div>
<div class="ss-info"><span class="kicker k-uv">Skins de temporada</span><h3 class="ss-name">${esc(first.name)}</h3>
<div class="ss-tags">${tags(first).map((t) => `<span>${esc(t)}</span>`).join('')}</div>
<p>${esc(`${lead}. Se compran con ${v.currency}, que ganas jugando`)}</p>
<div class="ss-pick" role="group" aria-label="Skins de la temporada">${pick}</div>
<div class="ss-ctl"><button type="button" class="lip ss-ic" data-prev aria-label="Skin anterior">${ICON.prev}</button><button type="button" class="lip ss-ic" data-pause aria-label="Pausar el carrusel">${ICON.pause}</button><button type="button" class="lip ss-ic" data-next aria-label="Skin siguiente">${ICON.next}</button><span class="ss-bar" aria-hidden="true"><i></i></span></div>
</div>
</div>`;
}

function tiles(v: LandingSeasonView): string {
  const out: string[] = [];
  if (v.titles.length || v.legendary) {
    const title = v.titles.length && v.legendary ? 'Títulos y una galaxia legendaria' : v.titles.length ? 'Títulos de temporada' : 'Una galaxia legendaria';
    const gal = v.legendary ? '<figure class="ss-gal"><span class="ss-gal-art" aria-hidden="true"></span><figcaption>Legendaria</figcaption></figure>' : '';
    const titles = v.titles.length ? `<ul class="ss-titles">${v.titles.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>` : '';
    out.push(`<article class="lip panel ss-tile"><span class="kicker k-solar">Ruta de temporada</span><h3>${title}</h3><div class="ss-route">${gal}${titles}</div></article>`);
  }
  if (v.events.length) {
    const whens = v.events.map((e) => landingEventWhen(e.startsAt, e.endsAt));
    const monthly = whens.every((w) => w.startsWith('En ')) && new Set(whens).size === whens.length;
    const items = v.events.map((e, i) => `<li><span class="ss-when">${esc(whens[i]!)}</span><b>${esc(e.name)}</b><small>${esc(e.tagline)}</small></li>`).join('');
    out.push(`<article class="lip panel ss-tile"><span class="kicker k-nova">Eventos</span><h3>${monthly && v.events.length > 1 ? 'Uno cada mes' : 'Eventos de temporada'}</h3><ul class="ss-events">${items}</ul></article>`);
  }
  return out.length ? `<div class="ss-tiles">${out.join('')}</div>` : '';
}

function section(v: LandingSeasonView, trailer: Trailer | undefined): string {
  const dates = landingSeasonDates(v);
  const media = v.anomaly ? LANDING_SEASON_MEDIA.anomalies[v.anomaly.id] : undefined;
  const clip = media
    ? `<div class="ss-clip"><video class="clip" muted loop playsinline preload="none" width="960" height="540" poster="${media.poster}" aria-label="${esc(`La anomalía ${v.anomaly!.name} en una incursión`)}"><source src="${media.clip}" type="video/mp4"></video></div>`
    : '';
  const anomaly = v.anomaly
    ? `<div class="ss-anom${clip ? '' : ' solo'}">${clip}<div class="ss-anom-t"><span class="kicker k-ice">Nueva anomalía</span><h3 class="ss-h3">${esc(v.anomaly.name)}</h3><p class="sub">${esc(v.anomaly.description)}</p></div></div>`
    : '';
  const card = trailer
    ? `<a class="lip panel ss-trailer" ${trailerAttrs(trailer)}><img src="${trailer.poster}" width="1280" height="720" alt="" loading="lazy"><span class="ss-bigplay" aria-hidden="true">${ICON.play}</span><span class="ss-tr-t"><b>Mira el tráiler</b><small>Se reproduce en YouTube</small></span></a>`
    : '';
  return `<section class="stop center ss" id="temporada" data-biome="#2a63c9" data-anchor="5">
<div class="wrap">
<div class="ss-head"><div class="ss-tags-row"><span class="ss-tag">Temporada ${v.number}</span><span class="ss-tag">${esc(dates.range)}</span></div><h2 class="h2">${esc(`Lo que trae ${v.name}`)}</h2></div>
${anomaly}${skinsPanel(v)}${tiles(v)}${card}
</div>
</section>`;
}

/** The season's three blocks: the nav's link, the hero's inside and the section. */
export function landingSeasonBlocks(v: LandingSeasonView, now: Date): { nav: string; hero: string; section: string } {
  const trailer = LANDING_SEASON_MEDIA.seasons[v.id]?.trailer;
  return { nav: '<a href="#temporada">Temporada</a>', hero: hero(v, now, trailer), section: section(v, trailer) };
}

/**
 * `html` with its season blocks filled for `view` (markers kept); unchanged with no season to show (the build's
 * evergreen hero stays); null when a pair of markers is missing or repeated.
 */
export function fillLandingSeason(html: string, view: LandingSeasonView | null, now: Date): string | null {
  const keys = ['nav', 'hero', 'section'] as const;
  for (const k of keys) {
    const [open, close] = LANDING_SEASON_MARKS[k];
    const a = html.indexOf(open);
    const b = html.indexOf(close);
    if (a < 0 || b < a || html.indexOf(open, a + 1) >= 0 || html.indexOf(close, b + 1) >= 0) return null;
  }
  if (!view) return html;
  const blocks = landingSeasonBlocks(view, now);
  let out = html;
  for (const k of keys) {
    const [open, close] = LANDING_SEASON_MARKS[k];
    const a = out.indexOf(open);
    const b = out.indexOf(close);
    out = out.slice(0, a + open.length) + blocks[k] + out.slice(b);
  }
  return out;
}
