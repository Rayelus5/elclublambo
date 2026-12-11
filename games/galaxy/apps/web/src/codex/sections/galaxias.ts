import { TRAITS } from '@galaxy/engine';
import { DRAWN_FINISHES, TIERS, type Tier } from '@galaxy/shared';
import { type Content, FAMILY_IDS, type FamilyId, PHENOMENON_IDS, type RelicSetDef, type SetBonus, relicSkill } from '@galaxy/sim';
import { copy } from '../../copy/es';
import type { CodexCtx, CodexEntry, CodexSectionDef, SheetRow, TierRow } from '../model';
import { CORE_SEEDS, FINISH_SEED, PHENOMENON_SEEDS, SAME_SEEDS, TIER_SEEDS, TYPE_SEEDS } from '../samples';
import { fold } from '../search';
import { galaxiesText as g, lowerFirst } from '../texts-galaxias';

// Galaxias y reliquias (1.1, C3; approved demo D0; DESIGN_SYSTEM §8 septvicies): what a galaxy is worth as a relic.
// Rarities, families (one per galaxy type), the galaxies' cores and the sets are always open (they are the rules of the
// game); a phenomenon or a finish opens once the account has found a galaxy with it (the Catálogo's album). Every number
// is the live content's (content.relics, what the hangar's relic sheet reads), so a retuned relic reads retuned. Each
// record shows a real card of a fixed sample seed (samples.ts).

const t = copy.codex;
const R_ = (c: Content) => c.relics;

/** A Spanish name as an address: «Galaxia satélite» → galaxia-satelite. */
export const slugify = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

const typeName = (v: string) => copy.traitValues.galaxy_type[v as keyof typeof copy.traitValues.galaxy_type] ?? v;
const phenName = (v: string) => copy.traitValues.phenomenon[v as keyof typeof copy.traitValues.phenomenon] ?? v;
const coreName = (v: string) => copy.traitValues.core[v as keyof typeof copy.traitValues.core] ?? v;
const valueName = (trait: string, v: string) => (copy.traitValues as Record<string, Record<string, string>>)[trait]?.[v] ?? v;
/** A rarity's magnitude (a list that stops early gives the later rarities its last value, as the sim does). */
const tierMag = (c: Content, i: number) => R_(c).tier[Math.min(i, R_(c).tier.length - 1)] ?? 1;
/** The magnitude of a medium galaxy with a bright core at level 1 of rarity `i` (the base the tier bars show). */
const baseMag = (c: Content, i: number) => tierMag(c, i) * (R_(c).size['medium'] ?? 1) * (R_(c).core['bright'] ?? 1);

/** The family a galaxy type gives (the sim's own mapping, read through relicSkill). */
export function familyOf(type: string, content: Content): FamilyId {
  const relic = { id: 'x', seed: '0', tier: 0, level: 1, traits: { galaxy_type: type } };
  return relicSkill(relic, [relic], content).family;
}

const found = ({ live }: CodexCtx, kind: 'phenomenon' | 'finish', value: string) => !!live.catalog?.entries.some((e) => e.kind === kind && e.value === value && e.found);

/** A number of a power as the sheet shows it: seconds, degrees, a share or a plain number by what the key means. */
function statRow(key: string, v: number): SheetRow {
  const S = g.stats as Record<string, unknown>;
  const label = (typeof S[key] === 'string' ? (S[key] as string) : undefined) ?? LABEL[key] ?? g.statOf(key);
  if (SECONDS.has(key)) return [label, t.secs(v)];
  if (key === 'cone') return [label, t.deg(v)];
  if (key === 'coneRadius') return [label, t.mult(v)];
  if (PERCENT.has(key)) return [label, g.values.plusPct(v)];
  if (key === 'share') return [label, g.values.pct(v)];
  return [label, t.num(v)];
}
const SECONDS = new Set(['cooldown', 'interval', 'recharge', 'freezeSeconds', 'seconds', 'delay']);
const PERCENT = new Set(['crit', 'critDamage', 'pickup', 'speedBonus']);
const LABEL: Record<string, string> = { cooldown: g.stats.every, interval: g.stats.hitEvery, count: g.stats.count };

