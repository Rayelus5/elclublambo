import { checkOstManifest, type OstManifest, ostManifestSchema } from '@galaxy/shared';
import pistas from '../../../assets/audio/musica/ost/pistas.json';
import { pickFormat } from '../../bank';
import { ostLibrary, type OstLibrary } from './library';

// The OST that ships with the game (lote 1.1, PR13): the files under `src/assets/audio/musica/ost/` (found when the app
// is built, hashed and cached for a year) and their `pistas.json`. A manifest that does not parse plays nothing of the
// OST (the generated music stays) and the Ensayo shows why; a web test keeps the two in step both ways.

const FOUND = import.meta.glob('../../../assets/audio/musica/ost/**/*.{ogg,m4a}', { query: '?no-inline', import: 'default', eager: true }) as Record<string, string>;

const PARSED = ostManifestSchema.safeParse(pistas);
const MANIFEST: OstManifest = PARSED.success ? PARSED.data : { pistas: {} };

function canPlay(type: string): string {
  try {
    return document.createElement('audio').canPlayType(type);
  } catch {
    return '';
  }
}

let library: OstLibrary | null = null;

/** The OST files the game has. */
export function ostFound(): OstLibrary {
  library ??= ostLibrary(FOUND, MANIFEST, pickFormat(canPlay));
  return library;
}

/** What is wrong with pistas.json (the Ensayo shows it): its schema's complaints, then its checks. */
export function ostManifestProblems(): string[] {
  if (!PARSED.success) return PARSED.error.issues.map((i) => `pistas.json: ${i.path.join('.') || '(raíz)'}: ${i.message}`);
  return checkOstManifest(MANIFEST);
}
