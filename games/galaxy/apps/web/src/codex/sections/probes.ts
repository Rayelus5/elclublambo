import { type ProbeCard, STARTERS } from '@galaxy/shared';
import type { ProbeDef, Quirk, StatKey } from '@galaxy/sim';
import { probeDrawing } from '../../arena/sprites';
import { copy, quirkText } from '../../copy/es';
import type { ArsenalTile, VariantTile } from '../arsenal-model';
import type { CodexEntry, CodexSectionDef, CodexStep, SheetRow } from '../model';
import { arsenalKind } from './arsenal';

// Sondas (1.1, C2; DESIGN_SYSTEM §8 septvicies): one record per probe of the live content. It opens once the account has
// the probe, which only the hangar knows (`live.probes`): without it every probe stays locked, saying how it is earned.
// Its page turns it through its eight headings, and shows its quirk and its numbers from the content, its starting
// weapon with the variants its level opens, its skins (the ones you lack as silhouettes) and how it is earned.

const t = copy.codex;
const pr = t.probes;
const g = copy.arena.gains;
const ELEMENTS = copy.hangar.elements as Record<string, string>;

/** Which numbers of each quirk the page says, in its order (an old dash's `every` and `distance` are no longer used). */
const QUIRK_NUMS: Record<string, readonly string[]> = {
  magnet: ['every', 'radius'],
  thorns: ['share'],
  dash: ['charges', 'recharge', 'pause', 'invuln'],
  overwatch: ['drones'],
  'second-wind': ['hp'],
  'prism-touch': ['chance', 'cycle'],
  afterburner: ['bonus', 'seconds'],
  salvage: ['kills'],
};
const QUIRK_SECONDS = new Set(['every', 'recharge', 'pause', 'invuln', 'seconds']);
const QUIRK_SHARES = new Set(['share', 'hp', 'chance', 'bonus']);

function quirkValue(key: string, v: unknown): string | null {
  if (Array.isArray(v)) return pr.and(v.map((x) => ELEMENTS[String(x)] ?? String(x)));
  if (typeof v !== 'number') return null;
  return QUIRK_SECONDS.has(key) ? t.secs(v) : QUIRK_SHARES.has(key) ? t.pct(v) : t.num(v);
}

/** A quirk's name, its text and its numbers, all from the content (an unknown quirk: a generic text and its raw numbers). */
export function quirkView(q: Quirk): { name: string; text: string; nums: SheetRow[] } {
  const known = Object.hasOwn(QUIRK_NUMS, q.kind) && Object.hasOwn(copy.probeTest.quirks, q.kind);
  const raw = q as unknown as Record<string, unknown>;
  const keys = known ? QUIRK_NUMS[q.kind]! : Object.keys(raw).filter((k) => k !== 'kind');
  const nums = keys.flatMap((k): SheetRow[] => {
    const v = quirkValue(k, raw[k]);
    return v === null ? [] : [[known ? (pr.quirkNums[k] ?? k) : k, v]];
  });
  return { name: pr.quirks[q.kind] ?? q.kind, text: known ? quirkText(q) : pr.quirkOther, nums };
}

/** How far the account is towards a locked probe (the hangar's progress, never a full bar before it opens). */
function stepOf(card: ProbeCard | undefined): CodexStep | null {
  const c = card?.condition;
  if (!card || card.unlocked || !c || c.value <= 0) return null;
  const cur = Math.max(0, Math.min(c.value - 1, Math.round(card.progress * c.value)));
  const label = pr.steps[c.stat]?.(cur, c.value) ?? `${t.num(cur)} / ${t.num(c.value)}`;
  return { cur, max: c.value, label };
}

const isStarter = (id: string) => (STARTERS as readonly string[]).includes(id);

