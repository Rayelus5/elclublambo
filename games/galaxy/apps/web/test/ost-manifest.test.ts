import { checkOstManifest, ostEntry, ostManifestSchema } from '@galaxy/shared';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { expect, test } from 'vitest';

// The OST in the repo (lote 1.1, PR13): `src/assets/audio/musica/ost/<carpeta>/<nombre>.{ogg,m4a}` and its
// `pistas.json` match both ways — every file is one the guide names and has its entry, every entry has both formats —
// the manifest passes its checks, and no master (WAV, AIFF, FLAC) is ever in the folder. Today there is no track: the
// empty manifest is good and the game plays as before.

const DIR = resolve(process.cwd(), 'apps/web/src/assets/audio/musica/ost');

function filesIn(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? filesIn(path) : [relative(DIR, path).replaceAll('\\', '/')];
  });
}

const text = readFileSync(join(DIR, 'pistas.json'), 'utf8');
const manifest = ostManifestSchema.parse(JSON.parse(text));
const audio = filesIn(DIR).filter((f) => /\.(ogg|m4a)$/i.test(f));

test('pistas.json es válido (sin BOM) y pasa sus comprobaciones', () => {
  expect(text.charCodeAt(0)).not.toBe(0xfeff);
  expect(checkOstManifest(manifest)).toEqual([]);
});

test('cada archivo de audio es uno de la guía y tiene su entrada en pistas.json', () => {
  for (const file of audio) {
    const id = file.replace(/\.(ogg|m4a)$/i, '');
    expect(ostEntry(id), `${file}: no es un archivo de la guía`).not.toBeNull();
    expect(manifest.pistas[id], `${file}: falta su entrada en pistas.json`).toBeDefined();
  }
});

test('cada entrada de pistas.json tiene su .ogg y su .m4a', () => {
  for (const id of Object.keys(manifest.pistas)) {
    expect(existsSync(join(DIR, `${id}.ogg`)), `${id}.ogg`).toBe(true);
    expect(existsSync(join(DIR, `${id}.m4a`)), `${id}.m4a`).toBe(true);
  }
});

test('los masters nunca entran: ni WAV ni otro audio sin comprimir, y la carpeta los ignora', () => {
  expect(filesIn(DIR).filter((f) => /\.(wav|wave|aiff?|flac)$/i.test(f))).toEqual([]);
  const ignore = readFileSync(join(DIR, '.gitignore'), 'utf8').split(/\r?\n/);
  for (const pattern of ['*.wav', '*.aiff', '*.flac']) expect(ignore).toContain(pattern);
});
