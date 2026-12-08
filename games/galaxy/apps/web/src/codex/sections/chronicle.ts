import { copy } from '../../copy/es';
import { CHAPTERS } from '../chapters';
import type { CodexEntry, CodexSectionDef } from '../model';
import { CHRONICLE } from '../texts';

// Crónica (1.1, C1): the Archivo's records, opened by the account level (docs/LORE.md v1), and the seasons' chapters
// (chapters.ts). Each one reads as a page under its braille transcription; its sheet says where it sits in the Archivo.

const t = copy.codex;

/** «En el Archivo»: where the record sits, what opened it and how it was kept. */
export function archiveBlock(kind: 'record' | 'fragment', i: number, n: number, hint: string): CodexEntry['blocks'][number] {
  return {
    kind: 'kv',
    title: t.blocks.archive,
    icon: 'book',
    place: 'side',
    rows: [
      [kind === 'record' ? t.archive.record : t.archive.fragment, t.position(i, n)],
      [t.archive.opened, hint.replace(/^Se (abre|descifra) /, '')],
      [t.archive.transcription, t.archive.inBraille],
    ],
  };
}

export const chronicle: CodexSectionDef = {
  id: 'chronicle',
  slug: 'cronica',
  icon: 'book',
  tone: 'var(--color-terminal)',
  build: () => {
    const out: CodexEntry[] = CHRONICLE.map(([title, text, level], i) => ({
      id: `chronicle-${i}`,
      section: 'chronicle',
      slug: `registro-${i + 1}`,
      title,
      sub: t.tags.record(i + 1),
      tags: [t.tags.record(i + 1)],
      text,
      hint: t.hints.level(level),
      open: (p) => p.level >= level,
      step: (p) => (p.level < level ? { cur: p.level, max: level, label: t.steps.level(p.level, level) } : null),
      art: { kind: 'braille', glyph: title, tone: 'terminal', seed: i + 1 },
      group: 'history',
      blocks: [{ kind: 'reading', sign: t.signs.archive, place: 'main' }, { kind: 'next', place: 'main' }, archiveBlock('record', i + 1, CHRONICLE.length, t.hints.level(level))],
    }));
    for (const [k, c] of CHAPTERS.entries()) {
      out.push({
        id: c.id,
        section: 'chronicle',
        slug: c.slug,
        title: c.title,
        sub: t.tags.season(c.number),
        tags: [t.tags.season(c.number), t.tags.chapter],
        text: c.text,
        hint: c.hint,
        open: c.open,
        art: { kind: 'braille', glyph: c.title, tone: 'ice', seed: 70 + c.number, biome: c.biome },
        group: 'season',
        season: c.season,
        blocks: [{ kind: 'reading', sign: t.signs.archive, place: 'main' }, archiveBlock('record', CHRONICLE.length + k + 1, CHRONICLE.length + CHAPTERS.length, c.hint), { kind: 'related', place: 'side' }],
        ...(c.radio ? { radio: { text: c.radio, by: 'station' as const } } : {}),
        ...(c.related ? { related: c.related } : {}),
      });
    }
    return out;
  },
  filters: () => [
    { id: 'all', label: t.chips.allChronicle },
    { id: 'history', label: t.chips.history },
    { id: 'season', label: t.chips.seasons },
  ],
};
