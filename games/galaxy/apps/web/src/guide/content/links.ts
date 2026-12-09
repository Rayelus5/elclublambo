import { slugify } from '../../codex/sections/galaxias';
import { copy } from '../../copy/es';
import type { GuideSector } from '../live';
import type { CodexLink } from '../model';

// «Ver en el Códice» (beta 1.2, G1): links to the Códice's own records by their live names, so a renamed sector or
// Núcleo links right. A record the account has not opened yet shows there how it opens.

const sec = (id: string) => copy.codex.sections[id]?.name ?? id;

export const codexSector = (s: GuideSector): CodexLink => ({ name: s.def.name, where: sec('sectors'), to: `/codice/sectores/${s.def.id}` });
export const codexCore = (s: GuideSector): CodexLink => ({ name: s.boss.name, where: sec('cores'), to: `/codice/nucleos/${s.boss.id}` });
export const codexRecord = (section: 'arsenal' | 'probes' | 'bestiary', slug: string, name: string): CodexLink => ({
  name,
  where: sec(section),
  to: `/codice/${{ arsenal: 'arsenal', probes: 'sondas', bestiary: 'bestiario' }[section]}/${slug}`,
});

/** An in-run event's record, by the name the game gives it. */
export function codexEvent(kind: 'wreck' | 'bounty' | 'capsule' | 'meteors' | 'storm' | 'well' | 'ambush'): CodexLink {
  const name = (copy.arena.events as Record<string, { name?: string } | undefined>)[kind]?.name ?? kind;
  return { name, where: sec('events'), to: `/codice/sucesos/${slugify(name)}` };
}

/** A whole section of the Códice. */
export const codexSection = (id: 'galaxies' | 'cores' | 'arsenal' | 'sectors' | 'events', slug: string): CodexLink => ({ name: sec(id), where: copy.codex.title, to: `/codice/${slug}` });