/** The rows of a power's numbers (`own` labels a key its own way: the scout's speed is the probe's, not a shot's). */
function powerRows(raw: Record<string, unknown>, own: Record<string, (v: number) => SheetRow> = {}): SheetRow[] {
  return Object.entries(raw).flatMap(([k, v]) => (typeof v === 'number' ? [own[k]?.(v) ?? statRow(k, v)] : []));
}

/** A set's bonus in words (the hangar's own phrases). */
export function bonusText(b: SetBonus): string {
  const h = copy.hangar.setBonus;
  return [...(b.stats ?? []).map((s) => h.stat(s.stat, s.value)), ...(b.magnitude !== undefined ? [h.magnitude(b.magnitude)] : []), ...(b.background !== undefined ? [h.background(b.background)] : [])].join(', ');
}

/** The traits a phenomenon needs (jets need a quasar) and the galaxy types it never comes with, from the engine. */
function phenomenonRules(p: string): { needs: string[]; never: string[]; cores: readonly string[] } {
  const spec = TRAITS.traits.phenomenon.values.find((v) => v.value === p);
  const needs = Object.entries(spec?.requires ?? {}).flatMap(([trait, values]) => values.map((v) => `${copy.traitNames[trait] ?? trait} ${lowerFirst(valueName(trait, v))}`));
  const never: string[] = [];
  for (const r of TRAITS.rules) {
    if (!('forbid' in r)) continue;
    const f = r.forbid;
    if (f['phenomenon']?.includes(p) && f['galaxy_type']) never.push(...f['galaxy_type'].map(typeName));
  }
  return { needs, never, cores: spec?.requires?.['core'] ?? [] };
}

function tierRows(content: Content, value: (i: number) => number, show: (x: number) => string, here?: Tier): TierRow[] {
  const vals = TIERS.map((_, i) => value(i));
  const max = Math.max(...vals, 1e-9);
  return TIERS.map((tier, i) => ({ tier, label: copy.tiers[tier], value: show(vals[i]!), k: vals[i]! / max, ...(tier === here ? { here: true } : {}) }));
}

/** The note under the bars «según la rareza»: what they measure and on which galaxy (named by the game's trait names). */
const byTierNote = (what: string) => g.notes.byTier(what, lowerFirst(valueName('size', 'medium')), lowerFirst(valueName('core', 'bright')));

function tierEntries(ctx: CodexCtx): CodexEntry[] {
  const { content } = ctx;
  const S = R_(content).singularity;
  return TIERS.map((tier, i): CodexEntry => {
    const mythic = tier === 'mythic';
    const m = tierMag(content, i);
    const prev = TIERS[i - 1];
    const next = TIERS[i + 1];
    return {
      id: `galaxy-tier-${tier}`,
      section: 'galaxies',
      slug: `rareza-${slugify(copy.tiers[tier])}`,
      title: copy.tiers[tier],
      sub: g.sub.tier(m),
      tags: [g.tags.tier, g.sub.tier(m)],
      text: g.tierLore[tier] ?? '',
      hint: '',
      open: () => true,
      art: { kind: 'galaxy', seeds: [TIER_SEEDS[tier] ?? TIER_SEEDS['common']!] },
      group: 'tier',
      sheet: [
        [g.stats.power, t.mult(m)],
        ...(mythic
          ? ([
              [g.blocks.singularity, `${g.stats.every} ${t.secs(S.cooldown)}`],
              [g.stats.pull, t.secs(S.seconds)],
              [g.stats.damage, t.num(S.damage * m)],
              [g.stats.blast, t.num(S.blast)],
            ] as SheetRow[])
          : []),
      ],
      blocks: [
        { kind: 'tiers', title: g.blocks.tierPower, icon: 'star', rows: tierRows(content, (k) => tierMag(content, k), (x) => t.mult(x), tier), note: g.notes.tierPower, place: 'main' },
        ...(mythic ? [{ kind: 'kv' as const, title: g.blocks.singularity, icon: 'target' as const, lead: copy.hangar.skillInfo.singularity(S.cooldown), rows: [] as SheetRow[], place: 'main' as const }] : []),
        { kind: 'kv', title: g.blocks.power, icon: 'sliders', lead: g.powerLead, rows: powerSources(content), place: 'main' },
        { kind: 'related', place: 'side' },
      ],
      related: [prev, next].filter((x): x is Tier => !!x).map((x) => `galaxy-tier-${x}`),
      search: g.tags.tier,
    };
  });
}

