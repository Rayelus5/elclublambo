import type { CodexProgress } from '@galaxy/shared';
import { type AnomalyDef, type Content, EVENT_KINDS, type EventKind, LOOT_KINDS, type SectorDef, eventReward } from '@galaxy/sim';
import { spriteDef } from '../../arena/sprites';
import { copy } from '../../copy/es';
import { parseRich } from '../../perkins/rich';
import { richPlain } from '../../perkins/RichText';
import type { CodexArt, CodexBlock, CodexEntry, CodexSectionDef, CodexStep, SheetRow, WhereRow } from '../model';
import { eventsText as e } from '../texts-galaxias';
import { slugify } from './galaxias';
import { sectorFauna, stripPerkins } from './sectors';

// Sucesos (1.1, C3; approved demo D0; DESIGN_SYSTEM §8 septvicies): what can happen in the middle of a run. The events
// of a layer (loot to go for, hazards to get through), the satellite, the extraction beacon, the Static that catches a
// probe standing still, and the season anomalies. Each page says what happens, how it ends, what it gives and where and
// when it comes, all from the live content (content.events, satellites, stillness, the sectors' beacon, anomalies). A
// record opens by playing: an event once the account has played as many runs as it takes, on average, to meet it (from
// its live weights and chances); the beacon with the first Núcleo purged; an anomaly by playing during a season.

const t = copy.codex;
const LAYERS = [1, 2, 3, 4];

const isLoot = (k: EventKind) => (LOOT_KINDS as readonly string[]).includes(k);
/** A PERKINS radio line as the Códice quotes it: plain words (its keyword marks are for the run's channel), no name. */
const quote = (line: string) => stripPerkins(richPlain(parseRich(line)));
const weightsIn = (content: Content, sector?: string) => ({ ...content.events.weights, ...(sector ? content.events.sectors[sector] : {}) }) as Record<string, number>;
/** The share of a layer's events that are `kind` (in `sector`, with its own weights on top). */
export function eventShare(content: Content, kind: EventKind, sector?: string): number {
  const w = weightsIn(content, sector);
  const total = Object.values(w).reduce((a, b) => a + Math.max(0, b), 0);
  return total > 0 ? Math.max(0, w[kind] ?? 0) / total : 0;
}

/**
 * How many runs it takes, on average, to meet an event once: one over how many of it a layer brings (every slot's chance
 * times its share). Null when it cannot come at all (its weight is 0, or there are no slots).
 */
export function runsToMeet(content: Content, kind: EventKind): number | null {
  const perLayer = content.events.slots.reduce((a, s) => a + Math.max(0, Math.min(1, s.chance)), 0) * eventShare(content, kind);
  return perLayer > 0 ? Math.min(99, Math.max(1, Math.ceil(1 / perLayer - 1e-9))) : null;
}

/** The satellite: one over the chance a run has one. */
export function runsToMeetSatellite(content: Content): number | null {
  const c = content.satellites.chances[0] ?? 0;
  return c > 0 ? Math.min(99, Math.max(1, Math.ceil(1 / c - 1e-9))) : null;
}

const runsOf = (p: CodexProgress) => p.runs ?? 0;
function byRuns(n: number | null): Pick<CodexEntry, 'hint' | 'open' | 'step'> {
  if (n === null) return { hint: e.hints.never, open: () => false };
  return {
    hint: n === 1 ? e.hints.run : e.hints.runs(n),
    open: (p) => runsOf(p) >= n,
    step: (p): CodexStep | null => (runsOf(p) >= n ? null : { cur: runsOf(p), max: n, label: e.steps.runs(runsOf(p), n) }),
  };
}

/** The sector where `kind` comes most often (its own sky behind the art), or the first one. */
function homeOf(content: Content, kind?: EventKind): SectorDef | undefined {
  if (!kind) return content.sectors[0];
  let best = content.sectors[0];
  let top = best ? eventShare(content, kind, best.id) : 0;
  for (const s of content.sectors) {
    const k = eventShare(content, kind, s.id);
    if (k > top + 1e-9) {
      top = k;
      best = s;
    }
  }
  return best;
}

