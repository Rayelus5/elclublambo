import { type Activity, type ChatChannel, type LiveEvent, type Presence, RECONNECT_NOW } from '@galaxy/shared';
import type { WebSocket } from 'ws';

// The live socket's side on the server (multiplayer plan, phase 3): who is connected right now, what each account is
// doing (its presence) and pushing what changes to the accounts it concerns. The beta runs one container, so this is
// memory (a deploy drops every socket and the clients reconnect). An account is online while it has a socket; it
// goes offline a few seconds after its last one closes (a reload does not flicker). Its friends learn each change;
// whom to tell and whether the account hides its status are asked of the database through `deps`.
//
// A socket must stay honest (plan «amigos en vivo», 2026-12-12): one silent for three ping rounds in a row (a laptop
// that slept, a network that changed) is dropped instead of swallowing its player's events and keeping them «online»;
// and the client may ask «are you there?» (`ping`) at any moment and hears `pong` at once. Two silent rounds are
// forgiven: a protocol pong lost on the way (a proxy) or a hidden tab whose own ping comes once a minute (a throttled
// timer can leave two rounds in a row without it). A fourth tab of an account closes another (4008), never the one in
// use if there is a better pick (plan «pulir los detalles»): first one that stopped answering, then a hidden tab (its
// own pings say so), then the one heard from longest ago.

const MAX_BUFFERED = 1_000_000;
const PING_MS = 25_000;
/** Silent rounds in a row that drop a socket. */
const SILENT_ROUNDS = 3;
/** A reload or a dropped connection inside this window does not tell the friends "offline". */
const OFFLINE_GRACE_MS = 8_000;
export const LIVE_SOCKETS_PER_ACCOUNT = 3;
const SOCKETS_TOTAL = 5000;
/** Messages a socket may send per second (activity changes): more closes it with 4429. */
const MESSAGES_PER_SECOND = 10;
/** The client's «are you there?», answered here, before any route sees it. */
const PING = JSON.stringify({ type: 'ping' });
/** The same from a hidden tab: the first to close when a fourth one opens. */
const PING_HIDDEN = JSON.stringify({ type: 'ping', hidden: true });
const PONG = JSON.stringify({ type: 'pong' } satisfies LiveEvent);

interface Client {
  socket: WebSocket;
  accountId: string;
  username: string;
  sessionId: string;
  /** A token bucket for incoming messages. */
  tokens: number;
  at: number;
  /** Heard from since the last ping round (a pong or any message), and the silent rounds in a row before it. */
  alive: boolean;
  silent: number;
  /** Its last «are you there?» came from a hidden tab. */
  hidden: boolean;
  /** When it last sent a message (its own pings included; the protocol's pongs come even from hidden tabs). */
  heardAt: number;
}

/** Which of an account's sockets a new one closes: one that stopped answering, a hidden tab, the longest unheard. */
function evictee(mine: readonly Client[]): Client {
  const rank = (c: Client) => (!c.alive || c.silent > 0 ? 0 : c.hidden ? 1 : 2);
  // Ties keep the oldest first (a stable sort over the order they joined).
  return [...mine].sort((x, y) => rank(x) - rank(y) || x.heardAt - y.heardAt)[0]!;
}

export interface LiveHubDeps {
  /** The accepted friends of an account. */
  friendsOf: (accountId: string) => Promise<string[]>;
  /** Whether an account shows its status to its friends. */
  showsStatus: (accountId: string) => Promise<boolean>;
  /** The room an account is in (plan phase 5): its size, and its code when friends may join it. */
  roomOf?: (accountId: string) => { size: number; max: number; code?: string } | null;
  now?: () => number;
  log?: { error: (obj: object, msg: string) => void };
  /**
   * Once this color has moved its sockets (a drain), where what it still tells goes: to the active color through
   * Postgres (live-bridge.ts; blue/green minors M3, 2026-12-15). Without it, those notices reach nobody.
   */
  forward?: (to: string[], event: LiveEvent) => void;
}

type Doing = { activity: Activity; layer?: number; room?: { size: number; max: number } };

export class LiveHub {
  private readonly clients = new Set<Client>();
  private readonly doing = new Map<string, Doing>();
  /** The chat channel each account has open on screen (the owner's chat asks, 2026-11-14). */
  private readonly chatOpen = new Map<string, ChatChannel>();
  /** Staff with moderation open on screen (they hear every new message and report). */
  private readonly modOpen = new Set<string>();
  private readonly names = new Map<string, string>();
  private readonly leaving = new Map<string, NodeJS.Timeout>();
  /** The drain handed every socket to the other color (scaling step 4b): nobody is told anyone left. */
  private moved = false;
  private readonly ping: NodeJS.Timeout;
  private readonly now: () => number;

