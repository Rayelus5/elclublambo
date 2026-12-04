import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { expect, test } from 'vitest';
import { copy } from '../src/copy/es';
import { currencyLook } from '../src/gifts/words';
import { RESOURCE_TONES, resourceIcon, resourceLook, resourceTone } from '../src/ui/resources';

// One colour and one icon for every resource (the owner, 2026-12-04; DESIGN_SYSTEM §2.1 «Recursos»): coins Solar with
// the coin, dust purple (UV-soft, as the paid shop draws it), signals Nova and always the ticket (an event's too, with
// its star), material orange and always the cube, components Terminal with their own nut, the season's currency Sky
// with its shard. The wrench is only the «Reparar» and «Mejorar» actions'. Every screen reads them from one registry.

const SRC = resolve(process.cwd(), 'apps/web/src');
const css = readFileSync(join(SRC, 'styles/app.css'), 'utf8');
const r = copy.resources;

test('cada moneda del monedero tiene su icono y su color decididos', () => {
  expect(resourceLook('coins')).toMatchObject({ tone: 'coins', icon: 'coin', token: '--color-res-coins', className: 'res-coins' });
  expect(resourceLook('dust')).toMatchObject({ tone: 'dust', icon: 'dust', token: '--color-res-dust', className: 'res-dust' });
  expect(resourceLook('signal')).toMatchObject({ tone: 'signal', icon: 'ticket', token: '--color-res-signal', className: 'res-signal' });
  expect(resourceLook('material')).toMatchObject({ tone: 'material', icon: 'cube', token: '--color-res-material', className: 'res-material' });
  expect(resourceLook('components')).toMatchObject({ tone: 'components', icon: 'nut', token: '--color-res-components', className: 'res-components' });
});

test('las señales de un evento son el ticket en morado y la moneda de temporada es la esquirla Sky', () => {
  const event = resourceLook('signal:cometas', { eventName: () => 'Lluvia de cometas' });
  // Purple as they always were (the owner, 2026-12-04): beside the signals' Nova they never look alike.
  expect(event).toMatchObject({ tone: 'event-signal', icon: 'ticket', token: '--color-res-event-signal', className: 'res-event-signal' });
  expect(event.many).toBe(r.eventSignal('Lluvia de cometas').many);
  expect(event.amount(3)).toBe(copy.gifts.amount.eventSignal(3, 'Lluvia de cometas'));
  const season = resourceLook('season:s1', { seasonName: 'Esquirlas' });
  expect(season).toMatchObject({ tone: 'shards', icon: 'shard', token: '--color-res-shards', className: 'res-shards', many: 'Esquirlas' });
  expect(season.amount(12)).toBe(copy.gifts.amount.season(12, 'Esquirlas'));
});

test('cada recurso se nombra en singular y en plural, y dice una cantidad, con los textos de es.ts', () => {
  expect(resourceLook('coins')).toMatchObject({ one: r.coins.one, many: r.coins.many });
  expect(resourceLook('components')).toMatchObject({ one: r.components.one, many: r.components.many });
  expect(r.components.one).not.toBe(r.components.many);
  expect(resourceLook('signal').amount(1)).toBe(copy.gifts.amount.signal(1));
  expect(resourceLook('material').amount(40)).toBe(copy.gifts.amount.material(40));
  // The gifts' names are the registry's.
  expect(copy.gifts.currency.dust).toBe(r.dust.many);
});

test('los nombres de las pantallas (event-signal, shards) llevan al mismo recurso', () => {
  expect(resourceTone('event-signal')).toBe('event-signal');
  expect(resourceTone('shards')).toBe('shards');
  expect(resourceTone('signal:x')).toBe('event-signal');
  expect(resourceTone('season:s2')).toBe('shards');
  expect(resourceIcon('shards')).toBe('shard');
  expect(resourceIcon('event-signal')).toBe('ticket');
  for (const tone of RESOURCE_TONES) expect(resourceLook(tone).tone).toBe(tone);
});

test('los regalos y el correo leen el registro: mismo icono y mismo tono', () => {
  const cat = { events: [{ id: 'cometas', name: 'Lluvia de cometas', endsAt: '2026-12-20T00:00:00.000Z' }], season: { id: 's1', open: true, currencyName: 'Esquirlas', endsAt: '2026-12-31T00:00:00.000Z' } };
  for (const c of ['coins', 'dust', 'signal', 'material', 'components', 'signal:cometas', 'season:s1']) {
    const look = currencyLook(c, cat);
    const reg = resourceLook(c);
    expect({ icon: look.icon, tone: look.tone, className: look.className }, c).toEqual({ icon: reg.icon, tone: reg.tone, className: reg.className });
  }
});

