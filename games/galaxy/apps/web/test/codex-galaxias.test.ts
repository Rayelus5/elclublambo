import { type CatalogView, type CodexProgress, TIERS, galaxyOfSeed } from '@galaxy/shared';
import { type AnomalyDef, DEFAULT_CONTENT } from '@galaxy/sim';
import { expect, test } from 'vitest';
import { codexEntries } from '../src/codex/entries';
import type { CodexBlock, CodexEntry } from '../src/codex/model';
import { CORE_SEEDS, PHENOMENON_SEEDS, SAME_SEEDS, TIER_SEEDS, TYPE_SEEDS } from '../src/codex/samples';
import { searchCodex } from '../src/codex/search';
import { CODEX_SECTIONS } from '../src/codex/sections';
import { familyOf } from '../src/codex/sections/galaxias';
import { runsToMeet, runsToMeetSatellite } from '../src/codex/sections/sucesos';
import { eventsText, galaxiesText } from '../src/codex/texts-galaxias';
import { copy } from '../src/copy/es';

// Galaxias y reliquias and Sucesos (1.1, C3; DESIGN_SYSTEM §8 septvicies): their records come from the live content (a
// retuned relic or event reads retuned), the samples still show what they stand for, and they open as the rules say:
// the rules of the relics always, a phenomenon or a finish once found (the Catálogo), an event by playing.

const fresh: CodexProgress = { sectors: {}, bossKills: 0, maxDepth: 0, level: 1 };
const byId = (list: CodexEntry[], id: string) => {
  const e = list.find((x) => x.id === id);
  if (!e) throw new Error(`no ${id}`);
  return e;
};
const rows = (e: CodexEntry) => Object.fromEntries(e.sheet ?? []);
const block = <K extends CodexBlock['kind']>(e: CodexEntry, kind: K) => e.blocks.find((b) => b.kind === kind) as Extract<CodexBlock, { kind: K }> | undefined;
const fmt = (n: number) => new Intl.NumberFormat('es-ES').format(n);
const catalog = (found: Record<string, string[]>): CatalogView => ({
  entries: Object.entries(found).flatMap(([kind, values]) => values.map((value) => ({ kind: kind as CatalogView['entries'][number]['kind'], value, found: true }))),
  found: 0,
  total: 0,
  percent: 0,
  rewards: [],
});
const G = galaxiesText;
const E = eventsText;

test('las galaxias de muestra siguen teniendo el rasgo que enseñan', () => {
  for (const [tier, seed] of Object.entries(TIER_SEEDS)) expect(TIERS[galaxyOfSeed(BigInt(seed)).tier], tier).toBe(tier);
  for (const [type, seed] of Object.entries(TYPE_SEEDS)) expect(galaxyOfSeed(BigInt(seed)).traits.galaxy_type, type).toBe(type);
  for (const [p, seed] of Object.entries(PHENOMENON_SEEDS)) expect(galaxyOfSeed(BigInt(seed)).traits.phenomenon, p).toBe(p);
  for (const [core, seed] of Object.entries(CORE_SEEDS)) expect(galaxyOfSeed(BigInt(seed)).traits.core, core).toBe(core);
  for (const [trait, { value, seeds }] of Object.entries(SAME_SEEDS)) {
    expect(seeds).toHaveLength(3);
    for (const s of seeds) expect((galaxyOfSeed(BigInt(s)).traits as unknown as Record<string, string>)[trait], `${trait} ${s}`).toBe(value);
  }
});

test('Galaxias y Sucesos van entre las Sondas y los Fragmentos, con direcciones únicas', () => {
  const slugs = CODEX_SECTIONS.map((s) => s.slug);
  expect(slugs.indexOf('galaxias')).toBe(slugs.indexOf('sondas') + 1);
  expect(slugs.indexOf('sucesos')).toBe(slugs.indexOf('galaxias') + 1);
  expect(slugs.at(-1)).toBe('fragmentos');
  const all = codexEntries();
  for (const sec of ['galaxies', 'events'] as const) {
    const mine = all.filter((e) => e.section === sec);
    expect(mine.length, sec).toBeGreaterThan(10);
    expect(new Set(mine.map((e) => e.slug)).size, sec).toBe(mine.length);
    for (const e of mine) expect(e.slug, e.id).toMatch(/^[a-z0-9-]+$/);
  }
  expect(new Set(all.map((e) => e.id)).size).toBe(all.length);
});