  constructor(private readonly deps: LiveHubDeps) {
    this.now = deps.now ?? Date.now;
    this.ping = setInterval(() => {
      for (const c of [...this.clients]) {
        c.silent = c.alive ? 0 : c.silent + 1;
        if (c.silent >= SILENT_ROUNDS) {
          this.remove(c);
          c.socket.terminate();
          continue;
        }
        c.alive = false;
        if (c.socket.readyState === c.socket.OPEN) c.socket.ping();
      }
    }, PING_MS);
    this.ping.unref();
  }

  /** A new socket of a signed-in account. `onMessage` receives its messages once the rate allows them. */
  add(socket: WebSocket, who: { accountId: string; username: string; sessionId: string }, onMessage: (raw: string) => void): void {
    if (this.moved) {
      socket.close(RECONNECT_NOW, 'moved');
      return;
    }
    if (this.clients.size >= SOCKETS_TOTAL) {
      socket.close(1013, 'busy');
      return;
    }
    const mine = [...this.clients].filter((c) => c.accountId === who.accountId);
    if (mine.length >= LIVE_SOCKETS_PER_ACCOUNT) {
      const out = evictee(mine);
      this.clients.delete(out);
      out.socket.close(4008, 'too many');
    }
    const wasOnline = this.isOnline(who.accountId);
    const client: Client = { socket, ...who, tokens: MESSAGES_PER_SECOND, at: this.now(), alive: true, silent: 0, hidden: false, heardAt: this.now() };
    this.clients.add(client);
    this.names.set(who.accountId, who.username);
    const pendingOffline = this.leaving.get(who.accountId);
    if (pendingOffline) {
      clearTimeout(pendingOffline);
      this.leaving.delete(who.accountId);
    } else if (!wasOnline) void this.announce(who.accountId);
    socket.on('pong', () => {
      client.alive = true;
    });
    socket.on('message', (data: Buffer | string) => {
      client.alive = true;
      const t = this.now();
      client.tokens = Math.min(MESSAGES_PER_SECOND, client.tokens + ((t - client.at) / 1000) * MESSAGES_PER_SECOND);
      client.at = t;
      if (client.tokens < 1) {
        this.remove(client);
        socket.close(4429, 'rate');
        return;
      }
      client.tokens -= 1;
      client.heardAt = t;
      const raw = typeof data === 'string' ? data : data.toString('utf8');
      if (raw === PING || raw === PING_HIDDEN) {
        client.hidden = raw === PING_HIDDEN;
        if (socket.readyState === socket.OPEN) socket.send(PONG);
        return;
      }
      onMessage(raw);
    });
    socket.on('close', () => this.remove(client));
    socket.on('error', () => this.remove(client));
  }

  /** `now`: the account chose to go (signed out), so no grace: offline at once when no other socket is left. */
  private remove(client: Client, now = false): void {
    if (!this.clients.delete(client)) return;
    if (this.moved) return;
    const id = client.accountId;
    if (this.isOnline(id)) return;
    const gone = () => {
      this.leaving.delete(id);
      if (this.isOnline(id)) return;
      this.doing.delete(id);
      this.chatOpen.delete(id);
      this.modOpen.delete(id);
      void this.announce(id);
    };
    if (now) {
      clearTimeout(this.leaving.get(id));
      gone();
      return;
    }
    if (this.leaving.has(id)) return;
    const timer = setTimeout(gone, OFFLINE_GRACE_MS);
    timer.unref();
    this.leaving.set(id, timer);
  }

  /** Every account online now (plan «escáner pro», part F: the admin's «Conectados ahora»). */
  onlineIds(): Set<string> {
    const out = new Set(this.leaving.keys());
    for (const c of this.clients) out.add(c.accountId);
    return out;
  }

  isOnline(accountId: string): boolean {
    for (const c of this.clients) if (c.accountId === accountId) return true;
    return this.leaving.has(accountId);
  }

  /** What an account is doing, as anyone allowed to see it would (the caller checks it may). */
  presenceOf(accountId: string): Presence {
    if (!this.isOnline(accountId)) return { status: 'offline' };
    const d = this.doing.get(accountId) ?? { activity: 'hub' as const };
    // In a room's lobby (not yet in its run): «in a room, 2/4».
    const room = d.activity === 'run' ? null : (this.deps.roomOf?.(accountId) ?? null);
    if (room) return { status: 'online', activity: 'room', room };
    return { status: 'online', activity: d.activity, ...(d.layer ? { layer: d.layer } : {}), ...(d.room ? { room: d.room } : {}) };
  }

