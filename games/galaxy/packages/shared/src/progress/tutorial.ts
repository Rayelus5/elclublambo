import { z } from 'zod';

// The guided tutorial (GDD §12.2; polish phase 3; tutorial plan, deliveries D–G): chapters in the order a new player
// meets them. The server keeps the chapter reached (it only moves forward) and the exact step inside it, so a reload
// resumes where the player was; it pays, once, the components to repair the antenna and tops up the material for the
// refinery's guided load on reaching the station; it speeds up that first load once per account. It also keeps the
// PERKINS tips already seen on a first visit, and offers veterans (finished or skipped) the new station chapter once.
// The steps inside each chapter live in the client.

export const TUTORIAL_CHAPTERS = ['hub', 'scanner', 'hangar', 'run', 'results', 'station', 'done'] as const;
export type TutorialChapter = (typeof TUTORIAL_CHAPTERS)[number];

/** The screens outside the tour where PERKINS gives a tip on the first visit (delivery F). Ids are permanent. */
export const TUTORIAL_TIPS = ['taller', 'colisionador', 'laboratorio', 'comunicaciones', 'planetario', 'temporada'] as const;
export type TutorialTip = (typeof TUTORIAL_TIPS)[number];

/** A step's id inside a chapter: a short slug the client names (delivery E). */
export const TUTORIAL_STEP_ID = /^[a-z0-9-]{1,40}$/;

export interface TutorialView {
  /** active: the tour runs (or a replay of the station chapter); skipped: the player left it; done: finished (or an account that already played). */
  status: 'active' | 'skipped' | 'done';
  chapter: TutorialChapter;
  /** The components given on reaching the station's chapter (0 before it, or when there was nothing to give). */
  gift: number;
  /** The exact step inside the chapter, to resume after a reload (null: the chapter's start). */
  step: string | null;
  /** PERKINS can still speed up the refinery's first load (once per account, forever). */
  rush: boolean;
  /** The ids of the PERKINS tips already seen (TUTORIAL_TIPS). */
  tips: string[];
  /** A veteran (finished or skipped) is offered the new station chapter, until they watch it or say «Ahora no». */
  stationOffer: boolean;
  /** 'station' while a finished or skipped player replays the station chapter (status active, chapter station). */
  replay: 'station' | null;
}

export const tutorialUpdateSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('advance'), chapter: z.enum(TUTORIAL_CHAPTERS) }).strict(),
  z.object({ action: z.literal('skip') }).strict(),
  z.object({ action: z.literal('restart') }).strict(),
  /** The exact step reached; kept only while its chapter is the current one. */
  z.object({ action: z.literal('step'), chapter: z.enum(TUTORIAL_CHAPTERS), step: z.string().regex(TUTORIAL_STEP_ID) }).strict(),
  /** A tip seen on a first visit. */
  z.object({ action: z.literal('tip'), id: z.enum(TUTORIAL_TIPS) }).strict(),
  /** Ajustes › Ayuda: see the tips again. */
  z.object({ action: z.literal('tipsReset') }).strict(),
  /** A finished or skipped player watches the station chapter again. */
  z.object({ action: z.literal('replay'), chapter: z.literal('station') }).strict(),
  /** A veteran puts off the station chapter's offer («Ahora no»). */
  z.object({ action: z.literal('offer'), answer: z.literal('later') }).strict(),
]);
export type TutorialUpdate = z.infer<typeof tutorialUpdateSchema>;