test('las rarezas, las familias, los núcleos y los conjuntos están siempre abiertos', () => {
  const e = codexEntries().filter((x) => x.section === 'galaxies');
  const always = e.filter((x) => ['tier', 'family', 'core', 'set'].includes(x.group ?? ''));
  expect(always.map((x) => x.group)).toEqual(expect.arrayContaining(['tier', 'family', 'core', 'set']));
  expect(always.filter((x) => x.group === 'tier')).toHaveLength(TIERS.length);
  expect(always.filter((x) => x.group === 'set')).toHaveLength(DEFAULT_CONTENT.relics.sets.length);
  for (const x of always) expect(x.open(fresh), x.id).toBe(true);
});

test('un fenómeno o un acabado se abre al encontrarlo en el Catálogo, y sin Catálogo sigue cerrado', () => {
  const closed = codexEntries();
  expect(byId(closed, 'galaxy-phenomenon-supernova').open(fresh)).toBe(false);
  expect(byId(closed, 'galaxy-finish-holo').open(fresh)).toBe(false);
  expect(byId(closed, 'galaxy-phenomenon-einstein_ring').hint).toBe('Se abre al conseguir una galaxia con anillo de Einstein');
  const open = codexEntries(DEFAULT_CONTENT, { catalog: catalog({ phenomenon: ['supernova'], finish: ['holo'] }) });
  expect(byId(open, 'galaxy-phenomenon-supernova').open(fresh)).toBe(true);
  expect(byId(open, 'galaxy-finish-holo').open(fresh)).toBe(true);
  expect(byId(open, 'galaxy-phenomenon-pulsar').open(fresh)).toBe(false);
  // Only a phenomenon found opens a phenomenon (the same value under another kind does not).
  const types = codexEntries(DEFAULT_CONTENT, { catalog: catalog({ galaxy_type: ['supernova'], palette: ['holo'] }) });
  expect(byId(types, 'galaxy-phenomenon-supernova').open(fresh)).toBe(false);
  expect(byId(types, 'galaxy-finish-holo').open(fresh)).toBe(false);
  // The season's own finish is not in the album: it has no record (every one can open).
  expect(closed.some((x) => x.id === 'galaxy-finish-rift')).toBe(false);
});

test('las fichas de las reliquias salen del contenido publicado', () => {
  const live = structuredClone(DEFAULT_CONTENT);
  live.relics.tier[2] = 1.42;
  live.relics.phenomena.supernova.damage = 33;
  live.relics.phenomena.supernova.cooldown = 7.5;
  live.relics.families.blades.damage = 11;
  live.relics.quasar.cooldown = 4.25;
  live.relics.singularity.cooldown = 15;
  live.relics.double.delay = 0.3;
  live.dash.cometMax = 4;
  live.relics.size['medium'] = 1.1;
  const e = codexEntries(live);
  const rare = byId(e, 'galaxy-tier-rare');
  expect(rows(rare)[G.stats.power]).toBe('×1,42');
  expect(rare.sub).toBe('Potencia ×1,42');
  const bars = block(rare, 'tiers');
  expect(bars?.rows.find((r) => r.tier === 'rare')).toMatchObject({ value: '×1,42', here: true });
  const nova = byId(e, 'galaxy-phenomenon-supernova');
  expect(rows(nova)[G.stats.damage]).toBe('33');
  expect(rows(nova)[G.stats.every]).toBe('7,5 s');
  // Its damage by rarity, on a medium galaxy of bright core at level 1: 33 × the rarity × the medium size.
  const novaBars = block(nova, 'tiers');
  expect(novaBars?.rows.find((r) => r.tier === 'rare')?.value).toBe(fmt(Math.round(33 * 1.42 * 1.1 * 100) / 100));
  expect(rows(byId(e, 'galaxy-family-blades'))[G.stats.damage]).toBe('11');
  expect(rows(byId(e, 'galaxy-core-quasar'))[G.stats.quasar]).toMatch(/cada 4,25 s$/);
  expect(byId(e, 'galaxy-core-quasar').text).toMatch(/Cada 4,25 s/);
  expect(rows(byId(e, 'galaxy-core-double_nucleus'))[G.stats.secondShot]).toBe('0,3 s');
  expect(block(byId(e, 'galaxy-tier-mythic'), 'kv')?.lead).toMatch(/Cada 15 s/);
  expect(rows(byId(e, 'galaxy-phenomenon-comet'))[G.stats.dashCharges]).toMatch(/hasta \+4$/);
  // What the power is made of: the live size factors.
  expect(Object.fromEntries(block(rare, 'kv')?.rows ?? [])[G.values.ofSize]).toMatch(/Mediana ×1,1/);
});

