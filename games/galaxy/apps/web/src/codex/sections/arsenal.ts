import { type Content, type PassiveDef, type StatKey, WEAPON_FIELDS, type WeaponDef, type WeaponLevel } from '@galaxy/sim';
import { copy } from '../../copy/es';
import type { ArsenalKind, ArsenalTile, LevelsTable, VariantTile } from '../arsenal-model';
import type { CodexBlock, CodexCtx, CodexEntry, CodexFilter, CodexSectionDef, SheetRow } from '../model';

// Arsenal (1.1, C2; DESIGN_SYSTEM §8 septvicies): every weapon, evolution, starting-weapon variant and passive of the
// live content, always open (it is the game's manual, not a collection). A weapon's page shows its numbers at level 1,
// its table level by level (what each kind reads, WEAPON_FIELDS), its evolution's recipe with links to what it needs,
// its level 4 and 8 variants and how to use it; a passive's, its total at each level, its cap and what it evolves.

const t = copy.codex;
const a = t.arsenal;
const g = copy.arena.gains;
const ELEMENTS = copy.hangar.elements as Record<string, string>;
const elName = (el: string) => ELEMENTS[el] ?? el;
/** The numbers said in seconds. */
const SECONDS = new Set<keyof WeaponLevel>(['cooldown', 'duration', 'interval']);
const cell = (field: keyof WeaponLevel, v: number) => (SECONDS.has(field) ? t.secs(v) : t.num(v));

/** What a weapon of the content is: an evolution, a variant of a starting weapon, or a weapon. */
export const arsenalKind = (w: WeaponDef): ArsenalKind => (w.evolution ? 'evolution' : w.variant ? 'variant' : 'weapon');

/** The numbers a weapon's kind reads, in their order (a weapon that pierces everything has no pierce to say). */
function fieldsOf(w: WeaponDef): (keyof WeaponLevel)[] {
  const all = WEAPON_FIELDS[w.kind] ?? (Object.keys(w.levels[0] ?? {}) as (keyof WeaponLevel)[]);
  return all.filter((f) => !(f === 'pierce' && w.special === 'pierceAll'));
}

/** Rows of a level table: each level's numbers, marking what changed from the row above. */
function tableRows(fields: (keyof WeaponLevel)[], levels: { label: string; level: WeaponLevel }[]): LevelsTable['rows'] {
  return levels.map(({ label, level }, i) => ({
    label,
    cells: fields.map((f) => {
      const before = levels[i - 1]?.level[f];
      return { v: cell(f, level[f]), up: before !== undefined && before !== level[f] };
    }),
  }));
}

/** A weapon as a tile of a recipe or a list. */
function weaponTile(w: WeaponDef, note: string): ArsenalTile {
  return { to: `weapon-${w.id}`, icon: w.icon, name: w.name, note, text: w.description, kind: arsenalKind(w) };
}

/** What an evolution needs: a passive (any level) or a relic of an element. */
function needTile(content: Content, req: NonNullable<WeaponDef['evolution']>['requires'], passiveId: (p: PassiveDef) => string): ArsenalTile {
  if ('passive' in req) {
    const p = content.passives.find((x) => x.id === req.passive);
    return p ? { to: passiveId(p), icon: p.icon, name: p.name, note: a.anyLevel, kind: 'passive' } : { name: req.passive, note: a.anyLevel, kind: 'passive' };
  }
  return { element: req.element, name: a.relicOf(elName(req.element)), note: a.equipped };
}

/** The need said inside a sentence: the passive's name, or «una reliquia de …». */
function needWords(content: Content, req: NonNullable<WeaponDef['evolution']>['requires']): string {
  if ('passive' in req) return content.passives.find((x) => x.id === req.passive)?.name ?? req.passive;
  return a.needRelic(elName(req.element));
}

interface Index {
  content: Content;
  byId: Map<string, WeaponDef>;
  /** The evolutions of each base weapon. */
  evolutionsOf: Map<string, WeaponDef[]>;
  /** The variants of each starting weapon, by the probe level that opens them. */
  variantsOf: Map<string, WeaponDef[]>;
  passiveId: (p: PassiveDef) => string;
  ctx: CodexCtx;
}

function indexOf(ctx: CodexCtx): Index {
  const { content } = ctx;
  const byId = new Map(content.weapons.map((w) => [w.id, w]));
  const evolutionsOf = new Map<string, WeaponDef[]>();
  const variantsOf = new Map<string, WeaponDef[]>();
  for (const w of content.weapons) {
    if (w.evolution) evolutionsOf.set(w.evolution.from, [...(evolutionsOf.get(w.evolution.from) ?? []), w]);
    if (w.variant) variantsOf.set(w.variant.of, [...(variantsOf.get(w.variant.of) ?? []), w]);
  }
  for (const list of variantsOf.values()) list.sort((x, y) => (x.variant?.unlockAt ?? 0) - (y.variant?.unlockAt ?? 0));
  // A passive's record id (its address is its content id, or `pasiva-<id>` when a weapon already has it).
  const passiveId = (p: PassiveDef) => `passive-${p.id}`;
  return { content, byId, evolutionsOf, variantsOf, passiveId, ctx };
}

