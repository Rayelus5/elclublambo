import type { CodexProgress, ProbeCard } from '@galaxy/shared';
import { DEFAULT_CONTENT } from '@galaxy/sim';
import { expect, test } from 'vitest';
import type { ArsenalBlock } from '../src/codex/arsenal-model';
import { codexEntries } from '../src/codex/entries';
import { type CodexEntry, inFilter } from '../src/codex/model';
import { CODEX_SECTIONS, sectionById } from '../src/codex/sections';
import { noteOpenBySection } from '../src/codex/seen';
import { copy } from '../src/copy/es';

// The Arsenal and the Sondas (1.1, C2; DESIGN_SYSTEM §8 septvicies): one record per weapon, variant, evolution and
// passive of the live content, always open, and one per probe, open once the account has it (the hangar says so).
// Every number comes from the content passed in: these tests retune it and read the retuned values back.

const t = copy.codex;
const a = t.arsenal;
const fresh: CodexProgress = { sectors: {}, bossKills: 0, maxDepth: 0, level: 1 };
const byId = (list: CodexEntry[], id: string) => {
  const e = list.find((x) => x.id === id);
  if (!e) throw new Error(`no ${id}`);
  return e;
};
const rows = (e: CodexEntry) => Object.fromEntries(e.sheet ?? []);
const block = <K extends ArsenalBlock['kind']>(e: CodexEntry, kind: K) => e.blocks.find((b) => b.kind === kind) as Extract<ArsenalBlock, { kind: K }> | undefined;
const fmt = (n: number) => new Intl.NumberFormat('es-ES').format(n);

/** A hangar probe card as the server sends it (only what the Códice reads matters). */
function card(id: string, over: Partial<ProbeCard> = {}): ProbeCard {
  const p = DEFAULT_CONTENT.probes.find((x) => x.id === id)!;
  return {
    id,
    name: p.name,
    description: p.description,
    sprite: p.sprite,
    hp: p.hp,
    speed: p.speed,
    weapon: { id: p.weapon, name: p.weapon, icon: '' },
    quirk: p.quirk,
    unlocked: false,
    condition: null,
    progress: 0,
    level: 1,
    maxLevel: 10,
    next: null,
    bonuses: [],
    variant: p.weapon,
    variants: [],
    skin: null,
    skins: [],
    runs: 0,
    ...over,
  };
}

test('el Arsenal y las Sondas van entre el Bestiario y los Fragmentos', () => {
  const slugs = CODEX_SECTIONS.map((s) => s.slug);
  expect(slugs.indexOf('arsenal')).toBe(slugs.indexOf('bestiario') + 1);
  expect(slugs.indexOf('sondas')).toBe(slugs.indexOf('arsenal') + 1);
  expect(slugs.at(-1)).toBe('fragmentos');
});

test('el Arsenal tiene un registro por arma y por pasiva del contenido, siempre abierto y con su icono', () => {
  const all = codexEntries();
  const arsenal = all.filter((e) => e.section === 'arsenal');
  expect(arsenal).toHaveLength(DEFAULT_CONTENT.weapons.length + DEFAULT_CONTENT.passives.length);
  expect(new Set(arsenal.map((e) => e.slug)).size).toBe(arsenal.length);
  for (const e of arsenal) expect(e.open(fresh), e.id).toBe(true);
  const pulse = byId(all, 'weapon-pulse');
  expect(pulse.slug).toBe('pulse');
  expect(pulse.art).toMatchObject({ kind: 'weapon', sprite: 'icon-pulse', tone: 'weapon' });
  expect(pulse.group).toBe('weapon');
  expect(byId(all, 'weapon-pulse-storm').group).toBe('evolution');
  expect(byId(all, 'weapon-pulse-twin').group).toBe('variant');
  expect(byId(all, 'passive-capacitor').group).toBe('passive');
  // The order: weapons, evolutions, variants, passives.
  const groups = arsenal.map((e) => e.group);
  expect(groups.indexOf('evolution')).toBeGreaterThan(groups.lastIndexOf('weapon'));
  expect(groups.indexOf('passive')).toBeGreaterThan(groups.lastIndexOf('variant'));
  // A content with a new weapon gets its record without a deploy.
  const live = structuredClone(DEFAULT_CONTENT);
  live.weapons.push({ ...structuredClone(live.weapons[0]!), id: 'pulse-nuevo', name: 'Pulso nuevo' });
  expect(byId(codexEntries(live), 'weapon-pulse-nuevo').title).toBe('Pulso nuevo');
});

