import type { CodexProgress, SectorCard } from '@galaxy/shared';
import { DEFAULT_CONTENT } from '@galaxy/sim';
import { expect, test } from 'vitest';
import { silhouettePixels, SPRITES } from '../src/arena/sprites';
import { CHAPTERS, currentChapter } from '../src/codex/chapters';
import { codexEntries } from '../src/codex/entries';
import type { CodexEntry } from '../src/codex/model';
import { searchCodex } from '../src/codex/search';
import { CODEX_SECTIONS } from '../src/codex/sections';
import { isNew, noteOpen, noteRead, recentlyOpened, whenLabel } from '../src/codex/seen';
import { copy } from '../src/copy/es';

// The Códice as a wiki (1.1, C1; DESIGN_SYSTEM §8 septvicies): one pure builder per section turns the live content into
// records with their numbers. These tests prove the numbers come from the content (a retuned content reads retuned), the
// search never finds a locked record, and the «Nuevo» marks behave.

const fresh: CodexProgress = { sectors: {}, bossKills: 0, maxDepth: 0, level: 1 };
const byId = (list: CodexEntry[], id: string) => list.find((e) => e.id === id)!;
const rows = (e: CodexEntry) => Object.fromEntries(e.sheet ?? []);
const fmt = (n: number) => new Intl.NumberFormat('es-ES').format(n);

test('cada sección tiene su dirección y sus registros ids y direcciones únicos', () => {
  const slugs = CODEX_SECTIONS.map((s) => s.slug);
  expect(slugs).toEqual(['cronica', 'sectores', 'nucleos', 'bestiario', 'arsenal', 'sondas', 'galaxias', 'sucesos', 'fragmentos']);
  const all = codexEntries();
  expect(new Set(all.map((e) => e.id)).size).toBe(all.length);
  for (const s of CODEX_SECTIONS) {
    const mine = all.filter((e) => e.section === s.id);
    expect(mine.length, s.id).toBeGreaterThan(0);
    expect(new Set(mine.map((e) => e.slug)).size, s.id).toBe(mine.length);
  }
  // The old Códice's ids stay (the seen marks and the content texts test read them).
  for (const id of ['chronicle-0', 'chapter-1', 'sector-outer-nebula', 'core-hive', 'beast-mite', 'fragment-4']) expect(all.some((e) => e.id === id), id).toBe(true);
});

test('una especie se abre al aguantar en su sector hasta que aparece, y su Núcleo al purgarlo', () => {
  const e = codexEntries();
  const mite = byId(e, 'beast-mite');
  const shell = byId(e, 'beast-shell');
  const hive = byId(e, 'core-hive');
  const played = { ...fresh, sectors: { 'outer-nebula': { maxSeconds: 30, bossKills: 0 } } };
  expect(mite.open(played)).toBe(true);
  expect(shell.open(played)).toBe(false);
  expect(hive.open(played)).toBe(false);
  expect(hive.open({ ...played, sectors: { 'outer-nebula': { maxSeconds: 400, bossKills: 1 } } })).toBe(true);
  expect(mite.fight?.length).toBeGreaterThan(0);
  // How far you are: the best time there against the minute it comes.
  expect(shell.step?.(played)?.label).toMatch(/^Mejor 0:30 de \d+:\d\d$/);
});

// Nov plan B4: every Core shows its three forms. A sector's later form opens once a run there purged the layer it first
// comes in; the deep Core's, by reaching its layer (like the first one, at layer 4).
test('el Códice muestra las tres formas de cada Núcleo y oculta las que aún no has purgado', () => {
  const cores = codexEntries().filter((x) => x.section === 'cores');
  expect(cores).toHaveLength(18);
  expect(cores.slice(0, 3).map((x) => x.id)).toEqual(['core-hive', 'core-hive-swarm', 'core-hive-queen']);
  for (const c of cores) expect(c.text, c.id).not.toBe('');
  const at = (id: string) => byId(cores, id);
  const nebula = (maxBossKills: number) => ({ ...fresh, sectors: { 'outer-nebula': { maxSeconds: 900, bossKills: 9, maxBossKills } } });
  expect(at('core-hive').open(nebula(1))).toBe(true);
  expect(at('core-hive-swarm').open(nebula(1))).toBe(false);
  expect(at('core-hive-swarm').open(nebula(2))).toBe(true);
  expect(at('core-hive-queen').open(nebula(2))).toBe(false);
  expect(at('core-hive-queen').open(nebula(3))).toBe(true);
  expect(at('core-hive-swarm').hint).toMatch(/capa 2 de Nebulosa Exterior/);
  expect(at('core-hive-queen').step?.(nebula(1))?.label).toBe('Capa 1 de 3');
  // An older answer of the server, without the deepest purge, keeps them hidden.
  expect(at('core-hive-swarm').open({ ...fresh, sectors: { 'outer-nebula': { maxSeconds: 900, bossKills: 9 } } })).toBe(false);
  // The season sector has no deep Core: its forms come at layers 2 and 3 too.
  expect(at('core-signal-answer').open({ ...fresh, sectors: { 'signal-rift': { maxSeconds: 900, bossKills: 3, maxBossKills: 3 } } })).toBe(true);
  // The deep Core: layer 4, then 8, then 12 of any sector.
  expect(at('core-echo-core').open({ ...fresh, maxDepth: 4 })).toBe(true);
  expect(at('core-echo-choir').open({ ...fresh, maxDepth: 7 })).toBe(false);
  expect(at('core-echo-choir').open({ ...fresh, maxDepth: 8 })).toBe(true);
  expect(at('core-echo-mirror').open({ ...fresh, maxDepth: 12 })).toBe(true);
  expect(at('core-echo-mirror').hint).toMatch(/capa 12/);
  expect(at('core-echo-core').group).toBe('deep');
  // The new forms say how to face their new attack.
  for (const id of ['core-hive-swarm', 'core-glacier-egg', 'core-anvil-hammer']) expect(at(id).fight?.length, id).toBeGreaterThan(0);
});