/** Where a relic's magnitude comes from, with the live factors. */
function powerSources(content: Content): SheetRow[] {
  const R = R_(content);
  const named = (trait: 'size' | 'core', rec: Record<string, number>) => g.values.list(Object.entries(rec).map(([k, v]) => [valueName(trait, k), v] as const));
  const density = g.values.list(Object.entries(R.density).map(([k, v]) => [valueName('star_density', k), v] as const));
  return [
    [g.values.ofSize, named('size', R.size)],
    [g.values.ofCore, named('core', R.core)],
    [g.values.levelName, g.values.level(R.level.step, R.level.cap)],
    [g.values.stackingName, g.values.stacking(R.stacking.from, R.stacking.decay)],
    [g.values.ofDensity, density],
  ];
}

function finishEntries(ctx: CodexCtx): CodexEntry[] {
  return DRAWN_FINISHES.map((f): CodexEntry => {
    const name = copy.finishes[f];
    return {
      id: `galaxy-finish-${f}`,
      section: 'galaxies',
      slug: `acabado-${slugify(name)}`,
      title: name,
      sub: g.sub.finish,
      tags: [g.tags.finish],
      text: g.finishLore[f] ?? g.finishOther,
      hint: g.hints.finish(name),
      open: () => found(ctx, 'finish', f),
      art: { kind: 'galaxy', seeds: [FINISH_SEED], finish: f },
      group: 'finish',
      sheet: [[g.stats.effect, g.values.cosmetic]],
      blocks: [{ kind: 'siblings', title: g.siblings.finish, ids: DRAWN_FINISHES.filter((x) => x !== f).map((x) => `galaxy-finish-${x}`), place: 'main' }],
      search: g.tags.finish,
    };
  });
}

function phenomenonEntries(ctx: CodexCtx): CodexEntry[] {
  const { content } = ctx;
  const R = R_(content);
  const D = content.dash;
  return PHENOMENON_IDS.map((p): CodexEntry => {
    const name = phenName(p);
    const skill = copy.hangar.phenomena[p];
    const raw = R.phenomena[p] as unknown as Record<string, unknown>;
    const rules = phenomenonRules(p);
    const comet = p === 'comet';
    const sheet: SheetRow[] = comet
      ? [
          [g.stats.cometHit, t.num(R.phenomena.comet.damage)],
          [g.stats.dashCharges, g.values.charges(D.cometCharges, D.cometMax)],
          [g.stats.dash, g.values.dash(D.distance, D.seconds)],
          [g.stats.recharge, t.secs(D.recharge)],
        ]
      : powerRows(raw, p === 'globular_cluster' ? { count: (v) => [g.stats.orbs, t.num(v)] } : p === 'supernova' ? { extra: (v) => [g.stats.extra, g.values.plusPct(v)] } : {});
    if (rules.needs.length) sheet.push([g.stats.needs, rules.needs.join(', ')]);
    if (rules.never.length) sheet.push([g.stats.never, rules.never.join(', ')]);
    const dmgKey = typeof raw['damage'] === 'number' ? 'damage' : typeof raw['strikeDamage'] === 'number' ? 'strikeDamage' : null;
    const sets = R.sets.filter((s) => s.kind === 'combo' && s.phenomenon === p).map((s) => `galaxy-set-${s.id}`);
    return {
      id: `galaxy-phenomenon-${p}`,
      section: 'galaxies',
      slug: `fenomeno-${slugify(name)}`,
      title: name,
      sub: fold(skill) === fold(name) ? g.sub.phenomenon : skill,
      tags: fold(skill) === fold(name) ? [g.tags.phenomenon] : [g.tags.phenomenon, skill],
      text: copy.hangar.skillInfo.phenomenon[p],
      hint: g.hints.phenomenon(name),
      open: () => found(ctx, 'phenomenon', p),
      art: { kind: 'galaxy', seeds: [PHENOMENON_SEEDS[p] ?? TIER_SEEDS['rare']!] },
      group: 'phenomenon',
      sheet,
      blocks: [
        ...(dmgKey
          ? [
              {
                kind: 'tiers' as const,
                title: g.blocks.byTier,
                icon: 'star' as const,
                rows: tierRows(content, (i) => (raw[dmgKey] as number) * baseMag(content, i), t.num),
                note: byTierNote(comet ? g.stats.cometHit : g.stats.damage),
                place: 'main' as const,
              },
            ]
          : []),
        { kind: 'howto', place: 'main' },
        { kind: 'siblings', title: g.siblings.phenomenon, ids: PHENOMENON_IDS.filter((x) => x !== p).map((x) => `galaxy-phenomenon-${x}`), place: 'main' },
        { kind: 'related', place: 'side' },
      ],
      fight: g.phenomenonTips[p],
      related: [...sets, ...rules.cores.map((c) => `galaxy-core-${c}`)],
      search: `${skill} ${g.tags.phenomenon}`,
    };
  });
}

