import type { CodexProgress } from '@galaxy/shared';
import type { BiomeId } from '@galaxy/sim';

// The seasons' chapters (1.1, C1; docs/LORE.md): each season tells a chapter of the story in the Crónica, and the
// Códice's home shows the open season's one (or, while it has none, the newest). A season's PR adds its chapter here
// with the season's id, so it opens by `progress.seasons` (the server says which seasons started and which you played).

export interface SeasonChapter {
  /** The entry's id (kept from the old Códice). */
  id: string;
  /** Its address in the Crónica. */
  slug: string;
  /** The season it tells (a live season id). */
  season: string;
  /** The season's number, for its tag. */
  number: number;
  title: string;
  text: string;
  hint: string;
  open: (p: CodexProgress) => boolean;
  /** PERKINS's line about it, in the station. */
  radio?: string;
  /** The landscape behind it. */
  biome: BiomeId;
  related?: string[];
}

/** Whether the season `id` has started (the server lists the seasons that have). */
export const seasonStarted = (id: string) => (p: CodexProgress) => !!p.seasons?.some((s) => s.id === id);

export const CHAPTERS: readonly SeasonChapter[] = [
  {
    id: 'chapter-1',
    slug: 'temporada-1',
    season: 'season-1',
    number: 1,
    // The season goes in the small tag («Temporada 1»), not in the title (lote 1.1, PR7).
    title: 'La Señal',
    text: 'La Señal está en braille. Está mal transcrita, como si alguien la hubiera copiado con prisa hace muchísimo tiempo. PERKINS es capaz de leer una parte. La parte que lee es su propio número de serie.',
    hint: 'Se abre al purgar el Núcleo de la Fisura de la Señal',
    open: (p) => (p.sectors['signal-rift']?.bossKills ?? 0) > 0,
    biome: 'rift',
    related: ['sector-signal-rift', 'core-signal', 'chronicle-11'],
  },
  // Season 3 «El Gran Frío» (lote 1.1, PR7; docs/LORE.md §9; the text of the approved demo D0). Season 2 told no chapter.
  {
    id: 'chapter-3',
    slug: 'temporada-3',
    season: 'season-3',
    number: 3,
    title: 'El Gran Frío',
    text: 'Los Anillos de Escarcha han dejado de cantar. El frío ya no se queda en su sector: avanza por la Nebulosa capa a capa, y lo que toca se queda quieto. Las estaciones del borde informan de escarcha en los receptores. PERKINS ha bajado la calefacción sin que nadie se lo pida.',
    hint: 'Se abre al empezar la Temporada 3',
    open: seasonStarted('season-3'),
    radio: 'He bajado la calefacción. No preguntes por qué. Pregunta qué viene detrás del frío',
    biome: 'ice',
    related: ['event-anomaly-frost-trail', 'sector-frost-rings', 'core-glacier', 'beast-narwhal', 'beast-floe'],
  },
];

/**
 * The chapter the home shows: the open season's, else the newest of a season that has started, else the newest of all.
 */
export function currentChapter(p: CodexProgress | undefined, chapters: readonly SeasonChapter[] = CHAPTERS): SeasonChapter | undefined {
  const open = p?.seasons?.find((s) => s.current);
  const own = open ? chapters.find((c) => c.season === open.id) : undefined;
  if (own) return own;
  const started = new Set(p?.seasons?.map((s) => s.id));
  return [...chapters].reverse().find((c) => started.has(c.season)) ?? chapters.at(-1);
}