test('PERKINS tiene una frase para cada forma nueva de Núcleo', () => {
  for (const b of DEFAULT_CONTENT.bosses) if (b.id !== 'hive') expect(copy.arena.radio.bosses[b.id], b.id).toMatch(/^PERKINS: /);
  // The page quotes him without his name in front.
  expect(byId(codexEntries(), 'core-glacier').radio?.text).toMatch(/^La Madre Glaciar/);
});

test('las fichas salen del contenido publicado: un Núcleo retocado se lee retocado', () => {
  const live = structuredClone(DEFAULT_CONTENT);
  const hive = live.bosses.find((b) => b.id === 'hive')!;
  hive.hp = 12_345;
  hive.damage = 77;
  hive.scaling.hpPerLayer = 0.5;
  const pattern = hive.phases[0]!.patterns[0]!;
  (pattern as { damage?: number }).damage = 321;
  live.sectors[0]!.enemyHp = 1.85;
  const e = codexEntries(live);
  const core = byId(e, 'core-hive');
  expect(rows(core)[copy.codex.stats.hp]).toBe(fmt(12_345));
  expect(rows(core)[copy.codex.stats.touch]).toBe('77');
  // Its life layer by layer, in its own sector: base × (1 + 0,5 per layer) × the sector's 1,85.
  const layers = core.blocks.find((b) => b.kind === 'layers');
  const second = layers?.kind === 'layers' ? layers.rows[1]! : undefined;
  expect(second?.hp).toBe(fmt(Math.round(12_345 * (1 + 0.5 * ((second?.layer ?? 0) - 1)) * 1.85)));
  expect(second?.layer).toBeGreaterThan(1);
  expect(layers?.kind === 'layers' && layers.grows).toMatch(/\+50 % vida/);
  // Its attacks' numbers.
  const phases = core.blocks.find((b) => b.kind === 'phases');
  const first = phases?.kind === 'phases' ? phases.phases[0]!.attacks[0]! : undefined;
  expect(Object.fromEntries(first?.nums ?? [])[copy.codex.nums['damage']!]).toBe('321');
  // The sector's sheet.
  expect(rows(byId(e, `sector-${live.sectors[0]!.id}`))[copy.codex.stats.enemyHp]).toBe('×1,85');
  // A creature's.
  const mite = live.enemies.find((x) => x.id === 'mite')!;
  mite.hp = 4321.5;
  expect(rows(byId(codexEntries(live), 'beast-mite'))[copy.codex.stats.hp]).toBe(fmt(4321.5));
});

test('la paga y lo que abre un sector salen del hangar, y sin él no se inventan', () => {
  const s = DEFAULT_CONTENT.sectors[1]!;
  const card = { id: s.id, pay: 1.7, condition: { sector: DEFAULT_CONTENT.sectors[0]!.id, stat: 'bossKills', value: 3 } } as unknown as SectorCard;
  const withLive = byId(codexEntries(DEFAULT_CONTENT, { sectors: [card] }), `sector-${s.id}`);
  expect(rows(withLive)[copy.codex.stats.pay]).toBe('×1,7');
  const list = withLive.blocks.find((b) => b.kind === 'list');
  expect(list?.kind === 'list' && list.rows.find((r) => r.place === copy.codex.howOpens)?.detail).toMatch(/3/);
  const without = byId(codexEntries(), `sector-${s.id}`);
  expect(rows(without)[copy.codex.stats.pay]).toBeUndefined();
  const list2 = without.blocks.find((b) => b.kind === 'list');
  expect(list2?.kind === 'list' && list2.rows.some((r) => r.place === copy.codex.howOpens)).toBe(false);
});

