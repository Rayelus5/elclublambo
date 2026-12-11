// Checks the composer's files against the guide (lote 1.1, PR13; docs/ost/guia-compositor.html, sections 3, 7 and 9)
// before they go in the game: the names, the WAV masters' format (48 kHz, 24 bits, stereo), each loop's length against
// its bars at its tempo (pistas.json), the length limits, the layers of a piece of the same length, the loudness of
// each piece with every layer playing (−16 LUFS ± 1) and the stingers' at their hit (−14 LUFS short-term), and the true
// peak (−1 dBTP at most). It needs ffmpeg and ffprobe in the PATH, and Node 22.18 or later.
//   node games/galaxy/scripts/ost-check.mjs [carpeta] [--pistas <pistas.json>]
// `carpeta` holds the files as the guide names them, `<contexto>/<nombre>.wav` (the masters) or `.ogg`/`.m4a`; without
// it, the game's own folder (apps/web/src/assets/audio/musica/ost). `--pistas` defaults to that folder's pistas.json.
// It writes one line per file and exits with 1 when something is wrong, 2 when it cannot check.
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { OST_CATALOG, OST_LIMITS, ostEntry } from '../packages/shared/src/web/ost-catalog.ts';

const GAME = resolve(import.meta.dirname, '../apps/web/src/assets/audio/musica/ost');
const args = process.argv.slice(2);
const flag = args.indexOf('--pistas');
const pistasPath = flag >= 0 ? resolve(args[flag + 1] ?? '') : join(GAME, 'pistas.json');
const dir = resolve(args.find((a, i) => !a.startsWith('--') && i !== flag + 1) ?? GAME);

function fail(text, code = 2) {
  process.stderr.write(`${text}\n`);
  process.exit(code);
}

for (const tool of ['ffmpeg', 'ffprobe']) {
  const r = spawnSync(tool, ['-version'], { encoding: 'utf8' });
  if (r.error || r.status !== 0) fail(`Falta ${tool}. Instálalo (https://ffmpeg.org, o «winget install Gyan.FFmpeg» en Windows) y deja ${tool} en el PATH; sin él no se puede medir nada.`);
}
if (!statSync(dir, { throwIfNoEntry: false })?.isDirectory()) fail(`No existe la carpeta ${dir}`);
let pistas = {};
if (existsSync(pistasPath)) {
  const text = readFileSync(pistasPath, 'utf8');
  try {
    pistas = JSON.parse(text.charCodeAt(0) === 0xfeff ? text.slice(1) : text).pistas ?? {};
  } catch {
    fail(`${pistasPath} no es JSON válido`);
  }
}

const AUDIO = /\.(wav|ogg|m4a)$/i;
function filesIn(d) {
  return readdirSync(d).flatMap((name) => {
    const p = join(d, name);
    return statSync(p).isDirectory() ? filesIn(p) : AUDIO.test(name) ? [relative(dir, p).replaceAll('\\', '/')] : [];
  });
}

/** ffprobe's view of a file: its length and its first audio stream. */
function probe(file) {
  const r = spawnSync('ffprobe', ['-v', 'error', '-select_streams', 'a:0', '-show_entries', 'stream=codec_name,sample_rate,channels,bits_per_sample,bits_per_raw_sample,duration_ts,time_base:format=duration', '-of', 'json', file], { encoding: 'utf8' });
  if (r.status !== 0) return null;
  const j = JSON.parse(r.stdout);
  const s = j.streams?.[0] ?? {};
  return { codec: s.codec_name, rate: Number(s.sample_rate), channels: Number(s.channels), bits: Number(s.bits_per_raw_sample || s.bits_per_sample || 0), seconds: Number(j.format?.duration ?? 0) };
}

/**
 * ebur128 over one file or several mixed (a piece's layers): integrated loudness, true peak and the loudest short-term
 * (3 s windows: a stinger shorter than that is padded with silence, as a meter would read it).
 */