test('un conjunto enseña sus bonos del contenido, y uno nuevo del contenido sale sin código', () => {
  const live = structuredClone(DEFAULT_CONTENT);
  live.relics.sets.push({ id: 'twin-rings', name: 'Anillos gemelos', description: 'Un anillo y un púlsar', kind: 'combo', type: 'ring', phenomenon: 'pulsar', bonus: { stats: [{ stat: 'crit', value: 0.12 }] } });
  const same = live.relics.sets.find((s) => s.kind === 'same' && s.trait === 'palette');
  if (same?.kind === 'same') same.tiers[1]!.bonus = { stats: [{ stat: 'elemental', value: 0.6 }] };
  const e = codexEntries(live);
  const twin = byId(e, 'galaxy-set-twin-rings');
  expect(twin.slug).toBe('conjunto-twin-rings');
  expect(rows(twin)[G.stats.bonus]).toBe('Crítico +12 %');
  expect(twin.related).toEqual(['galaxy-family-aura', 'galaxy-phenomenon-pulsar']);
  expect(byId(e, 'galaxy-phenomenon-pulsar').related).toContain('galaxy-set-twin-rings');
  expect(twin.art).toEqual({ kind: 'galaxy', seeds: [TYPE_SEEDS['ring'], PHENOMENON_SEEDS['pulsar']] });
  expect(rows(byId(e, `galaxy-set-${same!.id}`))[G.stats.withN(3)]).toBe('Potencia elemental +60 %');
  // The sky set lists each background's live bonus.
  const sky = live.relics.sets.find((s) => s.kind === 'same' && s.trait === 'background')!;
  live.relics.backgrounds['cmb'] = { stat: 'luck', value: 0.21 };
  const bg = Object.fromEntries(byId(codexEntries(live), `galaxy-set-${sky.id}`).blocks.flatMap((b) => (b.kind === 'kv' ? b.rows : [])));
  expect(bg['Fondo de microondas']).toBe('+21 % de suerte');
});

test('cada familia sale del tipo de galaxia que la da y dice qué cambia la galaxia', () => {
  expect(familyOf('spiral', DEFAULT_CONTENT)).toBe('blades');
  const ray = byId(codexEntries(), 'galaxy-family-ray');
  expect(ray.sub).toBe('De las galaxias de tipo espiral barrada');
  const galaxy = Object.fromEntries(ray.blocks.flatMap((b) => (b.kind === 'kv' ? b.rows : [])));
  expect(galaxy['Brazos']).toMatch(/^Uno por brazo/);
  expect(galaxy['De canto']).toBe(copy.hangar.sheet.shapes.line);
  // The ring never comes edge-on: its aura has two shapes, not three.
  const aura = Object.fromEntries(byId(codexEntries(), 'galaxy-family-aura').blocks.flatMap((b) => (b.kind === 'kv' ? b.rows : [])));
  expect(aura['De canto']).toBeUndefined();
  expect(aura['Inclinada']).toBe(copy.hangar.sheet.shapes.cone);
  // The jets need a quasar core, from the engine's own rules.
  expect(rows(byId(codexEntries(), 'galaxy-phenomenon-relativistic_jets'))[G.stats.needs]).toBe('Núcleo cuásar');
  expect(rows(byId(codexEntries(), 'galaxy-phenomenon-satellite_galaxy'))[G.stats.never]).toBe('En fusión');
});

