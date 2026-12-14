import { type Activity, type ChatMessage, type FriendsView, type LiveEvent, type LiveNotice, type NoticeMode, RECONNECT_NOW, type RoomInvite, type RunResult } from '@galaxy/shared';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { create } from 'zustand';
import { FRIEND_ACTION_KEY, FRIENDS_KEY, refreshFriends, setPresence } from '../api/friends';
import { ROOMS_KEY, setMyRoom } from '../api/rooms';
import { onPurchaseDelivered } from '../api/shop';
import { CHAT_KEY } from '../api/chat';
import { modLiveChat, modLiveReport, useModLive } from '../api/moderation';
import { CLANS_KEY } from '../api/clans';
import { MAILBOX_KEY } from '../api/mail';
import { TRADES_KEY } from '../api/trades';
import { useMe } from '../auth/useMe';
import { isChatEvent, onChatEvent } from '../chat/live';
import { retryDelay } from '../chat/useChatSocket';
import { movedWait } from './moved';
import { useUi } from '../state/ui';
import { applyNotice } from './notices';

// The live socket (multiplayer plan, phase 3): open while signed in, anywhere in the game. It says hello with the
// friends list, pushes their presence and every change to it, and carries what I am doing now (the screen I am on, or
// the run and its layer, which the arena reports). A dropped socket comes back after 1, 2, 4… seconds; without a
// session or from another origin it stops.
//
// Plan «amigos en vivo» (2026-12-12): a socket that went quiet without closing (a laptop that slept, a network that
// changed) swallowed its player's news until a reload, so every 20 s, and as soon as the tab is shown again or the
// network is back, it asks «are you there?» and one that does not answer in 10 s is replaced. A tab replaced by a newer
// one (4008) waits quietly and comes back when the player uses it again. Plan «pulir los detalles» (same day): its
// question says whether the tab is hidden (a fourth tab closes a hidden one first); a replaced tab on screen in another
// window comes back when it is focused or a key or a click lands in it; the network coming back cuts a reconnect's wait
// short; and back after a drop, what the friends list says happened meanwhile (a request accepted, a new one) is told.
//
// What arrives that a player should notice (a request, an acceptance, an invite to a room, being taken out of mine,
// and (real-time notices plan) a trade, a sale, a mail, my clan, an achievement) goes to the toasts, unless the player
// chose «Silencio»; what it touches is read again either way. During a run the toasts wait for it to end, and an invite
// that arrives then is dropped (joining would end the run).

const FINAL = new Set([4401, 4403, 4008]);
/** Replaced by a newer tab of the same account. */
const REPLACED = 4008;
const PING = JSON.stringify({ type: 'ping' });
/** The same from a hidden tab: the server closes it first when a fourth tab of the account opens. */
const PING_HIDDEN = JSON.stringify({ type: 'ping', hidden: true });
/** How often the socket asks «are you there?». */
export const LIVE_BEAT_MS = 20_000;
/** How long it waits for any answer to that before it replaces the socket. */
export const LIVE_ANSWER_MS = 10_000;

export type LiveToast =
  | { id: number; kind: 'request' | 'accepted' | 'declined'; username: string }
  | { id: number; kind: 'invite'; username: string; invite: RoomInvite }
  | { id: number; kind: 'kicked' | 'closed' | 'updated'; username: string }
  /** A group run I had left ended (phase 6c): what it paid me. */
  | { id: number; kind: 'coopResult'; username: string; result: RunResult }
  /** Something happened to me elsewhere (real-time notices plan): a trade, a sale, a mail, my clan, an achievement. */
  | { id: number; kind: 'notice'; username: string; notice: LiveNotice }
  /** A chat message I am not reading (the owner's chat asks, 2026-11-14): who, where and what; `n` that came together. */
  | { id: number; kind: 'chat'; username: string; message: ChatMessage; mention: boolean; n: number }
  /** New messages in Comunidad while it is closed (only when the player asked for its notices). */
  | { id: number; kind: 'chatHead'; username: string; n: number };
type WithoutId<T> = T extends unknown ? Omit<T, 'id'> : never;
type NewToast = WithoutId<LiveToast>;