/** A variant's tile, with whether the account's probe reached its level (null: the hangar did not say). */
export function variantTile(v: WeaponDef, ctx: CodexCtx): VariantTile {
  const at = v.variant?.unlockAt ?? 0;
  const card = ctx.live.probes?.flatMap((p) => p.variants).find((x) => x.id === v.id);
  return { ...weaponTile(v, a.opensAt(at)), weapon: v.id, at, open: card ? card.unlocked : null };
}

function weaponEntry(w: WeaponDef, ix: Index): CodexEntry {
  const { content, byId } = ix;
  const kind = arsenalKind(w);
  const fields = fieldsOf(w);
  const first = w.levels[0];
  const baseId = w.evolution?.from ?? w.variant?.of;
  const base = baseId ? byId.get(baseId) : undefined;
  const lineOf = base ?? w;
  // The evolutions this weapon leads to (a variant evolves like its base).
  const evolutions = kind === 'evolution' ? [] : (ix.evolutionsOf.get(w.variant?.of ?? w.id) ?? []);
  const variants = kind === 'weapon' ? (ix.variantsOf.get(w.id) ?? []) : [];
  const probes = content.probes.filter((p) => p.weapon === lineOf.id);

  const sheet: SheetRow[] = [
    ...(first ? fields.map((f): SheetRow => [g.rowLabel(f, w.kind), cell(f, first[f])]) : []),
    ...(w.levels.length > 1 ? [[a.stats.levels, t.num(w.levels.length)] as SheetRow] : []),
    ...(w.element ? [[a.stats.element, elName(w.element)] as SheetRow] : []),
    ...(w.special ? [[a.stats.trait, g.special[w.special] ?? w.special] as SheetRow] : []),
    ...(w.variant ? [[a.stats.opens, a.opensAt(w.variant.unlockAt)] as SheetRow] : []),
  ];

  let table: LevelsTable;
  if (kind === 'evolution' && base) {
    const top = base.levels.at(-1)!;
    table = {
      head: '',
      cols: fields.map((f) => g.rowLabel(f, w.kind)),
      rows: tableRows(fields, [{ label: a.base, level: top }, ...w.levels.map((level) => ({ label: a.evolved, level }))]),
      note: a.baseNote(base.name, base.levels.length),
    };
  } else {
    table = {
      head: a.level,
      cols: fields.map((f) => g.rowLabel(f, w.kind)),
      rows: tableRows(
        fields,
        w.levels.map((level, i) => ({ label: t.num(i + 1), level })),
      ),
      note: a.upNote,
    };
  }

  const recipes =
    kind === 'evolution' && w.evolution
      ? [{ base: base ? weaponTile(base, a.levelN(base.levels.length)) : { name: w.evolution.from, note: '' }, need: needTile(content, w.evolution.requires, ix.passiveId), result: weaponTile(w, a.kinds.evolution!) }]
      : evolutions.map((e) => ({ base: weaponTile(w, a.levelN(w.levels.length)), need: needTile(content, e.evolution!.requires, ix.passiveId), result: weaponTile(e, a.kinds.evolution!) }));

  const fight = [
    a.kindTips[w.kind],
    ...(w.element ? [a.elementTip(elName(w.element))] : []),
    ...(w.variant ? [a.variantTip(w.variant.unlockAt)] : []),
    ...evolutions.map((e) => a.evolveTip(w.name, w.levels.length, needWords(content, e.evolution!.requires), e.name)),
  ].filter((x): x is string => !!x);

  const blocks: CodexBlock[] = [
    { kind: 'levels', table, place: 'main' },
    ...(recipes.length ? [{ kind: 'recipe' as const, title: kind === 'evolution' ? a.recipe.from : a.recipe.own, recipes, place: 'main' as const }] : []),
    ...(variants.length ? [{ kind: 'variants' as const, tiles: variants.map((v) => variantTile(v, ix.ctx)), place: 'main' as const }] : []),
    { kind: 'use', place: 'main' },
    { kind: 'related', place: 'side' },
  ];

  const needIds = (e: WeaponDef) => {
    const req = e.evolution?.requires;
    const p = req && 'passive' in req ? content.passives.find((x) => x.id === req.passive) : undefined;
    return p ? [ix.passiveId(p)] : [];
  };
  const related = [
    ...(base ? [`weapon-${base.id}`] : []),
    ...(kind === 'evolution' ? needIds(w) : []),
    ...evolutions.flatMap((e) => [`weapon-${e.id}`, ...needIds(e)]),
    ...variants.map((v) => `weapon-${v.id}`),
    ...(kind === 'variant' ? (ix.variantsOf.get(lineOf.id) ?? []).filter((v) => v.id !== w.id).map((v) => `weapon-${v.id}`) : []),
    ...probes.map((p) => `probe-${p.id}`),
  ];

  return {
    id: `weapon-${w.id}`,
    section: 'arsenal',
    slug: w.id,
    title: w.name,
    sub: kind === 'evolution' ? a.evolutionOf(base?.name ?? w.evolution!.from) : kind === 'variant' ? a.variantOf(base?.name ?? w.variant!.of) : w.element ? elName(w.element) : a.kinds.weapon!,
    tags: [a.kinds[kind]!, ...(w.element ? [elName(w.element)] : [])],
    text: w.description,
    hint: a.hint,
    open: () => true,
    art: { kind: 'weapon', sprite: w.icon, tone: kind, weapon: w.id },
    group: kind,
    ...(w.element ? { chips: [`el-${w.element}`] } : {}),
    sheet,
    blocks,
    fight,
    related: [...new Set(related)].filter((id) => id !== `weapon-${w.id}`),
    search: `${a.kinds[kind]} ${w.element ? elName(w.element) : ''} ${w.special ? (g.special[w.special] ?? '') : ''} ${base?.name ?? ''}`,
  };
}

