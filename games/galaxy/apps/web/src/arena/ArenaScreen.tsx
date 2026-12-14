import { simOptions } from './sim-options';
import { useInRun } from '../admission/inRun';
import type { RunStart } from '@galaxy/shared';
import {
  createSim,
  debugClear,
  debugEvent,
  type DebugGrant,
  debugGrant,
  debugHeal,
  debugLose,
  debugLevelUp,
  type DebugResult,
  type EventKind,
  debugSkipLayer,
  debugSummonCore,
  encodeLog,
  fallProgress,
  hudSnapshot,
  type HudSnapshot,
  relicVision,
  runSummary,
  type RunSummary,
  setGod,
  type Sim,
  type SimEvent,
  step,
  toBase64,
} from '@galaxy/sim';
import { useCallback, useEffect, useRef, useState } from 'react';
import { claimMusicScene, musicStinger, startMusic } from '../audio/music';
import { deepLayer, runScene } from '../audio/music/state';
import { emitTour } from '../tour/bus';
import { Briefing } from './hud/Briefing';
import { copy } from '../copy/es';
import { useReducedMotion } from '../ui/motion';
import { announceFor } from './announce';
import { createBeaconClock, deathSound, fallSound, playEvents } from './arena-sfx';
import { sectorRadio } from '../codex/texts';
import { BossBar, FallBar } from './hud/Overlays';
import { Comms } from './hud/Comms';
import { createWorldPins, type PinCard, pinCards } from './hud/pins';
import { WorldPins } from './hud/WorldPins';
import { measureHud } from '../coop/hud-insets';
import { Hud } from './hud/Hud';
import { LevelUp } from './hud/LevelUp';
import { PauseMenu } from './hud/PauseMenu';
import { pauseFocus } from '../guide/pause';
import { browserKey, DASH_BUTTONS, dashWaits, emptyInput, mouseCode, pointerAngle, readInput, SKIP_BUTTONS } from './input';
import { actionOf, isAction, keyLabels } from '../settings/keybinds';
import { createLoop, type Loop } from './loop';
import { arenaZoom, manualAim as storedAim, markRadioSeen, radioSeen, setManualAim } from './settings';
import { useWheelZoom } from './zoom';
import { createStage, type Stage } from './stage/stage';
import { useUi } from '../state/ui';
import { typing } from '../ui/keys';
import { useLive } from '../live/LiveConnection';
import { createRunStream, type RunStream } from './run-stream';
import { guardClose } from '../pwa/desktop';
import { usePrefs } from '../settings/prefs';
import { Dialog } from '../ui/Dialog';
import { DebugInfo } from './debug/DebugInfo';
import { DebugPanel } from './debug/DebugPanel';
import { createRates } from './debug/rates';
import { createComms, noticesFor, radioFor, radioLine } from './notices';

// A run in the browser (GDD §5.1–5.2): the simulation stepped at 60 Hz by a fixed-step loop, drawn by the PixiJS
// stage, with the React HUD on top. Pause with Escape, P or Start, and automatically when the tab hides or the
// window loses focus. When the run ends the result (with the recorded inputs) is handed over at once to be kept
// (onSave), and the screen changes a moment later (onEnd).

export interface RunEnd {
  outcome: 'extracted' | 'died' | 'abandoned';
  summary: RunSummary;
  /** The recorded inputs, base64 (packages/sim encodeLog). */
  inputs: string;
  /** A test run of the admin debug mode (2026-11-15): the finish says so and nothing is paid. */
  test?: boolean;
}

/**
 * The admin debug mode (2026-11-15), solo runs only: an admin with TOTP gets the side panel (F2 or the pause menu). The
 * first change to play turns the run into a test run on the server (`markTest`) before it applies.
 */
export interface ArenaDebug {
  /** Already a test run (a content draft starts as one). */
  test: boolean;
  /** The run plays a content draft (not published). */
  draft: boolean;
  markTest: () => Promise<void>;
}

interface Clock {
  now: () => number;
  schedule: (cb: (now: number) => void) => void;
}

const HUD_EVERY_MS = 100;
const END_DELAY_MS = 1500;
/** How long a burst Núcleo's bar stays fading out (its CSS fade ends before). */
const PURGED_MS = 900;

const browserClock: Clock = { now: () => performance.now(), schedule: (cb) => requestAnimationFrame(cb) };

