// The original soundtrack's files (lote 1.1, PR13): what the composer delivers, as the guide the owner approved says
// (docs/ost/guia-compositor.html, section 9). 51 files, 52 with the optional mythic reveal layer, in one folder per
// context: the menu's four pieces (heard whole, in turns), one loop each for the shop, the station, the scanner and the
// lobby, the scanner's reveal in layers by rarity, the five sectors in four layers (capa0 base, capa1 calm, capa2 combat,
// capa3 danger), the six Núcleos in two (capa0, capa3 for their last phases), the two results and five stingers.
// No imports: the scripts (scripts/ost-*.mjs) read this file straight from Node.

/** The five sectors by their folder name, in the guide's order (and the arena's biomes: nebula, ice, reef, forge, rift). */
export const OST_SECTORS = ['nebulosa', 'hielo', 'arrecife', 'forja', 'fisura'] as const;
export type OstSector = (typeof OST_SECTORS)[number];
/** The six Núcleo themes: one per sector, and the deep Eco that comes in every sector's depths. */
export const OST_CORES = ['colmena', 'glaciar', 'anemona', 'yunque', 'senal', 'eco'] as const;
export type OstCore = (typeof OST_CORES)[number];
/** The scanner's reveal, by rarity: the base and one layer more with each high rarity (the mythic's, optional). */
export const OST_REVEAL = ['base', 'rara', 'epica', 'legendaria', 'mitica'] as const;
/** The stingers, by file. */
export const OST_STINGERS = ['capa', 'extraccion', 'sonda-caida', 'nucleo-cayendo', 'nucleo-derrotado'] as const;
export type OstStinger = (typeof OST_STINGERS)[number];

/** How a file plays: streamed whole (the menu), decoded and looped sample-exact, or decoded and played once. */
export type OstKind = 'stream' | 'loop' | 'stinger';

export interface OstEntry {
  /** `<folder>/<name>`, its path under `ost/` without the extension. */
  id: string;
  folder: string;
  name: string;
  kind: OstKind;
  /** The piece it belongs to: its layers share it (`sectores/hielo`, `escaner/revelado`); a single file is its own. */
  piece: string;
  /** Its layer in the piece (0 for a single file). */
  layer: number;
  /** Only the mythic reveal layer. */
  optional: boolean;
}

/** The guide's limits (sections 3 and 7) and its loudness targets, for the checks and the encoder. */
export const OST_LIMITS = {
  /** A loop's longest: in bars and in seconds (each decoded layer of 90 s is some 35 MB). */
  loopBars: 64,
  loopSeconds: 90,
  /** A menu piece's longest (3:30). */
  menuSeconds: 210,
  /** A stinger's longest, its tail included. */
  stingerSeconds: 10,
  /** «Núcleo cayendo» is cut anywhere between these (the fall's length is set in the panel). */
  fallCut: [5, 9] as const,
  /** Integrated loudness of a piece with every layer playing, ± the tolerance. */
  loudness: -16,
  loudnessTolerance: 1,
  /** A stinger's short-term loudness at its hit. */
  stingerLoudness: -14,
  /** True peak, at most. */
  truePeak: -1,
  /** The masters: WAV PCM, 48 kHz, 24 bits, stereo. */
  sampleRate: 48_000,
  bitDepth: 24,
  channels: 2,
} as const;

function single(folder: string, name: string, kind: OstKind): OstEntry {
  return { id: `${folder}/${name}`, folder, name, kind, piece: `${folder}/${name}`, layer: 0, optional: false };
}

function layered(folder: string, base: string, name: string, layer: number, optional = false): OstEntry {
  return { id: `${folder}/${name}`, folder, name, kind: 'loop', piece: `${folder}/${base}`, layer, optional };
}

/** Every file the guide asks for, in its order. */
export const OST_CATALOG: readonly OstEntry[] = [
  ...[1, 2, 3, 4].map((n) => single('menu', `menu-${n}`, 'stream')),
  single('tienda', 'tienda', 'loop'),
  single('estacion', 'estacion', 'loop'),
  single('escaner', 'escaner', 'loop'),
  ...OST_REVEAL.map((r, i) => layered('escaner', 'revelado', `revelado-${r}`, i, r === 'mitica')),
  single('sala', 'sala', 'loop'),
  ...OST_SECTORS.flatMap((s) => [0, 1, 2, 3].map((l) => layered('sectores', s, `${s}-capa${l}`, l))),
  ...OST_CORES.flatMap((c) => [0, 3].map((l) => layered('nucleos', c, `${c}-capa${l}`, l))),
  single('resultados', 'extraccion', 'loop'),
  single('resultados', 'caida', 'loop'),
  ...OST_STINGERS.map((s) => single('remates', s, 'stinger')),
];

const BY_ID = new Map(OST_CATALOG.map((e) => [e.id, e]));

/** A file of the catalog by its id (`sectores/hielo-capa0`), or null. */
export function ostEntry(id: string): OstEntry | null {
  return BY_ID.get(id) ?? null;
}

/** The files of a piece, lowest layer first. */
export function ostPieceFiles(piece: string): OstEntry[] {
  return OST_CATALOG.filter((e) => e.piece === piece);
}
