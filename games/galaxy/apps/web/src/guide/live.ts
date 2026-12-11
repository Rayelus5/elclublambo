import type { BannerView, BoostsView, DailyView, GuideFacts, GuideSectorCondition, ProbeCard, SectorCard } from '@galaxy/shared';
import type { BiomeId, Content, SectorDef } from '@galaxy/sim';
import { copy, fmt } from '../copy/es';

// What the Guide reads live (beta 1.2, G1; DESIGN_SYSTEM §8 octovicies): the facts the server builds from the live
// configuration (GET /guide), the published content (GET /content), the hangar's sectors (names, Núcleos, what the
// account opened), the Escáner's banners and the player's own keys and level. Every number the Guide shows comes
// from here, through the helpers below, so a value retuned from the admin panel changes the Guide with it.

/** A sector as the Guide tells it: the content's, its pay and its condition from the live config, and the account's. */
export interface GuideSector {
  def: SectorDef;
  pay: number;
  condition: GuideSectorCondition | null;
  /** Opened by this account (unknown until the hangar answers). */
  unlocked: boolean | null;
  boss: { id: string; name: string; sprite: string };
  tone: string;
}

export interface GuideLive {
  facts: GuideFacts;
  content: Content;
  /** The sectors a player can meet now, in order (a season sector only while it is live). */
  sectors: GuideSector[];
  /** The Escáner's banners for this account (null until they arrive). */
  banners: BannerView[] | null;
  /** The season's anomaly changing every run now (null: none; undefined: not known yet). */
  anomaly: { id: string; name: string; description: string } | null | undefined;
  /** The account's level (null when unknown). */
  level: number | null;
  /** What the account holds now, by resource (null until it arrives). */
  wallet: Record<string, number> | null;
  /** Today's play for the day's yield (null until the hangar answers). */
  daily: DailyView | null;
  /** The account's probes as the hangar tells them (G2: which are its own; null until it answers). */
  probes: ProbeCard[] | null;
  /** The multipliers on now (G2; null until they arrive). */
  boosts: BoostsView['boosts'] | null;
}

/** The tone each biome is drawn in. */
export const BIOME_TONES: Record<BiomeId, string> = { nebula: '#ff6b7a', ice: '#6fb7ff', reef: '#3fe0d0', forge: '#ff9a3c', rift: '#e05cff' };

/** The sectors as the Guide tells them, from the content, the facts and (when it arrived) the hangar. */
export function guideSectors(content: Content, facts: GuideFacts, cards?: readonly SectorCard[]): GuideSector[] {
  return content.sectors.flatMap((def) => {
    const f = facts.sectors.find((s) => s.id === def.id);
    if (f && !f.live) return [];
    const boss = content.bosses.find((b) => b.id === def.boss);
    const card = cards?.find((c) => c.id === def.id);
    return [
      {
        def,
        pay: f?.pay ?? 1,
        condition: f?.condition ?? null,
        unlocked: card ? card.unlocked : null,
        boss: { id: def.boss, name: boss?.name ?? def.boss, sprite: boss?.sprite ?? def.boss },
        tone: BIOME_TONES[def.biome] ?? '#6fb7ff',
      },
    ];
  });
}

/** What opens a sector, in words (the hangar's own phrasing). */
export function unlockText(s: GuideSector, all: readonly GuideSector[]): string {
  const c = s.condition;
  const u = copy.hangar.sectorUnlock;
  if (!c) return s.def.season ? copy.guide.seasonOpen : copy.guide.openFromStart;
  if (c.sector === null) return copy.guide.seasonGate(u.runs(c.value));
  const from = all.find((o) => o.def.id === c.sector);
  const name = from?.def.name ?? c.sector;
  return u[c.stat](c.value, from?.boss.name ?? name, name);
}

// ---------------------------------------------------------------- numbers as the Guide says them

const NB = ' ';
const round = (v: number, d = 2) => Math.round(v * 10 ** d) / 10 ** d;

/** A share as a percentage: 0.5 → «50 %». */
export const pct = (k: number) => `${fmt(round(k * 100, 1))}${NB}%`;
/** A multiplier: 1.5 → «×1,5». */
export const times = (k: number) => `×${fmt(round(k))}`;
/** Seconds: «8 s». */
export const secs = (s: number) => `${fmt(round(s, 1))}${NB}s`;
/** Minutes: «5 min». */
export const mins = (m: number) => `${fmt(round(m, 1))}${NB}min`;
/** Hours: «8 h». */
export const hrs = (h: number) => `${fmt(round(h, 1))}${NB}h`;
/** A plain number. */
export const num = (n: number) => fmt(round(n));

/** The depth multiplier at a layer (runs.depth: the table, then + step a layer). */
export function depthAt(facts: GuideFacts, layer: number): number {
  const { table, step } = facts.runs.depth;
  if (layer <= table.length) return table[Math.max(0, layer - 1)]!;
  return table.at(-1)! + (layer - table.length) * step;
}

/** What the enemies' coins keep at minute `m` of a run (content.lootDecay). */
export function coinKeep(content: Content, m: number): number {
  let k = 1;
  for (const s of content.lootDecay.coins) if (m >= s.minute) k = s.keep;
  return k;
}

/** The extra life the enemies get from an account level (content.accountScaling, the fauna's weight). */
export function levelHp(content: Content, level: number): number {
  const a = content.accountScaling;
  return Math.min(a.hpMax, a.hpPerLevel * Math.max(0, level - a.from)) * a.fauna;
}

/** The most extra life the account level gives, and the level that reaches it. */
export function levelHpTop(content: Content, maxLevel: number): { extra: number; level: number } {
  const a = content.accountScaling;
  const extra = levelHp(content, maxLevel);
  if (a.hpPerLevel <= 0) return { extra, level: maxLevel };
  const at = Math.min(maxLevel, a.from + Math.ceil(a.hpMax / a.hpPerLevel - 1e-9));
  return { extra, level: at };
}

/** The fauna's life growth over a run with the truce (sim director.truceGrowth, by the minute only). */
export function truceLife(scaling: SectorDef['scaling'], m: number): number {
  const grow = (x: number) => 1 + scaling.hpPerMinute * x;
  if (scaling.hpHoldUntil <= scaling.hpHoldFrom || m < scaling.hpHoldFrom) return grow(m);
  let held = grow(scaling.hpHoldFrom);
  if (scaling.hpHoldMax > 0 && held > scaling.hpHoldMax) held = scaling.hpHoldMax;
  if (m < scaling.hpHoldUntil) return held;
  return held * 2 ** ((m - scaling.hpHoldUntil) / scaling.hpDoubleEvery);
}

/** The legendary chance of the n-th pull since the last one (the standard Escáner's rising luck). */
export function pityChance(facts: GuideFacts, n: number): number {
  const p = facts.scanner.pity;
  if (n >= p.hard) return 1;
  return Math.min(1, p.base + Math.max(0, n - p.softStart + 1) * p.softStep);
}

/** The run's layer length, as minutes, over the sectors (one value when they all agree). */
export function layerMinutes(sectors: readonly GuideSector[]): string {
  const all = [...new Set(sectors.map((s) => s.def.layerSeconds / 60))].sort((a, b) => a - b);
  if (all.length <= 1) return mins(all[0] ?? 0);
  return copy.guide.range(num(all[0]!), mins(all.at(-1)!));
}
