// The waiting room (scaling spec, step 3; the owner's mock-up B of 2026-12-14, «claro y directo»). When the game is full
// it replaces the whole game (App), so no query and no live socket keep knocking. It listens on the queue socket for the
// position and the turn; the claim turns the turn into a pass, refreshes the ticket every minute (a ticket untouched
// for 3 min is a new arrival) and, after a 4409 (no place left), enters directly if there is room or gets a new place.
// Waiting room minors (2026-12-15): navigate lives in a ref (Back or Forward no longer cut the socket), a 4429 (a 4th
// tab) stops dialing and leaves the turn to the minute's claim, and the position is read out at most every 30 s.
import { type AdmissionClaim, type AdmissionEvent, type AdmissionLane, RECONNECT_NOW } from '@galaxy/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { type CSSProperties, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { ApiError, api } from '../api/client';
import { ME_KEY } from '../auth/useMe';
import { copy } from '../copy/es';
import { movedWait } from '../live/moved';
import { useUi } from '../state/ui';
import { Icon } from '../ui/Icon';
import { playTurn } from './sfx';

/** The position is read out to screen readers at most this often. */
export const ANNOUNCE_EVERY_MS = 30_000;
/** «¡TE TOCA!» stays this long before the game opens. */
export const ENTER_DELAY_MS = 1800;
/** The claim's beat while waiting: it keeps the ticket fresh and catches a turn the socket missed. */
export const CLAIM_EVERY_MS = 60_000;
const BACKOFF_MS = [1000, 2000, 4000, 8000, 10_000];

interface Place {
  position: number;
  /** The first position this screen heard: the radar's edge. */
  first: number;
  lane: AdmissionLane;
  eta: number | null;
}

const T = copy.waitingRoom;

/** The player's blip: from near the radar's edge (first position seen) to just outside the center disc (first in line). */
function blipDistance(position: number, first: number): number {
  return 0.54 + 0.32 * Math.min(1, position / Math.max(1, first));
}

