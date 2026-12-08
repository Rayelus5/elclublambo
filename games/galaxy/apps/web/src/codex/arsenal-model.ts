import type { CodexStep, SheetRow } from './model';

// The Arsenal's and the Sondas' blocks (1.1, C2; DESIGN_SYSTEM §8 septvicies): what a weapon, a passive or a probe page
// shows besides its sheet, already formatted from the live content (and, for a probe, from the hangar). They join the
// Códice's blocks (model.ts `CodexBlock`) and are drawn by ui/blocks-arsenal.tsx.

/** What an Arsenal record is: its filter chip, its tag and the tone of its glow. */
export type ArsenalKind = 'weapon' | 'evolution' | 'variant' | 'passive';

/** A weapon, a passive or an element in a recipe or a list: its icon, its name, a short line and the record it leads to. */
export interface ArsenalTile {
  /** The record it opens (`weapon-pulse`, `passive-capacitor`); none for an element. */
  to?: string;
  /** Its 12×12 icon (a sprite id); none for an element, which shows its glyph. */
  icon?: string;
  /** An element (a relic of it, in a recipe). */
  element?: string;
  name: string;
  /** Under the name: its level, «Cualquier nivel», «Evolución». */
  note: string;
  /** A longer line (its description), in the lists. */
  text?: string;
  kind?: ArsenalKind;
}

/** A starting weapon's variant, with the probe level that opens it and whether the account's probe reached it. */
export interface VariantTile extends ArsenalTile {
  /** Its weapon id (its painted scene, hangar/weapons). */
  weapon: string;
  at: number;
  /** null: the hangar did not say (no probe, or not loaded). */
  open: boolean | null;
}

/** A weapon's level table: one column per number its kind reads, one row per level; `up` marks what changed. */
export interface LevelsTable {
  /** The first column's title (the level; none when the rows say base and evolution). */
  head: string;
  cols: string[];
  rows: { label: string; cells: { v: string; up: boolean }[] }[];
  note?: string;
}

export type ArsenalBlock =
  | { kind: 'levels'; table: LevelsTable }
  /** A passive's total at each level. */
  | { kind: 'steps'; steps: string[] }
  /** Base + what it needs = evolution (a weapon's own, where an evolution comes from, what a passive evolves). */
  | { kind: 'recipe'; title: string; recipes: { base: ArsenalTile; need: ArsenalTile; result: ArsenalTile }[] }
  /** A base weapon's level 4 and 8 variants. */
  | { kind: 'variants'; tiles: VariantTile[] }
  /** «Cómo usarla»: the record's own tips (`fight`), under its own title. */
  | { kind: 'use' }
  /** A probe's quirk with its live numbers. */
  | { kind: 'quirk'; name: string; text: string; nums: SheetRow[] }
  /** A probe's starting weapon and its variants. */
  | { kind: 'kit'; weapon: ArsenalTile; variants: VariantTile[] }
  /** A probe's skins: its base drawing and the catalog's (`owned` null: the hangar did not say). */
  | { kind: 'skins'; probe: string; base: string; owned: string[] | null }
  /** How a probe is earned: done, its condition and how far the account is (`done` null: unknown). */
  | { kind: 'how'; done: boolean | null; text: string; level?: string; step?: CodexStep | null };
