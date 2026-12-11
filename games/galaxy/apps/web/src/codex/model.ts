import type { CatalogView, CodexProgress, Finish, ProbeCard, SectorCard, Tier } from '@galaxy/shared';
import type { BiomeId, Content } from '@galaxy/sim';
import type { IconName } from '../ui/Icon';
import type { ArsenalBlock, ArsenalKind } from './arsenal-model';

// The Códice as a wiki (1.1, C1; GDD §15; DESIGN_SYSTEM §8 septvicies): every record is a `CodexEntry` built by a pure
// function of its section (sections/*.ts) from the live content (the numbers) and the approved texts (texts.ts, LORE).
// The shell (CodexScreen and ui/*) only reads entries: a new section (C2 Arsenal and Sondas, C3 Galaxias y reliquias
// and Sucesos) is a builder registered in sections/index.ts, and a new kind of block a view registered in ui/blocks.tsx.

/** Every section the Códice will have, in its order. C1 builds five; the rest come in C2 and C3. */
export const CODEX_SECTION_IDS = ['chronicle', 'sectors', 'cores', 'bestiary', 'arsenal', 'probes', 'galaxies', 'events', 'fragments'] as const;
export type CodexSectionId = (typeof CODEX_SECTION_IDS)[number];

/** What the live game adds to the content: the sectors as the hangar tells them (their pay and what opens them). */
export interface CodexLive {
  sectors?: readonly SectorCard[];
  /** The hangar's probes (C2): which ones the account has, how far it is towards the rest, their levels and skins. */
  probes?: readonly ProbeCard[];
  /** The Catálogo's album (1.1, C3): the phenomena and finishes the account has found open their Galaxias records. */
  catalog?: CatalogView;
}

/** What a builder reads. */
export interface CodexCtx {
  content: Content;
  live: CodexLive;
}

/** A step towards opening a locked entry: how far the account is (cur of max) and how to say it. */
export interface CodexStep {
  cur: number;
  max: number;
  label: string;
}

/**
 * How an entry is drawn on its card and its page. A locked one shows the same shape as a silhouette (sprites) or dim
 * cells (braille), never its colours nor its numbers.
 */
export type CodexArt =
  | { kind: 'sprite'; sprite: string; biome?: BiomeId; portrait?: string }
  | { kind: 'sector'; biome: BiomeId; sprite: string }
  | { kind: 'braille'; glyph: string; tone: 'terminal' | 'nova' | 'ice'; seed: number; noise?: boolean; biome?: BiomeId }
  /** An Arsenal record (C2): its icon on the cards; a weapon's page plays its painted scene (hangar/weapons) when it has one. */
  | { kind: 'weapon'; sprite: string; tone: ArsenalKind; weapon?: string; biome?: BiomeId }
  /** A probe (C2): its drawing on the cards; its page turns it through its eight headings. */
  | { kind: 'probe'; sprite: string; biome?: BiomeId }
  /** Galaxias y reliquias (1.1, C3): real cards of fixed sample seeds drawn by the engine (a set fans two or three). */
  | { kind: 'galaxy'; seeds: readonly string[]; finish?: Finish; biome?: undefined }
  /** Sucesos (1.1, C3): a small scene painted in code (ui/scenes.ts), with a sprite of the game as its actor. */
  | { kind: 'scene'; scene: string; actor?: string; biome?: BiomeId };

/** A row of the technical sheet: its label and its value, already formatted from the live content. */
export type SheetRow = readonly [label: string, value: string];

/** A row of «Dónde aparece» or «Qué hay»: a place, what happens there, and the entry it leads to. */
export interface WhereRow {
  place: string;
  detail: string;
  to?: string;
  /**
   * Records named in the row: each name shows only once its record is open (or when it is `known`, already public
   * elsewhere, like a sector's first Núcleo in the lobby); the rest are counted as undeciphered. Replaces `detail`.
   */
  names?: readonly { id: string; name: string; known?: boolean }[];
}

/** One attack (a Núcleo's pattern or a creature's behaviour) with its live numbers. */
export interface AttackView {
  kind: string;
  name: string;
  explain: string;
  nums: SheetRow[];
  /** The raw numbers the animated diagram plays with. */
  raw: Record<string, unknown>;
}

export interface PhaseView {
  below: number;
  interval: number;
  telegraph: number;
  speed: number;
  /** Lote 1.1: every `every` attacks it chains the next one `gap` seconds later; null when it does not. */
  combo: { every: number; gap: number } | null;
  attacks: AttackView[];
}

/** Where a block goes on the entry page: the main column, the side column (with the sheet), or the full width. */
export type BlockPlace = 'main' | 'side' | 'wide';