function familyEntries(ctx: CodexCtx): CodexEntry[] {
  const { content } = ctx;
  const R = R_(content);
  const types = TRAITS.traits.galaxy_type.values.map((v) => v.value);
  const arms = TRAITS.traits.arms.values.map((v) => Number.parseInt(v.value, 10)).filter(Number.isFinite);
  return FAMILY_IDS.flatMap((f): CodexEntry[] => {
    const type = types.find((x) => familyOf(x, content) === f);
    if (!type) return [];
    const name = copy.hangar.families[f];
    const raw = R.families[f] as unknown as Record<string, unknown>;
    const sheet: SheetRow[] = [];
    if (f === 'chaos') {
      const C = R.families.chaos;
      sheet.push(
        [g.stats.every, t.secs(C.cooldown)],
        [g.stats.nova, g.values.novaOf(C.nova.damage, C.nova.radius)],
        [g.stats.bolts, g.values.boltsOf(C.bolts.count, C.bolts.damage)],
        [g.stats.slowField, g.values.slowOf(C.slowField.radius, C.slowField.seconds)],
        [g.stats.haste, g.values.hasteOf(C.haste.bonus, C.haste.seconds)],
      );
    } else sheet.push(...powerRows(raw, f === 'scout' ? { speed: (v) => [g.stats.moveSpeed, g.values.plusPct(v)] } : {}));
    // What the galaxy itself changes: its arms (how many), its inclination (the shape), as the sim reads them.
    const galaxy: SheetRow[] = [];
    if (f === 'blades' || f === 'ray') galaxy.push([copy.traitNames['arms'] ?? 'arms', g.values.perArm(Math.min(...arms), Math.max(...arms))]);
    if (f === 'ray' || f === 'aura') {
      const shapes = TRAITS.traits.inclination.values
        .filter((v) => !TRAITS.rules.some((r) => 'forbid' in r && r.forbid['galaxy_type']?.includes(type) && r.forbid['inclination']?.includes(v.value)))
        .map((v) => {
          const relic = { id: 'x', seed: '0', tier: 0, level: 1, traits: { galaxy_type: type, inclination: v.value } };
          return [valueName('inclination', v.value), copy.hangar.sheet.shapes[relicSkill(relic, [relic], content).shape]] as SheetRow;
        });
      galaxy.push(...shapes);
    }
    const dmg = f === 'chaos' ? R.families.chaos.nova.damage : (['damage', 'shield'].map((k) => raw[k]).find((v) => typeof v === 'number') as number | undefined);
    const sets = R.sets.filter((s) => (s.kind === 'combo' && s.type === type) || (s.kind === 'same' && s.trait === 'galaxy_type')).map((s) => `galaxy-set-${s.id}`);
    return [
      {
        id: `galaxy-family-${f}`,
        section: 'galaxies',
        slug: `familia-${slugify(name)}`,
        title: name,
        sub: g.sub.family(typeName(type)),
        tags: [g.tags.family, typeName(type)],
        text: copy.hangar.skillInfo.family[f],
        hint: '',
        open: () => true,
        art: { kind: 'galaxy', seeds: [TYPE_SEEDS[type] ?? TIER_SEEDS['common']!] },
        group: 'family',
        sheet,
        blocks: [
          ...(dmg !== undefined
            ? [
                {
                  kind: 'tiers' as const,
                  title: g.blocks.byTier,
                  icon: 'star' as const,
                  rows: tierRows(content, (i) => dmg * baseMag(content, i), t.num),
                  note: byTierNote(f === 'shield' ? g.stats.shield : f === 'chaos' ? g.stats.nova : g.stats.damage),
                  place: 'main' as const,
                },
              ]
            : []),
          { kind: 'howto', place: 'main' },
          ...(galaxy.length ? [{ kind: 'kv' as const, title: g.blocks.galaxy, icon: 'star' as const, rows: galaxy, place: 'side' as const }] : []),
          { kind: 'siblings', title: g.siblings.family, ids: FAMILY_IDS.filter((x) => x !== f).map((x) => `galaxy-family-${x}`), place: 'main' },
          { kind: 'related', place: 'side' },
        ],
        fight: g.familyTips[f],
        related: sets,
        search: `${typeName(type)} ${g.tags.family}`,
      },
    ];
  });
}

