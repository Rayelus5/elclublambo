// The Windows app's loading screen (plan «Pantalla de carga de la app de Windows», 2026-12-13) covers the game while it
// boots. The session's wait shows only the Splash, so the game is ready for the player once that wait is over.
import { useEffect } from 'react';
import { useMe } from '../auth/useMe';
import { announceReady } from './desktop';

/** Tells the Windows app the game's first real screen is up (nothing in a browser). */
export function ReadySignal(): null {
  const { isPending } = useMe();
  useEffect(() => {
    if (!isPending) announceReady();
  }, [isPending]);
  return null;
}
