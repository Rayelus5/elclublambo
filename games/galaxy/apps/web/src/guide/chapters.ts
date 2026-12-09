import { copy } from '../copy/es';
import { buildLayers } from './content/layers';
import { buildLoot } from './content/loot';
import { buildRun } from './content/run';
import { buildScanner } from './content/scanner';
import { buildSectors } from './content/sectors';
import { buildStart } from './content/start';
import { buildUpgrades } from './content/upgrades';
import type { ChapterDef, ChapterId } from './model';

// The Guide's chapters in their order (beta 1.2, G1; approved demo «Guía»). The shell reads only this list: a chapter
// with a `build` opens, one without shows as «Pronto» (G2 writes chapters 8 to 14 by adding their builders here).

/** The game version whose news the Guide marks («Novedad 1.2»). */
export const GUIDE_VERSION = '1.2';

export const CHAPTERS: readonly ChapterDef[] = [
  { id: 'start', slug: 'primeros-pasos', tone: '#45e3a6', icon: 'compass', build: buildStart },
  { id: 'run', slug: 'incursion', tone: '#bfe3ff', icon: 'probe', build: buildRun },
  { id: 'upgrades', slug: 'mejoras', tone: '#ffc94a', icon: 'up', build: buildUpgrades },
  { id: 'layers', slug: 'capas-y-nucleos', tone: '#ff6b7a', icon: 'target', build: buildLayers },
  { id: 'sectors', slug: 'sectores', tone: '#6fb7ff', icon: 'radar', since: GUIDE_VERSION, build: buildSectors },
  { id: 'loot', slug: 'botin', tone: '#ffc94a', icon: 'coin', since: GUIDE_VERSION, build: buildLoot },
  { id: 'scanner', slug: 'escaner', tone: '#6fe3ff', icon: 'cards', build: buildScanner },
  { id: 'relics', slug: 'reliquias', tone: '#b39dff', icon: 'star' },
  { id: 'station', slug: 'estacion', tone: '#ff9a3c', icon: 'station' },
  { id: 'probes', slug: 'sondas', tone: '#bfe3ff', icon: 'probe' },
  { id: 'group', slug: 'en-grupo', tone: '#45e3a6', icon: 'clan' },
  { id: 'season', slug: 'temporada', tone: '#ffc94a', icon: 'trophy' },
  { id: 'social', slug: 'social', tone: '#9b86ff', icon: 'chat' },
  { id: 'account', slug: 'tu-cuenta', tone: '#ff8fb3', icon: 'book' },
];

export const chapterBySlug = (slug: string | undefined) => CHAPTERS.find((c) => c.slug === slug);
export const chapterById = (id: ChapterId) => CHAPTERS.find((c) => c.id === id)!;
export const chapterNumber = (id: ChapterId) => CHAPTERS.findIndex((c) => c.id === id) + 1;
/** The chapters that open now. */
export const readyChapters = () => CHAPTERS.filter((c) => !!c.build);
export const titleOf = (id: ChapterId) => copy.guide.chapters[id]?.title ?? id;
export const hookOf = (id: ChapterId) => copy.guide.chapters[id]?.hook ?? '';
