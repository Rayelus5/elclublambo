import type { ReactNode } from 'react';
import type { IconName } from '../ui/Icon';
import type { GuideLive } from './live';

// The Guide's shape (beta 1.2, G1–G2; Guía limpia, G1; DESIGN_SYSTEM §8 octovicies). A chapter is an entry of the
// registry (chapters.ts) with its builder. A built chapter is its hero's line, its three essentials, its sections (one
// or two open, the rest folded under «Detalles»; each one deep-linkable as /guia/<capítulo>/<sección>, which opens it,
// and read by the search), PERKINS's tip and its links to the Códice.

export type ChapterId = 'start' | 'run' | 'upgrades' | 'layers' | 'sectors' | 'loot' | 'scanner' | 'relics' | 'station' | 'probes' | 'group' | 'season' | 'social' | 'account';

/**
 * How a section shows: open in the reading column, open beside it (an example, a checklist; in the column when there is
 * no room), or folded under «Detalles» until the player (or its address) opens it.
 */
export type SectionShow = 'open' | 'side' | 'fold';

export interface GuideSection {
  /** Its address, for good: links from the rest of the game point at it. */
  slug: string;
  /** Old addresses of a section that took in another one: they open this one. */
  aliases?: readonly string[];
  title: string;
  icon: IconName;
  show: SectionShow;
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
  /** Three short lines (the tests hold it to three). */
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
  build: (live: GuideLive) => ChapterBody;
}