test('un ataque que el Códice no conoce se enseña con un texto genérico y sin romper', () => {
  const live = structuredClone(DEFAULT_CONTENT);
  (live.bosses[0]!.phases[0]!.patterns as unknown[]).push({ kind: 'nova-nueva', count: 9 });
  const phases = byId(codexEntries(live), `core-${live.bosses[0]!.id}`).blocks.find((b) => b.kind === 'phases');
  const atk = phases?.kind === 'phases' ? phases.phases[0]!.attacks.at(-1) : undefined;
  expect(atk?.explain).toBe(copy.codex.patternOther);
});

// Lote 1.1 (SIM 1.23.0): the four new attacks of the Núcleos have their name, what they do, how to face them and their
// numbers in their units; a phase that chains two attacks says so.
test('los cuatro ataques nuevos tienen nombre, explicación, consejo y sus números, y la fase dice su combo', () => {
  const live = structuredClone(DEFAULT_CONTENT);
  const glacier = live.bosses.find((b) => b.id === 'glacier')!;
  glacier.phases[2]!.patterns.push(
    { kind: 'gravity', windup: 0.6, duration: 1.8, radius: 240, pull: 60, count: 22, speed: 125, damage: 11 },
    { kind: 'rain', count: 5, step: 0.3, delay: 0.8, radius: 32, damage: 16 },
  );
  glacier.phases[2]!.combo = { every: 2, gap: 0.7 };
  const phases = byId(codexEntries(live), 'core-glacier').blocks.find((b) => b.kind === 'phases');
  const last = phases?.kind === 'phases' ? phases.phases[2]! : undefined;
  expect(last?.combo).toEqual({ every: 2, gap: 0.7 });
  expect(phases?.kind === 'phases' ? phases.phases[0]!.combo : 'x').toBeNull();
  const t = copy.codex;
  for (const kind of ['gravity', 'shadows', 'cross', 'rain']) {
    const atk = last?.attacks.find((a) => a.kind === kind);
    expect(atk?.name, kind).toBe(t.patterns[kind]!.name);
    expect(atk?.explain, kind).toBe(t.patterns[kind]!.explain);
    expect(t.patternTips[kind], kind).toBeTruthy();
    expect(atk?.nums.length, kind).toBeGreaterThan(3);
  }
  const nums = (kind: string) => Object.fromEntries(last!.attacks.find((a) => a.kind === kind)!.nums);
  expect(nums('cross')[t.nums['arms']!]).toBe('4');
  expect(nums('cross')[t.nums['turn']!]).toBe('60°');
  expect(nums('shadows')[t.nums['replicas']!]).toBe('3');
  expect(nums('gravity')[t.nums['ringBullets']!]).toBe('22');
  expect(nums('gravity')[t.nums['windup']!]).toBe('0,6 s');
  // Beta 1.2, M2: how hard it pulls is a speed, units per second, like a turn's degrees per second.
  expect(nums('gravity')[t.nums['pull']!]).toBe('60/s');
  expect(nums('rain')[t.nums['beat']!]).toBe('0,3 s');
});

test('la búsqueda solo encuentra lo que has descifrado', () => {
  const e = codexEntries();
  expect(searchCodex(e, fresh, 'premisa').map((x) => x.id)).toEqual(['chronicle-0']);
  // «La Señal» (level 12) is locked at level 1: no hit, not even by a word of its story.
  expect(searchCodex(e, fresh, 'senal fisura')).toEqual([]);
  expect(searchCodex(e, { ...fresh, level: 12 }, 'senal fisura').map((x) => x.id)).toContain('chronicle-11');
  // Accents and case aside, every word must match.
  const played = { ...fresh, sectors: { 'outer-nebula': { maxSeconds: 30, bossKills: 0 } } };
  expect(searchCodex(e, played, 'ÁCARO').map((x) => x.id)).toContain('beast-mite');
  expect(searchCodex(e, played, 'acaro zzz')).toEqual([]);
  expect(searchCodex(e, played, '   ')).toEqual([]);
});

test('la portada enseña el capítulo de la temporada abierta, o el último', () => {
  expect(CHAPTERS[0]!.id).toBe('chapter-1');
  const season = (id: string, current: boolean) => ({ id, name: id, startsAt: '2026-11-01T00:00:00.000Z', current, played: true });
  expect(currentChapter({ ...fresh, seasons: [season('season-1', true)] })?.id).toBe('chapter-1');
  // The open season has no chapter yet: the newest that started.
  expect(currentChapter({ ...fresh, seasons: [season('season-1', false), season('season-9', true)] })?.id).toBe('chapter-1');
  // An older server (no seasons): the newest chapter.
  expect(currentChapter(fresh)?.id).toBe(CHAPTERS.at(-1)!.id);
  const extra = [...CHAPTERS, { ...CHAPTERS[0]!, id: 'chapter-2', season: 'season-2' }];
  expect(currentChapter({ ...fresh, seasons: [season('season-1', false), season('season-2', true)] }, extra)?.id).toBe('chapter-2');
});

