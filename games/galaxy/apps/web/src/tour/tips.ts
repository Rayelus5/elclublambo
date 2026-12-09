import type { TutorialTip } from '@galaxy/shared';
import { copy } from '../copy/es';

// PERKINS's tips (tutorial v2, delivery F): out of the tour, the first time a player opens one of these screens, one or
// two cards point at what matters there. Seen once per account (the server keeps the ids, so another device does not
// repeat them); Ajustes › Ayuda brings them back. Comunicaciones is the market's: the station's panel only leads there.

const t = copy.tour.tips;

export interface TipCard {
  /** The `data-tour` mark it points at; the tip waits for it (a screen still loading, a season closed). */
  target: string;
  text: string;
}

export interface Tip {
  id: TutorialTip;
  route: string;
  cards: readonly TipCard[];
  /** The Guide's section that tells the rest (beta 1.2, G2): the cards offer «Más en la Guía». */
  guide?: string;
}

const cards = (target: string, texts: readonly string[]): TipCard[] => texts.map((text) => ({ target, text }));

export const TIPS: readonly Tip[] = [
  { id: 'taller', route: '/taller', cards: cards('workshop-upgrade', t.taller), guide: '/guia/sondas/niveles' },
  { id: 'colisionador', route: '/coleccion', cards: cards('collider-actions', t.colisionador), guide: '/guia/escaner/fusion' },
  { id: 'laboratorio', route: '/laboratorio', cards: cards('lab-hud', t.laboratorio), guide: '/guia/estacion/laboratorio' },
  { id: 'comunicaciones', route: '/mercado', cards: cards('market-tabs', t.comunicaciones), guide: '/guia/social/mercado' },
  { id: 'planetario', route: '/planetario', cards: cards('planetarium-dome', t.planetario) },
  { id: 'temporada', route: '/temporada', cards: cards('season-score', t.temporada), guide: '/guia/temporada/puntos' },
];

/** The tip this screen still owes the player, if any. */
export function tipFor(pathname: string, seen: readonly string[]): Tip | undefined {
  return TIPS.find((tip) => tip.route === pathname && !seen.includes(tip.id));
}
