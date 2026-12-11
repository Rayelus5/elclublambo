import { OST_CATALOG, OST_CORES, OST_SECTORS, ostEntry, type OstEntry, type OstManifest, type OstTrack } from '@galaxy/shared';
import type { AudioFormat } from '../../bank';

// The OST files the game has (lote 1.1, PR13): those found when the app is built under
// `src/assets/audio/musica/ost/<carpeta>/<nombre>.{ogg,m4a}` (hashed, cached for a year; a missing file is simply not
// there), each with its entry in `ost/pistas.json`. A file without its entry is listed in the Ensayo but never plays
// (its tempo and bars are unknown). The OST is offered in Ajustes only once the minimum the guide names is there.

const NAME = /ost\/([a-z0-9-]+)\/([a-z0-9-]+)\.(ogg|m4a)$/i;

export interface OstFile {
  entry: OstEntry;
  /** The URL in the browser's format, or in the other one if it is the only one. */
  url: string;
  track: OstTrack;
}

export interface OstStatus {
  ogg: boolean;
  m4a: boolean;
  /** Its entry in pistas.json. */
  entry: boolean;
}

/** What the minimum lacks, by part: `menu`, `sector` (one with its 4 layers), `nucleo` (one with both), each result. */
export type OstMinimumPart = 'menu' | 'sector' | 'nucleo' | 'resultados/extraccion' | 'resultados/caida';

export function ostLibrary(found: Readonly<Record<string, string>>, manifest: OstManifest, format: AudioFormat) {
  const urls = new Map<string, Partial<Record<AudioFormat, string>>>();
  const unknown = new Set<string>();
  for (const [path, url] of Object.entries(found)) {
    const hit = NAME.exec(path.replaceAll('\\', '/'));
    if (!hit) continue;
    const id = `${hit[1]!.toLowerCase()}/${hit[2]!.toLowerCase()}`;
    if (!ostEntry(id)) {
      unknown.add(id);
      continue;
    }
    const formats = urls.get(id) ?? {};
    formats[hit[3]!.toLowerCase() as AudioFormat] = url;
    urls.set(id, formats);
  }
  const files = new Map<string, OstFile>();
  for (const [id, formats] of urls) {
    const track = manifest.pistas[id];
    if (!track) continue;
    files.set(id, { entry: ostEntry(id)!, url: formats[format] ?? formats.ogg ?? formats.m4a!, track });
  }
  const has = (id: string): boolean => files.has(id);
  const all = (ids: string[]) => ids.every(has);
  const missingMinimum: OstMinimumPart[] = [];
  if (!OST_CATALOG.some((e) => e.folder === 'menu' && has(e.id))) missingMinimum.push('menu');
  if (!OST_SECTORS.some((s) => all([0, 1, 2, 3].map((l) => `sectores/${s}-capa${l}`)))) missingMinimum.push('sector');
  if (!OST_CORES.some((c) => all([`nucleos/${c}-capa0`, `nucleos/${c}-capa3`]))) missingMinimum.push('nucleo');
  for (const id of ['resultados/extraccion', 'resultados/caida'] as const) if (!has(id)) missingMinimum.push(id);

  return {
    /** Whether this file plays (it is there and has its entry). */
    has,
    file: (id: string): OstFile | null => files.get(id) ?? null,
    /** What there is of a file of the catalog, for the Ensayo's list. */
    status: (id: string): OstStatus => ({ ogg: !!urls.get(id)?.ogg, m4a: !!urls.get(id)?.m4a, entry: !!manifest.pistas[id] }),
    /** Files in the folder whose name is not in the guide. */
    unknown: [...unknown].sort(),
    /** How many files play. */
    count: files.size,
    missingMinimum,
    /** Whether Ajustes offers the OST: a menu piece, a whole sector, a whole Núcleo and both results. */
    ready: missingMinimum.length === 0,
  };
}

export type OstLibrary = ReturnType<typeof ostLibrary>;
