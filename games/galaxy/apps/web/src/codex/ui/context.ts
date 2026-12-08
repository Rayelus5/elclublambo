import type { CodexProgress } from '@galaxy/shared';
import { createContext, useContext } from 'react';
import type { CodexCtx, CodexEntry, CodexSectionDef } from '../model';
import type { SeenMarks } from '../seen';

// What every view of the Códice reads (1.1, C1): the built records, the account's progress and the «Nuevo» marks. The
// shell builds it once per content and progress; the views never build records themselves.

export interface SectionView {
  def: CodexSectionDef;
  name: string;
  blurb: string;
  entries: CodexEntry[];
  open: number;
  fresh: number;
}

export interface CodexData {
  ctx: CodexCtx;
  progress: CodexProgress;
  entries: CodexEntry[];
  byId: Map<string, CodexEntry>;
  sections: SectionView[];
  isOpen: (e: CodexEntry) => boolean;
  marks: SeenMarks | null;
  /** The cards' art scale (2 below 1600 px, 3 from it). */
  scale: number;
}

export const CodexContext = createContext<CodexData | null>(null);

/** The Códice's data (inside CodexScreen only). */
export function useCodex(): CodexData {
  const d = useContext(CodexContext);
  if (!d) throw new Error('useCodex outside the Códice');
  return d;
}

/** A record's section. */
export const sectionOf = (d: CodexData, e: CodexEntry) => d.sections.find((s) => s.def.id === e.section)!;
/** A record's address. */
export const hrefOf = (d: CodexData, e: CodexEntry) => `/codice/${sectionOf(d, e).def.slug}/${e.slug}`;
