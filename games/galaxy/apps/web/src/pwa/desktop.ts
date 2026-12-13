// The Windows app (plan «Galaxy Survivor para Windows», 2026-12-13): a Tauri shell (apps/desktop) that opens this same
// game in WebView2. Its script (apps/desktop/src-tauri/bridge.js) puts `window.galaxyDesktop` on the game's own host
// only, so the game can tell it is inside the app. There full screen is the app window's own (F11 or the switch, and
// Esc stays for pausing), installing makes no sense, and closing the app during a run asks first, as the browser does
// with the tab.

/** The bridge the Windows app leaves on the page. */
export interface DesktopApp {
  /** The app's own version (not the game's). */
  readonly version: string;
  /** Whether the app window is in full screen. */
  fullscreen(): Promise<boolean>;
  /** Puts the app window in full screen or back to a window; answers the state it ended in. */
  setFullscreen(on: boolean): Promise<boolean>;
  /** A run is on (true) or not: closing the app asks first while it is. */
  guard(on: boolean): void;
  /**
   * Closes the app, as its window's X does (so during a run it would still ask). Only from 1.0.3 on (plan «Salir del
   * juego con Esc en la app de Windows», 2026-12-13): older apps cannot close from the game.
   */
  quit?(): Promise<void>;
}

/** Fired on `window` by the bridge whenever the app window enters or leaves full screen (detail: the new state). */
export const DESKTOP_FULLSCREEN_EVENT = 'galaxy-desktop-fullscreen';

/** The Windows app's bridge when the game runs inside it, or null in a browser. */
export function desktopApp(win: Window = window): DesktopApp | null {
  const app = (win as Window & { galaxyDesktop?: unknown }).galaxyDesktop;
  if (typeof app !== 'object' || app === null) return null;
  const a = app as Partial<Record<keyof DesktopApp, unknown>>;
  const whole = typeof a.version === 'string' && typeof a.fullscreen === 'function' && typeof a.setFullscreen === 'function' && typeof a.guard === 'function';
  return whole ? (app as DesktopApp) : null;
}

/** Whether the game can close the app it runs in (an app from 1.0.3 on; never in a browser). */
export function canQuit(win: Window = window): boolean {
  return typeof desktopApp(win)?.quit === 'function';
}

/** Closes the app (nothing in a browser or an older app, and never rejects: if it cannot close, the game goes on). */
export async function quitApp(win: Window = window): Promise<void> {
  try {
    await desktopApp(win)?.quit?.();
  } catch {
    // The app could not close (a permission it lacks, say): the player is still in the game.
  }
}

/** Tells the Windows app whether a run is on (nothing in a browser, and never throws: the run goes on either way). */
export function guardClose(on: boolean, win: Window = window): void {
  try {
    desktopApp(win)?.guard(on);
  } catch {
    // The bridge's own trouble: at worst closing does not ask.
  }
}

/**
 * Fired once on `window`, inside the Windows app only, when the game's first real screen (the title or the sign-in,
 * never the session's wait) is painted: the app's loading screen (plan «Pantalla de carga de la app de Windows»,
 * 2026-12-13) stays over the game until then.
 */
export const DESKTOP_READY_EVENT = 'galaxy-ready';

const announced = new WeakSet<Window>();

/** Tells the Windows app the game is on screen: once per page, two frames later so it is painted (nothing in a browser). */
export function announceReady(win: Window = window): void {
  if (!desktopApp(win) || announced.has(win)) return;
  announced.add(win);
  win.requestAnimationFrame(() => win.requestAnimationFrame(() => win.dispatchEvent(new Event(DESKTOP_READY_EVENT))));
}