test('los filtros del Arsenal: por tipo y por elemento', () => {
  const content = DEFAULT_CONTENT;
  const entries = codexEntries().filter((e) => e.section === 'arsenal');
  const filters = sectionById('arsenal')!.filters!(entries, { content, live: {} });
  expect(filters.slice(0, 5).map((f) => f.id)).toEqual(['all', 'weapon', 'evolution', 'variant', 'passive']);
  const burn = filters.find((f) => f.id === 'el-burn')!;
  expect(burn.label).toBe(copy.hangar.elements.burn);
  expect(filters.find((f) => f.id.startsWith('el-'))?.split).toBe(true);
  const burning = entries.filter((e) => inFilter(e, 'el-burn')).map((e) => e.slug);
  expect(burning).toContain('plasma-wake');
  expect(burning).toContain('nova-ember');
  expect(burning.every((s) => content.weapons.find((w) => w.id === s)?.element === 'burn')).toBe(true);
  // Only elements some record carries.
  const used = new Set(content.weapons.map((w) => w.element).filter(Boolean));
  expect(filters.filter((f) => f.id.startsWith('el-')).map((f) => f.id.slice(3)).sort()).toEqual([...used].sort());
});

test('la ficha y la tabla de un arma salen del contenido publicado', () => {
  const live = structuredClone(DEFAULT_CONTENT);
  const pulse = live.weapons.find((w) => w.id === 'pulse')!;
  pulse.levels[0]!.damage = 4321;
  pulse.levels[0]!.cooldown = 0.37;
  pulse.levels.push({ ...pulse.levels.at(-1)!, damage: 99 });
  const e = byId(codexEntries(live), 'weapon-pulse');
  const g = copy.arena.gains;
  expect(rows(e)[g.rowLabel('damage', 'bolt')]).toBe(fmt(4321));
  expect(rows(e)[g.rowLabel('cooldown', 'bolt')]).toBe(t.secs(0.37));
  expect(rows(e)[a.stats.levels]).toBe('6');
  const levels = block(e, 'levels')!.table;
  // One column per number its kind reads (a bolt reads no area).
  expect(levels.cols).toContain(g.rowLabel('damage', 'bolt'));
  expect(levels.cols).not.toContain(g.rowLabel('area', 'bolt'));
  expect(levels.rows).toHaveLength(6);
  const dmg = levels.cols.indexOf(g.rowLabel('damage', 'bolt'));
  expect(levels.rows[0]!.cells[dmg]!.v).toBe(fmt(4321));
  expect(levels.rows[5]!.cells[dmg]).toEqual({ v: '99', up: true });
  // The table's cooldown in seconds, like the sheet.
  expect(levels.rows[0]!.cells[levels.cols.indexOf(g.rowLabel('cooldown', 'bolt'))]!.v).toBe(t.secs(0.37));
});