function coreEntries(ctx: CodexCtx): CodexEntry[] {
  const { content } = ctx;
  const R = R_(content);
  const cores = TRAITS.traits.core.values.map((v) => v.value);
  return cores.map((c): CodexEntry => {
    const name = coreName(c);
    const m = R.core[c] ?? 1;
    const sheet: SheetRow[] = [[g.stats.power, t.mult(m)]];
    let text = g.coreLore[c] ?? '';
    if (c === 'quasar') {
      sheet.push([g.stats.quasar, g.values.quasar(R.quasar.damage, R.quasar.cooldown)], [g.stats.pierce, t.num(R.quasar.pierce)], [g.stats.speed, t.num(R.quasar.speed)]);
      text = `${text} ${copy.hangar.sheet.quasar(R.quasar.cooldown, R.quasar.pierce)}.`;
    }
    if (c === 'double_nucleus') sheet.push([g.stats.secondShot, t.secs(R.double.delay)]);
    const sets = R.sets.filter((s) => s.kind === 'same' && s.trait === 'core').map((s) => `galaxy-set-${s.id}`);
    const needsMe = PHENOMENON_IDS.filter((p) => TRAITS.traits.phenomenon.values.find((v) => v.value === p)?.requires?.['core']?.includes(c));
    return {
      id: `galaxy-core-${c}`,
      section: 'galaxies',
      slug: `nucleo-${slugify(name)}`,
      title: name,
      sub: g.sub.core(m),
      tags: [g.tags.core, g.sub.core(m)],
      text,
      hint: '',
      open: () => true,
      art: { kind: 'galaxy', seeds: [CORE_SEEDS[c] ?? TIER_SEEDS['common']!] },
      group: 'core',
      sheet,
      blocks: [
        ...(c === 'quasar'
          ? [
              {
                kind: 'tiers' as const,
                title: g.blocks.byTier,
                icon: 'star' as const,
                rows: tierRows(content, (i) => R.quasar.damage * tierMag(content, i) * (R.size['medium'] ?? 1) * m, t.num),
                note: byTierNote(g.stats.quasar),
                place: 'main' as const,
              },
            ]
          : []),
        { kind: 'siblings', title: g.siblings.core, ids: cores.filter((x) => x !== c).map((x) => `galaxy-core-${x}`), place: 'main' },
        { kind: 'related', place: 'side' },
      ],
      related: [...sets, ...needsMe.map((p) => `galaxy-phenomenon-${p}`)],
      search: g.tags.core,
    };
  });
}

