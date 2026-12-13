import { useSyncExternalStore } from 'react';
import { DESKTOP_FULLSCREEN_EVENT, desktopApp } from './desktop';

// Full screen from Ajustes › Pantalla (galaxysurvivor.es plan, PR 3). In full screen the browser takes Escape to leave
// it, so we ask for the keyboard lock on Escape (Chrome and Edge): a press reaches the game, which pauses the run, and
// holding it leaves full screen. Without the lock (Firefox), Escape leaves at once, and the arena pauses when full
// screen ends (ArenaScreen listens to fullscreenchange).
// Inside the Windows app (plan «Galaxy Survivor para Windows»), full screen is the app window's own, through its bridge
// (desktop.ts): Escape always reaches the game there, and F11 in the shell changes it too, which the bridge announces.

/** The keyboard lock (Chrome and Edge; not in the DOM types yet). */
type LockingNavigator = Navigator & { keyboard?: { lock?: (codes: string[]) => Promise<void>; unlock?: () => void } };

/** The app window's full screen as last heard (it opens in full screen until the bridge says otherwise). */
let appOn = true;
const appListeners = new Set<() => void>();

function setAppOn(on: boolean) {
  if (on === appOn) return;
  appOn = on;
  appListeners.forEach((l) => l());
}

/** True when this browser lets the page go full screen, or the game runs in the Windows app. */
export function fullscreenAvailable(doc: Document = document): boolean {
  if (desktopApp()) return true;
  return doc.fullscreenEnabled === true && typeof doc.documentElement.requestFullscreen === 'function';
}

/** True while the page is in full screen (the browser's). */
export function isFullscreen(doc: Document = document): boolean {
  return Boolean(doc.fullscreenElement);
}

/** Enters full screen (from a click: browsers ask for a gesture), then locks Escape for the game. Never throws. */
export async function enterFullscreen(doc: Document = document): Promise<void> {
  const app = desktopApp();
  if (app) return setApp(app.setFullscreen(true));
  try {
    if (!doc.fullscreenElement) await doc.documentElement.requestFullscreen({ navigationUI: 'hide' });
    await (navigator as LockingNavigator).keyboard?.lock?.(['Escape']);
  } catch {
    // Refused (no gesture, a policy): nothing changes and the switch stays as the browser says.
  }
}

/** Leaves full screen and gives Escape back to the browser. Never throws. */
export async function exitFullscreen(doc: Document = document): Promise<void> {
  const app = desktopApp();
  if (app) return setApp(app.setFullscreen(false));
  try {
    (navigator as LockingNavigator).keyboard?.unlock?.();
    if (doc.fullscreenElement) await doc.exitFullscreen();
  } catch {
    // Already out.
  }
}

/** The app window's answer, once it comes (a refusal leaves the switch as it was). */
async function setApp(answer: Promise<boolean>): Promise<void> {
  try {
    setAppOn((await answer) === true);
  } catch {
    // The window stays as it was.
  }
}

function subscribe(listener: () => void): () => void {
  const fromApp = (e: Event) => setAppOn((e as CustomEvent<unknown>).detail === true);
  document.addEventListener('fullscreenchange', listener);
  window.addEventListener(DESKTOP_FULLSCREEN_EVENT, fromApp);
  appListeners.add(listener);
  // Inside the app, ask the window how it is now (the player may have changed it before this screen opened).
  const app = desktopApp();
  if (app) void setApp(app.fullscreen());
  return () => {
    document.removeEventListener('fullscreenchange', listener);
    window.removeEventListener(DESKTOP_FULLSCREEN_EVENT, fromApp);
    appListeners.delete(listener);
  };
}

/** Whether the game is in full screen now, kept current however it changes (the switch, Esc held, F11). */
export function useFullscreen(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => (desktopApp() ? appOn : isFullscreen()),
    () => false,
  );
}