test('un arma enseña su evolución con la pasiva o la reliquia que pide y sus variantes de nivel 4 y 8', () => {
  const all = codexEntries();
  const pulse = byId(all, 'weapon-pulse');
  const recipe = block(pulse, 'recipe')!;
  expect(recipe.title).toBe(a.recipe.own);
  expect(recipe.recipes).toHaveLength(1);
  const r = recipe.recipes[0]!;
  expect(r.base).toMatchObject({ to: 'weapon-pulse', note: a.levelN(5) });
  expect(r.need).toMatchObject({ to: 'passive-capacitor', name: 'Condensador', note: a.anyLevel });
  expect(r.result).toMatchObject({ to: 'weapon-pulse-storm', name: 'Tormenta de pulsos' });
  const variants = block(pulse, 'variants')!.tiles;
  expect(variants.map((v) => [v.to, v.at])).toEqual([
    ['weapon-pulse-twin', 4],
    ['weapon-pulse-frost', 8],
  ]);
  expect(pulse.related).toEqual(expect.arrayContaining(['weapon-pulse-storm', 'passive-capacitor', 'weapon-pulse-twin', 'probe-lumen']));
  // An element: a relic of it.
  const wake = block(byId(all, 'weapon-trail'), 'recipe')!.recipes[0]!;
  expect(wake.need).toMatchObject({ element: 'burn', name: a.relicOf(copy.hangar.elements.burn) });
  expect(wake.need.to).toBeUndefined();
  // The evolution says where it comes from; a variant evolves like its base.
  expect(block(byId(all, 'weapon-pulse-storm'), 'recipe')!.title).toBe(a.recipe.from);
  const twin = block(byId(all, 'weapon-pulse-twin'), 'recipe')!.recipes[0]!;
  expect(twin.base.to).toBe('weapon-pulse-twin');
  expect(twin.result.to).toBe('weapon-pulse-storm');
  // The passive says what it evolves.
  const cap = block(byId(all, 'passive-capacitor'), 'recipe')!;
  expect(cap.title).toBe(a.recipe.opens);
  expect(cap.recipes.map((x) => x.result.to)).toContain('weapon-pulse-storm');
  // The max level is the content's: a sixth level says 6.
  const live = structuredClone(DEFAULT_CONTENT);
  const p = live.weapons.find((w) => w.id === 'pulse')!;
  p.levels.push({ ...p.levels.at(-1)! });
  expect(block(byId(codexEntries(live), 'weapon-pulse'), 'recipe')!.recipes[0]!.base.note).toBe(a.levelN(6));
  expect(byId(codexEntries(live), 'weapon-pulse').fight?.join(' ')).toMatch(/nivel 6/);
});

test('una evolución compara su único nivel con su base al máximo', () => {
  const live = structuredClone(DEFAULT_CONTENT);
  live.weapons.find((w) => w.id === 'pulse-storm')!.levels[0]!.damage = 777;
  const e = byId(codexEntries(live), 'weapon-pulse-storm');
  const table = block(e, 'levels')!.table;
  expect(table.rows.map((r) => r.label)).toEqual([a.base, a.evolved]);
  const dmg = table.cols.indexOf(copy.arena.gains.rowLabel('damage', 'bolt'));
  expect(table.rows[1]!.cells[dmg]).toEqual({ v: '777', up: true });
  expect(table.note).toBe(a.baseNote('Pulso láser', 5));
  expect(rows(e)[a.stats.trait]).toBe(copy.arena.gains.special.split);
  expect(e.sub).toBe(a.evolutionOf('Pulso láser'));
});

test('una pasiva enseña lo que da en cada nivel, su tope y lo que hace evolucionar', () => {
  const live = structuredClone(DEFAULT_CONTENT);
  const cap = live.passives.find((p) => p.id === 'capacitor')!;
  cap.levels = [0.05, 0.11, 0.17];
  live.caps.cooldown = 0.45;
  const e = byId(codexEntries(live), 'passive-capacitor');
  const g = copy.arena.gains;
  expect(block(e, 'steps')!.steps).toEqual([g.statValue('cooldown', 0.05), g.statValue('cooldown', 0.11), g.statValue('cooldown', 0.17)]);
  expect(rows(e)[a.stats.levels]).toBe('3');
  expect(rows(e)[a.stats.top]).toBe(g.statValue('cooldown', 0.17));
  expect(rows(e)[a.stats.cap]).toBe(g.statValue('cooldown', 0.45));
  expect(rows(e)[a.stats.stat]).toBe(g.statLabel('cooldown'));
  expect(e.fight?.[0]).toBe(a.statTips.cooldown);
  expect(e.related).toContain('weapon-pulse-storm');
});

test('cada texto de uso sale del arma: su tipo, su evolución, su elemento y su variante', () => {
  const all = codexEntries();
  expect(byId(all, 'weapon-lance').fight?.[0]).toBe(a.kindTips.lance);
  expect(byId(all, 'weapon-lance').fight).toContain(a.evolveTip('Lanza de plasma', 5, 'Punta de taladro', 'Lanza de neutrones'));
  expect(byId(all, 'weapon-pulse-frost').fight).toContain(a.elementTip(copy.hangar.elements.slow));
  expect(byId(all, 'weapon-pulse-frost').fight).toContain(a.variantTip(8));
  for (const e of all.filter((x) => x.section === 'arsenal')) expect(e.fight?.length, e.id).toBeGreaterThan(0);
});