/** A sprite of the game for `kind` in `sector` when it has one (`event-wreck-<sector>`), else the first sector's. */
function sectorSprite(base: string, sector: SectorDef | undefined, content: Content): string {
  const own = sector ? `${base}-${sector.id}` : '';
  if (own && spriteDef(own)) return own;
  for (const s of content.sectors) if (spriteDef(`${base}-${s.id}`)) return `${base}-${s.id}`;
  return `${base}-outer-nebula`;
}

function eventArt(kind: EventKind, content: Content): CodexArt {
  const home = homeOf(content, kind);
  const biome = home?.biome;
  const fauna = home ? sectorFauna(home).map((id) => content.enemies.find((x) => x.id === id)?.sprite).find((s) => !!s && spriteDef(s)) : undefined;
  switch (kind) {
    case 'wreck':
      return { kind: 'sprite', sprite: sectorSprite('event-wreck', home, content), ...(biome ? { biome } : {}) };
    case 'meteors':
      return { kind: 'sprite', sprite: sectorSprite('event-meteor', home, content), ...(biome ? { biome } : {}) };
    case 'capsule':
      return { kind: 'sprite', sprite: 'event-capsule', ...(biome ? { biome } : {}) };
    default:
      return { kind: 'scene', scene: kind, ...(fauna ? { actor: fauna } : {}), ...(biome ? { biome } : {}) };
  }
}

function eventSheet(kind: EventKind, content: Content): SheetRow[] {
  const T = content.events;
  const S = e.stats;
  const v = e.values;
  switch (kind) {
    case 'wreck':
      return [[S['hold']!, t.secs(T.wreck.hold)], [S['radius']!, t.num(T.wreck.radius)], [S['lost']!, t.secs(T.wreck.life)], [S['distance']!, t.num(T.wreck.distance)]];
    case 'capsule':
      return [[S['lands']!, t.secs(T.capsule.warn)], [S['stays']!, t.secs(T.capsule.life)], [S['radius']!, t.num(T.capsule.radius)], [S['distance']!, t.num(T.capsule.distance)]];
    case 'bounty':
      return [[S['flees']!, t.secs(T.bounty.seconds)], [S['hp']!, v.timesNormal(T.bounty.hp)], [S['speed']!, t.num(T.bounty.speed)], [S['distance']!, t.num(T.bounty.distance)]];
    case 'meteors':
      return [
        [S['lasts']!, t.secs(T.meteors.seconds)],
        [S['every']!, t.secs(T.meteors.every)],
        [S['warn']!, t.secs(T.meteors.warn)],
        [S['radius']!, t.num(T.meteors.radius)],
        [S['damage']!, v.ofLife(T.meteors.damage)],
        [S['spread']!, t.num(T.meteors.spread)],
      ];
    case 'storm':
      return [[S['lasts']!, t.secs(T.storm.seconds)], [S['radius']!, t.num(T.storm.radius)], [S['speed']!, t.num(T.storm.speed)], [S['damage']!, v.ofLifePerSecond(T.storm.damage)], [S['distance']!, t.num(T.storm.distance)]];
    case 'ambush':
      return [[S['warn']!, t.secs(T.ambush.warn)], [S['count']!, t.num(T.ambush.count)], [S['perLayer']!, v.plus(T.ambush.perLayer)], [S['distance']!, t.num(T.ambush.distance)]];
    case 'well':
      return [
        [S['lasts']!, t.secs(T.well.seconds)],
        [S['radius']!, t.num(T.well.radius)],
        [S['pull']!, t.num(T.well.pull)],
        [S['core']!, t.num(T.well.core)],
        [S['coreDamage']!, v.ofLifePerSecond(T.well.damage)],
        [S['distance']!, t.num(T.well.distance)],
      ];
    default:
      return [];
  }
}

