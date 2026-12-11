import type { RoomId, StationRoomView, StationView, Wallet } from '@galaxy/shared';
import { type CSSProperties, type ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { copy } from '../copy/es';
import { useClaimFx } from '../missions/ClaimFx';
import { playPerkins } from '../perkins/perkins-sfx';
import { PerkinsCard } from '../perkins/PerkinsCard';
import { burstFor, type Burst, type Particle, stepParticles } from '../scanner/fx';
import { Celebration } from '../ui/Celebration';
import { Icon } from '../ui/Icon';
import { playLevelUp } from '../workshop/sfx';
import { roomSheetUrl } from './art';
import { setStationCelebrating } from './celebrating';
import { LIGHTUP } from './lightup';
import { type Box, RoomLightup } from './RoomLightup';
import { playLightOn, playPowerUp } from './sfx';

// The station's moments (lote 1.1, PR8; the approved demo's «Estación» tab). Today a repair, a collection or an upgrade
// happen in silence; now:
// - **Repair:** the panel closes and the station dims round the room (a spotlight); the room lights up light by light
//   (RoomLightup), still showing its broken plate, with a power-up hum and a note per light; at the flash it works: confetti
//   (scanner/fx.ts `burstFor`, in the station's colours, from the room), the banner «¡Antena reparada!» with its sparks
//   and flash from the room (ui/Celebration), the level-up's chord; then PERKINS, pleased, says one line (not during
//   the tutorial, whose own PERKINS speaks next: the tour waits until the banner is gone, station/celebrating.ts).
// - **Collect:** the panel closes, the room pulses and what it gave flies from the room to its chip in the bar
//   (missions/ClaimFx, one chip a unit between 4 and 12); the bar keeps its number until the first chip lands, then
//   counts them in, with PERKINS's collect chime. The amount is the answer's, never the panel's.
// - **Upgrade:** a smaller one: the room zaps, sparks and a ring from it, and «Nivel N» pops over it, with the chord.
// Reduced motion: only the banners and the sounds.

const t = copy.station;
/** The repair's confetti: the station's own colours (Terminal first, for the rings), as the demo drew them. */
const REPAIR_COLORS = ['#45e3a6', '#ffc94a', '#9b86ff', '#ff6b7a', '#bfe3ff', '#ffffff'];
const UPGRADE_COLORS = ['#45e3a6', '#bfffe6', '#ffc94a', '#ffffff'];
const FLASH_MS = LIGHTUP.flash * 1000;
/** How long each piece stays (ms after the repair, or after the flash for what comes with it). */
const BANNER_MS = 3400;
/** After the flash: PERKINS comes in, the veil lifts, the room's glow goes out (ms). */
const PERKINS_AFTER = 450;
const PERKINS_MS = 5200;
const VEIL_AFTER = 3250;
const LIT_AFTER = 4150;
const ZAP_MS = 1100;
const PULSE_MS = 700;

type Repair = {
  kind: 'repair';
  key: number;
  id: RoomId;
  reduced: boolean;
  art: Box;
  /** The two strips of the light-up (none when the room has no art). */
  from?: string;
  to?: string;
  lighting: boolean;
  lit: boolean;
  veil: boolean;
  perkins: 'no' | 'in' | 'out';
  /** Where the banner sits: below the room when the room is high on the screen. */
  bannerTop?: number;
};
type Upgrade = { kind: 'upgrade'; key: number; id: RoomId; reduced: boolean; art: Box; level: number; sparks: boolean };
type Scene = Repair | Upgrade;

const boxOf = (el: Element | null | undefined): Box => {
  const r = el?.getBoundingClientRect();
  return r ? { x: r.left, y: r.top, w: r.width, h: r.height } : { x: 0, y: 0, w: 0, h: 0 };
};
const roomEl = (id: RoomId) => document.querySelector(`[data-room="${id}"]`);
const artEl = (id: RoomId) => roomEl(id)?.querySelector('.room-art') ?? null;
const screenSize = () => ({ w: typeof window === 'undefined' ? 1280 : window.innerWidth, h: typeof window === 'undefined' ? 720 : window.innerHeight });

/** Confetti, sparks and rings on one canvas over the page; rings grow to `reach` px. Gone when all is spent. */
function BurstCanvas({ burst, reach, className }: { burst: Burst; reach: number; className: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    const g = c?.getContext('2d');
    if (!c || !g) return;
    const { w, h } = screenSize();
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    c.width = Math.round(w * dpr);
    c.height = Math.round(h * dpr);
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.imageSmoothingEnabled = false;
    let ps: Particle[] = burst.particles;
    let elapsed = 0;
    let last = performance.now();
    let raf = 0;
    const draw = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      elapsed += dt;
      ps = stepParticles(ps, dt);
      g.clearRect(0, 0, w, h);
      for (const ring of burst.rings) {
        const k = (elapsed - ring.delay) / ring.max;
        if (k < 0 || k > 1) continue;
        g.globalAlpha = 1 - k;
        g.strokeStyle = ring.color;
        g.lineWidth = Math.max(2, Math.round(4 * (1 - k)));
        g.beginPath();
        g.arc(ring.x, ring.y, 30 + reach * (1 - (1 - k) ** 3), 0, Math.PI * 2);
        g.stroke();
      }
      for (const p of ps) {
        const k = 1 - p.life / p.max;
        g.fillStyle = p.color;
        if (p.kind === 'spark') {
          g.globalAlpha = k;
          g.fillRect(Math.round(p.x), Math.round(p.y), p.size, p.size);
        } else {
          // A flat piece of confetti turning: its width breathes with the turn.
          g.globalAlpha = Math.min(1, k * 2.5);
          const cw = Math.max(1, Math.round(p.size * Math.abs(Math.cos(p.rot))));
          const chh = Math.round(p.size * 0.62);
          g.fillRect(Math.round(p.x - cw / 2), Math.round(p.y - chh / 2), cw, chh);
        }
      }
      g.globalAlpha = 1;
      if (ps.length > 0 || burst.rings.some((r) => elapsed < r.delay + r.max)) raf = requestAnimationFrame(draw);
      else g.clearRect(0, 0, w, h);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [burst, reach]);
  return <canvas ref={ref} className={className} aria-hidden="true" />;
}

/** What the screen asks of its moments, and what it draws while they play. */
export interface StationFx {
  /** A room repaired: `before` is its view before the repair, `after` the station's answer. */
  repair: (before: StationRoomView, after: StationView) => void;
  /** A machine upgraded to its next level. */
  upgrade: (before: StationRoomView, after: StationView) => void;
  /** What a machine gave (`amount`, read from the answer), now `total` in the wallet. */
  collect: (id: 'refinery' | 'antenna', amount: number, total: number) => void;
  /** The room as the deck shows it now: a room lighting up keeps its old look until the flash. */
  shown: (room: StationRoomView) => StationRoomView;
  /** The room's effect classes (spotlight, lit, zap, pulse). */
  classOf: (id: RoomId) => string;
  /** The wallet as the bar shows it: what is still flying is not counted yet. */
  wallet: (w: Wallet | undefined) => Wallet | undefined;
  /** The spotlight's veil, drawn inside the station (under the room it lights). */
  veil: ReactNode;
  /** Everything over the page: the light-up, confetti, the banner, PERKINS, the new level and the chips. */
  layer: ReactNode;
}

export function useStationFx({ reduced, tour }: { reduced: boolean; tour: boolean }): StationFx {
  const [scene, setScene] = useState<Scene | null>(null);
  const [held, setHeld] = useState<StationRoomView | null>(null);
  const [classes, setClasses] = useState<Partial<Record<RoomId, string>>>({});
  const [flying, setFlying] = useState<Partial<Wallet>>({});
  const claim = useClaimFx(reduced);
  const key = useRef(0);
  /** The scene's timers (a new repair or upgrade ends the one playing) and the collections' (they overlap). */
  const sceneTimers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const otherTimers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const sceneAt = (ms: number, fn: () => void) => sceneTimers.current.push(setTimeout(fn, ms));
  const otherAt = (ms: number, fn: () => void) => otherTimers.current.push(setTimeout(fn, ms));
  const setClass = (id: RoomId, cls: string) => setClasses((c) => ({ ...c, [id]: cls }));
  const patch = <S extends Scene>(k: number, change: Partial<S>) => setScene((s) => (s && s.key === k ? ({ ...s, ...change } as Scene) : s));

  /** Ends the scene playing at once: the room shows what it is, nothing stays lit. */
  const settle = useCallback(() => {
    sceneTimers.current.forEach(clearTimeout);
    sceneTimers.current = [];
    setScene(null);
    setHeld(null);
    setClasses((c) => Object.fromEntries(Object.entries(c).filter(([, v]) => v === 'st-fx-pulse')));
    setStationCelebrating(false);
  }, []);
  useEffect(
    () => () => {
      sceneTimers.current.forEach(clearTimeout);
      otherTimers.current.forEach(clearTimeout);
      setStationCelebrating(false);
    },
    [],
  );
  // An answer that arrives after the station is gone (the player left mid-request) plays nothing (beta 1.2, M2).
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const repair = (before: StationRoomView, after: StationView) => {
    if (!alive.current) return;
    settle();
    const id = before.id;
    const room = after.rooms.find((r) => r.id === id);
    const k = ++key.current;
    const art = boxOf(artEl(id));
    const whole = boxOf(roomEl(id));
    const { h } = screenSize();
    // A room high on the screen keeps its banner below it, never over the room lighting up.
    const bannerTop = whole.h > 0 && whole.y < h * 0.42 ? Math.round(whole.y + whole.h + 26) : undefined;
    setStationCelebrating(true);
    if (reduced) {
      setScene({ kind: 'repair', key: k, id, reduced, art, lighting: false, lit: true, veil: false, perkins: 'no', bannerTop });
      playLevelUp();
      sceneAt(BANNER_MS, settle);
      return;
    }
    const from = roomSheetUrl(id, 'broken', 0);
    const to = roomSheetUrl(id, 'working', room?.level ?? 1);
    setHeld(before);
    setClass(id, 'repair-focus');
    setScene({ kind: 'repair', key: k, id, reduced, art, from, to, lighting: true, lit: false, veil: true, perkins: 'no', bannerTop });
    playPowerUp();
    // Everything after the flash counts from it: a busy page never skips the banner nor cuts it short.
    sceneAt(FLASH_MS, () => {
      setHeld(null);
      setClass(id, 'repair-focus repair-lit');
      patch<Repair>(k, { lit: true });
      playLevelUp();
      sceneAt(LIGHTUP.fade * 1000 + 100, () => patch<Repair>(k, { lighting: false }));
      if (!tour) {
        sceneAt(PERKINS_AFTER, () => patch<Repair>(k, { perkins: 'in' }));
        sceneAt(PERKINS_AFTER + PERKINS_MS, () => patch<Repair>(k, { perkins: 'out' }));
      }
      sceneAt(BANNER_MS, () => {
        patch<Repair>(k, { lit: false });
        setStationCelebrating(false);
      });
      sceneAt(VEIL_AFTER, () => {
        patch<Repair>(k, { veil: false });
        setClass(id, 'repair-lit');
      });
      sceneAt(LIT_AFTER, () => setClass(id, ''));
      sceneAt(tour ? LIT_AFTER : PERKINS_AFTER + PERKINS_MS + 400, settle);
    });
  };

  const upgrade = (before: StationRoomView, after: StationView) => {
    if (!alive.current) return;
    settle();
    const id = before.id;
    const level = after.rooms.find((r) => r.id === id)?.level ?? before.level + 1;
    const k = ++key.current;
    const art = boxOf(artEl(id));
    playLevelUp();
    if (reduced) {
      setScene({ kind: 'upgrade', key: k, id, reduced, art, level, sparks: false });
      sceneAt(1800, settle);
      return;
    }
    // The zap shows the old room flashing; the new one appears as the sparks fly.
    setHeld(before);
    setClass(id, 'st-fx-zap');
    sceneAt(220, () => {
      setHeld(null);
      setScene({ kind: 'upgrade', key: k, id, reduced, art, level, sparks: true });
    });
    sceneAt(ZAP_MS, () => setClass(id, ''));
    sceneAt(2200, settle);
  };

  const collect = (id: 'refinery' | 'antenna', amount: number, total: number) => {
    const res = id === 'refinery' ? 'components' : 'signal';
    if (amount <= 0 || !alive.current) return;
    if (reduced) {
      playPerkins('collect');
      return;
    }
    setClasses((c) => ({ ...c, [id]: c[id] ? `${c[id]} st-fx-pulse` : 'st-fx-pulse' }));
    otherAt(PULSE_MS, () => setClasses((c) => ({ ...c, [id]: (c[id] ?? '').replace(/\s*st-fx-pulse/, '') })));
    const lands = claim.burst(artEl(id), { [res]: amount }, { perAmount: true });
    playPerkins('fly');
    if (lands <= 0) {
      playPerkins('collect');
      return;
    }
    // The bar keeps its number until the first chip lands, then counts them in.
    setFlying((f) => ({ ...f, [res]: total - amount }));
    otherAt(lands, () => {
      setFlying((f) => {
        const next = { ...f };
        delete next[res];
        return next;
      });
      playPerkins('collect');
    });
  };

  const shown = (room: StationRoomView) => (held && held.id === room.id ? held : room);
  const classOf = (id: RoomId) => classes[id] ?? '';
  const wallet = (w: Wallet | undefined) => (w && Object.keys(flying).length > 0 ? ({ ...w, ...flying } as Wallet) : w);

  const veil = scene?.kind === 'repair' && !scene.reduced ? <RepairVeil art={scene.art} on={scene.veil} /> : null;
  const layer = (
    <>
      {scene && typeof document !== 'undefined' ? createPortal(<SceneLayer key={scene.key} scene={scene} />, document.body) : null}
      {claim.view}
    </>
  );
  return { repair, upgrade, collect, shown, classOf, wallet, veil, layer };
}

/** The station dimmed round the room that lights up: a radial veil with the room in its hole. */
function RepairVeil({ art, on }: { art: Box; on: boolean }) {
  const place = { '--x': `${art.x + art.w / 2}px`, '--y': `${art.y + art.h / 2}px`, '--r': `${Math.max(art.w, art.h) * 0.62}px` } as CSSProperties;
  return <div className={`repair-veil${on ? ' on' : ''}`} style={place} aria-hidden="true" />;
}

function SceneLayer({ scene }: { scene: Scene }) {
  const { w, h } = screenSize();
  const cx = scene.art.x + scene.art.w / 2;
  const cy = scene.art.y + scene.art.h / 2;
  // The bursts are made once per scene (seeded by the room: the same repair always bursts the same way).
  const [confetti] = useState(() => {
    if (scene.kind !== 'repair') return null;
    const b = burstFor('epic', `repair:${scene.id}`, w, h, { at: { x: cx, y: cy }, colors: REPAIR_COLORS });
    // The sparks and the flash are the banner's (ui/Celebration); the confetti and the rings, this one's.
    return { ...b, particles: b.particles.filter((p) => p.kind === 'confetti') };
  });
  const [sparks] = useState(() => (scene.kind === 'upgrade' ? burstFor('uncommon', `upgrade:${scene.id}:${scene.level}`, w, h, { at: { x: cx, y: scene.art.y + scene.art.h * 0.55 }, colors: UPGRADE_COLORS }) : null));
  if (scene.kind === 'upgrade') {
    return (
      <div className="st-fx-layer" aria-hidden="true">
        {scene.sparks && sparks ? <BurstCanvas burst={sparks} reach={110} className="st-fx-sparks" /> : null}
        <span className="st-fx-pop" style={{ left: cx, top: scene.art.y + scene.art.h * 0.55 }}>
          <Icon name="starOn" />
          <b>{t.level(scene.level)}</b>
        </span>
      </div>
    );
  }
  const subtitle = t.fx.repairedSub[scene.id] ?? t.hints[scene.id];
  const line = t.fx.perkins[scene.id] ?? t.fx.perkinsAny;
  const place = { '--repair-flash': `${Math.round(scene.art.w * 1.1)}px`, ...(scene.bannerTop !== undefined ? { '--repair-top': `${scene.bannerTop}px` } : {}) } as CSSProperties;
  return (
    <div className="st-fx-layer">
      {scene.lighting && scene.from && scene.to ? <RoomLightup box={scene.art} from={scene.from} to={scene.to} onLight={playLightOn} /> : null}
      {scene.lit && !scene.reduced && confetti ? <BurstCanvas burst={confetti} reach={260} className="repair-confetti" /> : null}
      {scene.lit ? (
        <div className="repair-celebration" style={place}>
          <Celebration title={t.fx.repaired[scene.id]} subtitle={subtitle} reduced={scene.reduced} at={{ x: cx, y: cy }} />
        </div>
      ) : null}
      {scene.perkins !== 'no' ? (
        <div className={`repair-pk${scene.perkins === 'out' ? ' repair-out' : ''}`} aria-live="polite">
          <PerkinsCard text={line} doneMood="happy" />
        </div>
      ) : null}
    </div>
  );
}
