// Encodes the composer's WAV masters for the game (lote 1.1, PR13; docs/ost/guia-compositor.html, section 9): each
// `<contexto>/<nombre>.wav` the guide names becomes a `.ogg` (Opus, 128 kb/s, what Chromium and Firefox play) and a
// `.m4a` (AAC, 160 kb/s, for Safari) in the game's folder, same name and folder. The masters never go in the repo (that
// folder's .gitignore keeps them out). A name the guide does not have stops it before anything is written. Then: fill
// in pistas.json, run scripts/ost-check.mjs and listen to every seam in the Ensayo (docs/CONTENIDO.md, B13).
// It needs ffmpeg in the PATH, with libopus, and Node 22.18 or later.
//   node games/galaxy/scripts/ost-encode.mjs <carpeta de masters> [carpeta de salida]
import { spawnSync } from 'node:child_process';
import { mkdirSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { ostEntry } from '../packages/shared/src/web/ost-catalog.ts';

const GAME = resolve(import.meta.dirname, '../apps/web/src/assets/audio/musica/ost');
const [from, to = GAME] = process.argv.slice(2);

function fail(text, code = 2) {
  process.stderr.write(`${text}\n`);
  process.exit(code);
}

if (!from) fail('Uso: node scripts/ost-encode.mjs <carpeta de masters> [carpeta de salida]');
const src = resolve(from);
if (!statSync(src, { throwIfNoEntry: false })?.isDirectory()) fail(`No existe la carpeta ${src}`);
const encoders = spawnSync('ffmpeg', ['-hide_banner', '-encoders'], { encoding: 'utf8' });
if (encoders.error || encoders.status !== 0) fail('Falta ffmpeg. Instálalo (https://ffmpeg.org, o «winget install Gyan.FFmpeg» en Windows) y deja ffmpeg en el PATH.');
if (!/\blibopus\b/.test(encoders.stdout)) fail('Este ffmpeg no trae libopus: instala una compilación completa (la «full» de gyan.dev, por ejemplo).');

function wavsIn(d) {
  return readdirSync(d).flatMap((name) => {
    const p = join(d, name);
    return statSync(p).isDirectory() ? wavsIn(p) : /\.wav$/i.test(name) ? [relative(src, p).replaceAll('\\', '/')] : [];
  });
}

const wavs = wavsIn(src);
const unknown = wavs.filter((f) => !ostEntry(f.replace(/\.wav$/i, '')));
if (unknown.length) fail(`Estos nombres no son de la guía (sección 9), no se codifica nada:\n${unknown.map((f) => `  ${f}`).join('\n')}`, 1);
if (!wavs.length) fail(`No hay ningún .wav en ${src}`, 1);

let bad = 0;
for (const file of wavs) {
  const id = file.replace(/\.wav$/i, '');
  const input = join(src, file);
  const base = join(resolve(to), id);
  mkdirSync(dirname(base), { recursive: true });
  for (const [ext, codec] of [
    ['ogg', ['-c:a', 'libopus', '-b:a', '128k', '-vbr', 'on', '-application', 'audio']],
    ['m4a', ['-c:a', 'aac', '-b:a', '160k', '-movflags', '+faststart']],
  ]) {
    const r = spawnSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-i', input, '-map_metadata', '-1', '-ar', '48000', ...codec, `${base}.${ext}`], { encoding: 'utf8' });
    if (r.status !== 0) {
      bad++;
      process.stderr.write(`MAL ${id}.${ext}: ${r.stderr.trim()}\n`);
    } else process.stdout.write(`ok  ${id}.${ext}\n`);
  }
}
process.stdout.write(`\n${wavs.length} master${wavs.length === 1 ? '' : 's'} en ${resolve(to)}. Ahora: sus entradas en pistas.json y node scripts/ost-check.mjs\n`);
process.exit(bad ? 1 : 0);