/** «Cuándo y dónde»: its share of the events, the sectors that lean to it (or call it their own way) and the slots. */
function eventWhere(kind: EventKind, content: Content): WhereRow[] {
  const rows: WhereRow[] = [{ place: e.where.everywhere, detail: e.where.share(eventShare(content, kind)) }];
  const names = copy.arena.events.bySector;
  for (const s of content.sectors) {
    const own = content.events.sectors[s.id]?.[kind] !== undefined;
    const named = (names[s.id] as Partial<Record<string, string>> | undefined)?.[kind];
    if (!own && !named) continue;
    const detail = own ? `${named ? `${named}, ` : ''}${e.where.sharePlace(eventShare(content, kind, s.id))}` : e.where.named(named!);
    rows.push({ place: s.name, detail: detail[0]!.toUpperCase() + detail.slice(1), to: `sector-${s.id}` });
  }
  rows.push({ place: e.where.when, detail: e.where.slots(content.events.slots) });
  return rows;
}

function eventEntry(kind: EventKind, content: Content): CodexEntry {
  const ev = copy.arena.events[kind as keyof typeof copy.arena.events] as { name: string } | undefined;
  const name = ev?.name ?? kind;
  const loot = isLoot(kind);
  const tag = loot ? e.tags.loot : e.tags.hazard;
  const blocks: CodexBlock[] = [];
  if (loot) {
    const T = content.events[kind as 'wreck' | 'capsule' | 'bounty'];
    blocks.push({
      kind: 'loot',
      rows: LAYERS.map((layer) => {
        const r = eventReward(content.events, kind, layer);
        return { layer, items: [{ res: 'coins' as const, n: r.coins }, { res: 'dust' as const, n: r.dust }, { res: 'components' as const, n: r.components }].filter((x) => x.n > 0) };
      }),
      note: e.lootNote(T.perLayer),
      place: 'main',
    });
  }
  if (kind === 'ambush') {
    const A = content.events.ambush;
    blocks.push({ kind: 'kv', title: e.blocks.ambush, icon: 'alert', rows: LAYERS.map((L) => [t.layerN(L), t.num(A.count + A.perLayer * (L - 1))] as SheetRow), place: 'side' });
  }
  const where = eventWhere(kind, content);
  blocks.push({ kind: 'list', title: e.blocks.when, icon: 'compass', rows: where, place: 'main' }, { kind: 'fight', place: 'main' }, { kind: 'related', place: 'side' });
  const line = (copy.arena.radio.events as Record<string, string | undefined>)[kind];
  return {
    id: `event-${kind}`,
    section: 'events',
    slug: slugify(name),
    title: name,
    sub: tag,
    tags: [e.tags.event, tag],
    text: e.lore[kind] ?? e.otherLore,
    ...byRuns(runsToMeet(content, kind)),
    art: eventArt(kind, content),
    group: loot ? 'loot' : 'hazard',
    sheet: eventSheet(kind, content),
    blocks,
    fight: e.tips[kind] ?? [],
    ...(line ? { radio: { text: quote(line), by: 'radio' as const } } : {}),
    related: where.flatMap((r) => (r.to ? [r.to] : [])),
    search: `${tag} ${Object.values((copy.arena.events.bySector ?? {}) as Record<string, Partial<Record<string, string>>>)
      .map((x) => x[kind] ?? '')
      .join(' ')}`,
  };
}

