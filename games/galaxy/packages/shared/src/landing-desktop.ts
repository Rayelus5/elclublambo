import { DESKTOP_DOWNLOAD_PATH } from './links';

// The Windows app's link on the landing (plan «Galaxy Survivor para Windows», 2026-12-13; the owner chose «Arriba y al
// final»): a quiet «Descargar para Windows» under «Jugar gratis» in the hero and in the last section. The landing's
// build writes it in the evergreen hero and the server in the season's (landing-season.ts), so it is here once. It is
// written hidden: the landing's script shows it only on a Windows computer (apps/landing/src/client/desktop-download.ts)
// and opens the notice about Windows' warning on a click. The address is ours and redirects to the latest release.

/** A pixel download arrow over a tray, like the landing's other icons (no text arrows in the UI). */
const ICON =
  '<svg viewBox="0 0 10 12" aria-hidden="true"><path d="M4 0h2v5h3v1H8v1H7v1H6v1H4V8H3V7H2V6H1V5h3zM0 9h1v2h8V9h1v3H0z"/></svg>';

/** The landing's «Descargar para Windows», hidden until the landing's script sees a Windows computer. */
export const LANDING_DESKTOP_LINK = `<p class="dl-win" data-desktop hidden><a href="${DESKTOP_DOWNLOAD_PATH}" data-desktop-download>${ICON}Descargar para Windows</a></p>`;