test('un suceso se abre tras las incursiones que suele tardar en salir, según sus pesos publicados', () => {
  // Wrecks: 1,5 events a layer × 3 of 14,5 of the weight ≈ 0,31 a layer: four runs.
  expect(runsToMeet(DEFAULT_CONTENT, 'wreck')).toBe(4);
  expect(runsToMeet(DEFAULT_CONTENT, 'bounty')).toBe(7);
  expect(runsToMeetSatellite(DEFAULT_CONTENT)).toBe(4);
  const e = codexEntries();
  const wreck = byId(e, 'event-wreck');
  expect(wreck.hint).toBe(E.hints.runs(4));
  expect(wreck.open({ ...fresh, runs: 3 })).toBe(false);
  expect(wreck.open({ ...fresh, runs: 4 })).toBe(true);
  expect(wreck.step?.({ ...fresh, runs: 1 })?.label).toBe('Incursiones 1 de 4');
  // An older server (no runs): closed.
  expect(wreck.open(fresh)).toBe(false);
  // Retuned weights read retuned: a wreck twice as common opens sooner; one that never comes never opens.
  const live = structuredClone(DEFAULT_CONTENT);
  live.events.weights.wreck = 12;
  live.events.weights.bounty = 0;
  expect(runsToMeet(live, 'wreck')).toBe(2);
  const l = codexEntries(live);
  expect(byId(l, 'event-wreck').open({ ...fresh, runs: 2 })).toBe(true);
  expect(byId(l, 'event-bounty').open({ ...fresh, runs: 99 })).toBe(false);
  expect(byId(l, 'event-bounty').hint).toBe(E.hints.never);
  // The beacon with the first Núcleo, the Static with the first run, the anomalies by playing during a season.
  expect(byId(e, 'event-beacon').open({ ...fresh, bossKills: 1 })).toBe(true);
  expect(byId(e, 'event-beacon').open(fresh)).toBe(false);
  expect(byId(e, 'event-still').open({ ...fresh, runs: 1 })).toBe(true);
  const anomaly = byId(e, `event-anomaly-${DEFAULT_CONTENT.anomalies[0]!.id}`);
  expect(anomaly.open({ ...fresh, runs: 50 })).toBe(false);
  expect(anomaly.open({ ...fresh, seasons: [{ id: 's1', name: 'Temporada 1', startsAt: '2026-11-10T00:00:00.000Z', current: true, played: true }] })).toBe(true);
});

test('las fichas de los sucesos salen del contenido publicado', () => {
  const live = structuredClone(DEFAULT_CONTENT);
  live.events.wreck.hold = 6.5;
  live.events.wreck.coins = 30;
  live.events.wreck.perLayer = 1;
  live.events.storm.damage = 0.09;
  live.events.meteors.radius = 77;
  live.events.ambush.count = 7;
  live.events.ambush.perLayer = 2;
  live.satellites.hp = 99;
  live.stillness.hurt = 15;
  live.sectors[0]!.beacon.seconds = 75;
  const e = codexEntries(live);
  const wreck = byId(e, 'event-wreck');
  expect(rows(wreck)[E.stats['hold']!]).toBe('6,5 s');
  const loot = block(wreck, 'loot');
  expect(loot?.rows[0]?.items.find((x) => x.res === 'coins')?.n).toBe(30);
  // Each layer adds `perLayer` of the first layer's loot: layer 3 of 100 % more a layer is three times.
  expect(loot?.rows[2]?.items.find((x) => x.res === 'coins')?.n).toBe(90);
  expect(loot?.note).toBe('Cada capa suma un 100 % al botín de la primera');
  expect(rows(byId(e, 'event-storm'))[E.stats['damage']!]).toBe('9 % de tu vida por segundo');
  expect(rows(byId(e, 'event-meteors'))[E.stats['radius']!]).toBe('77');
  const ambush = Object.fromEntries(block(byId(e, 'event-ambush'), 'kv')?.rows ?? []);
  expect(ambush['Capa 3']).toBe('11');
  expect(rows(byId(e, 'event-satellite'))[E.stats['hp']!]).toBe('99');
  expect(rows(byId(e, 'event-still'))[E.stats['hurtAt']!]).toBe('15 s');
  // Beacons that differ by sector are listed sector by sector.
  const beacon = byId(e, 'event-beacon');
  expect(rows(beacon)[E.stats['reach']!]).toBe('75 s');
  expect(block(beacon, 'list')?.rows.find((r) => r.to === `sector-${live.sectors[1]!.id}`)?.detail).toMatch(/^60 s para llegar/);
});