function satelliteEntry(content: Content): CodexEntry {
  const S = content.satellites;
  const home = content.sectors[0];
  const chances: WhereRow[] = S.chances.map((c, k) => ({ place: e.where.atLeast(k + 1), detail: e.where.perRun(c) }));
  return {
    id: 'event-satellite',
    section: 'events',
    slug: slugify(e.names.satellite),
    title: e.names.satellite,
    sub: e.tags.loot,
    tags: [e.tags.event, e.tags.loot],
    text: e.lore['satellite']!,
    ...byRuns(runsToMeetSatellite(content)),
    art: { kind: 'sprite', sprite: 'satellite', ...(home ? { biome: home.biome } : {}) },
    group: 'loot',
    sheet: [
      [e.stats['loot']!, e.values.signal],
      [e.stats['hp']!, t.num(S.hp)],
      [e.stats['hpPerLayer']!, e.values.plusPct(S.hpPerLayer)],
      [e.stats['speed']!, t.num(S.speed)],
      [e.stats['leaves']!, t.secs(S.drift)],
      [e.stats['when']!, e.values.window(S.earliest, S.latest)],
    ],
    blocks: [{ kind: 'list', title: e.blocks.when, icon: 'compass', rows: [{ place: e.where.everywhere, detail: e.values.window(S.earliest, S.latest) }, ...chances], place: 'main' }, { kind: 'fight', place: 'main' }, { kind: 'related', place: 'side' }],
    fight: e.tips['satellite'] ?? [],
    radio: { text: quote(copy.arena.radio.satellite), by: 'radio' },
    related: ['event-bounty', 'event-wreck'],
    search: e.tags.loot,
  };
}

function beaconEntry(content: Content): CodexEntry | null {
  const first = content.sectors[0];
  if (!first) return null;
  const B = first.beacon;
  const same = content.sectors.every((s) => s.beacon.seconds === B.seconds && s.beacon.hold === B.hold);
  return {
    id: 'event-beacon',
    section: 'events',
    slug: slugify(e.names.beacon),
    title: e.names.beacon,
    sub: e.tags.run,
    tags: [e.tags.event, e.tags.run],
    text: e.lore['beacon']!,
    hint: e.hints.beacon,
    open: (p) => p.bossKills >= 1,
    step: (p) => (p.bossKills >= 1 ? null : { cur: p.bossKills, max: 1, label: e.steps.cores(p.bossKills, 1) }),
    art: { kind: 'scene', scene: 'beacon', biome: first.biome },
    group: 'run',
    sheet: [
      [e.stats['reach']!, t.secs(B.seconds)],
      [e.stats['inside']!, t.secs(B.hold)],
      [e.stats['radius']!, t.num(B.radius)],
      [e.stats['distance']!, t.num(B.distance)],
    ],
    blocks: [
      ...(same ? [] : [{ kind: 'list' as const, title: e.blocks.beacon, icon: 'compass' as const, rows: content.sectors.map((s) => ({ place: s.name, detail: e.values.beaconRow(s.beacon.seconds, s.beacon.hold), to: `sector-${s.id}` })), place: 'main' as const }]),
      { kind: 'fight', place: 'main' },
      { kind: 'related', place: 'side' },
    ],
    fight: e.tips['beacon'] ?? [],
    radio: { text: quote(copy.arena.radio.beacon), by: 'radio' },
    related: ['event-still', ...content.sectors.slice(0, 2).map((s) => `sector-${s.id}`)],
    search: e.tags.run,
  };
}

function stillEntry(content: Content): CodexEntry | null {
  const S = content.stillness;
  if (!(S.hurt > 0)) return null;
  return {
    id: 'event-still',
    section: 'events',
    slug: slugify(e.names.still),
    title: e.names.still,
    sub: e.tags.run,
    tags: [e.tags.event, e.tags.run],
    text: e.lore['still']!,
    ...byRuns(1),
    art: { kind: 'scene', scene: 'still' },
    group: 'run',
    sheet: [
      [e.stats['warnAt']!, t.secs(S.warn)],
      [e.stats['hurtAt']!, t.secs(S.hurt)],
      [e.stats['radius']!, t.num(S.radius)],
      [e.stats['damage']!, e.values.ofLifePerSecond(S.damage)],
      [e.stats['grows']!, e.values.plusPerSecond(S.growth)],
      [e.stats['max']!, e.values.ofLifePerSecond(S.max)],
    ],
    blocks: [{ kind: 'fight', place: 'main' }, { kind: 'related', place: 'side' }],
    fight: e.tips['still'] ?? [],
    related: ['event-beacon', 'event-storm'],
    search: e.tags.run,
  };
}