// Season 3 «El Gran Frío» (lote 1.1, PR7; approved demo D0): its chapter opens when the season starts, and every
// chapter's title is its own name with the season as a small tag («Temporada 3»), never «Temporada 1 · La Señal».
test('el capítulo de la Temporada 3 se abre al empezar la temporada, y cada capítulo lleva la temporada en su etiqueta', () => {
  const season = (id: string, current: boolean) => ({ id, name: id, startsAt: '2027-01-01T00:00:00.000Z', current, played: false });
  const cold = CHAPTERS.find((c) => c.season === 'season-3')!;
  expect(cold).toMatchObject({ id: 'chapter-3', slug: 'temporada-3', number: 3, title: 'El Gran Frío', biome: 'ice' });
  expect(cold.open(fresh)).toBe(false);
  expect(cold.open({ ...fresh, seasons: [season('season-3', true)] })).toBe(true);
  expect(currentChapter({ ...fresh, seasons: [season('season-2', false), season('season-3', true)] })?.id).toBe('chapter-3');
  expect(CHAPTERS.find((c) => c.season === 'season-1')!.title).toBe('La Señal');
  for (const c of CHAPTERS) {
    expect(c.title, c.id).not.toMatch(/[·:—]|^Temporada/);
    expect(c.radio ?? '', c.id).not.toMatch(/\.$/);
  }
  const entry = byId(codexEntries(), 'chapter-3');
  expect(entry.tags).toContain(copy.codex.tags.season(3));
  expect(entry.related).toEqual(expect.arrayContaining(['event-anomaly-frost-trail', 'sector-frost-rings']));
});

test('lo nuevo: la primera visita no marca nada y lo que se abre después sí, hasta leerlo', () => {
  const first = noteOpen(null, ['a', 'b'], 1000);
  expect(isNew(first, 'a')).toBe(false);
  expect(recentlyOpened(first)).toEqual([]);
  const later = noteOpen(first, ['a', 'b', 'c'], 5000);
  expect(isNew(later, 'c')).toBe(true);
  expect(noteOpen(later, ['a', 'b', 'c'], 9000)).toBe(later);
  const more = noteOpen(later, ['a', 'b', 'c', 'd'], 7000);
  expect(recentlyOpened(more).map((x) => x.id)).toEqual(['d', 'c']);
  const read = noteRead(more, 'c');
  expect(isNew(read, 'c')).toBe(false);
  expect(recentlyOpened(read).map((x) => x.id)).toEqual(['d', 'c']);
  const now = new Date(2026, 11, 7, 12).getTime();
  expect(whenLabel(new Date(2026, 11, 7, 1).getTime(), now)).toBe(copy.codex.today);
  expect(whenLabel(new Date(2026, 11, 6, 23).getTime(), now)).toBe(copy.codex.yesterday);
  expect(whenLabel(new Date(2026, 11, 3, 9).getTime(), now)).toBe('Hace 4 días');
});

test('la silueta de un registro cerrado tiene la forma del dibujo y ni uno de sus colores', () => {
  const def = SPRITES['mite']!;
  const sil = silhouettePixels(def, 0);
  expect(sil.w).toBe(def.w + 2);
  expect(sil.h).toBe(def.h + 2);
  const colours = new Set<string>();
  let solid = 0;
  for (let i = 0; i < sil.data.length; i += 4) {
    if (sil.data[i + 3] === 0) continue;
    solid++;
    colours.add(`${sil.data[i]},${sil.data[i + 1]},${sil.data[i + 2]}`);
  }
  expect([...colours].sort()).toEqual(['26,28,58', '59,65,130']);
  const own = def.frames[0]!.join('').replace(/\./g, '').length;
  expect(solid).toBeGreaterThan(own);
});

test('los textos del Códice no llevan flechas de texto ni números de ajuste escritos', () => {
  const texts: string[] = [];
  const walk = (v: unknown) => {
    if (typeof v === 'string') texts.push(v);
    else if (v && typeof v === 'object') Object.values(v).forEach(walk);
  };
  walk(copy.codex);
  for (const e of codexEntries()) texts.push(e.title, e.sub, e.hint, ...(e.fight ?? []));
  for (const s of texts) expect(s, s).not.toMatch(/[→›↑←]/);
});
