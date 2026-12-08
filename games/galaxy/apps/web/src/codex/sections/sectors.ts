import type { SectorCard } from '@galaxy/shared';
import type { Content, SectorDef } from '@galaxy/sim';
import { copy } from '../../copy/es';
import type { CodexEntry, CodexSectionDef, SheetRow, WhereRow } from '../model';
import { sectorLore, sectorRadio } from '../texts';

// Sectores (1.1, C1): where the probes go. A sector opens by playing a run in it. Its sheet is the live content's
// (layer length, the fauna's and the Núcleos' toughness, the beacon) plus what the hangar says it pays; «Qué hay» lists
// its Núcleos, its deep Núcleo, its fauna and what opens it, each leading to its own record.

const t = copy.codex;

/** A sector's Núcleo forms in turn, and its deep Núcleo's (Nov plan B4). */
export function coreCycle(s: SectorDef): string[] {
  return s.bossCycle?.length ? s.bossCycle : [s.boss];
}
export function deepCycle(s: SectorDef): string[] {
  if (!s.deepBoss) return [];
  return s.deepBoss.cycle?.length ? s.deepBoss.cycle : [s.deepBoss.boss];
}
/** The species a sector spawns (and its waves), in order of appearance. */
export function sectorFauna(s: SectorDef): string[] {
  return [...new Set([...[...(s.spawns ?? [])].sort((a, b) => a.from - b.from).map((x) => x.enemy), ...(s.waves ?? []).map((w) => w.enemy)])];
}

/** What opens a sector, as the hangar says it (its condition's Núcleo named from the sector the condition is about). */
function opensBy(s: SectorDef, card: SectorCard | undefined, content: Content): string | null {
  if (s.season) return t.seasonOnly;
  if (!card) return null;
  const c = card.condition;
  if (!c) return t.openFromStart;
  if (c.sector === null) return copy.hangar.sectorUnlock.runs(c.value);
  const from = content.sectors.find((x) => x.id === c.sector);
  const boss = content.bosses.find((b) => b.id === from?.boss)?.name ?? '';
  return copy.hangar.sectorUnlock[c.stat](c.value, boss, from?.name ?? c.sector);
}

export const sectors: CodexSectionDef = {
  id: 'sectors',
  slug: 'sectores',
  icon: 'compass',
  tone: 'var(--color-tier-rare)',
  build: ({ content, live }) =>
    content.sectors.map((s): CodexEntry => {
      const card = live.sectors?.find((c) => c.id === s.id);
      const bossName = (id: string) => content.bosses.find((b) => b.id === id)?.name ?? id;
      const cycle = coreCycle(s);
      const deep = deepCycle(s);
      const fauna = sectorFauna(s).filter((id) => content.enemies.some((e) => e.id === id));
      const sheet: SheetRow[] = [
        [t.stats.layer, t.layerEvery(s.layerSeconds / 60)],
        [t.stats.enemyHp, t.mult(s.enemyHp)],
        [t.stats.enemyDamage, t.mult(s.enemyDamage)],
        [t.stats.coreDamage, t.mult(s.coreDamage)],
        ...(card ? ([[t.stats.pay, t.mult(card.pay)]] as SheetRow[]) : []),
        [t.stats.beacon, t.beaconIn(s.beacon.seconds)],
      ];
      const opens = opensBy(s, card, content);
      const contents: WhereRow[] = [
        { place: t.contentsCores, detail: '', names: cycle.map((id) => ({ id: `core-${id}`, name: bossName(id), known: id === s.boss })), to: `core-${cycle[0]}` },
        ...(s.deepBoss && deep.length ? [{ place: t.deepEvery(s.deepBoss.every), detail: '', names: deep.map((id) => ({ id: `core-${id}`, name: bossName(id) })), to: `core-${deep[0]}` }] : []),
        { place: t.contentsFauna, detail: t.species(fauna.length), ...(fauna[0] ? { to: `beast-${fauna[0]}` } : {}) },
        ...(opens ? [{ place: t.howOpens, detail: opens }] : []),
      ];
      const radio = sectorRadio(content, s.id);
      return {
        id: `sector-${s.id}`,
        section: 'sectors',
        slug: s.id,
        title: s.name,
        sub: s.season ? t.tags.seasonSector : t.tags.sector,
        tags: [s.season ? t.tags.seasonSector : t.tags.sector],
        text: sectorLore(s),
        hint: t.hints.sector(s.name),
        open: (p) => !!p.sectors[s.id],
        art: { kind: 'sector', biome: s.biome, sprite: content.bosses.find((b) => b.id === s.boss)?.sprite ?? s.boss },
        group: s.season ? 'season' : 'main',
        sheet,
        blocks: [
          { kind: 'list', title: t.blocks.contents, icon: 'compass', rows: contents, place: 'main' },
          { kind: 'related', place: 'main' },
        ],
        ...(radio ? { radio: { text: stripPerkins(radio), by: 'radio' as const } } : {}),
        related: [...cycle.map((b) => `core-${b}`), ...fauna.slice(0, 3).map((e) => `beast-${e}`)],
        search: s.description,
      };
    }),
  filters: () => [
    { id: 'all', label: t.chips.all },
    { id: 'main', label: t.chips.main },
    { id: 'season', label: t.chips.season },
  ],
};

/** PERKINS's radio lines start with his name («PERKINS: …»): the quote shows him apart. */
export function stripPerkins(line: string): string {
  return line.replace(/^PERKINS:\s*/, '');
}
