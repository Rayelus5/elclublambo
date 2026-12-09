import type { ReactNode } from 'react';
import type { IconName } from '../ui/Icon';
import type { GuideLive } from './live';

// The Guide's shape (beta 1.2, G1; DESIGN_SYSTEM §8 octovicies). A chapter is an entry of the registry (chapters.ts);
// one with a `build` is ready and opens, one without shows as «Pronto». A built chapter is its hero's line, its three
// essentials, its sections (each one deep-linkable as /guia/<capítulo>/<sección> and read by the search), PERKINS's
// tip and its links to the Códice. G2 only adds builders.

export type ChapterId = 'start' | 'run' | 'upgrades' | 'layers' | 'sectors' | 'loot' | 'scanner' | 'relics' | 'station' | 'probes' | 'group' | 'season' | 'social' | 'account';

/** Where a section sits: full width before or after the columns, the main column, or the side (before or after the tip). */
export type SectionPlace = 'top' | 'main' | 'side' | 'aside' | 'bottom';

export interface GuideSection {
  slug: string;
  title: string;
  icon: IconName;
  /** New in the game's current version («Novedad 1.2»). */
  isNew?: boolean;
  place: SectionPlace;
  /** The lines the search reads (rich text, live values already in). */
  find: readonly string[];
  render: () => ReactNode;
}

export interface CodexLink {
  name: string;
  where: string;
  to: string;
}

export interface ChapterBody {
  /** The hero's line. */
  lead: string;
  hero: 'loot' | 'sectors' | 'generic';
  /** The section the hero's «Ver la novedad» jumps to. */
  cta?: string;
  /** Three lines; a leading «!» marks one new in this version. */
  essentials: readonly string[];
  sections: GuideSection[];
  tip: string;
  codex: CodexLink[];
}

export interface ChapterDef {
  id: ChapterId;
  /** Its address: /guia/<slug>. */
  slug: string;
  tone: string;
  icon: IconName;
  /** The version it got news in («1.2»): its card and its rail row say so. */
  since?: string;
  /** Absent: not written yet, shown as «Pronto». */
  build?: (live: GuideLive) => ChapterBody;
}
