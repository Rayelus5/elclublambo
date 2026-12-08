import { copy } from '../../copy/es';
import type { CodexSectionDef } from '../model';
import { FRAGMENTS } from '../texts';
import { archiveBlock } from './chronicle';

// Fragmentos (1.1, C1): transmissions nobody should have sent, deciphered as the account purges Cores (docs/LORE.md v1).
// Their braille comes with the Estática's noise.

const t = copy.codex;

export const fragments: CodexSectionDef = {
  id: 'fragments',
  slug: 'fragmentos',
  icon: 'info',
  tone: 'var(--color-tier-mythic)',
  build: () =>
    FRAGMENTS.map(([text, kills], i) => ({
      id: `fragment-${i}`,
      section: 'fragments',
      slug: `fragmento-${i + 1}`,
      title: `Fragmento de transmisión ${i + 1}`,
      sub: t.tags.fragment,
      tags: [t.tags.fragment],
      text,
      hint: t.hints.fragment(kills),
      open: (p) => p.bossKills >= kills,
      step: (p) => (p.bossKills < kills ? { cur: p.bossKills, max: kills, label: t.steps.cores(p.bossKills, kills) } : null),
      art: { kind: 'braille', glyph: `F${i + 1}`, tone: 'nova', seed: 900 + i * 17, noise: true },
      blocks: [{ kind: 'reading', sign: t.signs.fragment, place: 'main' }, { kind: 'next', place: 'main' }, archiveBlock('fragment', i + 1, FRAGMENTS.length, t.hints.fragment(kills))],
    })),
};