function setEntry(s: RelicSetDef, all: readonly RelicSetDef[], content: Content): CodexEntry {
  const R = R_(content);
  const same = s.kind === 'same';
  const sheet: SheetRow[] = same ? s.tiers.map((x) => [g.stats.withN(x.count), bonusText(x.bonus)] as SheetRow) : [[g.stats.bonus, bonusText(s.bonus)]];
  const activates: SheetRow[] = same
    ? [
        [g.stats.trait, copy.traitNames[s.trait] ?? s.trait],
        [g.stats.galaxies, g.values.sameOf(copy.traitNames[s.trait] ?? s.trait)],
      ]
    : [
        [g.stats.type, typeName(s.type)],
        [g.stats.phenomenon, phenName(s.phenomenon)],
      ];
  // A set that raises the environment bonus shows each background's.
  const raisesBackground = same ? s.tiers.some((x) => x.bonus.background !== undefined) : s.bonus.background !== undefined;
  const backgrounds: SheetRow[] = raisesBackground
    ? Object.entries(R.backgrounds).map(([bg, b]) => [valueName('background', bg), g.values.backgroundBonus(b.stat === 'vision' ? g.values.vision : (copy.hangar.statNames[b.stat] ?? b.stat), b.value)] as SheetRow)
    : [];
  const seeds = same ? (SAME_SEEDS[s.trait]?.seeds ?? [TIER_SEEDS['common']!]) : [TYPE_SEEDS[s.type] ?? TIER_SEEDS['common']!, PHENOMENON_SEEDS[s.phenomenon] ?? TIER_SEEDS['rare']!];
  const family = !same && TRAITS.traits.galaxy_type.values.some((v) => v.value === s.type) ? familyOf(s.type, content) : null;
  return {
    id: `galaxy-set-${s.id}`,
    section: 'galaxies',
    slug: `conjunto-${slugify(s.id)}`,
    title: s.name,
    sub: s.description,
    tags: [g.tags.set, same ? g.tags.group : g.tags.pair],
    text: `${s.description}. ${same ? g.setTail.same : g.setTail.combo}`,
    hint: '',
    open: () => true,
    art: { kind: 'galaxy', seeds },
    group: 'set',
    sheet,
    blocks: [
      { kind: 'kv', title: g.blocks.activates, icon: 'cards', rows: activates, place: 'main' },
      ...(backgrounds.length ? [{ kind: 'kv' as const, title: g.blocks.backgrounds, icon: 'star' as const, rows: backgrounds, place: 'main' as const }] : []),
      { kind: 'siblings', title: g.siblings.set, ids: all.filter((x) => x.id !== s.id).map((x) => `galaxy-set-${x.id}`), place: 'main' },
      { kind: 'related', place: 'side' },
    ],
    related: same ? (s.trait === 'core' ? ['galaxy-core-quasar', 'galaxy-core-double_nucleus'] : []) : [...(family ? [`galaxy-family-${family}`] : []), `galaxy-phenomenon-${s.phenomenon}`],
    search: `${g.tags.set} ${s.description}`,
  };
}

export const galaxies: CodexSectionDef = {
  id: 'galaxies',
  slug: 'galaxias',
  icon: 'star',
  tone: 'var(--color-uv-soft)',
  // What opened is noted once the Catálogo's album arrived: a phenomenon found would otherwise read as «Nuevo».
  live: 'catalog',
  build: (ctx) => [
    ...tierEntries(ctx),
    ...finishEntries(ctx),
    ...phenomenonEntries(ctx),
    ...familyEntries(ctx),
    ...coreEntries(ctx),
    ...R_(ctx.content).sets.map((s, _, all) => setEntry(s, all, ctx.content)),
  ],
  filters: (entries) => [
    { id: 'all', label: t.chips.all },
    ...(['tier', 'finish', 'phenomenon', 'family', 'core', 'set'] as const).filter((id) => entries.some((e) => e.group === id)).map((id) => ({ id, label: g.chips[id] })),
  ],
};