function passiveEntry(p: PassiveDef, ix: Index): CodexEntry {
  const { content } = ix;
  const stat = p.stat as StatKey;
  const opens = content.weapons.filter((w) => w.evolution && 'passive' in w.evolution.requires && w.evolution.requires.passive === p.id);
  const top = p.levels.at(-1);
  const cap = content.caps[stat];
  const sheet: SheetRow[] = [
    [a.stats.stat, g.statLabel(stat) ?? stat],
    [a.stats.levels, t.num(p.levels.length)],
    ...(top !== undefined ? [[a.stats.top, g.statValue(stat, top)] as SheetRow] : []),
    ...(cap !== undefined ? [[a.stats.cap, g.statValue(stat, cap)] as SheetRow] : []),
  ];
  const pairs = opens.flatMap((e) => {
    const base = ix.byId.get(e.evolution!.from);
    return base ? [{ base, evolution: e }] : [];
  });
  const self: ArsenalTile = { to: ix.passiveId(p), icon: p.icon, name: p.name, note: a.anyLevel, kind: 'passive' };
  const recipes = pairs.map(({ base, evolution }) => ({ base: weaponTile(base, a.levelN(base.levels.length)), need: self, result: weaponTile(evolution, a.kinds.evolution!) }));
  const fight = [a.statTips[stat] ?? p.description, ...pairs.map(({ base, evolution }) => a.opensTip(base.name, base.levels.length, evolution.name))];
  const blocks: CodexBlock[] = [
    { kind: 'steps', steps: p.levels.map((v) => g.statValue(stat, v)), place: 'main' },
    ...(recipes.length ? [{ kind: 'recipe' as const, title: a.recipe.opens, recipes, place: 'main' as const }] : []),
    { kind: 'use', place: 'main' },
    { kind: 'related', place: 'side' },
  ];
  return {
    id: ix.passiveId(p),
    section: 'arsenal',
    slug: ix.byId.has(p.id) ? `pasiva-${p.id}` : p.id,
    title: p.name,
    sub: g.statLabel(stat) ?? a.kinds.passive!,
    tags: [a.kinds.passive!],
    text: p.description,
    hint: a.hint,
    open: () => true,
    art: { kind: 'weapon', sprite: p.icon, tone: 'passive' },
    group: 'passive',
    sheet,
    blocks,
    fight,
    related: [...new Set(opens.flatMap((e) => [`weapon-${e.id}`, `weapon-${e.evolution!.from}`]))],
    search: `${a.kinds.passive} ${g.statLabel(stat) ?? ''}`,
  };
}

const ORDER: ArsenalKind[] = ['weapon', 'evolution', 'variant', 'passive'];

export const arsenal: CodexSectionDef = {
  id: 'arsenal',
  slug: 'arsenal',
  icon: 'shard',
  tone: 'var(--color-solar)',
  build: (ctx) => {
    const ix = indexOf(ctx);
    const weapons = ctx.content.weapons.map((w) => weaponEntry(w, ix));
    const passives = ctx.content.passives.map((p) => passiveEntry(p, ix));
    return [...weapons, ...passives].sort((x, y) => ORDER.indexOf(x.group as ArsenalKind) - ORDER.indexOf(y.group as ArsenalKind));
  },
  filters: (entries) => {
    const kinds: CodexFilter[] = [{ id: 'all', label: a.all }, ...ORDER.filter((k) => entries.some((e) => e.group === k)).map((k) => ({ id: k, label: a.chips[k]! }))];
    const elements = Object.keys(ELEMENTS)
      .filter((el) => entries.some((e) => e.chips?.includes(`el-${el}`)))
      .map((el, i): CodexFilter => ({ id: `el-${el}`, label: elName(el), el, ...(i === 0 ? { split: true } : {}) }));
    return [...kinds, ...elements];
  },
};
