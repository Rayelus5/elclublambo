import { copy } from '../copy/es';
import { buildAccount } from './content/account';
import { buildGroup } from './content/group';
import { buildLayers } from './content/layers';
import { buildLoot } from './content/loot';
import { buildProbes } from './content/probes';
import { buildRelics } from './content/relics';
import { buildRun } from './content/run';
import { buildScanner } from './content/scanner';
import { buildSeason } from './content/season';
import { buildSectors } from './content/sectors';
import { buildSocial } from './content/social';
import { buildStart } from './content/start';
import { buildStation } from './content/station';
import { buildUpgrades } from './content/upgrades';
import type { ChapterDef, ChapterId, GuideSection } from './model';

// The Guide's chapters in their order (beta 1.2, G1–G2; approved demo «Guía»; Guía limpia, G4: in the order of their
// groups, so previous and next walk them as the home and the index show them). The shell reads only this list; each
// chapter's builder writes it from the live data. Their addresses are also the news cards' and popups' Guide routes
// (NEWS_ROUTES in @galaxy/shared): a test keeps both lists equal.

export const CHAPTERS: readonly ChapterDef[] = [
  { id: 'start', slug: 'primeros-pasos', tone: '#45e3a6', icon: 'compass', build: buildStart },
  { id: 'run', slug: 'incursion', tone: '#bfe3ff', icon: 'probe', build: buildRun },
  { id: 'upgrades', slug: 'mejoras', tone: '#ffc94a', icon: 'up', build: buildUpgrades },
  { id: 'layers', slug: 'capas-y-nucleos', tone: '#ff6b7a', icon: 'target', build: buildLayers },
  { id: 'sectors', slug: 'sectores', tone: '#6fb7ff', icon: 'radar', build: buildSectors },
  { id: 'loot', slug: 'botin', tone: '#ffc94a', icon: 'coin', build: buildLoot },
  { id: 'scanner', slug: 'escaner', tone: '#6fe3ff', icon: 'cards', build: buildScanner },
  { id: 'relics', slug: 'reliquias', tone: '#b39dff', icon: 'star', build: buildRelics },
  { id: 'station', slug: 'estacion', tone: '#ff9a3c', icon: 'station', build: buildStation },
  { id: 'probes', slug: 'sondas', tone: '#bfe3ff', icon: 'probe', build: buildProbes },
  { id: 'account', slug: 'tu-cuenta', tone: '#ff8fb3', icon: 'book', build: buildAccount },
  { id: 'group', slug: 'en-grupo', tone: '#45e3a6', icon: 'clan', build: buildGroup },
  { id: 'season', slug: 'temporada', tone: '#ffc94a', icon: 'trophy', build: buildSeason },
  { id: 'social', slug: 'social', tone: '#9b86ff', icon: 'chat', build: buildSocial },
];

/** The chapters in three groups, for the home and the index (approved demo: «Jugar, Progresar, Con otros»). */
export const GROUPS: readonly { id: 'play' | 'grow' | 'together'; chapters: readonly ChapterId[] }[] = [
  { id: 'play', chapters: ['start', 'run', 'upgrades', 'layers', 'sectors'] },
  { id: 'grow', chapters: ['loot', 'scanner', 'relics', 'station', 'probes', 'account'] },
  { id: 'together', chapters: ['group', 'season', 'social'] },
];

export const chapterBySlug = (slug: string | undefined) => CHAPTERS.find((c) => c.slug === slug);
export const chapterById = (id: ChapterId) => CHAPTERS.find((c) => c.id === id)!;
export const titleOf = (id: ChapterId) => copy.guide.chapters[id]?.title ?? id;
export const hookOf = (id: ChapterId) => copy.guide.chapters[id]?.hook ?? '';

/** Whether a section answers to `slug`: its own, or an old one it took over (its address still opens it). */
export const sectionIs = (s: GuideSection, slug: string): boolean => s.slug === slug || !!s.aliases?.includes(slug);
