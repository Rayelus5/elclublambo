// The waiting room's heartbeat (scaling spec, step 3). A pass (gs_adm, 30 min) is renewed only by a request that carries
// it in its last 15 min, and an idle tab (the station works by itself) sends none: its pass would lapse, and after a
// deploy with the game full the player would land in the waiting room. One HEAD every 5 min with the cookies, and one
// when the tab comes back, keep it alive. The health route is always open, so the beat never queues anyone.

export const HEARTBEAT_MS = 300_000;

const beat = () => void fetch('/galaxy/api/health', { method: 'HEAD', credentials: 'same-origin' }).catch(() => undefined);

/** Starts the heartbeat; returns its stop. */
export function startHeartbeat(send: () => void = beat): () => void {
  const timer = window.setInterval(send, HEARTBEAT_MS);
  const onVisible = () => {
    if (document.visibilityState === 'visible') send();
  };
  document.addEventListener('visibilitychange', onVisible);
  return () => {
    window.clearInterval(timer);
    document.removeEventListener('visibilitychange', onVisible);
  };
}