function loudness(files, stinger = false) {
  const input = files.flatMap((f) => ['-i', f]);
  const graph = files.length > 1 ? `amix=inputs=${files.length}:normalize=0:duration=longest,ebur128=peak=true` : stinger ? 'apad=pad_dur=3,ebur128=peak=true' : 'ebur128=peak=true';
  const r = spawnSync('ffmpeg', ['-hide_banner', '-nostats', ...input, '-filter_complex', graph, '-f', 'null', '-'], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  const log = r.stderr ?? '';
  const summary = log.slice(log.lastIndexOf('Summary:'));
  const num = (re) => Number(re.exec(summary)?.[1] ?? NaN);
  const shortTerm = [...log.matchAll(/S:\s*(-?[\d.]+)/g)].map((m) => Number(m[1])).filter(Number.isFinite);
  return { integrated: num(/I:\s*(-?[\d.]+) LUFS/), truePeak: num(/Peak:\s*(-?[\d.]+|-inf) dBFS/), shortTerm: shortTerm.length ? Math.max(...shortTerm) : NaN };
}

const barSeconds = (t) => (t?.bpm ? (Number(String(t.compas ?? '4/4').split('/')[0]) * 60) / t.bpm : 0);
const s1 = (x) => (Number.isFinite(x) ? x.toFixed(1).replace('.', ',') : '?');

const found = filesIn(dir);
const byId = new Map();
const problems = [];
const lines = [];
for (const file of found) {
  const id = file.replace(AUDIO, '');
  if (!ostEntry(id)) {
    problems.push(`${file}: no es un archivo de la guía (mira los nombres en la sección 9)`);
    continue;
  }
  byId.set(id, [...(byId.get(id) ?? []), file]);
}

for (const entry of OST_CATALOG) {
  const files = byId.get(entry.id);
  if (!files) continue;
  const track = pistas[entry.id];
  if (!track) problems.push(`${entry.id}: falta su entrada en pistas.json (tempo, compases)`);
  for (const file of files) {
    const p = probe(join(dir, file));
    if (!p) {
      problems.push(`${file}: ffprobe no lo puede leer`);
      continue;
    }
    const wav = file.toLowerCase().endsWith('.wav');
    const errs = [];
    if (wav && p.rate !== OST_LIMITS.sampleRate) errs.push(`${p.rate} Hz, se pide ${OST_LIMITS.sampleRate}`);
    if (wav && p.bits !== OST_LIMITS.bitDepth) errs.push(`${p.bits} bits, se piden ${OST_LIMITS.bitDepth}`);
    if (p.channels !== OST_LIMITS.channels) errs.push(`${p.channels} canales, se pide estéreo`);
    // A loop lasts exactly its bars (a master to the sample; an encoded file within its codec's padding).
    const expected = (track?.compases ?? 0) * barSeconds(track);
    if (entry.kind === 'loop' && expected > 0 && Math.abs(p.seconds - expected) > (wav ? 0.001 : 0.06)) errs.push(`dura ${p.seconds.toFixed(3)} s y sus ${track.compases} compases a ${track.bpm} bpm son ${expected.toFixed(3)} s`);
    if (entry.kind === 'loop' && p.seconds > OST_LIMITS.loopSeconds + 0.06) errs.push(`dura ${s1(p.seconds)} s, un bucle dura ${OST_LIMITS.loopSeconds} s como mucho`);
    if (entry.kind === 'stream' && p.seconds > OST_LIMITS.menuSeconds + 0.5) errs.push(`dura ${s1(p.seconds)} s, una pieza de menú dura ${OST_LIMITS.menuSeconds} s como mucho`);
    if (entry.kind === 'stinger' && p.seconds > OST_LIMITS.stingerSeconds + 0.06) errs.push(`dura ${s1(p.seconds)} s, un remate dura ${OST_LIMITS.stingerSeconds} s como mucho`);
    if (entry.id === 'remates/nucleo-cayendo' && p.seconds < OST_LIMITS.fallCut[1]) errs.push(`dura ${s1(p.seconds)} s y se corta entre los ${OST_LIMITS.fallCut[0]} y los ${OST_LIMITS.fallCut[1]} s: tiene que llegar a ${OST_LIMITS.fallCut[1]}`);
    lines.push(`${errs.length ? 'MAL' : 'ok '} ${file}  ${s1(p.seconds)} s${errs.length ? `: ${errs.join('; ')}` : ''}`);
    problems.push(...errs.map((e) => `${file}: ${e}`));
  }
}

// The loudness: by piece, every layer at once (the guide's −16 with the piece «a tope»); a stinger at its hit.
const pieces = new Map();
for (const entry of OST_CATALOG) {
  const files = byId.get(entry.id);
  if (!files) continue;
  const file = files.find((f) => f.toLowerCase().endsWith('.wav')) ?? files[0];
  pieces.set(entry.piece, [...(pieces.get(entry.piece) ?? []), { entry, file }]);
}
for (const [piece, parts] of pieces) {
  const kind = parts[0].entry.kind;
  const expected = OST_CATALOG.filter((e) => e.piece === piece && !e.optional).length;
  const files = parts.map((x) => join(dir, x.file));
  const lengths = parts.map((x) => probe(join(dir, x.file))?.seconds ?? 0);
  if (parts.length > 1 && Math.max(...lengths) - Math.min(...lengths) > 0.001 + (parts.some((x) => !x.file.toLowerCase().endsWith('.wav')) ? 0.06 : 0)) problems.push(`${piece}: sus capas no duran lo mismo (${lengths.map((l) => l.toFixed(3)).join(', ')} s)`);
  const l = loudness(files, kind === 'stinger');
  const errs = [];
  if (kind === 'stinger') {
    if (Math.abs(l.shortTerm - OST_LIMITS.stingerLoudness) > OST_LIMITS.loudnessTolerance) errs.push(`su golpe da ${s1(l.shortTerm)} LUFS a corto plazo, se piden ${OST_LIMITS.stingerLoudness} ± ${OST_LIMITS.loudnessTolerance}`);
  } else if (Math.abs(l.integrated - OST_LIMITS.loudness) > OST_LIMITS.loudnessTolerance) errs.push(`${parts.length > 1 ? `con sus ${parts.length} capas da` : 'da'} ${s1(l.integrated)} LUFS, se piden ${OST_LIMITS.loudness} ± ${OST_LIMITS.loudnessTolerance}${parts.length < expected ? ` (faltan capas: la medida cambiará)` : ''}`);
  if (l.truePeak > OST_LIMITS.truePeak) errs.push(`pico real de ${s1(l.truePeak)} dBTP, como mucho ${OST_LIMITS.truePeak}`);
  lines.push(`${errs.length ? 'MAL' : 'ok '} ${piece}  ${kind === 'stinger' ? `${s1(l.shortTerm)} LUFS a corto plazo` : `${s1(l.integrated)} LUFS`}, pico ${s1(l.truePeak)} dBTP${errs.length ? `: ${errs.join('; ')}` : ''}`);
  problems.push(...errs.map((e) => `${piece}: ${e}`));
}

const missing = OST_CATALOG.filter((e) => !e.optional && !byId.has(e.id)).map((e) => e.id);
process.stdout.write(`${lines.join('\n')}${lines.length ? '\n' : ''}`);
process.stdout.write(`\n${OST_CATALOG.filter((e) => !e.optional).length - missing.length} de ${OST_CATALOG.filter((e) => !e.optional).length} archivos en ${dir}\n`);
if (missing.length) process.stdout.write(`Faltan: ${missing.join(', ')}\n`);
if (problems.length) {
  process.stdout.write(`\n${problems.length} problema${problems.length === 1 ? '' : 's'}:\n${problems.map((p) => `  ${p}`).join('\n')}\n`);
  process.exit(1);
}
process.stdout.write('Todo lo que hay cumple la guía\n');
