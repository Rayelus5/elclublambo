import { type Content, DEFAULT_CONTENT } from '@galaxy/sim';
import type { CodexEntry, CodexLive } from './model';
import { CODEX_SECTIONS } from './sections';

// The Códice's entries (GDD §15; M7b-2; 1.1 C1): every section's builder over the live content, in the sections' order.
// The ids are permanent (the seen marks and the old Códice's links keep them).

export type { CodexEntry } from './model';

/** Every entry, built from the content (sectors, Cores and fauna), the live game and the approved texts. */
export function codexEntries(content: Content = DEFAULT_CONTENT, live: CodexLive = {}): CodexEntry[] {
  return CODEX_SECTIONS.flatMap((s) => s.build({ content, live }));
}