  /** The account says what it is doing now; its friends learn it when it changed. */
  setActivity(accountId: string, doing: Doing): void {
    const before = JSON.stringify(this.doing.get(accountId) ?? null);
    this.doing.set(accountId, doing);
    if (JSON.stringify(doing) !== before) void this.announce(accountId);
  }

  /** The chat channel an account has open now (null: its chat is closed, or it is offline). */
  setChatOpen(accountId: string, channel: ChatChannel | null): void {
    if (channel) this.chatOpen.set(accountId, channel);
    else this.chatOpen.delete(accountId);
  }

  chatOpenOf(accountId: string): ChatChannel | null {
    return this.chatOpen.get(accountId) ?? null;
  }

  /** Staff open or close moderation (the caller checks the account is staff). */
  setModOpen(accountId: string, open: boolean): void {
    if (open) this.modOpen.add(accountId);
    else this.modOpen.delete(accountId);
  }

  modWatchers(): string[] {
    return [...this.modOpen];
  }

  /**
   * Tells an account's friends its presence (offline when it hides its status). Never rejects: it runs from timers
   * and sockets with nobody waiting, and a database that cannot answer (a pool out of connections, load test
   * 2026-12-14) must cost a presence dot, not the whole server.
   */
  async announce(accountId: string): Promise<void> {
    // Once moved, this color's players are connected on the active one, which owns their presence: an «offline» from
    // here would reach their friends through the bridge (review of 2026-12-15).
    if (this.moved) return;
    const username = this.names.get(accountId);
    if (!username) return;
    try {
      const [friends, shows] = await Promise.all([this.deps.friendsOf(accountId), this.deps.showsStatus(accountId)]);
      const presence: Presence = shows ? this.presenceOf(accountId) : { status: 'offline' };
      for (const f of friends) this.send(f, { type: 'presence', username, presence });
    } catch (err) {
      this.deps.log?.error({ err: (err as Error)?.name ?? 'Error' }, 'presence_failed');
    }
  }

  /** Pushes an event to every socket of an account. */
  send(accountId: string, event: LiveEvent): void {
    this.sendMany([accountId], event);
  }

  /** Pushes one event to every socket of these accounts (a mail to many), serialized once; forwarded once moved. */
  sendMany(accountIds: Iterable<string>, event: LiveEvent): void {
    const to = new Set(accountIds);
    if (to.size === 0) return;
    if (this.moved) {
      this.deps.forward?.([...to], event);
      return;
    }
    this.push(to, event);
  }

  /** What another color forwarded (live-bridge.ts): to the sockets here, never forwarded again. */
  deliver(accountIds: Iterable<string>, event: LiveEvent): void {
    if (this.moved) return;
    const to = new Set(accountIds);
    if (to.size > 0) this.push(to, event);
  }

  private push(to: Set<string>, event: LiveEvent): void {
    const data = JSON.stringify(event);
    for (const c of this.clients) {
      if (!to.has(c.accountId) || c.socket.readyState !== c.socket.OPEN) continue;
      if (c.socket.bufferedAmount > MAX_BUFFERED) {
        this.clients.delete(c);
        c.socket.terminate();
        continue;
      }
      c.socket.send(data);
    }
  }

  /** How many sockets are open now (the live statistics). */
  size(): number {
    return this.clients.size;
  }

  /** How many accounts are connected now. */
  online(): number {
    return new Set([...this.clients].map((c) => c.accountId)).size;
  }

  /** Closes every socket of an account (4401: its sessions ended: a ban, closed sessions). */
  dropAccount(accountId: string): void {
    for (const c of [...this.clients]) {
      if (c.accountId !== accountId) continue;
      this.clients.delete(c);
      c.socket.close(4401, 'session');
    }
  }

  /** Closes the sockets opened with one session (its logout). */
  dropSession(sessionId: string): void {
    for (const c of [...this.clients]) {
      if (c.sessionId !== sessionId) continue;
      // Signing out frees the waiting room's seat at once (review of 2026-12-15): it must not stay «online» 8 s more.
      this.remove(c, true);
      c.socket.close(4401, 'session');
    }
  }

  /**
   * The drain (scaling step 4b): every socket closes with «reconnect now» and reopens on the new color, which tells the
   * friends anything that changed. Here nobody goes offline: the grace timers stop and nothing is announced.
   */
  moveAll(): void {
    this.moved = true;
    for (const t of this.leaving.values()) clearTimeout(t);
    this.leaving.clear();
    for (const c of [...this.clients]) {
      this.clients.delete(c);
      c.socket.close(RECONNECT_NOW, 'moved');
    }
  }

  close(): void {
    clearInterval(this.ping);
    for (const t of this.leaving.values()) clearTimeout(t);
    this.leaving.clear();
    for (const c of this.clients) c.socket.terminate();
    this.clients.clear();
  }
}
