import { pieceName } from '@galaxy/shared';
import { type CSSProperties, useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { copy } from '../copy/es';
import { Icon, type IconName } from '../ui/Icon';
import { resourceIcon, type ResourceTone } from '../ui/resources';
import type { Reward, RewardCard } from './ready';

// The reward flying to the wallet (open beta): from the «Recoger» pressed, a few chips of each currency it gives arc
// up to that currency in the wallet, one after another, with its icon and colour from the resource registry; the
// wallet then counts up. Any wallet marked `data-wallet` is a target (Missions and the season screen, season shop plan
// PR 4), the season currency flies as its shard, and a piece (title, frame, avatar, skin) has nowhere to fly: it pops
// where it was collected as a little card with its name and fades. A season's gifts of any kind (plan «temporadas como
// fichas», PR 4) pop the same way: a galaxy in its tier's colour, a probe, a resource the wallet does not show.
// The station (lote 1.1, PR8) collects components and signals: components and raw material fly only to a wallet that
// shows them (never to a corner); a screen can ask for as many chips as the amount (4 to 12) instead of four, and
// `burst` says when the first one lands, when the wallet's chip hops. Nothing with reduced motion.

type Kind = Extract<ResourceTone, 'coins' | 'dust' | 'signal' | 'event-signal' | 'shards' | 'components' | 'material'>;
type Chip = { id: number; kind: Kind; x: number; y: number; dx: number; dy: number; delay: number };
type PieceKind = RewardCard['kind'];
type Piece = { id: number; kind: PieceKind; name: string; tier?: string; res?: string; x: number; y: number; delay: number };

const PIECE_ICON: Record<PieceKind, IconName> = { title: 'starOn', frame: 'trophy', avatar: 'trophy', skin: 'probe', galaxy: 'comet', probe: 'probe', resource: 'cube' };
/** The cards worth a celebration: a piece, a galaxy, a probe (a resource is not). */
export const BIG_CARDS: ReadonlySet<PieceKind> = new Set(['title', 'frame', 'avatar', 'skin', 'galaxy', 'probe']);
/** How long a chip takes to reach the wallet (the CSS `chip-fly`). */
export const FLIGHT_MS = 900;
const PIECE_MS = 1800;
const PIECE_GAP_MS = 260;
/** The wallet's chip hopping as the first chip of its kind lands (the station's demo). */
const HOP: Keyframe[] = [{ transform: 'translateY(0) scale(1)' }, { transform: 'translateY(-7px) scale(1.08)', offset: 0.4 }, { transform: 'translateY(0) scale(1)' }];
const HOP_MS = 320;
/** The kinds that fly only to a wallet that shows them: no screen keeps them in a corner. */
const ONLY_TO_CHIP: ReadonlySet<Kind> = new Set(['components', 'material']);
let next = 0;

/** What a reward gives of each kind that flies, in the order they leave. */
function amounts(reward: Reward): [Kind, number][] {
  const all: [Kind, number | undefined][] = [
    ['coins', reward.coins],
    ['dust', reward.dust],
    ['signal', reward.signal],
    // The event's own signals fly to their purple ticket, not to the normal ones.
    ['event-signal', reward.eventSignals],
    ['shards', reward.shards],
    ['components', reward.components],
    ['material', reward.material],
  ];
  return all.filter((x): x is [Kind, number] => (x[1] ?? 0) > 0);
}

/** How many chips fly for an amount: four, or with `perAmount` one per unit between 4 and 12. */
export function chipsFor(amount: number, perAmount: boolean): number {
  return perAmount ? Math.max(4, Math.min(12, Math.round(amount))) : 4;
}

/** The pieces a reward gives, each with its name as the player reads it, then its other cards (a season's gifts). */
export function piecesOf(reward: Reward): RewardCard[] {
  const out: RewardCard[] = [];
  if (reward.title) out.push({ kind: 'title', name: reward.title });
  if (reward.frame) out.push({ kind: 'frame', name: pieceName('frame', reward.frame) });
  if (reward.avatar) out.push({ kind: 'avatar', name: pieceName('avatar', reward.avatar) });
  if (reward.skin) out.push({ kind: 'skin', name: pieceName('skin', reward.skin) });
  return [...out, ...(reward.cards ?? [])];
}

/**
 * The flight of what a reward gives: `burst(from, reward)` from an element, or from the box it had (read before the
 * answer replaced it), and `view` rendered anywhere (it portals to the body). `burst` answers in how many ms the
 * first chip lands (0 when nothing flies), so a screen can hold its count until then.
 */
export function useClaimFx(reduced: boolean) {
  const [chips, setChips] = useState<Chip[]>([]);
  const [pieces, setPieces] = useState<Piece[]>([]);
  // Its timers (the hop, the chips and the pieces leaving) go with the screen: none runs once it is gone.
  const timers = useRef(new Set<ReturnType<typeof setTimeout>>());
  const later = useCallback((fn: () => void, ms: number) => {
    const id = setTimeout(() => {
      timers.current.delete(id);
      fn();
    }, ms);
    timers.current.add(id);
  }, []);
  useEffect(() => {
    const pending = timers.current;
    return () => {
      pending.forEach(clearTimeout);
      pending.clear();
    };
  }, []);
  const burst = useCallback(
    (from: Element | DOMRectReadOnly | null, reward: Reward, { perAmount = false }: { perAmount?: boolean } = {}): number => {
      if (reduced || !from || typeof document === 'undefined') return 0;
      const a = 'getBoundingClientRect' in from ? from.getBoundingClientRect() : from;
      const x = a.left + a.width / 2;
      const y = a.top + a.height / 2;
      const made: Chip[] = [];
      let lands = 0;
      let k = 0;
      for (const [kind, amount] of amounts(reward)) {
        const chip = document.querySelector(`[data-wallet] .res.${kind}`);
        if (!chip && ONLY_TO_CHIP.has(kind)) continue;
        const to = chip?.getBoundingClientRect();
        const tx = to ? to.left + 14 : window.innerWidth - 80;
        const ty = to ? to.top + to.height / 2 : 40;
        const n = chipsFor(amount, perAmount);
        for (let i = 0; i < n; i++) {
          const off = (i - (n - 1) / 2) * 10;
          made.push({ id: ++next, kind, x: x + off, y, dx: tx - x - off, dy: ty - y, delay: k * 120 + i * 70 });
        }
        const first = k * 120 + FLIGHT_MS;
        if (lands === 0) lands = first;
        // Its chip in the wallet hops as the first one lands (the count climbs from then on).
        if (chip && typeof (chip as HTMLElement).animate === 'function') later(() => (chip as HTMLElement).animate(HOP, { duration: HOP_MS, easing: 'cubic-bezier(.34, 1.56, .64, 1)' }), first);
        k++;
      }
      // The pieces pop one after another over the button, once the first chips have left it, stacked upwards.
      const popped: Piece[] = piecesOf(reward).map((p, i) => ({ id: ++next, ...p, x, y: y - i * 48, delay: 120 + i * PIECE_GAP_MS }));
      if (made.length > 0) {
        setChips((c) => [...c, ...made]);
        const ids = new Set(made.map((c) => c.id));
        // Gone once the last one has landed (the latest leaves last).
        later(() => setChips((c) => c.filter((x) => !ids.has(x.id))), Math.max(...made.map((c) => c.delay)) + FLIGHT_MS + 100);
      }
      if (popped.length > 0) {
        setPieces((c) => [...c, ...popped]);
        const ids = new Set(popped.map((c) => c.id));
        later(() => setPieces((c) => c.filter((x) => !ids.has(x.id))), PIECE_MS + popped.length * PIECE_GAP_MS + 200);
      }
      return lands;
    },
    [reduced, later],
  );
  const view =
    (chips.length > 0 || pieces.length > 0) && typeof document !== 'undefined'
      ? createPortal(
          <div className="claim-fx" aria-hidden="true">
            {chips.map((c) => (
              <span
                key={c.id}
                className={`claim-chip ${c.kind}`}
                style={{ left: `${c.x}px`, top: `${c.y}px`, '--dx': `${c.dx}px`, '--dy': `${c.dy}px`, animationDelay: `${c.delay}ms` } as CSSProperties}
              >
                <Icon name={resourceIcon(c.kind)} />
              </span>
            ))}
            {pieces.map((p) => (
              <span key={p.id} className={`claim-piece ${p.kind}`} data-tier={p.tier} style={{ left: `${p.x}px`, top: `${p.y}px`, animationDelay: `${p.delay}ms` }}>
                <Icon name={p.kind === 'resource' && p.res ? resourceIcon(p.res) : PIECE_ICON[p.kind]} />
                <small>{copy.missions.piece[p.kind]}</small>
                <b>{p.name}</b>
              </span>
            ))}
          </div>,
          document.body,
        )
      : null;
  return { burst, view };
}