test('una sonda se abre cuando es tuya, y cerrada dice cómo se consigue y cuánto te falta', () => {
  const none = byId(codexEntries(), 'probe-anchor');
  expect(none.open(fresh)).toBe(false);
  expect(none.hint).toBe(t.probes.unknown);
  const probes = [card('lumen', { unlocked: true }), card('anchor', { condition: { stat: 'maxDepth', value: 4 }, progress: 0.75 }), card('echo', { condition: { stat: 'kills', value: 2000 }, progress: 0.9995 })];
  const all = codexEntries(DEFAULT_CONTENT, { probes });
  expect(byId(all, 'probe-lumen').open(fresh)).toBe(true);
  const anchor = byId(all, 'probe-anchor');
  expect(anchor.open(fresh)).toBe(false);
  expect(anchor.hint).toBe(t.probes.hints.maxDepth!(4));
  expect(anchor.step?.(fresh)).toEqual({ cur: 3, max: 4, label: t.probes.steps.maxDepth!(3, 4) });
  // 1999 of 2000 stays 1999, never a full bar.
  expect(byId(all, 'probe-echo').step?.(fresh)?.cur).toBe(1999);
  // A starter before the test, a probe with no condition.
  expect(byId(all, 'probe-spark').hint).toBe(t.probes.fromTest);
  expect(byId(codexEntries(DEFAULT_CONTENT, { probes: [card('comet')] }), 'probe-comet').hint).toBe(copy.hangar.unlockSoon);
  expect(byId(all, 'probe-lumen').group).toBe('starter');
  expect(anchor.group).toBe('earned');
  expect(anchor.art).toEqual({ kind: 'probe', sprite: 'probe-anchor' });
});

test('la ficha de una sonda, su rasgo y su arma salen del contenido publicado', () => {
  const live = structuredClone(DEFAULT_CONTENT);
  const lumen = live.probes.find((p) => p.id === 'lumen')!;
  lumen.hp = 1234;
  lumen.armor = 0.07;
  lumen.quirk = { kind: 'magnet', every: 45, radius: 210 };
  const probes = [card('lumen', { unlocked: true, level: 4, variants: [{ id: 'pulse', name: '', description: '', icon: '', unlockAt: 1, unlocked: true, element: null }, { id: 'pulse-twin', name: '', description: '', icon: '', unlockAt: 4, unlocked: true, element: null }, { id: 'pulse-frost', name: '', description: '', icon: '', unlockAt: 8, unlocked: false, element: null }], skins: ['skin-lumen-aurora'] })];
  const e = byId(codexEntries(live, { probes }), 'probe-lumen');
  const s = t.probes.stats;
  expect(rows(e)[s.hp]).toBe(fmt(1234));
  expect(rows(e)[s.armor]).toBe(t.pct(0.07));
  expect(rows(e)[s.bonus]).toMatch(/30/);
  const quirk = block(e, 'quirk')!;
  expect(quirk.name).toBe(t.probes.quirks.magnet);
  expect(Object.fromEntries(quirk.nums)).toEqual({ [t.probes.quirkNums.every!]: t.secs(45), [t.probes.quirkNums.radius!]: '210' });
  const kit = block(e, 'kit')!;
  expect(kit.weapon).toMatchObject({ to: 'weapon-pulse', name: 'Pulso láser' });
  expect(kit.variants.map((v) => [v.to, v.at, v.open])).toEqual([
    ['weapon-pulse-twin', 4, true],
    ['weapon-pulse-frost', 8, false],
  ]);
  expect(block(e, 'skins')).toMatchObject({ probe: 'lumen', base: 'probe-lumen', owned: ['skin-lumen-aurora'] });
  expect(block(e, 'how')).toMatchObject({ done: true, level: t.probes.level(4, 10) });
  expect(e.sub).toBe(t.probes.quirks.magnet);
  expect(e.related).toEqual(expect.arrayContaining(['weapon-pulse', 'weapon-pulse-twin', 'weapon-pulse-storm']));
  // Without the hangar nobody knows which variants nor skins you have.
  const blind = byId(codexEntries(live), 'probe-lumen');
  expect(block(blind, 'kit')!.variants.every((v) => v.open === null)).toBe(true);
  expect(block(blind, 'skins')!.owned).toBeNull();
});