test('la hoja de estilos tiene un token por recurso, del color decidido, y nada de hex sueltos para ellos', () => {
  const theme = css.slice(css.indexOf('@theme {'), css.indexOf('}', css.indexOf('@theme {')));
  expect(theme).toContain('--color-res-coins: var(--color-solar);');
  expect(theme).toContain('--color-res-dust: var(--color-uv-soft);');
  expect(theme).toContain('--color-res-signal: var(--color-nova);');
  expect(theme).toContain('--color-res-event-signal: var(--color-uv-soft);');
  expect(theme).toContain('--color-res-material: var(--color-solar-2);');
  expect(theme).toContain('--color-res-components: var(--color-terminal);');
  expect(theme).toContain('--color-res-shards: var(--color-sky);');
  expect(theme).toMatch(/--color-res-shards-text: #8ea4ff;/);
  // Material was a loose hex: only the theme names its orange now.
  expect(css.slice(css.indexOf('}', css.indexOf('@theme {')))).not.toMatch(/#ff9a3c/i);
  for (const tone of RESOURCE_TONES) expect(css, tone).toMatch(new RegExp(`\\.res-${tone} \\{ --k: var\\(${resourceLook(tone).token}\\); \\}`));
});

test('lo que pinta las señales de evento usa su morado, nunca el Nova de las señales', () => {
  const rules = css.split('\n').filter((l) => /event-signal|pull-have-uv|scanner-tab-badge \.ico/.test(l) && /(?:color|--k|box-shadow|filter)\s*:/.test(l));
  expect(rules.length).toBeGreaterThanOrEqual(5);
  for (const l of rules) expect(l, l.trim()).not.toContain('--color-res-signal');
  expect(css).toContain('.res.event-signal { position: relative; color: var(--color-res-event-signal); }');
});

test('lo que pinta un recurso usa su token: el polvo ya no es hielo ni las esquirlas violeta', () => {
  const rules = css.split('\n').filter((l) => /(?:color|--k)\s*:/.test(l));
  const dust = rules.filter((l) => /(?:\.|k-|tone-|cur-)dust\b/.test(l) && !l.includes('.backdrop'));
  expect(dust.length).toBeGreaterThan(5);
  for (const l of dust) expect(l.trim()).not.toMatch(/--color-ice\b|--color-uv-soft\b/);
  const shards = rules.filter((l) => /(?:\.|k-|results-)shards\b/.test(l));
  expect(shards.length).toBeGreaterThan(3);
  for (const l of shards) expect(l.trim()).not.toMatch(/--color-uv-soft\b|--color-uv\b/);
  for (const l of rules.filter((l) => /\.(?:res|hud-res|result-paid|claim-chip)\.components\b/.test(l))) expect(l.trim()).toContain('--color-res-components');
});

/** Every source file of the game's screens (the admin panel aside). */
function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return name === 'admin' ? [] : sources(path);
    return /\.tsx?$/.test(name) ? [path] : [];
  });
}

test('ninguna pantalla guarda su propio mapa de moneda a icono', () => {
  const offenders = sources(SRC)
    .filter((f) => !f.endsWith(join('ui', 'resources.ts')))
    .filter((f) => /\b(?:CURRENCY_ICON|FEE_ICON|PAID_ICON)\b|const ICON: Record</.test(readFileSync(f, 'utf8')))
    .map((f) => relative(SRC, f));
  expect(offenders).toEqual([]);
});

test('los componentes nunca llevan la llave, las señales nunca el radar y el material nunca la estación', () => {
  const offenders: string[] = [];
  for (const f of sources(SRC)) {
    const text = readFileSync(f, 'utf8');
    // A resource chip or a cost drawn with the wrong icon: the components' wrench, the signals' radar, the station.
    if (/kind="components"[^>]*icon="wrench"|icon="wrench"[^>]*kind="components"/.test(text)) offenders.push(`${relative(SRC, f)}: componentes con llave`);
    if (/signal: 'radar'|material: 'station'|components: 'wrench'/.test(text)) offenders.push(`${relative(SRC, f)}: mapa viejo`);
  }
  expect(offenders).toEqual([]);
});

test('los textos: «Te faltan recursos» en el Laboratorio y los componentes salen de la refinería y de las incursiones', () => {
  expect(copy.lab.board.short).toBe('Te faltan recursos');
  expect(copy.guide.chapters.station.points.some((p) => p.includes('componentes de la refinería y de las incursiones'))).toBe(true);
});