export function ArenaScreen({
  run,
  onEnd,
  onSave,
  clock = browserClock,
  onSim,
  coached = false,
  onSkipTutorial,
  debug,
}: {
  run: RunStart;
  onEnd: (end: RunEnd) => void;
  /** Called the moment the run ends, before the ending screen: keep the result so a reload never loses it. */
  onSave?: (end: RunEnd) => void;
  clock?: Clock;
  onSim?: (sim: Sim) => void;
  /** The tutorial's first run (polish phase 3): it waits behind a briefing and PERKINS coaches it. */
  coached?: boolean;
  onSkipTutorial?: () => void;
  /** The admin debug mode (2026-11-15); absent for everyone else. */
  debug?: ArenaDebug;
}) {
  // A run in progress is never thrown away for the waiting room (scaling spec, step 3).
  useInRun();
  const [sim] = useState(() => createSim(simOptions(run)));
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stageRef = useRef<Stage | null>(null);
  useWheelZoom(canvasRef, stageRef);
  const loopRef = useRef<Loop | null>(null);
  const input = useRef(emptyInput());
  /** A level-up pick, with the offer it was made on: it only counts while that offer is still the open one. */
  const pick = useRef<{ index: number; offer: HudSnapshot['offer'] } | null>(null);
  const shownOffer = useRef<HudSnapshot['offer']>(null);
  const seenReactions = useRef(new Set<string>());
  const ended = useRef(false);
  const reduced = useReducedMotion();
  const reducedRef = useRef(reduced);
  useEffect(() => {
    reducedRef.current = reduced;
  }, [reduced]);
  /** My probe's death playing on the stage (probe-death.ts): the screen waits for it, a key or a click may skip it. */
  const [dying, setDying] = useState(false);
  const dyingRef = useRef(false);
  /** The results' hand-over, pending while the end plays (a skip moves it sooner). */
  const endTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** Moves the pending results to `ms` from now (a skipped death), never later than they were due. */
  const skipTo = useRef<(ms: number) => void>(() => undefined);
  /** Ends the run on the screen if the world just ended (the loop's step, and a debug action while paused). */
  const settle = useRef<() => void>(() => undefined);
  const colorVision = usePrefs((p) => p.colorVision);
  const probeGlow = usePrefs((p) => p.probeGlow);
  // PERKINS's channel (lote 1.1, arena/notices.ts): the run's moments and his radio, one card at a time; the run's
  // settings turn the alerts off (his radio still talks).
  const runNotices = usePrefs((p) => p.runNotices);
  const [hud, setHud] = useState<HudSnapshot>(() => hudSnapshot(sim, 0));
  // The world cards (plan del lote 1.1, PR2): what they say with the HUD, where they sit every frame (pins.ts).
  const [pins] = useState(createWorldPins);
  const [cards, setCards] = useState<PinCard[]>([]);
  useEffect(() => () => pins.destroy(), [pins]);
  const [paused, setPaused] = useState(false);
  // The music reads it a few times a second (plan «banda sonora»).
  const pausedRef = useRef(false);
  useEffect(() => {
    pausedRef.current = paused;
  }, [paused]);
  const [manualAim, setAim] = useState(storedAim);
  const aimRef = useRef(manualAim);
  // PERKINS's first line, unless this player has heard it (marked as heard below).
  // The first run ever explains the controls; after that, a new sector introduces itself once. The tutorial's first run
  // starts silent: its briefing says the controls, and the coaching talks once the player takes off (tutorial v2).
  const [opening] = useState<{ id: string; text: string } | null>(() => {
    if (coached) return null;
    if (!radioSeen('start')) return { id: 'start', text: copy.arena.radio.start };
    const intro = sectorRadio(run.content, run.sector);
    return intro && !radioSeen(`sector:${run.sector}`) ? { id: `sector:${run.sector}`, text: intro } : null;
  });
  const [comms] = useState(() => {
    const c = createComms();
    if (opening) c.push([radioLine(opening.text, opening.id)]);
    return c;
  });
  useEffect(() => {
    if (opening) markRadioSeen(opening.id);
  }, [opening]);
  const [over, setOver] = useState(false);
  // The arena drawn and the world running: until then PERKINS's channel waits (his opening line is not lost to a slow
  // first load).
  const [drawn, setDrawn] = useState(false);
  const [announce, setAnnounce] = useState('');
  const [ending, setEnding] = useState<'extracted' | 'died' | null>(null);
  const seen = useRef({ level: 1, boss: false, fall: false, beacon: false, layer: 1, low: false });
  /** The Núcleo just burst: its bar fades out (its name), for a moment. */
  const [purged, setPurged] = useState<string | null>(null);
  const [briefing, setBriefing] = useState(coached);
  const coachRef = useRef(coached);
  const [coaching, setCoaching] = useState(coached);
  const briefingRef = useRef(coached);
  // The tour's first run starts here (polish phase 3).
  useEffect(() => emitTour('run:started'), []);
  // Friends see «in a run, layer N» while it lasts (plan phase 3).
  useEffect(() => {
    useLive.getState().setRun({ layer: hud.layer });
  }, [hud.layer]);
  useEffect(() => () => useLive.getState().setRun(null), []);

  useEffect(() => {
    onSim?.(sim);
  }, [onSim, sim]);

  // The admin debug mode (2026-11-15).
  const debugRef = useRef(debug);
  useEffect(() => {
    debugRef.current = debug;
  });
  const [debugOpen, setDebugOpen] = useState(false);
  const isTestRef = useRef(debug?.test ?? false);
  const [isTest, setIsTest] = useState(debug?.test ?? false);
  const [speed, setSpeedState] = useState(1);
  const speedRef = useRef(1);
  const [hitboxes, setHitboxes] = useState(false);
  const [info, setInfo] = useState(false);
  const [god, setGodState] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [replacing, setReplacing] = useState<DebugGrant | null>(null);
  /** The change waiting for the admin to confirm the test run, and whether the run was going when it was asked. */
  const [asking, setAsking] = useState<{ act: () => void; resume: boolean; id: number } | null>(null);
  const askingRef = useRef(false);
  /** Each question is numbered: a cancelled one's late answer is not applied; a confirm runs once. */
  const askSeq = useRef(0);
  const confirmingRef = useRef(false);
  const [confirming, setConfirming] = useState(false);
  useEffect(() => {
    askingRef.current = asking !== null;
  }, [asking]);
  const [rates] = useState(createRates);
  /** The latest handler of the simulation's events (the world's effect sets it), for what the debug actions push. */
  const onEventsRef = useRef<((events: readonly SimEvent[]) => void) | null>(null);

  useEffect(() => {
    shownOffer.current = hud.offer;
  }, [hud.offer]);

  const handlers = useRef({ onEnd, onSave });
  useEffect(() => {
    handlers.current = { onEnd, onSave };
  });
  // Plan «escáner pro», part G: the run streams its log live, for staff to watch; it never gets in the run's way.
  const streamRef = useRef<RunStream | null>(null);
  useEffect(() => {
    // A test run is not watched live (its clock no longer follows the wall's): a content draft starts as one.
    if (debug?.test) return;
    const stream = createRunStream({
      runId: run.id,
      log: () => sim.log,
      tick: () => sim.tick,
      state: () => (loopRef.current?.paused ? 'pause' : sim.status === 'choosing' ? 'pick' : 'run'),
    });
    streamRef.current = stream;
    return () => stream.close();
    // The debug mode is fixed for the life of the screen.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [run.id, sim]);
  /** Builds the result, hands it over to be kept, and ends the screen now or after `delay` ms. */
  const finish = useCallback(
    (outcome: RunEnd['outcome'], delay = 0) => {
      streamRef.current?.end();
      const end: RunEnd = { outcome, summary: runSummary(sim), inputs: toBase64(encodeLog(sim.log ?? { probes: 1, events: [] })), ...(isTestRef.current ? { test: true } : {}) };
      handlers.current.onSave?.(end);
      if (delay > 0) {
        const hand = () => handlers.current.onEnd(end);
        const due = Date.now() + delay;
        endTimer.current = setTimeout(hand, delay);
        // The stage's clock may fall behind the screen's (a slow frame): a skip only ever brings the results sooner.
        skipTo.current = (ms) => {
          if (endTimer.current !== null) clearTimeout(endTimer.current);
          endTimer.current = setTimeout(hand, Math.min(ms, Math.max(0, due - Date.now())));
        };
      } else handlers.current.onEnd(end);
    },
    [sim],
  );
  /** A key or a click while my probe dies: past its flash the stage jumps to the mosaic and the results come sooner. */
  const skipDeath = useCallback(() => {
    const left = stageRef.current?.skipDeath();
    if (left !== null && left !== undefined) skipTo.current(Math.round(left * 1000));
  }, []);
  const choose = useCallback((i: number) => {
    pick.current = { index: i, offer: shownOffer.current };
  }, []);
  // A dash asked for (SHIFT, Space, the pad's A or RB; SIM 1.12.0): it goes with the next world tick.
  const dashAsked = useRef(false);
  const askDash = useCallback(() => {
    if (sim.status === 'running' && !loopRef.current?.paused && !briefingRef.current) dashAsked.current = true;
  }, [sim]);

  /** PERKINS says a line once per player: it waits its turn on his channel. */
  const say = useCallback(
    (id: string, text: string) => {
      if (radioSeen(id)) return;
      markRadioSeen(id);
      comms.push([radioLine(text, id)]);
    },
    [comms],
  );

  const pause = useCallback(() => {
    // While the debug mode asks about the test run, the question is the pause (2026-11-16).
    if (ended.current || sim.status === 'choosing' || askingRef.current) return;
    dashAsked.current = false;
    loopRef.current?.pause();
    setPaused(true);
  }, [sim]);
  const resume = useCallback(() => {
    loopRef.current?.resume();
    setPaused(false);
  }, []);

  // The admin debug mode (2026-11-15). A change to play applies at once in a test run; the first one asks, pauses the
  // run while it asks, and applies only once the server has made it a test run.
  const gated = useCallback((act: () => void) => {
    if (!debugRef.current) return;
    if (isTestRef.current) {
      act();
      return;
    }
    const going = !(loopRef.current?.paused ?? false);
    loopRef.current?.pause();
    askSeq.current++;
    setAsking({ act, resume: going, id: askSeq.current });
  }, []);
  const settleAsk = useCallback((a: { resume: boolean }) => {
    setAsking(null);
    if (a.resume && !pausedRef.current) loopRef.current?.resume();
  }, []);
  const cancelAsk = useCallback(
    (a: { resume: boolean }) => {
      askSeq.current++;
      settleAsk(a);
    },
    [settleAsk],
  );
  const confirmTest = useCallback(async () => {
    const a = asking;
    const d = debugRef.current;
    if (!a || !d || confirmingRef.current) return;
    confirmingRef.current = true;
    setConfirming(true);
    try {
      await d.markTest();
    } catch {
      if (askSeq.current === a.id) {
        setNotice(copy.arena.debug.failed);
        settleAsk(a);
      }
      return;
    } finally {
      confirmingRef.current = false;
      setConfirming(false);
    }
    // The server made it a test run: so is it here, even if the question was cancelled meanwhile.
    isTestRef.current = true;
    setIsTest(true);
    streamRef.current?.end();
    if (askSeq.current !== a.id) return;
    a.act();
    settleAsk(a);
  }, [asking, settleAsk]);
  /** Runs a debug helper and hands what it pushed to the stage, the sounds and the HUD at once. */
  const apply = useCallback(
    (fn: () => DebugResult): DebugResult => {
      const from = sim.events.length;
      const r = fn();
      if (sim.events.length > from) onEventsRef.current?.(sim.events.slice(from));
      setHud(hudSnapshot(sim, 0));
      return r;
    },
    [sim],
  );
  const report = useCallback((r: DebugResult) => setNotice(r === 'ok' ? null : (copy.arena.debug.results[r] ?? null)), []);
  const debugActions = {
    speed: (s: number) => {
      const set = () => {
        loopRef.current?.setSpeed(s);
        speedRef.current = s;
        setSpeedState(s);
      };
      if (s === 1) set();
      else gated(set);
    },
    hitboxes: (on: boolean) => {
      setHitboxes(on);
      stageRef.current?.setDebug({ hitboxes: on });
    },
    god: (on: boolean) =>
      gated(() => {
        setGod(sim, on);
        setGodState(on);
      }),
    level: (n: number) => gated(() => report(apply(() => debugLevelUp(sim, 0, n)))),
    heal: () => gated(() => report(apply(() => debugHeal(sim, 0)))),
    lose: () =>
      gated(() => {
        report(apply(() => debugLose(sim, 0)));
        // Paused, no step comes to notice the end: it is settled now.
        settle.current();
      }),
    clear: () => gated(() => report(apply(() => debugClear(sim)))),
    core: () => gated(() => report(apply(() => debugSummonCore(sim)))),
    layer: () => gated(() => report(apply(() => debugSkipLayer(sim)))),
    event: (kind: EventKind) => gated(() => report(apply(() => debugEvent(sim, kind)))),
    grant: (g: DebugGrant) =>
      gated(() => {
        const r = apply(() => debugGrant(sim, 0, g));
        if (r === 'slots_full' && g.replace === undefined) {
          setReplacing(g);
          setNotice(null);
          return;
        }
        setReplacing(null);
        const name = (g.kind === 'passive' ? run.content.passives : run.content.weapons).find((x) => x.id === g.id)?.name ?? g.id;
        setNotice(r === 'ok' ? copy.arena.debug.given(name) : (copy.arena.debug.results[r] ?? null));
      }),
  };

  // The world: stage, loop and the simulation's events.
  useEffect(() => {
    let disposed = false;
    const onEvents = (events: readonly SimEvent[]) => {
      stageRef.current?.feed(events, sim.tick);
      // Above x2 the effects would be a din: the debug mode mutes them.
      if (speedRef.current <= 2) playEvents(events);
      if (debugRef.current) rates.onEvents(events, sim.tick);
      const said = announceFor(events, run.content, seenReactions.current);
      if (said) setAnnounce(said);
      // The moment's alert first, then his line about it (the radio waits for the alert).
      comms.push(noticesFor(events, 0, run.content, sim.sector.id));
      for (const line of radioFor(events, run.content)) say(line.id, line.text);
      for (const e of events) {
        if (e.t === 'layer') musicStinger('layer');
        if (e.t === 'extracted') musicStinger('extract');
        // Lote 1.1: the Núcleo's fall has its two stingers, the blow and the burst.
        if (e.t === 'bossDown') musicStinger('coreFall');
        if (e.t === 'coreBurst') {
          musicStinger('coreDown');
          setPurged(run.content.bosses.find((b) => b.id === e.boss)?.name ?? '');
        }
      }
    };
    onEventsRef.current = onEvents;
    // The beacon's chimes and its countdown's ticks (plan del lote 1.1), from its state after every step.
    const beaconClock = createBeaconClock();
    const loop = createLoop({
      now: clock.now,
      schedule: clock.schedule,
      step: () => {
        const cam = stageRef.current?.camera();
        const rect = canvasRef.current?.getBoundingClientRect();
        // The mouse aims from the probe: off the centre while the camera leans towards a falling Núcleo (lote 1.1).
        const shift = stageRef.current?.aimShift() ?? { x: 0, y: 0 };
        const aimFrom = cam && rect ? { x: rect.left + cam.bars + (cam.worldW * cam.zoom) / 2 + shift.x, y: rect.top + rect.height / 2 + shift.y } : undefined;
        const i = readInput(input.current, { manualAim: aimRef.current }, aimFrom);
        // A press a moment early (the pause between two dashes) waits for it; otherwise it goes now. One left from
        // before the cards opened is dropped (the pause menu drops it too).
        if (sim.status !== 'running') dashAsked.current = false;
        if (dashAsked.current && !dashWaits(sim.probes[0]?.dash)) {
          dashAsked.current = false;
          if (sim.status === 'running') i.dash = pointerAngle(input.current, aimFrom);
        }
        if (pick.current) {
          // A quick second Enter belongs to the offer on screen; once the simulation has moved on, it is dropped.
          if (pick.current.offer === sim.probes[0]?.offer) i.pick = pick.current.index;
          pick.current = null;
        }
        step(sim, [i]);
        beaconClock.update(sim.beacon, speedRef.current <= 2);
        if (sim.events.length) onEvents(sim.events);
        settle.current();
      },
      render: (alpha) => {
        if (debugRef.current) rates.onFrame(clock.now());
        const a = sim.status === 'running' ? alpha : 1;
        const stage = stageRef.current;
        stage?.render(sim, a);
        pins.frame(sim, a, stage?.view() ?? null);
        // A Núcleo's fall hums as it fills with light; quiet in pause (lote 1.1).
        fallSound(sim.fall && sim.status === 'running' && !loopRef.current?.paused && speedRef.current <= 2 ? fallProgress(sim) : null);
      },
    });
    // The world ended (a step, or «Perder la sonda» with the run paused): the stinger, my probe's death, the results.
    settle.current = () => {
      if ((sim.status === 'dead' || sim.status === 'extracted') && !ended.current) {
        ended.current = true;
        guardClose(false);
        if (sim.status === 'dead') musicStinger('death');
        const outcome = sim.status === 'extracted' ? 'extracted' : 'died';
        // A death plays whole on the stage (probe-death.ts) and the results come when it ends; without it (no stage
        // yet), «Sonda perdida» as before.
        const show = outcome === 'died' ? (stageRef.current?.die('solo', sim) ?? 0) : 0;
        if (show > 0) {
          dyingRef.current = true;
          setDying(true);
          deathSound('solo', reducedRef.current);
        }
        setEnding(outcome);
        finish(outcome, show > 0 ? Math.round(show * 1000) : END_DELAY_MS);
      }
    };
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
    const biome = run.content.sectors.find((s) => s.id === run.sector)?.biome ?? 'nebula';
    void createStage(canvas, run.content, { reduced, colorVision, probeGlow, vision: relicVision(sim, sim.probes[0]!), probe: 0, seed: run.seed, biome, zoom: arenaZoom(), skins: [run.skin], deathFx: true }).then((stage) => {
      if (disposed) {
        stage.destroy();
        return;
      }
      stageRef.current = stage;
      fit();
      loop.start();
      setDrawn(true);
      // The tutorial's run waits behind its briefing.
      if (coachRef.current) loop.pause();
    });
    const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(fit) : null;
    if (canvas.parentElement) ro?.observe(canvas.parentElement);
    return () => {
      disposed = true;
      loop.stop();
      fallSound(null);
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

  // The HUD reads the simulation a few times per second.
  useEffect(() => {
    // The run's music context, over the screens below it (lote 1.1: the lobby's), as long as the arena is mounted.
    const music = claimMusicScene(null);
    const id = setInterval(() => {
      const h = hudSnapshot(sim, 0);
      setHud(h);
      // The cards' words, measured from where the camera looks; and where the HUD covers the arena, for their place.
      const view = stageRef.current?.view();
      setCards(pinCards({ sim, focus: view ? { x: view.camX, y: view.camY } : sim.probes[0]! }));
      const canvas = canvasRef.current;
      if (canvas?.parentElement) pins.setInsets(measureHud(canvas.parentElement, canvas));
      const s = seen.current;
      if (h.level > s.level) setAnnounce(copy.arena.announce.level(h.level));
      else if (h.fall && !s.fall) setAnnounce(copy.arena.announce.purged);
      else if (h.boss && !s.boss) setAnnounce(copy.arena.announce.boss(h.boss.name));
      else if (h.beacon && !s.beacon) setAnnounce(copy.arena.announce.beacon);
      else if (h.layer > s.layer) setAnnounce(copy.arena.announce.layer(h.layer));
      else if (h.hp <= h.maxHp * 0.3 && !s.low) setAnnounce(copy.arena.announce.lowHp);
      seen.current = { level: h.level, boss: !!h.boss, fall: !!h.fall, beacon: !!h.beacon, layer: h.layer, low: h.hp <= h.maxHp * 0.3 };
      // The first level-up ever (M7c): PERKINS says what it is, once.
      if (h.offer) say('levelup', copy.arena.radio.levelup);
      // The first cards at the level cap with resources (SIM 1.28.0): what they bring, once.
      if (h.offer?.some((o) => o.kind === 'loot')) say('capRewards', copy.arena.radio.capRewards);
      // The tutorial's coaching (polish phase 3): one line at a time, never over another, each once, and only after the
      // briefing (a line behind it would time out unseen).
      if (coachRef.current && !briefingRef.current && !comms.radioBusy()) {
        const c = copy.tour.coach;
        const line: [string, string] | null =
          h.hp <= h.maxHp * 0.3 && !radioSeen('coach:lowhp') ? ['coach:lowhp', c.lowHp]
          : !radioSeen('coach:move') ? ['coach:move', c.move(keyLabels())]
          : h.kills >= 3 && !radioSeen('coach:gems') ? ['coach:gems', c.gems]
          : h.kills >= 12 && !radioSeen('coach:dash') ? ['coach:dash', c.dash(keyLabels())]
          : h.kills >= 25 && !radioSeen('coach:loot') ? ['coach:loot', c.loot]
          : h.phase === 'waves' && h.layer === 1 && h.phaseLeft <= 60 && !radioSeen('coach:boss') ? ['coach:boss', c.boss]
          : null;
        if (line) say(line[0], line[1]);
      }
      // The music follows the run (plan «banda sonora»): the sector's piece, its intensity, the Núcleo's, a choice.
      const scene = runScene({ hp: h.hp, maxHp: h.maxHp, phase: h.phase, layer: h.layer, status: h.status, boss: h.boss ? { phase: h.boss.phase } : null }, sim.sector.biome, deepLayer(sim), pausedRef.current);
      if (scene) music.set(scene);
    }, HUD_EVERY_MS);
    startMusic();
    return () => {
      clearInterval(id);
      music.release();
    };
  }, [sim, say, comms, pins]);

  // The burst Núcleo's bar fades out, then goes.
  useEffect(() => {
    if (purged === null) return;
    const id = setTimeout(() => setPurged(null), PURGED_MS);
    return () => clearTimeout(id);
  }, [purged]);

  // The chat sheet does not come into a run: it would take the keyboard and cover the playfield.
  useEffect(() => useUi.getState().closeChat(), []);

  // Keyboard, mouse and the reasons to pause.
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (typing(e)) return;
      if (dyingRef.current) {
        // The browser's own keys (reload, full screen, its shortcuts) still work, and do not skip.
        if (browserKey(e)) return;
        e.preventDefault();
        if (!e.repeat) skipDeath();
        return;
      }
      // The admin debug mode's panel (2026-11-15): F2 opens and closes it.
      if (e.code === 'F2' && debugRef.current) {
        e.preventDefault();
        setDebugOpen((o) => !o);
        return;
      }
      // Escape always pauses; the player's pause key too (Ajustes › Controles).
      if (e.code === 'Escape' || isAction('pause', e.code)) {
        if (sim.status === 'choosing' || briefingRef.current || askingRef.current) return;
        if (loopRef.current?.paused) resume();
        else pause();
        return;
      }
      if (isAction('dash', e.code)) {
        if (!e.repeat) askDash();
        e.preventDefault();
        return;
      }
      input.current.keys.add(e.code);
      // A key of the run (the arrows, Space…) never scrolls the page.
      if (actionOf(e.code) || e.code.startsWith('Arrow') || e.code === 'Space') e.preventDefault();
    };
    const up = (e: KeyboardEvent) => input.current.keys.delete(e.code);
    // Mouse buttons on the field (never on the HUD's buttons): the dash's (the left click by default), or a move.
    const canvas = canvasRef.current;
    const press = (e: PointerEvent) => {
      if (dyingRef.current) {
        skipDeath();
        return;
      }
      const code = mouseCode(e.button);
      if (isAction('dash', code)) {
        askDash();
        e.preventDefault();
      } else if (actionOf(code)) input.current.keys.add(code);
    };
    const release = (e: PointerEvent) => input.current.keys.delete(mouseCode(e.button));
    const noMenu = (e: MouseEvent) => e.preventDefault();
    canvas?.addEventListener('pointerdown', press);
    canvas?.addEventListener('contextmenu', noMenu);
    window.addEventListener('pointerup', release);
    const move = (e: MouseEvent) => {
      input.current.mouse = { x: e.clientX, y: e.clientY };
    };
    const hidden = () => {
      if (document.visibilityState === 'hidden') pause();
    };
    const blur = () => {
      input.current.keys.clear();
      pause();
    };
    // Leaving full screen (Esc held, F11, another app; galaxysurvivor.es plan, PR 3) pauses like losing the focus.
    const fullscreen = () => {
      if (!document.fullscreenElement) blur();
    };
    const leave = (e: BeforeUnloadEvent) => {
      if (!ended.current) e.preventDefault();
    };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    window.addEventListener('mousemove', move);
    window.addEventListener('blur', blur);
    window.addEventListener('beforeunload', leave);
    // The Windows app asks before closing while the run is on, as the browser does with the tab (plan «Galaxy Survivor
    // para Windows»); the ends below take it back.
    if (!ended.current) guardClose(true);
    document.addEventListener('visibilitychange', hidden);
    document.addEventListener('fullscreenchange', fullscreen);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      window.removeEventListener('mousemove', move);
      window.removeEventListener('blur', blur);
      window.removeEventListener('beforeunload', leave);
      guardClose(false);
      document.removeEventListener('visibilitychange', hidden);
      document.removeEventListener('fullscreenchange', fullscreen);
      canvas?.removeEventListener('pointerdown', press);
      canvas?.removeEventListener('contextmenu', noMenu);
      window.removeEventListener('pointerup', release);
    };
  }, [askDash, pause, resume, sim, skipDeath]);

  // Gamepad: left stick moves, right stick aims (manual aim), Start pauses, A or RB dash (A picks the highlighted
  // upgrade while the cards are up: no dash then).
  useEffect(() => {
    let raf = 0;
    let startWas = false;
    let dashWas = false;
    let skipWas = false;
    const poll = () => {
      const pad = typeof navigator.getGamepads === 'function' ? navigator.getGamepads()[0] : null;
      if (pad) {
        // While my probe dies, A or B skip its end (past the flash), and nothing else answers.
        const skip = SKIP_BUTTONS.some((b) => pad.buttons[b]?.pressed);
        if (dyingRef.current) {
          if (skip && !skipWas) skipDeath();
          skipWas = skip;
          raf = requestAnimationFrame(poll);
          return;
        }
        skipWas = skip;
        input.current.pad = { x: pad.axes[0] ?? 0, y: pad.axes[1] ?? 0, rx: pad.axes[2] ?? 0, ry: pad.axes[3] ?? 0 };
        const start = pad.buttons[9]?.pressed ?? false;
        // Start never resumes the run under the debug mode's question.
        if (start && !startWas && !askingRef.current) {
          if (loopRef.current?.paused) resume();
          else pause();
        }
        startWas = start;
        const dash = DASH_BUTTONS.some((b) => pad.buttons[b]?.pressed);
        if (dash && !dashWas) askDash();
        dashWas = dash;
      }
      raf = requestAnimationFrame(poll);
    };
    if (typeof requestAnimationFrame === 'function' && typeof navigator.getGamepads === 'function') raf = requestAnimationFrame(poll);
    return () => cancelAnimationFrame(raf);
  }, [askDash, pause, resume, skipDeath]);

  const choosing = hud.status === 'choosing' && hud.offer && !paused;
  return (
    <div className={`arena${reduced ? ' reduced' : ''}${dying ? ' dying' : ''}`}>
      <canvas ref={canvasRef} className="arena-canvas" aria-label={copy.arena.loading} />
      <WorldPins pins={pins} cards={cards} />
      <Hud hud={hud} content={run.content} onPause={pause} announce={announce} />
      {isTest ? <span className="arena-test-badge">{copy.arena.debug.badge}</span> : null}
      {debug && debugOpen ? (
        <DebugPanel
          content={run.content}
          speed={speed}
          onSpeed={debugActions.speed}
          hitboxes={hitboxes}
          onHitboxes={debugActions.hitboxes}
          info={info}
          onInfo={setInfo}
          god={god}
          onGod={debugActions.god}
          paused={paused}
          onPause={pause}
          onResume={resume}
          choosing={hud.status === 'choosing'}
          test={isTest}
          draft={debug.draft}
          owned={{ weapons: hud.weapons, passives: hud.passives }}
          onLevel={debugActions.level}
          onHeal={debugActions.heal}
          onLose={debugActions.lose}
          onClear={debugActions.clear}
          onCore={debugActions.core}
          onEvent={debugActions.event}
          onLayer={debugActions.layer}
          onGrant={debugActions.grant}
          replacing={replacing}
          onCancelReplace={() => setReplacing(null)}
          notice={notice}
          onClose={() => setDebugOpen(false)}
        />
      ) : null}
      {debug && info ? <DebugInfo sim={sim} rates={rates} now={clock.now} speed={speed} content={debug.draft ? copy.arena.debug.draft : copy.arena.debug.contentVersion(run.contentVersion)} /> : null}
      {asking ? (
        <Dialog title={copy.arena.debug.confirmTitle} role="alertdialog" onClose={() => cancelAsk(asking)} className="pause confirm">
          <p>{copy.arena.debug.confirmBody}</p>
          <div className="modal-actions">
            <button type="button" className="lip pill" onClick={() => cancelAsk(asking)} data-autofocus>
              {copy.arena.debug.cancel}
            </button>
            <button type="button" className="lip pill pill-solar" disabled={confirming} onClick={() => void confirmTest()}>
              {copy.arena.debug.confirm}
            </button>
          </div>
        </Dialog>
      ) : null}
      {hud.boss && <BossBar boss={hud.boss} />}
      {hud.fall ? <FallBar fall={hud.fall} /> : purged !== null ? <FallBar fall={{ name: purged, title: '', progress: 1 }} gone /> : null}
      <Comms comms={comms} hidden={!drawn || hud.status === 'choosing' || paused || briefing || !!asking || !!ending} alertsOff={!runNotices} />
      {briefing ? (
        <Briefing
          onLaunch={() => {
            // The briefing said what the run's opening line would.
            markRadioSeen('start');
            briefingRef.current = false;
            setBriefing(false);
            loopRef.current?.resume();
          }}
          onSkip={() => {
            coachRef.current = false;
            setCoaching(false);
            briefingRef.current = false;
            setBriefing(false);
            loopRef.current?.resume();
            onSkipTutorial?.();
          }}
        />
      ) : null}
      {ending && !dying && (
        <div className={`arena-ending ${ending}`} role="status">
          <b>{copy.arena.ending[ending]}</b>
        </div>
      )}
      {/* The death says it without the sign: only a screen reader hears it while it plays. */}
      {dying && (
        <p className="sr-only" role="status">
          {copy.arena.ending.died}
        </p>
      )}
      {choosing && (
        <LevelUp offer={hud.offer!} content={run.content} onPick={choose} />
      )}
      {paused && !over && !ending && !debugOpen && !asking && (
        <PauseMenu
          guide={pauseFocus(hud)}
          onDebug={debug ? () => setDebugOpen(true) : undefined}
          manualAim={manualAim}
          onManualAim={(on) => {
            aimRef.current = on;
            setManualAim(on);
            setAim(on);
          }}
          onResume={resume}
          onSkipTutorial={
            coaching && onSkipTutorial
              ? () => {
                  coachRef.current = false;
                  setCoaching(false);
                  onSkipTutorial();
                  resume();
                }
              : undefined
          }
          onAbandon={() => {
            ended.current = true;
            guardClose(false);
            setOver(true);
            loopRef.current?.stop();
            finish('abandoned');
          }}
        />
      )}
    </div>
  );
}

export default ArenaScreen;
