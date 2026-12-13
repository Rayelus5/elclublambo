// Public addresses shared by the game and the landing of galaxysurvivor.es (plan «galaxysurvivor.es», PR 4).

/** The community's Discord invite (the title screen's button, the landing's footer and its structured data). */
export const DISCORD_URL = 'https://discord.gg/2TA8RvKXv3';

// The Windows app (plan «Galaxy Survivor para Windows», 2026-12-13): the installer and its updater's manifest are the
// files of the latest release of the public repository, and our own domain points to them (apps/server/src/desktop.ts),
// so the landing's button and the installed apps never depend on where the files live. Every other release of this
// repository is published with `make_latest: false` (docs/DEPLOY_PRE.md, «App de Windows»).

/** Where the latest release's files are. */
const DESKTOP_RELEASE_FILES = 'https://github.com/Rayelus5/elclublambo/releases/latest/download';

/** The landing's «Descargar para Windows»: our address for the installer. */
export const DESKTOP_DOWNLOAD_PATH = '/descargar/windows';

/** The installed app's updater asks here (its tauri.conf.json): our address for the manifest of the latest version. */
export const DESKTOP_UPDATES_PATH = '/descargar/windows/latest.json';

/** The installer of the latest version, with a fixed name (the release workflow uploads this copy). */
export const DESKTOP_INSTALLER_URL = `${DESKTOP_RELEASE_FILES}/GalaxySurvivor-Windows.exe`;

/** The updater's manifest of the latest version (tauri-action uploads it with each release). */
export const DESKTOP_UPDATES_URL = `${DESKTOP_RELEASE_FILES}/latest.json`;

/**
 * The Windows app's own local pages (its start page and loading screen) run on this origin; the server lets it read
 * the game's health (apps/server/src/health.ts) so the app can tell a down server from no connection at all.
 */
export const DESKTOP_APP_ORIGIN = 'http://tauri.localhost';
