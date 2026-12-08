import { type BossDef, bossIdAt, type Content, type SectorDef } from '@galaxy/sim';
import { copy } from '../../copy/es';
import { patternView } from '../attacks';
import type { CodexEntry, CodexSectionDef, CodexStep, WhereRow } from '../model';
import { coreLore, coreRadio } from '../texts';
import { coreCycle, deepCycle, stripPerkins } from './sectors';

// Núcleos (1.1, C1; Nov plan B4): every form of every Núcleo, by where it first comes. A sector's first form opens when
// its Núcleo is purged, a later one when a run there purged the layer it comes in; the deep Núcleo's, on reaching the
// layer it comes in. Its page shows its live sheet, its life layer by layer, its phases (100, 60, 25 %…) with an
// animated card per attack, how to face them and where it lives.

const t = copy.codex;
/** How deep to look for where each form first comes (three forms, a deep Núcleo every few layers). */
const FORM_LAYERS = 24;
/** How many of its layers «Dónde aparece» and the life table tell. */
const SHOWN_LAYERS = 4;

interface FirstAt {
  sector: SectorDef;
  layer: number;
  deep: boolean;
}

/** Where every Núcleo first comes: its sector and layer, and whether it is a deep one. */
export function coreFirstAt(sectors: readonly SectorDef[]): Map<string, FirstAt> {
  const out = new Map<string, FirstAt>();
  for (const s of sectors) {
    for (let layer = 1; layer <= FORM_LAYERS; layer++) {
      const id = bossIdAt(s, layer);
      if (!out.has(id)) out.set(id, { sector: s, layer, deep: !!s.deepBoss && layer % s.deepBoss.every === 0 });
    }
  }
  return out;
}

/** The layers a Núcleo comes in, sector by sector (up to FORM_LAYERS). */
function layersBySector(sectors: readonly SectorDef[], id: string): Map<SectorDef, number[]> {
  const out = new Map<SectorDef, number[]>();
  for (const s of sectors) {
    for (let layer = 1; layer <= FORM_LAYERS; layer++) if (bossIdAt(s, layer) === id) out.set(s, [...(out.get(s) ?? []), layer]);
  }
  return out;
}

function opening(at: FirstAt | undefined): { hint: string; open: CodexEntry['open']; step: CodexEntry['step'] } {
  if (!at) return { hint: t.hints.core, open: () => false, step: () => null };
  const { sector: s, layer } = at;
  if (at.deep) {
    return {
      hint: t.hints.coreDeep(layer),
      open: (p) => p.maxDepth >= layer,
      step: (p) => (p.maxDepth < layer ? { cur: p.maxDepth, max: layer, label: t.steps.layer(p.maxDepth, layer) } : null),
    };
  }
  if (layer === 1) {
    return {
      hint: t.hints.coreFirst(s.name),
      open: (p) => (p.sectors[s.id]?.bossKills ?? 0) > 0,
      // Before its first purge, how long the best run there lasted against the time its Núcleo takes to come.
      step: (p): CodexStep | null => {
        const here = p.sectors[s.id];
        if (!here || here.bossKills > 0) return null;
        const cur = Math.min(here.maxSeconds, s.layerSeconds);
        return { cur, max: s.layerSeconds, label: t.steps.best(t.clock(cur), t.clock(s.layerSeconds)) };
      },
    };
  }
  return {
    hint: t.hints.coreForm(layer, s.name),
    open: (p) => (p.sectors[s.id]?.maxBossKills ?? 0) >= layer,
    step: (p) => {
      const here = p.sectors[s.id];
      if (!here) return null;
      const cur = here.maxBossKills ?? 0;
      return cur < layer ? { cur, max: layer, label: t.steps.layer(cur, layer) } : null;
    },
  };
}

