import type { CodexSectionDef, CodexSectionId } from '../model';
import { arsenal } from './arsenal';
import { bestiary } from './bestiary';
import { chronicle } from './chronicle';
import { cores } from './cores';
import { fragments } from './fragments';
import { galaxies } from './galaxias';
import { probes } from './probes';
import { sectors } from './sectors';
import { events } from './sucesos';

// The Códice's sections in their order (1.1, C1; DESIGN_SYSTEM §8 septvicies). The shell reads only this list: C2
// (Arsenal, Sondas) and C3 (Galaxias y reliquias, Sucesos) each add their builder here, between Bestiario and Fragmentos.

/** Every section the Códice shows, in its order. */
export const CODEX_SECTIONS: readonly CodexSectionDef[] = [chronicle, sectors, cores, bestiary, arsenal, probes, galaxies, events, fragments];

/** A section by its address (/codice/<slug>). */
export const sectionBySlug = (slug: string | undefined) => CODEX_SECTIONS.find((s) => s.slug === slug);
/** A section by its id. */
export const sectionById = (id: CodexSectionId) => CODEX_SECTIONS.find((s) => s.id === id);