type LiveState = {
  connected: boolean;
  /** It was connected and dropped (coming back now): the chat says «Reconectando». */
  dropped: boolean;
  /** The arena's report (a run and its layer); null: the screen decides. */
  run: { layer: number } | null;
  toasts: LiveToast[];
  /** The result open on screen (a group run I had left), or null. */
  shownResult: RunResult | null;
  /** The mailbox opened from a notice. */
  shownMail: boolean;
  setRun: (run: { layer: number } | null) => void;
  dismiss: (id: number) => void;
};

let toastId = 0;
export const useLive = create<LiveState>((set) => ({
  connected: false,
  dropped: false,
  run: null,
  toasts: [],
  shownResult: null,
  shownMail: false,
  setRun: (run) => set({ run }),
  dismiss: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
}));

/** How many toasts wait at most (three show at a time; the oldest beyond it are dropped). */
const QUEUE = 8;

/** A toast in the queue, unless the player silenced notices; an invite during a run is dropped (joining would end it). */
export function pushToast(toast: NewToast, mode: NoticeMode = 'sound'): void {
  if (mode === 'off') return;
  if (toast.kind === 'invite' && useLive.getState().run) return;
  // A busy chat never piles up notices: what comes from the same channel joins the one waiting (its count grows, the
  // newest message shows); a mention keeps its own.
  if (toast.kind === 'chat' || toast.kind === 'chatHead') {
    const same = useLive.getState().toasts.find((x) =>
      toast.kind === 'chatHead' ? x.kind === 'chatHead' : x.kind === 'chat' && !x.mention && !toast.mention && x.message.channel === toast.message.channel,
    );
    if (same) {
      useLive.setState((s) => ({ toasts: s.toasts.map((x) => (x.id === same.id ? ({ ...toast, id: same.id, n: (same as { n: number }).n + toast.n } as LiveToast) : x)) }));
      return;
    }
  }
  useLive.setState((s) => ({ toasts: [...s.toasts.slice(-(QUEUE - 1)), { ...toast, id: ++toastId } as LiveToast] }));
}

/** A request answered, cancelled or gone (the socket says so, or I answered it anywhere): its toast stops offering it. */
export function dropRequestToasts(username: string): void {
  const name = username.toLowerCase();
  useLive.setState((s) => ({ toasts: s.toasts.filter((x) => !(x.kind === 'request' && x.username.toLowerCase() === name)) }));
}

/**
 * What happened to my friends while my socket was gone, from the list before and the hello's list after: a request I
 * had sent that is now a friendship, and a request to me that is new. A request of mine that is simply gone is not
 * told: I may have cancelled it myself in another tab.
 */
export function missedWhileAway(before: FriendsView, after: FriendsView): NewToast[] {
  const has = (list: readonly { username: string }[], name: string) => list.some((x) => x.username.toLowerCase() === name.toLowerCase());
  const accepted = before.outgoing.filter((o) => has(after.friends, o.username)).map((o): NewToast => ({ kind: 'accepted', username: o.username }));
  const asked = after.incoming.filter((i) => !has(before.incoming, i.username)).map((i): NewToast => ({ kind: 'request', username: i.username }));
  return [...accepted, ...asked];
}

/** What the screen says I am doing (the arena's report wins). */
function activityOf(path: string): Activity {
  return path.startsWith('/incursion') ? 'hangar' : 'hub';
}

export function LiveConnection() {
  const me = useMe().data;
  return me ? <LiveSocket key={me.id} /> : null;
}

