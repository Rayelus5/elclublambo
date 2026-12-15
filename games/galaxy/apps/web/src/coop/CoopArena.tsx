import { COOP_SUM_EVERY, type CoopGate, type CoopRunStart, type CoopServerMessage, coopSimOptions, type RunResult } from '@galaxy/shared';
import { coopSocketPath } from './socket-path';
import { useInRun } from '../admission/inRun';
import { CoopFeed, createSim, decodeLog, fallProgress, fromBase64, hudSnapshot, type HudSnapshot, relicVision, type Sim, type SimEvent, stateHash, step } from '@galaxy/sim';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AddFriendButton } from '../social/AddFriendButton';
import { measureHud } from './hud-insets';
import { announceFor } from '../arena/announce';
import { createComms, noticesFor, radioFor, radioLine } from '../arena/notices';
import { Comms } from '../arena/hud/Comms';
import { createBeaconClock, deathSound, fallSound, playEvents } from '../arena/arena-sfx';
import type { DeathVariant } from '../arena/stage/probe-death';
import { claimMusicScene, musicStinger, startMusic } from '../audio/music';
import { deepLayer, runScene } from '../audio/music/state';
import { BossBar, FallBar } from '../arena/hud/Overlays';
import { createWorldPins, type PinCard, pinCards } from '../arena/hud/pins';
import { WorldPins } from '../arena/hud/WorldPins';
import { Hud } from '../arena/hud/Hud';
import { PauseMenu } from '../arena/hud/PauseMenu';
import { browserKey, DASH_BUTTONS, dashWaits, emptyInput, mouseCode, pointerAngle, readInput, SKIP_BUTTONS } from '../arena/input';
import { actionOf, isAction } from '../settings/keybinds';
import { createLockstep, type Lockstep } from '../arena/lockstep';
import { arenaZoom, manualAim as storedAim, markRadioSeen, radioSeen, setManualAim } from '../arena/settings';
import { sectorRadio } from '../codex/texts';
import { useWheelZoom } from '../arena/zoom';
import { createStage, type Stage } from '../arena/stage/stage';
import { retryDelay } from '../chat/useChatSocket';
import { copy } from '../copy/es';
import { ResultsScreen } from '../hangar/ResultsScreen';
import { useLive } from '../live/LiveConnection';
import { typing } from '../ui/keys';
import { useReducedMotion } from '../ui/motion';
import type { CoopMark } from '@galaxy/shared';
import { CoopCards, LifeNotice, SpectateBar, spectateTarget, TeamPanel } from './CoopHud';
import { CoopLoading, LOADING_FADE_MS, LOADING_MIN_MS, type LoadingStep } from './CoopLoading';
import { MARK_SHOW_MS, markFrom, MarkWheel, type ShownMark, toWorld } from './Marks';
import { playMark } from './sfx';
import { ReportDialog } from './ReportDialog';
import { TeamResults, teamRows } from './TeamResults';
import { usePrefs } from '../settings/prefs';

// A co-op run in the browser (multiplayer plan, phase 6). The play socket says hello with the run and the sealed log
// so far; from then on it brings the sealed events and the tick the server closed. The run is simulated only up to
// that tick (arena/lockstep.ts), so every player sees the same world; my inputs go to the server only when they
// change. Nothing pauses: Escape opens a menu over the running world, and the cards are a strip picked with 1, 2 or
// 3 before their time runs out. A dropped socket comes back and fills in what it missed; a reload replays the log
// from the start. At the end the server says what I was paid, and the room waits again.

const HUD_EVERY_MS = 100;
/** How long a burst Núcleo's bar stays fading out (its CSS fade ends before). */
const PURGED_MS = 900;
/** Ticks behind the last closed one that still count as playing live (the start's loading screen goes there). */
const LIVE_EDGE = 4;
const END_DELAY_MS = 1500;
const FINAL = new Set([4401, 4403, 4404, 4400, 4409]);
const t = copy.coop.arena;

type Link = 'connecting' | 'live' | 'lost' | 'gone';
type World = { start: CoopRunStart; sim: Sim; feed: CoopFeed; gen: number };

interface Clock {
  now: () => number;
  schedule: (cb: (now: number) => void) => void;
}
const browserClock: Clock = { now: () => performance.now(), schedule: (cb) => requestAnimationFrame(cb) };