test('dónde y cuándo sale un suceso: su parte de los sucesos, los sectores que lo prefieren y sus franjas', () => {
  const e = codexEntries();
  const where = block(byId(e, 'event-meteors'), 'list')!.rows;
  expect(where[0]).toEqual({ place: E.where.everywhere, detail: 'El 13,8 % de los sucesos' });
  // The frost rings rain more of it, and call it their own way.
  const frost = where.find((r) => r.to === 'sector-frost-rings');
  expect(frost?.detail).toBe('Granizo de hielo, el 19,4 % de los sucesos');
  expect(where.at(-1)?.detail).toBe('Hasta 2 por capa: entre el 35 y el 120\u00a0s (85\u00a0%) y entre el 150 y el 240\u00a0s (65\u00a0%)');
  expect(byId(e, 'event-meteors').related).toContain('sector-frost-rings');
  // Its art: the meteor of the sector where it comes most.
  expect(byId(e, 'event-meteors').art).toMatchObject({ kind: 'sprite', sprite: 'event-meteor-frost-rings' });
});

test('una anomalía enseña lo que cambia y cómo afrontarla por sus valores, también una nueva del contenido', () => {
  const live = structuredClone(DEFAULT_CONTENT);
  const fresh2: AnomalyDef = { id: 'deep-cold', name: 'Frío profundo', description: 'Todo va más lento y aguanta más', enemyHp: 1.4, enemyDamage: 1, enemySpeed: 0.8, spawn: 1, elite: 1, xp: 1, contagion: null, frost: null };
  live.anomalies.push(fresh2);
  const e = codexEntries(live);
  const a = byId(e, 'event-anomaly-deep-cold');
  expect(a.title).toBe('Frío profundo');
  expect(a.text).toBe('Todo va más lento y aguanta más');
  expect(a.sheet).toEqual([
    [E.stats['enemyHp'], '×1,4'],
    [E.stats['enemySpeed'], '×0,8'],
  ]);
  expect(a.fight).toEqual([E.anomalyTips.hpUp]);
  expect(a.art).toEqual({ kind: 'scene', scene: 'anomaly-tough' });
  const contagion = byId(e, 'event-anomaly-contagion');
  expect(rows(contagion)[E.stats['contagion']!]).toBe('Radio 70 durante 3 s');
  expect(contagion.fight).toContain(E.anomalyTips.contagion);
});

test('PERKINS se cita por radio en palabras llanas, sin las marcas de su canal ni su nombre delante', () => {
  const e = codexEntries();
  const quoted = e.filter((x) => x.section === 'events' && x.radio);
  expect(quoted.map((x) => x.id)).toEqual(expect.arrayContaining(['event-wreck', 'event-storm', 'event-satellite', 'event-beacon']));
  for (const x of quoted) expect(x.radio!.text, x.id).not.toMatch(/\[\[|\]\]|\{res:|^PERKINS/);
  expect(byId(e, 'event-wreck').radio?.text).toMatch(/^Una nave abandonada\. Quédate dentro/);
});

test('la búsqueda encuentra lo abierto de Galaxias y Sucesos y nunca lo cerrado', () => {
  const e = codexEntries();
  expect(searchCodex(e, fresh, 'linaje').map((x) => x.id)).toContain(`galaxy-set-lineage`);
  expect(searchCodex(e, fresh, 'relativistas')).toEqual([]);
  const found = codexEntries(DEFAULT_CONTENT, { catalog: catalog({ phenomenon: ['relativistic_jets'] }) });
  expect(searchCodex(found, fresh, 'relativistas').map((x) => x.id)).toEqual(['galaxy-phenomenon-relativistic_jets']);
  expect(searchCodex(e, { ...fresh, runs: 9 }, 'granizo').map((x) => x.id)).toContain('event-meteors');
});

test('los textos de Galaxias y Sucesos no llevan flechas ni números escritos', () => {
  const texts: string[] = [];
  const walk = (v: unknown) => {
    if (typeof v === 'string') texts.push(v);
    else if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v === 'object') Object.values(v).forEach(walk);
  };
  walk(galaxiesText);
  walk(eventsText);
  // No number written into a fixed text: every one is a parameter filled from the content.
  for (const s of texts) expect(s, s).not.toMatch(/[→›↑←\d]/);
  const built: string[] = [];
  for (const e of codexEntries().filter((x) => x.section === 'galaxies' || x.section === 'events')) built.push(e.title, e.sub, e.hint, ...e.tags, ...(e.fight ?? []));
  for (const s of built) expect(s, s).not.toMatch(/[→›↑←]/);
});
