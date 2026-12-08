import { z } from 'zod';
import { OST_LIMITS, ostEntry } from './ost-catalog';

// `ost/pistas.json` (lote 1.1, PR13): what the game needs to know of each delivered file to play it on the bar — its
// tempo, its metre, how many bars it lasts, where its loop is (whole bars) and a gain trim in dB. One entry per file,
// keyed by its catalog id (`sectores/hielo-capa0`); the composer gives these numbers with the files (the guide's
// section 11 template). A web test checks that the entries and the files in the folder match both ways.

const metre = z.string().regex(/^([1-9]|1[0-6])\/(2|4|8|16)$/);

export const ostTrackSchema = z
  .object({
    /** Beats per minute, counting the metre's lower figure. */
    bpm: z.number().min(30).max(300).optional(),
    /** The metre, `4/4` unless said otherwise. */
    compas: metre.default('4/4'),
    /** How many bars the file lasts (a loop: exactly this many, beat 1 at sample 0). */
    compases: z.number().int().min(1).max(512).optional(),
    /** The loop between these bars (0 is the file's start), when it is not the whole file. */
    bucle: z.object({ desde: z.number().int().min(0), hasta: z.number().int().min(1) }).strict().optional(),
    /** A trim in dB over the file's level. */
    ganancia: z.number().min(-24).max(12).default(0),
    /** The key, for the notes (the game does not use it). */
    tonalidad: z.string().max(40).optional(),
  })
  .strict();

export const ostManifestSchema = z.object({ pistas: z.record(z.string(), ostTrackSchema) }).strict();

export type OstTrack = z.infer<typeof ostTrackSchema>;
export type OstManifest = z.infer<typeof ostManifestSchema>;

/** Beats in a bar (the metre's upper figure). */
export function ostBeats(t: Pick<OstTrack, 'compas'>): number {
  return Number(t.compas.split('/')[0]);
}

/** A bar's length in seconds (0 without a tempo). */
export function ostBarSeconds(t: Pick<OstTrack, 'bpm' | 'compas'>): number {
  return t.bpm ? (ostBeats(t) * 60) / t.bpm : 0;
}

/** The file's length at its tempo (its bars), in seconds (0 without tempo or bars). */
export function ostFileSeconds(t: Pick<OstTrack, 'bpm' | 'compas' | 'compases'>): number {
  return (t.compases ?? 0) * ostBarSeconds(t);
}

/** The loop's length (its loop points, or the whole file), in seconds. */
export function ostLoopSeconds(t: OstTrack): number {
  const bars = t.bucle ? t.bucle.hasta - t.bucle.desde : (t.compases ?? 0);
  return bars * ostBarSeconds(t);
}

const sameShape = (a: OstTrack, b: OstTrack) =>
  a.bpm === b.bpm && a.compas === b.compas && a.compases === b.compases && a.bucle?.desde === b.bucle?.desde && a.bucle?.hasta === b.bucle?.hasta;

/** What is wrong in a manifest, one line in Spanish per problem (none: it is good). */
export function checkOstManifest(m: OstManifest): string[] {
  const errors: string[] = [];
  const firstOfPiece = new Map<string, [string, OstTrack]>();
  for (const [id, t] of Object.entries(m.pistas)) {
    const e = ostEntry(id);
    if (!e) {
      errors.push(`${id}: no es un archivo de la guía`);
      continue;
    }
    if (e.kind === 'stream' && !t.bpm) errors.push(`${id}: falta su tempo (bpm), para los fundidos en el compás`);
    if (e.kind === 'loop') {
      if (!t.bpm || !t.compases) {
        errors.push(`${id}: un bucle necesita su tempo (bpm) y sus compases`);
        continue;
      }
      if (t.compases > OST_LIMITS.loopBars) errors.push(`${id}: ${t.compases} compases, el máximo es ${OST_LIMITS.loopBars}`);
      const seconds = ostFileSeconds(t);
      if (seconds > OST_LIMITS.loopSeconds + 1e-6) errors.push(`${id}: dura ${seconds.toFixed(1)} s, el máximo es ${OST_LIMITS.loopSeconds} s`);
      if (t.bucle && (t.bucle.hasta > t.compases || t.bucle.desde >= t.bucle.hasta)) errors.push(`${id}: el bucle va del compás ${t.bucle.desde} al ${t.bucle.hasta}, fuera de sus ${t.compases} compases o al revés`);
      const first = firstOfPiece.get(e.piece);
      if (!first) firstOfPiece.set(e.piece, [id, t]);
      else if (!sameShape(first[1], t)) errors.push(`${e.piece}: sus capas no comparten tempo, compás, compases y bucle (${first[0]} y ${id})`);
    }
  }
  return errors;
}