export function CoopArena({
  runId,
  onExit,
  onAbandon,
  clock = browserClock,
  onSim,
  viewer = false,
  color = null,
}: {
  runId: string;
  onExit: () => void;
  onAbandon: () => void;
  clock?: Clock;
  /** Staff watching live (phase 7): the watch socket, nothing sent, a camera to choose, no menu. */
  viewer?: boolean;
  /** Watching a run of the old color during a handover (blue/green minors M11): the porter takes it there. */
  color?: 'blue' | 'green' | null;
  /** The simulation once the run arrived (tests). */
  onSim?: (sim: Sim) => void;
}) {
  // A run in progress is never thrown away for the waiting room (scaling spec, step 3).
  useInRun();
  /**
   * The run once the hello arrived: its start, my simulation and the feed of sealed events (made once, and again from
   * the whole log if the referee says my world went its own way: `gen` counts the rebuilds).
   */
  const [world, setWorld] = useState<World | null>(null);
  const [link, setLink] = useState<Link>('connecting');
  const [result, setResult] = useState<{ result: RunResult | null } | null>(null);
  // The loading screen (the owner, 2026-11-14): connecting, then the arena drawn, then caught up; a moment at least.
  const [stageReady, setStageReady] = useState(false);
  const [loading, setLoading] = useState<'on' | 'leaving' | 'off'>('on');
  const loadingSince = useRef(0);
  useEffect(() => {
    loadingSince.current = Date.now();
  }, []);
  // The start (2026-11-17, the owner: the loading screen must really hide the start): who is in, and when the first
  // tick is due on my clock (from the server's «starts in»); null gate: an older server, the screen goes as before.
  const [gate, setGate] = useState<{ connected: boolean[]; startAt: number | null } | null>(null);
  const takeGate = useCallback((g: CoopGate) => setGate({ connected: g.connected, startAt: g.startsIn === null ? null : clock.now() + g.startsIn }), [clock]);
  /** My world runs at the live edge (the first ticks stepped, caught up): the screen can go. */
  const [live, setLive] = useState(false);
  const markLive = useCallback(() => setLive(true), []);
  /** Whole seconds to the first tick while the screen shows (3, 2, 1), on the screen's clock. */
  const [countdown, setCountdown] = useState<number | null>(null);
  const startAt = gate?.startAt ?? null;
  useEffect(() => {
    if (startAt === null || loading === 'off') return;
    let on = true;
    const tick = (n: number) => {
      if (!on) return;
      setCountdown(Math.ceil((startAt - n) / 1000));
      clock.schedule(tick);
    };
    tick(clock.now());
    return () => {
      on = false;
    };
  }, [startAt, loading, clock]);
  const gated = gate !== null;
  const loadingStep: LoadingStep = !world ? 'connect' : !stageReady ? 'arena' : !gated ? 'sync' : gate.startAt === null ? 'team' : 'count';
  useEffect(() => {
    if (!stageReady || loading !== 'on') return;
    // With a start gate it stays until my world runs (the countdown ends on the first tick); an older server: as before,
    // a few frames of catching up. Always at least LOADING_MIN_MS, and gone at once if the run is already over.
    // A run that is gone (it never started here, a restart): the screen goes and its «Volver» shows (review).
    if (gated && !live && !result && link !== 'gone') return;
    const wait = Math.max(LOADING_MIN_MS - (Date.now() - loadingSince.current), gated ? 0 : 350);
    const id = setTimeout(() => setLoading('leaving'), wait);
    return () => clearTimeout(id);
  }, [stageReady, loading, gated, live, result, link]);
  useEffect(() => {
    if (loading !== 'leaving') return;
    const id = setTimeout(() => setLoading('off'), LOADING_FADE_MS);
    return () => clearTimeout(id);
  }, [loading]);
  const markReady = useCallback(() => setStageReady(true), []);
  const worldRef = useRef<World | null>(null);
  /** Every sealed event received (flat), to rebuild the world from the start. */
  const sealed = useRef<number[]>([]);
  const known = useRef(0);
  const closed = useRef(0);
  const socket = useRef<WebSocket | null>(null);
  /** The quick marks on screen (phase 6c), newest last. */
  const [marks, setMarks] = useState<ShownMark[]>([]);
  const markId = useRef(0);
  // A mark goes when its time is up (they also fade out on their own in CSS).
  useEffect(() => {
    if (marks.length === 0) return;
    const due = marks[0]!.at + MARK_SHOW_MS - Date.now();
    const id = setTimeout(() => setMarks((ms) => ms.filter((k) => Date.now() - k.at < MARK_SHOW_MS)), Math.max(0, due));
    return () => clearTimeout(id);
  }, [marks]);

  /** Bumped on every hello: what was sent before a reconnect may never have arrived, so it is sent again. */
  const [epoch, setEpoch] = useState(0);
  /** Sends if the socket is open; false when it is not (the caller keeps it pending). */
  const send = useCallback((msg: unknown): boolean => {
    // A viewer never sends: the run is not theirs.
    if (viewer) return false;
    const s = socket.current;
    if (!s || s.readyState !== WebSocket.OPEN) return false;
    s.send(JSON.stringify(msg));
    return true;
  }, [viewer]);

  // The play socket: hello (the run, or what I missed), frames, the end.
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let attempt = 0;
    let stopped = false;
    const connect = () => {
      const s = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}${coopSocketPath(viewer, runId, color)}`);
      socket.current = s;
      s.onmessage = (e: MessageEvent) => {
        let msg: CoopServerMessage;
        try {
          msg = JSON.parse(String(e.data)) as CoopServerMessage;
        } catch {
          return;
        }
        if (msg.t === 'hello') {
          attempt = 0;
          if (!worldRef.current) {
            worldRef.current = { start: msg.start, sim: createSim(coopSimOptions(msg.start)), feed: new CoopFeed(msg.start.players.length), gen: 0 };
            setWorld(worldRef.current);
            onSim?.(worldRef.current.sim);
          }
          const events = decodeLog(fromBase64(msg.log)).events;
          const missed = events.slice(known.current);
          worldRef.current.feed.push(missed);
          for (const v of missed) sealed.current.push(v);
          known.current = Math.max(known.current, events.length);
          closed.current = Math.max(closed.current, msg.to);
          // A run already going (a reload, a staff watch): no countdown, it catches up as before (review).
          if (msg.gate && (msg.gate.startsIn === null || msg.gate.startsIn >= 0)) takeGate(msg.gate);
          setLink('live');
          setEpoch((e) => e + 1);
        } else if (msg.t === 'gate') {
          takeGate(msg);
        } else if (msg.t === 'f') {
          worldRef.current?.feed.push(msg.ev);
          for (const v of msg.ev) sealed.current.push(v);
          known.current += msg.ev.length;
          closed.current = msg.to;
        } else if (msg.t === 'end') {
          setResult({ result: msg.result });
        } else if (msg.t === 'desync') {
          // My world is not the referee's (phase 6c): a fresh one from the start and the whole sealed log catches up.
          const was = worldRef.current;
          if (!was) return;
          const feed = new CoopFeed(was.start.players.length);
          feed.push(sealed.current.slice());
          worldRef.current = { start: was.start, sim: createSim(coopSimOptions(was.start)), feed, gen: was.gen + 1 };
          setWorld(worldRef.current);
          onSim?.(worldRef.current.sim);
        } else if (msg.t === 'mark') {
          const at = Date.now();
          const shown: ShownMark = { id: ++markId.current, slot: msg.slot, kind: msg.kind, x: msg.x, y: msg.y, at };
          setMarks((ms) => [...ms.filter((k) => at - k.at < MARK_SHOW_MS).slice(-7), shown]);
          playMark(msg.kind);
        }
      };
      s.onclose = (e: CloseEvent) => {
        socket.current = null;
        if (stopped || e.code === 1000) return;
        if (FINAL.has(e.code)) {
          setLink('gone');
          return;
        }
        setLink('lost');
        timer = setTimeout(connect, retryDelay(attempt++));
      };
    };
    connect();
    return () => {
      stopped = true;
      clearTimeout(timer);
      socket.current?.close();
    };
    // One socket per run; onSim is for tests.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [runId]);

  if (link === 'gone' && !world) {
    return (
      <div className="results sending" role="alert">
        <p>{t.gone}</p>
        <button type="button" className="lip pill pill-solar" onClick={onExit}>
          {viewer ? t.watchBack : t.back}
        </button>
      </div>
    );
  }
  if (!world) {
    return (
      <div className="arena coop-arena">
        <CoopLoading start={null} step="connect" />
      </div>
    );
  }
  return (
    <>
    <CoopWorld
      onReady={markReady}
      onLive={markLive}
      key={world.gen}
      marks={marks}
      start={world.start}
      sim={world.sim}
      feed={world.feed}
      closed={closed}
      link={link}
      epoch={epoch}
      result={result}
      send={send}
      clock={clock}
      viewer={viewer}
      onExit={onExit}
      onAbandon={() => {
        send({ t: 'leave' });
        onAbandon();
      }}
    />
    {loading !== 'off' ? (
      <CoopLoading
        start={world.start}
        step={loadingStep}
        leaving={loading === 'leaving'}
        see={stageReady}
        countdown={gate && !live ? countdown : null}
        connected={gate?.connected ?? null}
        rejoin={!gated && stageReady}
        note={link === 'lost' ? t.lost : null}
      />
    ) : null}
    </>
  );
}

function CoopWorld({
  onReady,
  onLive,
  marks,
  start,
  sim,
  feed,
  closed,
  link,
  epoch,
  result,
  send,
  clock,
  viewer,
  onExit,
  onAbandon,
}: {
  /** The arena is drawn and running (the loading screen can go). */
  onReady?: () => void;
  /** My world reached the live edge: the first ticks stepped and caught up (the start's loading screen goes). */
  onLive?: () => void;
  marks: ShownMark[];
  clock: Clock;
  viewer: boolean;
  start: CoopRunStart;
  sim: Sim;
  feed: CoopFeed;
  closed: { current: number };
  link: Link;
  epoch: number;
  result: { result: RunResult | null } | null;
  send: (msg: unknown) => boolean;
  onExit: () => void;
  onAbandon: () => void;
}) {
  /** A viewer (phase 7) chooses whose probe the camera and the HUD follow; a player is always their own. */
  const [viewSlot, setViewSlot] = useState(start.slot);
  const slot = viewer ? viewSlot : start.slot;
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stageRef = useRef<Stage | null>(null);
  useWheelZoom(canvasRef, stageRef);
  const loopRef = useRef<Lockstep | null>(null);
  const input = useRef(emptyInput());
  const lastSent = useRef<string>('');
  const seenReactions = useRef(new Set<string>());
  const reduced = useReducedMotion();
  const colorVision = usePrefs((p) => p.colorVision);
  const probeGlow = usePrefs((p) => p.probeGlow);
  const [hud, setHud] = useState<HudSnapshot>(() => hudSnapshot(sim, slot));
  /** Lote 1.1: the Núcleo just burst, its bar fading out (its name), for a moment. */
  const [purged, setPurged] = useState<string | null>(null);
  useEffect(() => {
    if (purged === null) return;
    const id = setTimeout(() => setPurged(null), PURGED_MS);
    return () => clearTimeout(id);
  }, [purged]);
  // PERKINS's channel (lote 1.1, arena/notices.ts): the run's alerts (mine: my pickups, my Static) and his radio, as in
  // solo. Each radio line once per player; staff watching get the alerts, never his lines.
  const runNotices = usePrefs((p) => p.runNotices);
  const [comms] = useState(createComms);
  const say = useCallback(
    (id: string, text: string) => {
      if (viewer || radioSeen(id)) return;
      markRadioSeen(id);
      comms.push([radioLine(text, id)]);
    },
    [comms, viewer],
  );
  // The world cards (plan del lote 1.1, PR2): what they say with the HUD, where they sit every frame (pins.ts).
  const [pins] = useState(createWorldPins);
  const [cards, setCards] = useState<PinCard[]>([]);
  useEffect(() => () => pins.destroy(), [pins]);
  const [menu, setMenu] = useState(false);
  // The menu open (over the running world): the dash keys belong to it then.
  const menuRef = useRef(false);
  useEffect(() => {
    menuRef.current = menu;
  }, [menu]);
  const [behind, setBehind] = useState(0);
  const [announce, setAnnounce] = useState('');
  const [ending, setEnding] = useState<'extracted' | 'died' | null>(null);
  const [showResult, setShowResult] = useState(false);
  /** The results wait this long after the end (a death plays whole first; a skip makes it shorter). */
  const [endAfter, setEndAfter] = useState({ ms: END_DELAY_MS });
  /** When (Date.now) the results were due when the end began: a skip only ever brings them sooner. */
  const resultsDue = useRef(0);
  /** My probe's death at the end playing on the stage (probe-death.ts), and my short fall playing (its notice waits). */
  const [dying, setDying] = useState(false);
  const dyingRef = useRef(false);
  const [falling, setFalling] = useState(false);
  /** Until when (performance.now) the camera stays on my probe while it breaks up, before it follows a teammate. */
  const holdWatchUntil = useRef(0);
  /** The results on screen: the keys belong to the page again (Tab, Enter on its buttons). */
  const resultsRef = useRef(false);
  useEffect(() => {
    resultsRef.current = showResult;
    if (showResult) dyingRef.current = false;
  }, [showResult]);
  const reducedNow = useRef(reduced);
  useEffect(() => {
    reducedNow.current = reduced;
  }, [reduced]);
  const [manualAim, setAim] = useState(storedAim);
  const aimRef = useRef(manualAim);
  /** The offer I already answered (its sequence): its strip hides until the next one opens. */
  const [picked, setPicked] = useState(-1);
  const hudRef = useRef(hud);
  /** The teammate being reported from the results (phase 7), if any. */
  const [reporting, setReporting] = useState<string | null>(null);
  /** Out until the next layer (phase 6c): the teammate the camera follows; null follows my own probe. */
  const [watching, setWatching] = useState<number | null>(null);
  const watchingRef = useRef<number | null>(null);
  const watch = useCallback(
    (to: number | null) => {
      if (to === watchingRef.current) return;
      watchingRef.current = to;
      setWatching(to);
      stageRef.current?.follow(to ?? slot);
    },
    [slot],
  );
  /** The quick-mark wheel while Q is held: where it opened, and the choice under the pointer. */
  const [wheel, setWheel] = useState<{ x: number; y: number; choice: CoopMark } | null>(null);
  const wheelRef = useRef(wheel);

  const sentAt = useRef(0);
  // A new hello (a reconnect): the server may have missed my last input; it goes again.
  useEffect(() => {
    lastSent.current = '';
  }, [epoch]);

  /** My input now, sent only when it changed, at most once per tick (idle while the window has no focus). */
  const sendInput = useCallback(() => {
    if (sim.probes[slot]?.life === 'left') return;
    const now = clock.now();
    if (now - sentAt.current < 15) return;
    const cam = stageRef.current?.camera();
    const rect = canvasRef.current?.getBoundingClientRect();
    // The mouse aims from the probe: off the centre while the camera leans towards a falling Núcleo (lote 1.1).
    const shift = stageRef.current?.aimShift() ?? { x: 0, y: 0 };
    const aimFrom = cam && rect ? { x: rect.left + cam.bars + (cam.worldW * cam.zoom) / 2 + shift.x, y: rect.top + rect.height / 2 + shift.y } : undefined;
    const i = readInput(input.current, { manualAim: aimRef.current }, aimFrom);
    const key = `${i.mx},${i.my},${i.aim}`;
    if (key === lastSent.current) return;
    if (!send({ t: 'in', mx: i.mx, my: i.my, aim: i.aim })) return;
    lastSent.current = key;
    sentAt.current = now;
  }, [send, sim, slot, clock]);

  // The world: stage and the lockstep loop.
  useEffect(() => {
    let disposed = false;
    /** My probe's life after the last step (its changes start my deaths), and the short fall's timer. */
    let lastLife: Sim['probes'][number]['life'] | undefined;
    let fallTimer: ReturnType<typeof setTimeout> | null = null;
    /** Plays my probe's death on the stage with its sound; answers how long it lasts (s), 0 without one. */
    const die = (variant: DeathVariant): number => {
      const s = stageRef.current?.die(variant, sim) ?? 0;
      if (s > 0) deathSound(variant, reducedNow.current);
      return s;
    };
    const onEvents = (events: readonly SimEvent[], live: boolean) => {
      stageRef.current?.feed(events, sim.tick);
      playEvents(events, slot);
      // The music's stingers (plan «banda sonora»): a new layer, the extraction (never for staff watching).
      if (!viewer) {
        for (const e of events) {
          if (e.t === 'layer') musicStinger('layer');
          else if (e.t === 'extracted') musicStinger('extract');
          // Lote 1.1: a Núcleo's fall, its blow and its burst.
          else if (e.t === 'bossDown') musicStinger('coreFall');
          else if (e.t === 'coreBurst') musicStinger('coreDown');
        }
      }
      for (const e of events) if (e.t === 'coreBurst') setPurged(start.content.bosses.find((b) => b.id === e.boss)?.name ?? '');
      const said = announceFor(events, start.content, seenReactions.current, slot);
      if (said) setAnnounce(said);
      // Only at the live edge: what a reconnect replays already happened (the alert first, then his line about it).
      if (live) {
        comms.push(noticesFor(events, slot, start.content, sim.sector.id));
        for (const line of radioFor(events, start.content)) say(line.id, line.text);
      }
    };
    let wentLive = false;
    // The beacon's chimes and its countdown's ticks (plan del lote 1.1): silent while catching up, so none are owed.
    const beaconClock = createBeaconClock();
    const loop = createLockstep({
      now: clock.now,
      schedule: clock.schedule,
      current: () => sim.tick,
      closed: () => closed.current,
      step: () => {
        step(sim, feed.inputsFor(sim.tick + 1));
        beaconClock.update(sim.beacon, closed.current - sim.tick <= LIVE_EDGE + 8);
        // At the live edge, or the world already over (it ended while catching up): the start's screen goes.
        const over = sim.status === 'dead' || sim.status === 'extracted';
        if (!wentLive && ((sim.tick >= 1 && closed.current - sim.tick <= LIVE_EDGE) || over)) {
          wentLive = true;
          onLive?.();
          // PERKINS's opening, as in solo: the controls the first time ever, else a new sector's line once.
          if (!over) {
            const intro = sectorRadio(start.content, start.sector);
            if (!radioSeen('start')) say('start', copy.arena.radio.start);
            else if (intro) say(`sector:${start.sector}`, intro);
          }
        }
        // My world's hash for the referee (phase 6c), only near the live edge (not while catching up).
        if (sim.tick % COOP_SUM_EVERY === 0 && closed.current - sim.tick < COOP_SUM_EVERY) send({ t: 'sum', tick: sim.tick, h: stateHash(sim) });
        const live = closed.current - sim.tick <= LIVE_EDGE + 8;
        if (sim.events.length) onEvents(sim.events, live);
        // My probe's death (the owner's storyboard, 2026-12-12), only mine and only at the live edge: my fall is a
        // short version and my probe stays down; a bleed-out ends in a quiet break-up.
        const before = lastLife;
        const life = sim.probes[slot]?.life;
        lastLife = life;
        if (!viewer && live && sim.status === 'running' && life !== before) {
          if (before === 'up' && life === 'down') {
            const s = die('fall');
            if (s > 0) {
              setFalling(true);
              if (fallTimer) clearTimeout(fallTimer);
              fallTimer = setTimeout(() => setFalling(false), Math.round(s * 1000));
            }
          } else if (before === 'down' && life === 'out') {
            // The camera stays on it while it breaks up; then it follows a teammate.
            const s = die('out');
            if (s > 0) holdWatchUntil.current = performance.now() + s * 1000;
          }
        }
        if (sim.status === 'dead' || sim.status === 'extracted') {
          loop.stop();
          // The team down for good has its stinger too, as in solo.
          if (sim.status === 'dead' && !viewer) musicStinger('death');
          // The group down for good: mine bursts whole if I fell last, where it lies if I was down, and a player who was
          // already watching a teammate only sees the mosaic.
          const variant: DeathVariant = before === 'up' ? 'solo' : before === 'down' ? 'wipe' : 'watch';
          const show = sim.status === 'dead' && !viewer ? die(variant) : 0;
          if (show > 0) {
            dyingRef.current = true;
            setDying(true);
            setFalling(false);
          }
          const lasts = show > 0 ? Math.round(show * 1000) : END_DELAY_MS;
          resultsDue.current = Date.now() + lasts;
          setEndAfter({ ms: lasts });
          setEnding(sim.status === 'extracted' ? 'extracted' : 'died');
          // The world stops, but the stage keeps drawing while the ending fades in: the beacon's lift-off (plan del
          // lote 1.1, stage/beacon.ts), the last sparks and my probe's death play out, as in a solo run.
          const until = clock.now() + lasts + 200;
          const tail = (now: number) => {
            if (disposed || now > until) return;
            stageRef.current?.render(sim, 1);
            pins.frame(sim, 1, stageRef.current?.view() ?? null);
            clock.schedule(tail);
          };
          clock.schedule(tail);
        }
      },
      render: (alpha) => {
        sendInput();
        const a = sim.status === 'running' ? alpha : 1;
        const stage = stageRef.current;
        stage?.render(sim, a);
        pins.frame(sim, a, stage?.view() ?? null);
        // A Núcleo's fall hums as it fills with light (lote 1.1).
        fallSound(sim.fall && sim.status === 'running' ? fallProgress(sim) : null);
      },
    });
    loopRef.current = loop;
    const canvas = canvasRef.current!;
    const fit = () => {
      const box = canvas.parentElement?.getBoundingClientRect();
      const w = Math.max(1, Math.floor(box?.width || window.innerWidth || 1280));
      const h = Math.max(1, Math.floor(box?.height || window.innerHeight || 720));
      canvas.width = w;
      canvas.height = h;
      stageRef.current?.resize(w, h);
    };
    const biome = start.content.sectors.find((s) => s.id === start.sector)?.biome ?? 'nebula';
    void createStage(canvas, start.content, {
      reduced,
      colorVision,
      probeGlow,
      vision: relicVision(sim, sim.probes[slot]!),
      probe: slot,
      me: slot,
      seed: start.seed,
      biome,
      names: start.players.map((p) => p.username),
      skins: start.players.map((p) => p.skin ?? null),
      zoom: arenaZoom(),
      deathFx: !viewer,
    }).then((stage) => {
      if (disposed) {
        stage.destroy();
        return;
      }
      stageRef.current = stage;
      fit();
      loop.start();
      onReady?.();
    });
    const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(fit) : null;
    if (canvas.parentElement) ro?.observe(canvas.parentElement);
    return () => {
      disposed = true;
      loop.stop();
      fallSound(null);
      if (fallTimer) clearTimeout(fallTimer);
      ro?.disconnect();
      stageRef.current?.destroy();
      stageRef.current = null;
    };
    // The run is fixed for the life of the screen.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Ajustes → Movimiento can change from the pause: the stage follows without restarting the run.
  useEffect(() => stageRef.current?.setReduced(reduced), [reduced]);
  useEffect(() => stageRef.current?.setColorVision(colorVision), [colorVision]);
  useEffect(() => stageRef.current?.setProbeGlow(probeGlow), [probeGlow]);

  // What the world cards say, measured from where the camera looks (a teammate's probe while I watch them). The quick
  // marks are cards too: they are placed every frame like the rest, redrawn as they come and go, and the newest one is
  // said aloud for screen readers. The marks and the palette are read through refs, so a change of either never restarts
  // the HUD's loop below (nor its music).
  const marksRef = useRef(marks);
  const visionRef = useRef(colorVision);
  useEffect(() => {
    visionRef.current = colorVision;
  }, [colorVision]);
  const showCards = useCallback(() => {
    const view = stageRef.current?.view();
    setCards(pinCards({ sim, focus: view ? { x: view.camX, y: view.camY } : sim.probes[slot]!, marks: marksRef.current, players: start.players, me: slot, colorVision: visionRef.current }));
  }, [sim, slot, start.players]);
  const lastMark = useRef(0);
  useEffect(() => {
    marksRef.current = marks;
    pins.setMarks(marks);
    showCards();
    const newest = marks.at(-1);
    if (newest && newest.id > lastMark.current) {
      lastMark.current = newest.id;
      const who = newest.slot === slot ? copy.coop.arena.you : (start.players[newest.slot]?.username ?? '');
      setAnnounce(copy.coop.marks.label(who, copy.coop.marks.kinds[newest.kind]));
    }
  }, [marks, pins, showCards, slot, start.players]);

  // The HUD a few times per second; friends see the layer.
  useEffect(() => {
    // The run's music context, over the lobby's (lote 1.1); staff watching claim none.
    const music = viewer ? null : claimMusicScene(null);
    const id = setInterval(() => {
      const h = hudSnapshot(sim, slot);
      hudRef.current = h;
      setHud(h);
      // The music follows the run as in solo (plan «banda sonora»; before, a group run had none). Staff watching hear none.
      if (!viewer) {
        // Once the run is over the results' piece takes over (runScene says nothing then).
        const scene = runScene({ hp: h.hp, maxHp: h.maxHp, phase: h.phase, layer: h.layer, status: h.status, boss: h.boss ? { phase: h.boss.phase } : null }, sim.sector.biome, deepLayer(sim), false);
        if (scene) music?.set(scene);
      }
      // My first cards ever (M7c): PERKINS says what they are, once.
      if (h.offer) say('levelup', copy.arena.radio.levelup);
      // My first cards at the level cap with resources (SIM 1.28.0): what they bring, once.
      if (h.offer?.some((o) => o.kind === 'loot')) say('capRewards', copy.arena.radio.capRewards);
      if (performance.now() >= holdWatchUntil.current) watch(spectateTarget(h, slot, watchingRef.current));
      showCards();
      setBehind(loopRef.current?.behind() ?? 0);
      // Where the HUD covers the arena: the teammates' arrows and the world cards keep out of it (Nov plan A2 review).
      const canvas = canvasRef.current;
      const box = canvas?.parentElement;
      if (canvas && box) {
        const insets = measureHud(box, canvas);
        stageRef.current?.setInsets(insets);
        pins.setInsets(insets);
      }
    }, HUD_EVERY_MS);
    if (!viewer) startMusic();
    return () => {
      clearInterval(id);
      music?.release();
    };
  }, [sim, slot, watch, viewer, say, pins, showCards]);
  useEffect(() => {
    useLive.getState().setRun({ layer: hud.layer });
  }, [hud.layer]);
  useEffect(() => () => useLive.getState().setRun(null), []);

  // The end: the world's last moment, then what I was paid.
  useEffect(() => {
    if (!ending) return;
    // The keys are the page's from this moment, not from when React gets to its effects (a key pressed in between).
    const id = setTimeout(() => {
      resultsRef.current = true;
      dyingRef.current = false;
      setShowResult(true);
    }, endAfter.ms);
    return () => clearTimeout(id);
  }, [ending, endAfter]);
  /** A key or a click while my probe dies at the end: past its flash the stage jumps to the mosaic, the results sooner. */
  const skipDeath = useCallback(() => {
    const left = stageRef.current?.skipDeath();
    if (left !== null && left !== undefined) setEndAfter({ ms: Math.min(Math.round(left * 1000), Math.max(0, resultsDue.current - Date.now())) });
  }, []);

  /** A quick mark at a screen point: to the world through the camera (my probe's place without one). */
  const sendMark = useCallback(
    (kind: CoopMark, at: { x: number; y: number }) => {
      const cam = stageRef.current?.camera();
      const rect = canvasRef.current?.getBoundingClientRect();
      const me = sim.probes[slot];
      const p = cam && rect ? toWorld(cam, rect, at) : { x: me?.x ?? 0, y: me?.y ?? 0 };
      const clamp = (v: number) => Math.max(-1_000_000, Math.min(1_000_000, Math.round(v)));
      send({ t: 'mark', kind, x: clamp(p.x), y: clamp(p.y) });
    },
    [send, sim, slot],
  );

  /** A dash (SHIFT, Space, the pad's A or RB; SIM 1.12.0), with where the pointer is for a probe standing still. */
  const dashTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const dropDash = useCallback(() => {
    if (dashTimer.current) clearTimeout(dashTimer.current);
    dashTimer.current = null;
  }, []);
  useEffect(() => dropDash, [dropDash]);
  useEffect(() => {
    if (menu) dropDash();
  }, [menu, dropDash]);
  const sendDash = useCallback(() => {
    const go = () => {
      dashTimer.current = null;
      if (sim.probes[slot]?.life !== 'up' || menuRef.current) return;
      const cam = stageRef.current?.camera();
      const rect = canvasRef.current?.getBoundingClientRect();
      const from = cam && rect ? { x: rect.left + cam.bars + (cam.worldW * cam.zoom) / 2, y: rect.top + rect.height / 2 } : undefined;
      send({ t: 'dash', a: pointerAngle(input.current, from) });
    };
    const me = sim.probes[slot];
    if (me?.life !== 'up') return;
    // A press a moment early (the pause between two dashes) goes out when the pause ends, not lost.
    dropDash();
    if (dashWaits(me.dash)) dashTimer.current = setTimeout(go, ((me.dash.pause - 1) * 1000) / 60);
    else go();
  }, [dropDash, send, sim, slot]);

  // Keyboard and mouse; nothing pauses: Escape or P open the menu over the running world. Q: the quick marks.
  useEffect(() => {
    if (viewer) return;
    const pointer = () => input.current.mouse ?? { x: window.innerWidth / 2, y: window.innerHeight / 2 };
    const down = (e: KeyboardEvent) => {
      if (typing(e) || resultsRef.current) return;
      if (dyingRef.current) {
        // The browser's own keys (reload, full screen, its shortcuts) still work, and do not skip.
        if (browserKey(e)) return;
        e.preventDefault();
        if (!e.repeat) skipDeath();
        return;
      }
      if (isAction('mark', e.code)) {
        if (!e.repeat && !wheelRef.current && sim.probes[slot]?.life !== 'left') {
          const at = pointer();
          wheelRef.current = { x: at.x, y: at.y, choice: 'here' };
          setWheel(wheelRef.current);
        }
        return;
      }
      if (e.code === 'Escape' || isAction('pause', e.code)) {
        setMenu((m) => !m);
        return;
      }
      if (isAction('dash', e.code)) {
        if (!e.repeat && !menuRef.current) sendDash();
        e.preventDefault();
        return;
      }
      input.current.keys.add(e.code);
      if (actionOf(e.code) || e.code.startsWith('Arrow') || e.code === 'Space') e.preventDefault();
    };
    // Mouse buttons on the field (never on the HUD): the dash's, or a move.
    const canvas = canvasRef.current;
    const press = (e: PointerEvent) => {
      if (dyingRef.current) {
        skipDeath();
        return;
      }
      const code = mouseCode(e.button);
      if (isAction('dash', code)) {
        if (!menuRef.current) sendDash();
        e.preventDefault();
      } else if (actionOf(code)) input.current.keys.add(code);
    };
    const release = (e: PointerEvent) => input.current.keys.delete(mouseCode(e.button));
    const noMenu = (e: MouseEvent) => e.preventDefault();
    canvas?.addEventListener('pointerdown', press);
    canvas?.addEventListener('contextmenu', noMenu);
    window.addEventListener('pointerup', release);
    const up = (e: KeyboardEvent) => {
      if (isAction('mark', e.code) && wheelRef.current) {
        const w = wheelRef.current;
        const p = pointer();
        sendMark(markFrom(p.x - w.x, p.y - w.y), w);
        wheelRef.current = null;
        setWheel(null);
        return;
      }
      input.current.keys.delete(e.code);
    };
    const move = (e: MouseEvent) => {
      input.current.mouse = { x: e.clientX, y: e.clientY };
      const w = wheelRef.current;
      if (w) {
        const choice = markFrom(e.clientX - w.x, e.clientY - w.y);
        if (choice !== w.choice) {
          wheelRef.current = { ...w, choice };
          setWheel(wheelRef.current);
        }
      }
    };
    // No focus (another window, a hidden tab): idle at once, the frames stop until it comes back.
    const idle = () => {
      input.current.keys.clear();
      input.current.pad = null;
      dropDash();
      sendInput();
    };
    const hidden = () => {
      if (document.visibilityState === 'hidden') idle();
    };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    window.addEventListener('mousemove', move);
    window.addEventListener('blur', idle);
    document.addEventListener('visibilitychange', hidden);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      window.removeEventListener('mousemove', move);
      window.removeEventListener('blur', idle);
      document.removeEventListener('visibilitychange', hidden);
      canvas?.removeEventListener('pointerdown', press);
      canvas?.removeEventListener('contextmenu', noMenu);
      window.removeEventListener('pointerup', release);
    };
  }, [dropDash, sendDash, sendInput, sendMark, sim, skipDeath, slot, viewer]);

  // Gamepad: the left stick moves, the right one aims, A or RB dash (not while my cards are up: A picks there).
  useEffect(() => {
    if (viewer) return;
    let raf = 0;
    let dashWas = false;
    let skipWas = false;
    const poll = () => {
      const pad = typeof navigator.getGamepads === 'function' ? navigator.getGamepads()[0] : null;
      if (pad) {
        // While my probe dies at the end, A or B skip it (past the flash), and nothing else answers.
        const skip = SKIP_BUTTONS.some((b) => pad.buttons[b]?.pressed);
        if (dyingRef.current) {
          if (skip && !skipWas) skipDeath();
          skipWas = skip;
          raf = requestAnimationFrame(poll);
          return;
        }
        skipWas = skip;
        input.current.pad = { x: pad.axes[0] ?? 0, y: pad.axes[1] ?? 0, rx: pad.axes[2] ?? 0, ry: pad.axes[3] ?? 0 };
        const dash = DASH_BUTTONS.some((b) => pad.buttons[b]?.pressed);
        if (dash && !dashWas && !menuRef.current && !sim.probes[slot]?.offer) sendDash();
        dashWas = dash;
      }
      raf = requestAnimationFrame(poll);
    };
    if (typeof requestAnimationFrame === 'function' && typeof navigator.getGamepads === 'function') raf = requestAnimationFrame(poll);
    return () => cancelAnimationFrame(raf);
  }, [sendDash, sim, skipDeath, slot, viewer]);

  const pick = useCallback(
    (i: number, seq: number) => {
      setPicked(seq);
      send({ t: 'pick', i, seq });
    },
    [send],
  );

  // The run ended or the server restarted while I was away: nothing more will come. Back to the room.
  if (link === 'gone' && !result) {
    return (
      <div className="results sending" role="alert">
        <p>{t.gone}</p>
        <button type="button" className="lip pill pill-solar" onClick={onExit}>
          {t.back}
        </button>
      </div>
    );
  }
  if (showResult && result && viewer) {
    return (
      <div className="results sending coop-watch-end" role="status">
        <p>{t.watchEnded}</p>
        <TeamResults rows={teamRows(sim, start)} me={-1} />
        <button type="button" className="lip pill pill-solar" onClick={onExit}>
          {t.watchBack}
        </button>
      </div>
    );
  }
  if (showResult && result) {
    return result.result ? (
      <>
        <ResultsScreen result={result.result} onAgain={onExit} team={<TeamResults rows={teamRows(sim, start)} me={slot} onReport={setReporting} befriend={(u) => <AddFriendButton username={u} className="team-friend" />} />} />
        {reporting ? <ReportDialog runId={start.id} username={reporting} onClose={() => setReporting(null)} /> : null}
      </>
    ) : (
      <div className="results sending" role="status">
        <p>{t.noResult}</p>
        <button type="button" className="lip pill pill-solar" onClick={onExit}>
          {t.back}
        </button>
      </div>
    );
  }
  const offer = hud.offer && hud.coop?.pickLeft != null && picked !== hud.coop.offerSeq;
  return (
    <div className={`arena coop-arena${reduced ? ' reduced' : ''}${dying && !showResult ? ' dying' : ''}`}>
      <canvas ref={canvasRef} className="arena-canvas" aria-label={copy.arena.loading} />
      <WorldPins pins={pins} cards={cards} />
      <Hud hud={hud} content={start.content} onPause={viewer ? undefined : () => setMenu(true)} announce={announce} />
      {viewer ? (
        <div className="coop-viewer">
          <div className="segmented" role="radiogroup" aria-label={t.camera}>
            {start.players.map((pl, i) => (
              <button
                key={pl.username}
                type="button"
                role="radio"
                aria-checked={slot === i}
                onClick={() => {
                  setViewSlot(i);
                  watchingRef.current = null;
                  setWatching(null);
                  stageRef.current?.follow(i);
                }}
              >
                {pl.username}
              </button>
            ))}
          </div>
          <button type="button" className="lip pill small" onClick={onExit}>
            {t.watchBack}
          </button>
        </div>
      ) : null}
      <TeamPanel hud={hud} players={start.players} slot={slot} />
      {hud.boss && <BossBar boss={hud.boss} />}
      {hud.fall ? <FallBar fall={hud.fall} /> : purged !== null ? <FallBar fall={{ name: purged, title: '', progress: 1 }} gone /> : null}
      <Comms comms={comms} hidden={!!ending} alertsOff={!runNotices} />
      {wheel ? <MarkWheel at={wheel} choice={wheel.choice} /> : null}
      {falling ? null : <LifeNotice hud={hud} downSeconds={start.rules.downSeconds} />}
      {watching !== null && !ending ? <SpectateBar hud={hud} players={start.players} me={slot} watching={watching} onWatch={watch} /> : null}
      {!ending && !viewer ? <CoopCards hud={hud} content={start.content} pickSeconds={start.rules.pickSeconds} onPick={pick} open={!!offer} reduced={reduced} /> : null}
      {link === 'lost' ? (
        <p className="coop-arena-status" role="status">
          {t.lost}
        </p>
      ) : behind > 30 && !ending ? (
        <p className="coop-arena-status" role="status">
          {t.catchingUp}
        </p>
      ) : null}
      {ending && (!dying || showResult) && (
        <div className={`arena-ending ${ending}`} role="status">
          <b>{copy.arena.ending[ending]}</b>
          {showResult && !result ? <small>{t.waitResult}</small> : null}
        </div>
      )}
      {/* The death says it without the sign: only a screen reader hears it while it plays. */}
      {dying && !showResult && (
        <p className="sr-only" role="status">
          {copy.arena.ending.died}
        </p>
      )}
      {menu && !ending && !viewer && (
        <PauseMenu
          title={t.menu}
          abandonBody={t.abandonBody}
          manualAim={manualAim}
          onManualAim={(on) => {
            aimRef.current = on;
            setManualAim(on);
            setAim(on);
          }}
          onResume={() => setMenu(false)}
          onAbandon={onAbandon}
        />
      )}
    </div>
  );
}
