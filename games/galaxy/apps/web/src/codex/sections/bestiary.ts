import type { Content, EnemyDef, SectorDef } from '@galaxy/sim';
import { copy } from '../../copy/es';
import { behaviorView } from '../attacks';
import type { CodexEntry, CodexSectionDef, SheetRow, WhereRow } from '../model';
import { beastLore } from '../texts';

// Bestiario (1.1, C1): the fauna. A species opens once a run in one of its sectors has lasted until it appears (minions
// with their summoner, the pieces of what splits with it). Its page shows how it moves (an animated card with its live
// numbers), how to face it, its elites, how it grows with time and layer, and where it lives.

const t = copy.codex;

interface Seen {
  sector: string;
  at: number;
  group?: [number, number];
  wave?: SectorDef['waves'][number];
  /** It comes with another species (a summoner's minion, a split's piece). */
  by?: string;
  split?: boolean;
}

/** Where and when every species first shows up, sector by sector. */
export function faunaSeen(content: Content): Map<string, Seen[]> {
  const seen = new Map<string, Seen[]>();
  const add = (id: string, x: Seen) => seen.set(id, [...(seen.get(id) ?? []), x]);
  for (const s of content.sectors) {
    for (const f of s.spawns ?? []) add(f.enemy, { sector: s.id, at: f.from, group: f.group });
    for (const w of s.waves ?? []) add(w.enemy, { sector: s.id, at: w.at, wave: w });
  }
  for (const e of content.enemies) {
    const own = (seen.get(e.id) ?? []).filter((x) => !x.by);
    if (e.behavior.kind === 'summoner') for (const x of own) add(e.behavior.minion, { sector: x.sector, at: x.at, by: e.id });
    if (e.split) for (const x of own) add(e.split.into, { sector: x.sector, at: x.at, by: e.id, split: true });
  }
  return seen;
}

function beastEntry(e: EnemyDef, seen: Seen[], lore: string, content: Content): CodexEntry {
  const sectorOf = (id: string) => content.sectors.find((s) => s.id === id);
  const first = seen.reduce((a, b) => (b.at < a.at ? b : a));
  const home = sectorOf(first.sector);
  const homeName = home?.name ?? first.sector;
  const nameOf = (id: string) => content.enemies.find((x) => x.id === id)?.name ?? id;
  const where: WhereRow[] = [];
  for (const x of seen) {
    const place = sectorOf(x.sector)?.name ?? x.sector;
    if (x.by) where.push({ place, detail: x.split ? t.fromSplit(nameOf(x.by).toLowerCase()) : t.withSummoner(nameOf(x.by).toLowerCase()), to: `beast-${x.by}` });
    else if (x.wave) where.push({ place, detail: t.wave(x.wave.kind, x.wave.count, x.at / 60), to: `sector-${x.sector}` });
    else where.push({ place, detail: `${x.at <= 0 ? t.fromStart : t.fromMinute(x.at / 60)}, ${x.group ? t.inGroups(x.group[0], x.group[1]) : ''}`.replace(/, $/, ''), to: `sector-${x.sector}` });
  }
  const family = t.families[e.family] ?? e.family;
  const sheet: SheetRow[] = [
    [t.stats.hp, t.num(e.hp)],
    [t.stats.damage, t.num(e.damage)],
    [t.stats.speed, t.num(e.speed)],
    [t.stats.radius, t.num(e.radius)],
    [t.stats.xp, t.num(e.xp)],
    [t.stats.family, family],
  ];
  const growth: SheetRow[] = home
    ? [
        [t.hpPerMinute, `+${t.pct(home.scaling.hpPerMinute)}`],
        [t.damagePerMinute, `+${t.pct(home.scaling.damagePerMinute)}`],
        [t.hpPerLayer, `+${t.pct(home.scaling.hpPerLayer)}`],
        [t.damagePerLayer, `+${t.pct(home.scaling.damagePerLayer)}`],
        [t.inSector(home.name), t.sectorScale(home.enemyHp, home.enemyDamage)],
      ]
    : [];
  const elites: SheetRow[] = (content.elites ?? []).map((x) => [
    x.name,
    x.explode ? t.elites.volatile(x.explode.delay, x.explode.radius) : x.shield > 0 ? t.elites.shielded(x.shield) : t.elites.swift(x.speed),
  ]);
  const fight = [t.beastTips[e.behavior.kind], ...(e.split ? [t.splitsInto(e.split.count, nameOf(e.split.into).toLowerCase())] : [])].filter((x): x is string => !!x);
  const minion = e.behavior.kind === 'summoner' ? e.behavior.minion : undefined;
  const neighbours = (home?.spawns ?? []).map((x) => x.enemy).filter((id) => id !== e.id);
  return {
    id: `beast-${e.id}`,
    section: 'bestiary',
    slug: e.id,
    title: e.name,
    sub: family,
    tags: [t.tags.beast, family],
    text: lore,
    hint: first.at <= 0 ? t.hints.beastStart(homeName) : t.hints.beastAfter(Math.ceil(first.at / 60), homeName),
    open: (p) => seen.some((x) => (p.sectors[x.sector]?.maxSeconds ?? -1) >= x.at),
    step: (p) => {
      const best = p.sectors[first.sector]?.maxSeconds;
      if (best === undefined || best >= first.at) return null;
      return { cur: best, max: first.at, label: t.steps.best(t.clock(best), t.clock(first.at)) };
    },
    art: { kind: 'sprite', sprite: e.sprite, ...(home ? { biome: home.biome } : {}) },
    group: e.family,
    sheet,
    blocks: [
      { kind: 'behavior', sprite: e.sprite, attack: behaviorView(e.behavior, content), place: 'main' },
      { kind: 'fight', place: 'main' },
      ...(elites.length ? [{ kind: 'elites' as const, rows: elites, place: 'main' as const }] : []),
      ...(growth.length ? [{ kind: 'kv' as const, title: t.beastGrowth, icon: 'up' as const, rows: growth, place: 'side' as const }] : []),
      { kind: 'where', place: 'side' },
      { kind: 'related', place: 'side' },
    ],
    fight,
    where: where.slice(0, 5),
    related: [...new Set([...(e.split ? [`beast-${e.split.into}`] : []), ...(minion ? [`beast-${minion}`] : []), ...seen.map((x) => `sector-${x.sector}`), ...neighbours.slice(0, 2).map((id) => `beast-${id}`)])],
    search: `${t.behaviors[e.behavior.kind]?.name ?? ''} ${family}`,
  };
}

export const bestiary: CodexSectionDef = {
  id: 'bestiary',
  slug: 'bestiario',
  icon: 'alert',
  tone: 'var(--color-solar-2)',
  build: ({ content }) => {
    const seen = faunaSeen(content);
    const out: CodexEntry[] = [];
    for (const e of content.enemies) {
      const where = seen.get(e.id) ?? [];
      const lore = beastLore(e);
      if (where.length === 0 || !lore) continue;
      out.push(beastEntry(e, where, lore, content));
    }
    return out;
  },
  filters: (entries) => [
    { id: 'all', label: t.chips.all },
    ...Object.entries(t.families)
      .filter(([id]) => entries.some((e) => e.group === id))
      .map(([id, label]) => ({ id, label })),
  ],
};