function LiveSocket() {
  const qc = useQueryClient();
  const path = useLocation().pathname;
  const navigate = useNavigate();
  const go = useRef(navigate);
  useEffect(() => {
    go.current = navigate;
  }, [navigate]);
  const run = useLive((s) => s.run);
  const socket = useRef<WebSocket | null>(null);
  const doing = run ? JSON.stringify({ type: 'activity', activity: 'run', layer: run.layer }) : JSON.stringify({ type: 'activity', activity: activityOf(path) });
  const latest = useRef(doing);
  // The chat channel open on screen (the server sends Comunidad in full only to who has it open).
  const chat = JSON.stringify({ type: 'chat', open: useUi((s) => s.chat) });
  const latestChat = useRef(chat);
  // Moderation open on screen (staff only: the server ignores it from anyone else).
  const mod = JSON.stringify({ type: 'mod', open: useModLive((s) => s.open) });
  const latestMod = useRef(mod);

  // A request I answer anywhere (the sheet, a profile, its own toast) stops being offered by its toast.
  useEffect(
    () =>
      qc.getMutationCache().subscribe((e) => {
        if (e.type !== 'updated' || e.action.type !== 'success' || e.mutation.options.mutationKey?.[0] !== FRIEND_ACTION_KEY[0]) return;
        const vars = e.mutation.state.variables as { username?: string } | undefined;
        if (vars?.username) dropRequestToasts(vars.username);
      }),
    [qc],
  );

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let beat: ReturnType<typeof setInterval> | undefined;
    let silence: ReturnType<typeof setTimeout> | undefined;
    let attempt = 0;
    let stopped = false;
    let replaced = false;
    /** When the server last said «reconnect now» (moved.ts). */
    let lastMoved: number | null = null;
    /** A hello already came on some socket: the next ones are comebacks, and say what happened meanwhile. */
    let greeted = false;
    /** The next try after a drop, a while from now. */
    const retry = () => {
      timer = setTimeout(() => {
        timer = undefined;
        connect();
      }, retryDelay(attempt++));
    };
    const heard = () => {
      clearTimeout(silence);
      silence = undefined;
    };
    // No answer: this socket is gone without saying so. A new one says hello with everything as it is now.
    const stale = () => {
      silence = undefined;
      const s = socket.current;
      if (!s) return;
      s.onclose = null;
      s.onmessage = null;
      s.close();
      socket.current = null;
      clearInterval(beat);
      useLive.setState({ connected: false, dropped: true });
      retry();
    };
    const check = () => {
      const s = socket.current;
      if (!s || s.readyState !== WebSocket.OPEN || silence) return;
      s.send(document.visibilityState === 'hidden' ? PING_HIDDEN : PING);
      silence = setTimeout(stale, LIVE_ANSWER_MS);
    };
    // The tab is shown again, or the network is back: a replaced tab comes back; any other checks its socket now.
    const wake = () => {
      if (stopped) return;
      if (replaced) {
        if (document.visibilityState !== 'visible') return;
        replaced = false;
        attempt = 0;
        // Another tab of the account was live meanwhile and told the news: its hello is not a comeback.
        greeted = false;
        connect();
        return;
      }
      check();
    };
    // The network is back: a reconnect waiting its turn goes now.
    const online = () => {
      if (!stopped && !replaced && !socket.current && timer !== undefined) {
        clearTimeout(timer);
        timer = undefined;
        attempt = 0;
        connect();
        return;
      }
      wake();
    };
    // A key or a click in a replaced tab that is on screen (in another window it never changes visibility).
    const used = () => {
      if (replaced) wake();
    };
    const connect = () => {
      const s = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/galaxy/api/live/ws`);
      socket.current = s;
      s.onopen = () => {
        attempt = 0;
        clearInterval(beat);
        beat = setInterval(check, LIVE_BEAT_MS);
        useLive.setState({ connected: true, dropped: false });
        s.send(latest.current);
        s.send(latestChat.current);
        if (useModLive.getState().open) s.send(latestMod.current);
        // A tab opened in the background says so now, not at its first beat: a fourth tab closes it first.
        if (document.visibilityState === 'hidden') check();
      };
      // The player's choice for notices (the friends view carries it; with sound until it is known).
      const mode = (): NoticeMode => qc.getQueryData<FriendsView>(FRIENDS_KEY)?.prefs.notices ?? 'sound';
      const toast = (t: NewToast) => pushToast(t, mode());
      s.onmessage = (e: MessageEvent) => {
        heard();
        let event: LiveEvent;
        try {
          event = JSON.parse(String(e.data)) as LiveEvent;
        } catch {
          return;
        }
        if (event.type === 'hello') {
          const before = qc.getQueryData<FriendsView>(FRIENDS_KEY);
          qc.setQueryData(FRIENDS_KEY, event.friends);
          if (greeted && before) for (const missed of missedWhileAway(before, event.friends)) toast(missed);
          greeted = true;
          // Back after a drop: what may have changed meanwhile is read again where it shows.
          for (const key of [TRADES_KEY, MAILBOX_KEY, [...CLANS_KEY, 'mine'], CHAT_KEY]) void qc.invalidateQueries({ queryKey: key });
        }
        else if (event.type === 'presence') setPresence(qc, event.username, event.presence);
        else if (event.type === 'friends') {
          refreshFriends(qc);
          if (event.reason !== 'request') dropRequestToasts(event.username);
          if (event.reason === 'request' || event.reason === 'accepted' || event.reason === 'declined') toast({ kind: event.reason, username: event.username });
        } else if (event.type === 'room') {
          setMyRoom(qc, event.room);
          // The leader launched: whoever is elsewhere (not in a run) goes to the room, which is the run now.
          if (event.room?.run && !useLive.getState().run && !window.location.pathname.endsWith('/incursion')) void go.current('/incursion');
          if (!event.room && event.why) toast({ kind: event.why, username: '' });
          // Closed by an update: the rooms are read again now, and that answer drops the cookie that still points at
          // the old server, so the next «Crear sala» reaches the new one the first time.
          if (!event.room && event.why === 'updated') void qc.invalidateQueries({ queryKey: ROOMS_KEY });
        } else if (event.type === 'invite') toast({ kind: 'invite', username: event.invite.from, invite: event.invite });
        else if (event.type === 'coopResult') toast({ kind: 'coopResult', username: '', result: event.result });
        else if (event.type === 'notice') {
          applyNotice(qc, event.notice);
          toast({ kind: 'notice', username: '', notice: event.notice });
        }
        else if (isChatEvent(event)) onChatEvent(qc, event, mode());
        else if (event.type === 'modChat') modLiveChat(event.channel);
        else if (event.type === 'modReport') modLiveReport();
        else if (event.type === 'purchase') {
          // A purchase of the shop delivered (shop and lab plan, F5): its wallet everywhere, and the purchase itself
          // for the payment dialog waiting on it.
          onPurchaseDelivered(qc, event.purchase);
        }
      };
      s.onclose = (e: CloseEvent) => {
        if (socket.current !== s) return;
        socket.current = null;
        clearInterval(beat);
        heard();
        // «Reconnect now» (scaling step 4b): the server handed its sockets to its new version, so the next one opens in
        // a moment (moved.ts), with no back-off and no «reconnecting» shown; a second one soon after waits as any drop.
        const moved = e.code === RECONNECT_NOW;
        const wait = moved ? movedWait(lastMoved, Date.now()) : null;
        if (moved) lastMoved = Date.now();
        useLive.setState({ connected: false, dropped: !stopped && wait === null && !FINAL.has(e.code) });
        replaced = e.code === REPLACED;
        if (stopped || FINAL.has(e.code)) return;
        if (wait !== null) {
          attempt = 0;
          timer = setTimeout(() => {
            timer = undefined;
            connect();
          }, wait);
          return;
        }
        retry();
      };
    };
    connect();
    document.addEventListener('visibilitychange', wake);
    window.addEventListener('online', online);
    window.addEventListener('focus', wake);
    window.addEventListener('keydown', used);
    window.addEventListener('pointerdown', used);
    return () => {
      stopped = true;
      clearTimeout(timer);
      clearInterval(beat);
      heard();
      document.removeEventListener('visibilitychange', wake);
      window.removeEventListener('online', online);
      window.removeEventListener('focus', wake);
      window.removeEventListener('keydown', used);
      window.removeEventListener('pointerdown', used);
      // Its close arrives later, maybe after a new socket opened (React's double mount): it must not touch that one.
      const s = socket.current;
      if (s) {
        s.onclose = null;
        s.onmessage = null;
        s.close();
      }
      socket.current = null;
      useLive.setState({ connected: false, dropped: false });
    };
  }, [qc]);

  // What I am doing, each time it changes (and for the next connection's first message).
  useEffect(() => {
    latest.current = doing;
    const s = socket.current;
    if (s && s.readyState === WebSocket.OPEN) s.send(doing);
  }, [doing]);

  useEffect(() => {
    latestChat.current = chat;
    const s = socket.current;
    if (s && s.readyState === WebSocket.OPEN) s.send(chat);
  }, [chat]);

  useEffect(() => {
    if (latestMod.current === mod) return;
    latestMod.current = mod;
    const s = socket.current;
    if (s && s.readyState === WebSocket.OPEN) s.send(mod);
  }, [mod]);

  return null;
}