function coreEntry(b: BossDef, at: FirstAt | undefined, content: Content): CodexEntry {
  const sectors = content.sectors;
  const kinds = [...new Set(b.phases.flatMap((ph) => ph.patterns.map((x) => x.kind)))];
  const fight = kinds.flatMap((k) => t.patternTips[k] ?? []).slice(0, 3);
  const bySector = layersBySector(sectors, b.id);
  const where: WhereRow[] = [...bySector].map(([s, ls]) => ({ place: s.name, detail: t.coreLayers(ls.slice(0, 3), ls.length > 3), to: `sector-${s.id}` }));
  // Its life and touch layer by layer: in its own sector, or (a deep one) before any sector's toughness.
  const home = at && !at.deep ? at.sector : undefined;
  const homeLayers = home ? (bySector.get(home) ?? []) : at ? (bySector.get(at.sector) ?? []) : [];
  const rows = homeLayers.slice(0, SHOWN_LAYERS).map((layer) => {
    const hp = Math.round(b.hp * (1 + b.scaling.hpPerLayer * (layer - 1)) * (home?.enemyHp ?? 1));
    const damage = Math.round(b.damage * (1 + b.scaling.damagePerLayer * (layer - 1)) * (home?.coreDamage ?? 1));
    return { layer, hp: t.num(hp), hpValue: hp, damage: t.damageOf(damage) };
  });
  const family = at ? (at.deep && at.sector.deepBoss ? deepCycle(at.sector) : coreCycle(at.sector)) : [];
  const minions = [...new Set(b.phases.flatMap((ph) => ph.patterns.flatMap((x) => (x.kind === 'summon' ? [x.enemy] : []))))].filter((id) => content.enemies.some((e) => e.id === id));
  const sub = at ? (at.deep ? t.tags.deepCore : at.sector.name) : t.tags.core;
  const { hint, open, step } = opening(at);
  const radio = coreRadio(content, b.id);
  return {
    id: `core-${b.id}`,
    section: 'cores',
    slug: b.id,
    title: b.name,
    sub,
    tags: [t.tags.core, sub],
    text: coreLore(b),
    hint,
    open,
    step,
    art: { kind: 'sprite', sprite: b.sprite, ...(at ? { biome: at.sector.biome } : {}), ...(family[0] ? { portrait: family[0] } : {}) },
    ...(at ? { group: at.deep ? 'deep' : at.sector.id } : {}),
    sheet: [
      [t.stats.hp, t.num(b.hp)],
      [t.stats.touch, t.num(b.damage)],
      [t.stats.speed, t.num(b.speed)],
      [t.stats.radius, t.num(b.radius)],
      [t.stats.xp, t.num(b.xp)],
      [t.stats.phases, t.num(b.phases.length)],
    ],
    blocks: [
      { kind: 'fight', place: 'main' },
      { kind: 'where', place: 'main' },
      ...(rows.length ? [{ kind: 'layers' as const, grows: t.growsBy(b.scaling.hpPerLayer, b.scaling.damagePerLayer), rows, note: home ? t.layersNote(home.name) : t.layersNoteAny, place: 'side' as const }] : []),
      { kind: 'phases', sprite: b.sprite, phases: b.phases.map((ph) => ({ below: ph.below, interval: ph.interval, telegraph: ph.telegraph, speed: ph.speed, combo: ph.combo ?? null, attacks: ph.patterns.map((x) => patternView(x, content)) })), place: 'wide' },
      { kind: 'related', place: 'wide' },
    ],
    ...(fight.length ? { fight } : {}),
    where,
    ...(radio ? { radio: { text: stripPerkins(radio), by: 'radio' as const } } : {}),
    related: [...family.filter((x) => x !== b.id).map((x) => `core-${x}`), ...minions.map((m) => `beast-${m}`), ...(home ? [`sector-${home.id}`] : [])],
    search: kinds.map((k) => t.patterns[k]?.name ?? '').join(' '),
  };
}

export const cores: CodexSectionDef = {
  id: 'cores',
  slug: 'nucleos',
  icon: 'target',
  tone: 'var(--color-nova)',
  build: ({ content }) => {
    const firstAt = coreFirstAt(content.sectors);
    return (content.bosses ?? []).map((b) => coreEntry(b, firstAt.get(b.id), content));
  },
  filters: (entries, { content }) => [
    { id: 'all', label: t.chips.all },
    ...content.sectors.filter((s) => entries.some((e) => e.group === s.id)).map((s) => ({ id: s.id, label: s.name })),
    ...(entries.some((e) => e.group === 'deep') ? [{ id: 'deep', label: t.chips.deep }] : []),
  ],
};