function probeEntry(p: ProbeDef, ctx: Parameters<CodexSectionDef['build']>[0]): CodexEntry {
  const { content, live } = ctx;
  const card = live.probes?.find((c) => c.id === p.id);
  const starter = isStarter(p.id);
  const weapon = content.weapons.find((w) => w.id === p.weapon);
  const quirk = p.quirk ? quirkView(p.quirk) : null;
  const cond = card?.condition;
  // How it is earned: its condition (live config, through the hangar), the probe test for a starter, or not yet.
  const earned = cond ? (pr.hints[cond.stat]?.(cond.value) ?? copy.hangar.unlock[cond.stat](cond.value)) : starter ? pr.fromTest : '';
  const hint = earned || (live.probes ? copy.hangar.unlockSoon : pr.unknown);

  const bonus = Object.entries(p.bonus ?? {}).flatMap(([k, v]) => (typeof v === 'number' && v !== 0 ? [`${g.statLabel(k as StatKey) ?? k} ${g.statValue(k as StatKey, v)}`] : []));
  const sheet: SheetRow[] = [
    [pr.stats.hp, t.num(p.hp)],
    [pr.stats.speed, t.num(p.speed)],
    [pr.stats.pickup, t.num(p.pickup)],
    // Armour and regeneration only when it has some (1.2, P1): never «Blindaje 0 %».
    ...(p.armor > 0 ? [[pr.stats.armor, t.pct(p.armor)] as SheetRow] : []),
    ...(p.regen > 0 ? [[pr.stats.regen, pr.perSecond(p.regen)] as SheetRow] : []),
    ...(bonus.length ? [[pr.stats.bonus, pr.and(bonus)] as SheetRow] : []),
  ];

  const weaponTile: ArsenalTile = weapon
    ? { to: `weapon-${weapon.id}`, icon: weapon.icon, name: weapon.name, note: pr.startsWith, text: weapon.description, kind: arsenalKind(weapon) }
    : { name: p.weapon, note: pr.startsWith };
  const variants: VariantTile[] = content.weapons
    .filter((w) => w.variant?.of === p.weapon)
    .sort((x, y) => (x.variant?.unlockAt ?? 0) - (y.variant?.unlockAt ?? 0))
    .map((w) => {
      const at = w.variant?.unlockAt ?? 0;
      const mine = card?.variants.find((v) => v.id === w.id);
      return { to: `weapon-${w.id}`, icon: w.icon, name: w.name, note: pr.variantAt(at), text: w.description, kind: 'variant', weapon: w.id, at, open: card ? (mine?.unlocked ?? card.level >= at) : null };
    });
  const evolutions = content.weapons.filter((w) => w.evolution?.from === p.weapon);

  return {
    id: `probe-${p.id}`,
    section: 'probes',
    slug: p.id,
    title: p.name,
    sub: quirk?.name ?? weapon?.name ?? pr.tags.probe,
    tags: [pr.tags.probe, starter ? pr.tags.starter : pr.tags.earned],
    text: p.description,
    hint,
    open: () => !!card?.unlocked,
    step: () => stepOf(card),
    // Yours, it wears the skin you equipped, as in the hangar (1.2, P1); locked, its own silhouette.
    art: { kind: 'probe', sprite: card?.unlocked ? probeDrawing(card.skin, p.sprite) : p.sprite },
    group: starter ? 'starter' : 'earned',
    sheet,
    blocks: [
      ...(quirk ? [{ kind: 'quirk' as const, ...quirk, place: 'main' as const }] : []),
      { kind: 'kit', weapon: weaponTile, variants, place: 'main' },
      { kind: 'skins', probe: p.id, base: p.sprite, owned: card ? [...card.skins] : null, place: 'wide' },
      { kind: 'how', done: card ? card.unlocked : null, text: card?.unlocked ? earned : hint, ...(card?.unlocked ? { level: pr.level(card.level, card.maxLevel) } : {}), step: stepOf(card), place: 'side' },
      { kind: 'related', place: 'side' },
    ],
    related: [...(weapon ? [`weapon-${weapon.id}`] : []), ...variants.flatMap((v) => (v.to ? [v.to] : [])), ...evolutions.map((w) => `weapon-${w.id}`)],
    search: `${quirk?.name ?? ''} ${weapon?.name ?? ''}`,
  };
}

export const probes: CodexSectionDef = {
  id: 'probes',
  slug: 'sondas',
  icon: 'probe',
  tone: 'var(--color-ice)',
  live: 'probes',
  build: (ctx) => ctx.content.probes.map((p) => probeEntry(p, ctx)),
  filters: () => [
    { id: 'all', label: pr.all },
    { id: 'starter', label: pr.chips.starter! },
    { id: 'earned', label: pr.chips.earned! },
  ],
};