export function WaitingRoom() {
  const qc = useQueryClient();
  const navigate = useNavigate();
  // useNavigate changes with every location: in the effect's deps it would cut the socket on Back or Forward.
  const go = useRef(navigate);
  useEffect(() => {
    go.current = navigate;
  }, [navigate]);
  const setQueued = useUi((s) => s.setQueued);
  const [place, setPlace] = useState<Place | null>(null);
  const [turn, setTurn] = useState(false);
  const [spoken, setSpoken] = useState('');
  const stop = useRef<() => void>(() => undefined);
  const lastSpoken = useRef<number | null>(null);

  // The position for screen readers: at once the first time, then at most every 30 s, always the latest.
  const position = place?.position ?? null;
  useEffect(() => {
    if (position === null) return;
    const now = Date.now();
    const wait = lastSpoken.current === null ? 0 : lastSpoken.current + ANNOUNCE_EVERY_MS - now;
    const say = () => {
      lastSpoken.current = Date.now();
      setSpoken(T.announcePosition(position));
    };
    if (wait <= 0) return say();
    const timer = window.setTimeout(say, wait);
    return () => window.clearTimeout(timer);
  }, [position]);

  // The tab says where the player is, and says it loud at the turn (a background tab hears nothing until a gesture has
  // woken the sound). DocumentTitle takes over again when the game comes back.
  useEffect(() => {
    document.title = `${turn ? T.tabTurn : T.title} | ${copy.brand}`;
  }, [turn]);

  useEffect(() => {
    let stopped = false;
    let socket: WebSocket | null = null;
    let retry: number | undefined;
    let enterTimer: number | undefined;
    let attempt = 0;
    let first: number | null = null;
    /** When the server last said «reconnect now» (live/moved.ts). */
    let lastMoved: number | null = null;

    const halt = () => {
      stopped = true;
      window.clearTimeout(retry);
      window.clearInterval(beat);
      const s = socket;
      socket = null;
      s?.close();
    };
    const enter = () => {
      if (stopped) return;
      halt();
      setTurn(true);
      playTurn();
      enterTimer = window.setTimeout(() => {
        setQueued(false);
        void qc.invalidateQueries();
      }, ENTER_DELAY_MS);
    };
    // No session any more (expired, revoked): the way in is Entrar, with nothing of the old session cached.
    const toEntrar = () => {
      halt();
      qc.clear();
      qc.setQueryData(ME_KEY, null);
      go.current('/entrar', { replace: true });
      setQueued(false);
    };
    const claim = async (): Promise<'admitted' | 'queued' | 'failed'> => {
      if (stopped) return 'failed';
      try {
        const r = await api<AdmissionClaim>('/admission/claim', { method: 'POST' });
        if (r.admitted) enter();
        return r.admitted ? 'admitted' : 'queued';
      } catch (e) {
        if (e instanceof ApiError && e.status === 401) toEntrar();
        return e instanceof ApiError && e.status === 409 ? 'queued' : 'failed';
      }
    };
    const redial = () => {
      retry = window.setTimeout(connect, BACKOFF_MS[Math.min(attempt++, BACKOFF_MS.length - 1)]);
    };
    const connect = () => {
      if (stopped) return;
      const s = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/galaxy/api/admission/ws`);
      socket = s;
      s.onopen = () => {
        attempt = 0;
      };
      s.onmessage = (m: MessageEvent<string>) => {
        let e: AdmissionEvent;
        try {
          e = JSON.parse(m.data) as AdmissionEvent;
        } catch {
          return;
        }
        if (e.type === 'admit') void claim();
        else if (e.type === 'position') {
          first ??= e.position;
          setPlace({ position: e.position, first, lane: e.lane, eta: e.etaMinutes });
        }
      };
      s.onclose = (c: CloseEvent) => {
        if (stopped || socket !== s) return;
        socket = null;
        if (c.code === 4401) return toEntrar();
        // A 4th tab of the same account: no socket for this one; the minute's claim still catches the turn.
        if (c.code === 4429) return;
        // The server handed its sockets to its new version (scaling step 4b): the signed ticket keeps the place, so
        // the screen listens again in a moment; a second «reconnect now» soon after waits like any drop.
        if (c.code === RECONNECT_NOW) {
          const wait = movedWait(lastMoved, Date.now());
          lastMoved = Date.now();
          if (wait === null) return redial();
          attempt = 0;
          retry = window.setTimeout(connect, wait);
          return;
        }
        // No place left (a long sleep): the claim enters if there is room, or gives a new place to listen to at once;
        // a failed claim waits like any other drop, so a struggling server is not hammered.
        if (c.code === 4409) {
          void claim().then((r) => {
            if (r === 'queued') connect();
            else if (r === 'failed') redial();
          });
          return;
        }
        redial();
      };
    };
    const beat = window.setInterval(() => void claim(), CLAIM_EVERY_MS);
    stop.current = halt;
    connect();
    return () => {
      halt();
      window.clearTimeout(enterTimer);
    };
  }, [qc, setQueued]);

  const leave = useMutation({
    mutationFn: () => api<void>('/auth/logout', { method: 'POST' }),
    onMutate: () => stop.current(),
    onSettled: () => {
      qc.clear();
      qc.setQueryData(ME_KEY, null);
      go.current('/entrar', { replace: true });
      setQueued(false);
    },
  });

  const d = place ? blipDistance(place.position, place.first) : 0.86;
  return (
    <div className={turn ? 'wr wr-turn' : 'wr'}>
      <div className="wr-sky" aria-hidden="true" />
      <header className="wr-top">
        <span className="wr-brand">{copy.brand}</span>
        <button type="button" className="wr-leave" onClick={() => leave.mutate()} disabled={leave.isPending}>
          <Icon name="exit" />
          <span>{T.leave}</span>
        </button>
      </header>
      <main className="wr-main">
        <h1 className="wr-title">{T.title}</h1>
        <p className="wr-lead">{T.lead}</p>
        <div className="wr-radar" aria-hidden="true">
          <span className="wr-ring wr-ring-1" />
          <span className="wr-ring wr-ring-2" />
          <span className="wr-cross" />
          <span className="wr-sweep" />
          {[1, 2, 3, 4, 5].map((n) => (
            <span key={n} className={`wr-blip wr-blip-${n}`} />
          ))}
          <span className="wr-me" style={{ '--wr-d': d } as CSSProperties}>
            <span className="wr-me-dot" />
            <span className="wr-me-tag">{T.you}</span>
          </span>
          <div className="wr-core">
            {turn ? (
              <span className="wr-core-turn">
                {T.turn[0]}
                <br />
                {T.turn[1]}
              </span>
            ) : (
              <>
                <span className="wr-core-label">{T.position}</span>
                <span className="wr-core-num">{place?.position ?? ''}</span>
              </>
            )}
          </div>
        </div>
        <div className="wr-pills">
          {turn ? (
            <span className="wr-pill wr-pill-go">
              <span className="wr-spin" aria-hidden="true" />
              {T.entering}
            </span>
          ) : (
            <>
              {place?.eta != null && (
                <span className="wr-pill">
                  <Icon name="clock" />
                  {T.eta(place.eta)}
                </span>
              )}
              {place?.lane === 'vip' && (
                <span className="wr-pill wr-pill-vip">
                  <Icon name="starOn" />
                  {T.vip}
                </span>
              )}
            </>
          )}
        </div>
        <p className={turn ? 'wr-bell wr-gone' : 'wr-bell'} aria-hidden={turn}>
          <Icon name="bell" />
          {T.bell}
        </p>
      </main>
      <footer className="wr-tips">
        <span className="wr-tips-title">{T.tipsTitle}</span>
        <div className="wr-tips-row">
          {T.tips.map((tip) => (
            <span key={tip} className="wr-tip">{`"${tip}"`}</span>
          ))}
        </div>
      </footer>
      <p className="sr-only" role="status" aria-live="polite">
        {turn ? T.announce : spoken}
      </p>
    </div>
  );
}