const ANOMALY_STATS = ['enemyHp', 'enemyDamage', 'enemySpeed', 'spawn', 'elite', 'xp'] as const;

/** What an anomaly changes, as its scene and its tips read it (its fields, never its id). */
export function anomalyMood(a: AnomalyDef): string {
  const extra = a as unknown as Record<string, unknown>;
  if (a.contagion) return 'contagion';
  if (extra['frost']) return 'frost';
  if (a.spawn > 1) return 'swarm';
  if (a.enemyHp > 1) return 'tough';
  if (a.enemySpeed > 1 || a.elite > 1) return 'fast';
  return 'glitch';
}

function anomalyTips(a: AnomalyDef): string[] {
  const T = e.anomalyTips;
  return [
    ...(a.contagion ? [T.contagion] : []),
    ...(a.spawn > 1 ? [T.spawnUp] : []),
    ...(a.enemyHp > 1 ? [T.hpUp] : a.enemyHp < 1 ? [T.hpDown] : []),
    ...(a.enemySpeed > 1 ? [T.speedUp] : []),
    ...(a.elite > 1 ? [T.eliteUp] : []),
    ...(a.enemyDamage > 1 ? [T.damageUp] : a.enemyDamage < 1 ? [T.damageDown] : []),
    ...(a.xp > 1 ? [T.xpUp] : []),
  ];
}

function anomalyEntry(a: AnomalyDef, all: readonly AnomalyDef[]): CodexEntry {
  const sheet: SheetRow[] = ANOMALY_STATS.filter((k) => typeof a[k] === 'number' && Math.abs(a[k] - 1) > 1e-9).map((k) => [e.stats[k]!, t.mult(a[k])] as SheetRow);
  if (a.contagion) sheet.push([e.stats['contagion']!, e.values.contagion(a.contagion.radius, a.contagion.seconds)]);
  return {
    id: `event-anomaly-${a.id}`,
    section: 'events',
    slug: `anomalia-${slugify(a.id)}`,
    title: a.name,
    sub: e.tags.anomaly,
    tags: [e.tags.anomaly],
    text: a.description,
    hint: e.hints.anomaly,
    open: (p) => !!p.seasons?.some((s) => s.played),
    art: { kind: 'scene', scene: `anomaly-${anomalyMood(a)}` },
    group: 'anomaly',
    sheet,
    blocks: [
      { kind: 'list', title: e.blocks.when, icon: 'compass', rows: [{ place: e.where.when, detail: e.where.season }], place: 'main' },
      { kind: 'fight', place: 'main' },
      { kind: 'related', place: 'side' },
    ],
    fight: anomalyTips(a),
    related: all.filter((x) => x.id !== a.id).map((x) => `event-anomaly-${x.id}`),
    search: e.tags.anomaly,
  };
}

export const events: CodexSectionDef = {
  id: 'events',
  slug: 'sucesos',
  icon: 'radar',
  tone: 'var(--color-iris-2)',
  build: ({ content }) => {
    const loot = EVENT_KINDS.filter(isLoot).map((k) => eventEntry(k, content));
    const hazards = EVENT_KINDS.filter((k) => !isLoot(k)).map((k) => eventEntry(k, content));
    return [
      ...loot,
      satelliteEntry(content),
      ...hazards,
      ...[beaconEntry(content), stillEntry(content)].filter((x): x is CodexEntry => !!x),
      ...content.anomalies.map((a, _, all) => anomalyEntry(a, all)),
    ];
  },
  filters: (entries) => [
    { id: 'all', label: t.chips.all },
    ...(['loot', 'hazard', 'run', 'anomaly'] as const).filter((id) => entries.some((x) => x.group === id)).map((id) => ({ id, label: e.chips[id] })),
  ],
};
