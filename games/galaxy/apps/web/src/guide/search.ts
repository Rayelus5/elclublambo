import { CHAPTERS, hookOf, titleOf } from './chapters';
import type { ChapterBody, ChapterDef, ChapterId } from './model';
import { plainText } from './text';

// The Guide's search (beta 1.2, G1): over the chapters that open, their hooks, essentials, section titles and lines,
// with the live values already in them. Accents and case do not matter, and a long word loses its last letter so
// «extraer» also finds «extraes». A hit on a section opens the chapter at it.

export interface GuideHit {
  chapter: ChapterDef;
  line: string;
  section?: string;
}

/** A string folded for matching, one character for each of the original's (so positions line up). */
export function fold(s: string): string {
  return [...s].map((ch) => ch.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()[0] ?? ch).join('');
}

/** The search's stem of a query. */
export function stem(q: string): string {
  const f = fold(q.trim());
  return f.length >= 6 ? f.slice(0, -1) : f;
}

/** Hits for `q` (at most three per chapter), in chapter order. */
export function searchGuide(q: string, built: ReadonlyMap<ChapterId, ChapterBody>): GuideHit[] {
  const key = stem(q);
  if (!key) return [];
  const hits: GuideHit[] = [];
  for (const chapter of CHAPTERS) {
    const body = built.get(chapter.id);
    if (!body) continue;
    const lines: { line: string; section?: string }[] = [
      { line: hookOf(chapter.id) },
      ...body.essentials.map((e) => ({ line: plainText(e) })),
      ...body.sections.flatMap((s) => [s.title, ...s.find].map((l) => ({ line: plainText(l), section: s.slug }))),
    ];
    const seen = new Set<string>();
    const found = lines.filter((l) => {
      if (!l.line || seen.has(l.line) || !fold(l.line).includes(key)) return false;
      seen.add(l.line);
      return true;
    });
    if (!found.length && fold(titleOf(chapter.id)).includes(key)) found.push({ line: hookOf(chapter.id) });
    for (const f of found.slice(0, 3)) hits.push({ chapter, ...f });
  }
  return hits;
}

/** The line split around the match of `q` (the match runs on to the end of its word). */
export function markMatch(line: string, q: string): [string, string, string] {
  const key = stem(q);
  const i = key ? fold(line).indexOf(key) : -1;
  if (i < 0) return [line, '', ''];
  let j = i + key.length;
  while (j < line.length && /\p{L}/u.test(line[j]!)) j++;
  return [line.slice(0, i), line.slice(i, j), line.slice(j)];
}
