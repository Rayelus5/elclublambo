import type { ReleaseNote } from './schema';

// The landing's «Novedades» (beta 1.2, L1): rendered the same way by the landing's build (apps/landing) and by the
// server on each request (apps/server/src/landing.ts), so a note dated ahead (the 27.01 of Season 3, on 1 January) shows
// on its day without a deploy, and the panel's hides and corrections reach the landing too. The build writes the block
// between LANDING_NOTES_OPEN and LANDING_NOTES_CLOSE; the server swaps what is between them. Everything is escaped and
// carries no inline style (the server's CSP).

/** Where the landing's notes start and end in its home page (HTML comments, which the landing's build keeps). */
export const LANDING_NOTES_OPEN = '<!--notes-->';
export const LANDING_NOTES_CLOSE = '<!--/notes-->';

const ESC: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ESC[c]!);

const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
/** «17 de noviembre de 2026» from an ISO date (no time zone involved). */
export function longDateEs(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number) as [number, number, number];
  return `${d} de ${MONTHS[m - 1]} de ${y}`;
}

/** A note's label on the landing: «Versión 1.2, 9 de diciembre de 2026». */
export function landingNoteLabel(version: string, date: string): string {
  return `Versión ${version}, ${longDateEs(date)}`;
}

/** The newest release notes, three side by side; a lone one (the beta's 1.0, 2026-12-05) takes the row with its first changes. */
export function landingNoteCards(all: readonly ReleaseNote[], label: (version: string, date: string) => string = landingNoteLabel): string {
  const notes = all.slice(0, 3);
  const lone = notes.length === 1;
  const cards = notes
    .map((n) => {
      const changes = lone ? `<ul>${n.items.slice(0, 4).map((i) => `<li>${esc(i.text)}</li>`).join('')}</ul>` : '';
      return `<article class="lip panel notecard"><small>${esc(label(n.version, n.date))}</small><h3>${esc(n.title)}</h3><p>${esc(n.summary ?? '')}</p>${changes}</article>`;
    })
    .join('');
  return `<div class="notes${lone ? ' lone' : ''}">${cards}</div>`;
}

/** The notes' block as the build writes it: the cards between their markers. */
export function landingNotesBlock(notes: readonly ReleaseNote[]): string {
  return `${LANDING_NOTES_OPEN}${landingNoteCards(notes)}${LANDING_NOTES_CLOSE}`;
}

/** `html` with its notes' block holding `notes` (markers kept); null when it has no block, or more than one. */
export function fillLandingNotes(html: string, notes: readonly ReleaseNote[]): string | null {
  const start = html.indexOf(LANDING_NOTES_OPEN);
  const end = html.indexOf(LANDING_NOTES_CLOSE);
  if (start < 0 || end < start || html.indexOf(LANDING_NOTES_OPEN, start + 1) >= 0 || html.indexOf(LANDING_NOTES_CLOSE, end + 1) >= 0) return null;
  return html.slice(0, start) + landingNotesBlock(notes) + html.slice(end + LANDING_NOTES_CLOSE.length);
}