/** The blocks an entry page shows by kind (each kind has its view in ui/blocks.tsx). */
export type CodexBlock = { place: BlockPlace } & (
  | { kind: 'phases'; sprite: string; phases: PhaseView[] }
  | { kind: 'behavior'; sprite: string; attack: AttackView }
  | { kind: 'layers'; grows: string; rows: { layer: number; hp: string; hpValue: number; damage: string }[]; note: string }
  | { kind: 'kv'; title: string; icon: IconName; lead?: string; rows: SheetRow[] }
  | { kind: 'list'; title: string; icon: IconName; rows: WhereRow[] }
  | { kind: 'elites'; rows: SheetRow[] }
  | { kind: 'reading'; sign: string }
  | { kind: 'next' }
  /** The record's own «Cómo combatirlo», «Dónde aparece» and «Relacionado», placed where its section wants them. */
  | { kind: 'fight' }
  | { kind: 'where' }
  | { kind: 'related' }
  /** The Arsenal's and the Sondas' (C2): levels, recipes, variants, quirk, skins… (arsenal-model.ts). */
  | ArsenalBlock
  // Galaxias y reliquias and Sucesos (1.1, C3; their views in ui/blocks-galaxias.tsx).
  /** A value per rarity as bars in each rarity's colour (the one of the page marked). */
  | { kind: 'tiers'; title: string; icon: IconName; rows: TierRow[]; note: string }
  /** What a loot event gives, layer by layer. */
  | { kind: 'loot'; rows: { layer: number; items: { res: 'coins' | 'dust' | 'components' | 'signal'; n: number }[] }[]; note: string }
  /** The other records of its kind as tiles. */
  | { kind: 'siblings'; title: string; ids: string[] }
  /** The record's tips under «Cómo se usa» (a relic's power, not a foe). */
  | { kind: 'howto' }
);

/** A row of a `tiers` block. */
export interface TierRow {
  tier: Tier;
  label: string;
  value: string;
  /** Its bar, 0 to 1. */
  k: number;
  here?: boolean;
}

export interface CodexEntry {
  /** Stable id (the seen marks and the old Códice keep it): `core-hive`, `beast-mite`, `chronicle-0`… */
  id: string;
  section: CodexSectionId;
  /** Its address under the section: /codice/nucleos/<slug>. */
  slug: string;
  title: string;
  /** The line under the title on its card (its sector, its family, its record number). */
  sub: string;
  /** The small labels over the title on its page (the first is its kind). */
  tags: string[];
  /** The story. */
  text: string;
  /** How it opens, said while it is locked. */
  hint: string;
  open: (p: CodexProgress) => boolean;
  /** How far the account is towards opening it (none: nothing to measure yet). */
  step?: (p: CodexProgress) => CodexStep | null;
  art: CodexArt;
  /** Its filter chip in the section (a sector, a family, history or season). */
  group?: string;
  /** More filter chips it answers to besides its group (C2: a weapon's element). */
  chips?: string[];
  sheet?: SheetRow[];
  blocks: CodexBlock[];
  /** «Cómo combatirlo» (or how to use it), from its real behaviour. */
  fight?: string[];
  where?: WhereRow[];
  /** PERKINS's line about it, and where he said it. */
  radio?: { text: string; by: 'radio' | 'station' };
  related?: string[];
  /** Words the search also finds it by (its attacks, its family). */
  search?: string;
  /** A season's chapter: which season it tells. */
  season?: string;
}

/** A filter chip of a section: its id (`group`) and its name. */
export interface CodexFilter {
  id: string;
  label: string;
  /** It starts a second row of chips (C2: the elements after the kinds). */
  split?: boolean;
  /** An element whose glyph goes before its name (C2). */
  el?: string;
}

/** Whether a record shows under a filter chip: «all», its group or one of its other chips. */
export const inFilter = (e: CodexEntry, id: string) => id === 'all' || e.group === id || !!e.chips?.includes(id);

/** A section of the Códice: its address, its look and the builder of its entries. */
export interface CodexSectionDef {
  id: CodexSectionId;
  /** Its address: /codice/<slug>. */
  slug: string;
  icon: IconName;
  /** Its tone, a colour token of DESIGN_SYSTEM §2.1. */
  tone: string;
  build: (ctx: CodexCtx) => CodexEntry[];
  /** The live data its records open with (C2: the Sondas, the hangar's probes): what opened is noted once it arrived. */
  live?: keyof CodexLive;
  /** Its filter chips (the first is «all»), from its own entries. */
  filters?: (entries: readonly CodexEntry[], ctx: CodexCtx) => CodexFilter[];
}
