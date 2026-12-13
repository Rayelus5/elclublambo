import { useEffect, useState } from 'react';
import { copy } from '../copy/es';
import { Dialog } from '../ui/Dialog';
import { canQuit, quitApp } from './desktop';

// Leaving from the Windows app (plan «Salir del juego con Esc en la app de Windows», 2026-12-13): in full screen there
// was no way out but F11 first. On the title and sign-in screens, Esc asks «¿Salir del juego?» and «Salir» closes the
// app. It listens in capture, before anything acts on the key, and stays out of the way of whatever is on top: a
// dialog, the chat, a menu, an open list, a tour card or the app's own loading screen keep their Esc.

/** What sits on top and owns Esc while it is there. */
const ABOVE = '[role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"], [data-galaxy-scene]';

/** Esc asks before closing the Windows app (nothing in a browser or in an app that cannot close from the game). */
export function ExitPrompt() {
  const [asking, setAsking] = useState(false);
  const able = canQuit();

  useEffect(() => {
    if (!able) return;
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.repeat || document.querySelector(ABOVE)) return;
      setAsking(true);
    };
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  }, [able]);

  if (!asking) return null;
  const t = copy.exitApp;
  return (
    <Dialog title={t.title} role="alertdialog" onClose={() => setAsking(false)} className="confirm">
      <div className="modal-actions">
        <button type="button" className="lip pill" onClick={() => setAsking(false)} data-autofocus>
          {t.stay}
        </button>
        <button
          type="button"
          className="lip pill danger"
          onClick={() => {
            setAsking(false);
            void quitApp();
          }}
        >
          {t.leave}
        </button>
      </div>
    </Dialog>
  );
}
