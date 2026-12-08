import type { CodexProgress } from '@galaxy/shared';
import type { CodexEntry } from './model';

// The Códice's search (1.1, C1): only over what you have deciphered, so it never gives away a name, a number or a story
// you have not opened. It matches every word typed (accents and case aside) against the title, the line under it, the
// story and the words its section adds (attacks, family).

/** A text without accents nor case, to compare. */
export const fold = (s: string) =>
  s
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase();

/** The open entries that match every word of `query`, those matching in the title first. */
export function searchCodex(entries: readonly CodexEntry[], progress: CodexProgress, query: string): CodexEntry[] {
  const words = fold(query).split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const hits: { e: CodexEntry; score: number }[] = [];
  for (const e of entries) {
    if (!e.open(progress)) continue;
    const title = fold(e.title);
    const body = fold(`${e.title} ${e.sub} ${e.tags.join(' ')} ${e.text} ${e.search ?? ''}`);
    if (!words.every((w) => body.includes(w))) continue;
    hits.push({ e, score: words.filter((w) => title.includes(w)).length });
  }
  return hits.sort((a, b) => b.score - a.score).map((h) => h.e);
}
