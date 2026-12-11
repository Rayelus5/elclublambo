import type { HudSnapshot } from '@galaxy/sim';
import { copy } from '../copy/es';
import type { ChapterId } from './model';

// The Guide from the run's pause (beta 1.2, G2; approved demo «Guía», «La Guía desde la pausa»): the reader opens on
// the chapter that fits what the player has in front of them, read from the HUD's snapshot when the run paused — a
// Núcleo falling or in combat, the beacon, the Estática, a suceso, a long run — and otherwise on «La incursión».

const t = copy.guide.reader.things;

/** Where the pause's reader opens: a chapter, the sections shown first, and what is in front of the player. */
export interface PauseFocus {
  chapter: ChapterId;
  /** Sections of that chapter shown open, in order (those the chapter has). */
  sections: readonly string[];
  /** «un Núcleo», «la baliza»…: the end of «Lo que tienes delante». */
  now: string;
}

/** The chapter and sections that fit the run's moment. */
export function pauseFocus(hud: Pick<HudSnapshot, 'fall' | 'boss' | 'beacon' | 'still' | 'events' | 'keep' | 'layer'>): PauseFocus {
  if (hud.fall) return { chapter: 'layers', sections: ['la-caida'], now: t.fall };
  if (hud.boss) return { chapter: 'layers', sections: ['fases', 'baliza'], now: t.core };
  if (hud.beacon) return { chapter: 'layers', sections: ['baliza'], now: t.beacon };
  if (hud.still.level > 0) return { chapter: 'sectors', sections: ['lo-que-cambia'], now: t.still };
  if (hud.events.length > 0) return { chapter: 'sectors', sections: ['lo-que-cambia'], now: t.event };
  if (hud.keep.coins < 1) return { chapter: 'loot', sections: ['incursiones-largas'], now: t.long };
  return { chapter: 'run', sections: ['como-se-juega'], now: t.layer(hud.layer) };
}

const SEEN = 'galaxy.guide.pause';

/** Whether this browser has opened the Guide from the pause (its button says «Nuevo» until then). */
export function pauseGuideSeen(): boolean {
  try {
    return localStorage.getItem(SEEN) === '1';
  } catch {
    return true;
  }
}

/** Keeps that the Guide was opened from the pause. */
export function markPauseGuideSeen(): void {
  try {
    localStorage.setItem(SEEN, '1');
  } catch {
    // Private mode: the badge simply stays.
  }
}