test('una sonda sin blindaje no enseña «Blindaje 0 %», igual que la regeneración', () => {
  const live = structuredClone(DEFAULT_CONTENT);
  live.probes.find((p) => p.id === 'lumen')!.armor = 0;
  live.probes.find((p) => p.id === 'bastion')!.armor = 0.1;
  const s = t.probes.stats;
  const all = codexEntries(live);
  expect(rows(byId(all, 'probe-lumen'))).not.toHaveProperty(s.armor);
  expect(rows(byId(all, 'probe-lumen'))).not.toHaveProperty(s.regen);
  expect(rows(byId(all, 'probe-bastion'))[s.armor]).toBe(t.pct(0.1));
  // Its other numbers stay.
  expect(rows(byId(all, 'probe-lumen'))[s.hp]).toBe(fmt(live.probes.find((p) => p.id === 'lumen')!.hp));
});

test('una sonda tuya se ve con la skin que lleva equipada, y su bloque de skins sigue empezando por su dibujo', () => {
  const probes = [
    card('lumen', { unlocked: true, skin: 'skin-lumen-aurora', skins: ['skin-lumen-aurora'] }),
    card('comet', { unlocked: true, skin: null }),
    // A skin the client has no drawing of (retired, or newer than this build): its own drawing.
    card('spark', { unlocked: true, skin: 'skin-spark-futura', skins: ['skin-spark-futura'] }),
    // Locked, it shows its silhouette: never a skin.
    card('anchor', { unlocked: false, skin: 'skin-anchor-aurora', skins: ['skin-anchor-aurora'] }),
  ];
  const all = codexEntries(DEFAULT_CONTENT, { probes });
  const lumen = byId(all, 'probe-lumen');
  expect(lumen.art).toEqual({ kind: 'probe', sprite: 'skin-lumen-aurora' });
  expect(block(lumen, 'skins')).toMatchObject({ base: 'probe-lumen' });
  expect(byId(all, 'probe-comet').art).toEqual({ kind: 'probe', sprite: 'probe-comet' });
  expect(byId(all, 'probe-spark').art).toEqual({ kind: 'probe', sprite: 'probe-spark' });
  expect(byId(all, 'probe-anchor').art).toEqual({ kind: 'probe', sprite: 'probe-anchor' });
  // Without the hangar, its own drawing.
  expect(byId(codexEntries(), 'probe-lumen').art).toEqual({ kind: 'probe', sprite: 'probe-lumen' });
});

test('un rasgo que el Códice no conoce se enseña con un texto genérico y sus números', () => {
  const live = structuredClone(DEFAULT_CONTENT);
  (live.probes[0] as { quirk: unknown }).quirk = { kind: 'rasgo-nuevo', fuerza: 3 };
  const quirk = block(byId(codexEntries(live, { probes: [card('lumen', { unlocked: true })] }), 'probe-lumen'), 'quirk')!;
  expect(quirk.text).toBe(t.probes.quirkOther);
  expect(quirk.nums).toEqual([['fuerza', '3']]);
});

test('una sección que el dispositivo no había visto entra conocida, sin llenar lo nuevo', () => {
  const old = { 'chronicle-0': { at: 0, read: true }, 'beast-mite': { at: 0, read: true } };
  const sections = [
    { id: 'chronicle', open: ['chronicle-0', 'chronicle-1'] },
    { id: 'arsenal', open: ['weapon-pulse', 'weapon-nova'] },
    { id: 'cores', open: [] },
  ];
  const after = noteOpenBySection(old, sections, 5000);
  // The section it knew: what opened since is new.
  expect(after['chronicle-1']).toEqual({ at: 5000, read: false });
  // The section it never saw: known and read.
  expect(after['weapon-pulse']).toEqual({ at: 0, read: true });
  // A section it saw with nothing open: what opens later is new.
  const later = noteOpenBySection(after, [{ id: 'cores', open: ['core-hive'] }], 9000);
  expect(later['core-hive']).toEqual({ at: 9000, read: false });
  // Nothing changed: the same object.
  expect(noteOpenBySection(later, [{ id: 'cores', open: ['core-hive'] }], 9999)).toBe(later);
  // The first visit: everything known.
  const first = noteOpenBySection(null, sections, 1);
  expect(first['chronicle-1']).toEqual({ at: 0, read: true });
});
