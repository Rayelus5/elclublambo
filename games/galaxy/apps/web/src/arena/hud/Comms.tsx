import { type CSSProperties, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { copy } from '../../copy/es';
import { playPerkins } from '../../perkins/perkins-sfx';
import { type PerkinsMood, PerkinsPortrait } from '../../perkins/Portrait';
import { parseRich, type RichPart, richSlice, richUnits } from '../../perkins/rich';
import { RichText, richPlain } from '../../perkins/RichText';
import { Icon } from '../../ui/Icon';
import { useReducedMotion } from '../../ui/motion';
import { resourceIcon } from '../../ui/resources';
import { type Comms as Channel, type CommsCard, type CommsView, type Loot, type LootResource, typedAt } from '../notices';

// PERKINS's channel in a run (lote 1.1, the owner's demo «perkins», DESIGN_SYSTEM §8 quinquies): one card at a time at
// the top centre, under the HUD (and under the Núcleo's bar), at most 560 px wide. Each card has his face in its mood,
// the channel's tag (ALERTA, BOTÍN, AVISO, RADIO), his rich text, loot chips and a thin bar for the time left. It comes in
// as a CRT sweep (a glitch for danger) and folds to a line on the way out; with reduced motion it fades and the text is
// whole at once. The queue is arena/notices.ts; this drives its clock and draws it. It never catches the pointer.
// Beta 1.2: the clock ticks 30 times a second but React only draws again when the card shows something new (a radio's
// next letters, his face turning, a card coming or going); the time bar runs in CSS from where the card's time stands.

const TICK_MS = 33;
/** An alert's face talks this long, then listens. */
const TALK_MS = 1100;
const ORDER: readonly LootResource[] = ['coins', 'dust', 'components', 'signal'];
const t = copy.arena.comms;

/** His face for a card: thinking on danger, pleased with loot, talking while he speaks. */
function moodOf(card: CommsCard, typing: boolean): PerkinsMood {
  if (card.kind === 'danger') return 'think';
  if (card.kind === 'loot') return 'happy';
  if (card.kind === 'radio') return typing ? 'talk' : 'idle';
  return card.t < TALK_MS ? 'talk' : 'idle';
}

/**
 * What of a card's clock shows on screen: a radio's typed units (all of them with reduced motion), or whether an alert's
 * face still talks. The card is drawn again only when this, or the card itself, changes.
 */
function stageOf(card: CommsCard | null, reduced: boolean, parse: (text: string) => readonly RichPart[]): number {
  if (!card) return -1;
  if (card.kind !== 'radio') return card.t < TALK_MS ? 0 : 1;
  return reduced ? -1 : typedAt(parse(card.text), card.t);
}

const sameLoot = (a: Loot | null, b: Loot | null) => a === b || (!!a && !!b && ORDER.every((k) => a[k] === b[k]));
/** The same card in the same state and the same queue (its clock aside: `stageOf` says when that shows). */
const sameView = (a: CommsView, b: CommsView) =>
  a.card?.id === b.card?.id &&
  a.card?.leaving === b.card?.leaving &&
  a.card?.rev === b.card?.rev &&
  a.queue.length === b.queue.length &&
  a.queue.every((q, i) => q.kind === b.queue[i]!.kind && q.held === b.queue[i]!.held);

/** What the chips say now: a new card its amounts at once; more loot joining counts up to them (at once when reduced). */
function countUp(prev: { id: number; loot: Loot | null }, card: CommsCard | null, dt: number, now: boolean): Loot | null {
  if (!card?.loot) return null;
  if (prev.id !== card.id || !prev.loot) return { ...card.loot };
  const out: Loot = { ...prev.loot };
  for (const k of ORDER) {
    const want = card.loot[k];
    const have = out[k];
    if (want === undefined) continue;
    if (have === undefined || now || have >= want) out[k] = want;
    else out[k] = Math.min(want, have + Math.max(1, Math.ceil(((want - have) * dt * 9) / 1000)));
  }
  return out;
}

/**
 * The channel. `hidden`: the level-up cards or the pause are open (it hides and its clock stops). `alertsOff`: the run's
 * settings turned the alerts off (the radio still talks). `clock`: ms that only go forward (the tests drive it).
 */
export function Comms({ comms, hidden, alertsOff, clock = Date.now }: { comms: Channel; hidden: boolean; alertsOff: boolean; clock?: () => number }) {
  const reduced = useReducedMotion();
  const live = useRef({ hidden, reduced, clock });
  useEffect(() => {
    live.current = { hidden, reduced, clock };
  });
  const [state, setState] = useState(() => {
    comms.setAlertsOff(alertsOff);
    const view = comms.tick(clock(), { hidden, reduced });
    return { view, stage: stageOf(view.card, reduced, parseRich), loot: view.card?.loot ?? null, lootId: view.card?.id ?? -1 };
  });
  useEffect(() => comms.setAlertsOff(alertsOff), [comms, alertsOff]);

  useEffect(() => {
    let last = live.current.clock();
    // The card's text parsed once, not on every tick.
    let parsed: { text: string; parts: readonly RichPart[] } = { text: '', parts: [] };
    const parse = (text: string) => {
      if (parsed.text !== text) parsed = { text, parts: parseRich(text) };
      return parsed.parts;
    };
    const id = setInterval(() => {
      const { hidden: h, reduced: r, clock: now } = live.current;
      const at = now();
      const view = comms.tick(at, { hidden: h, reduced: r });
      const stage = stageOf(view.card, r, parse);
      const dt = at - last;
      last = at;
      setState((prev) => {
        const loot = countUp({ id: prev.lootId, loot: prev.loot }, view.card, dt, r || h);
        return sameView(prev.view, view) && prev.stage === stage && sameLoot(prev.loot, loot) ? prev : { view, stage, loot, lootId: view.card?.id ?? -1 };
      });
    }, TICK_MS);
    return () => clearInterval(id);
  }, [comms]);

  const card = state.view.card;
  // Sounds: his radio blip, an alert's, the radio being cut and a chip joining (his voice: Ajustes, sonidos).
  const heard = useRef<{ id: number; leaving: CommsCard['leaving']; rev: number }>({ id: -1, leaving: null, rev: 0 });
  useEffect(() => {
    if (!card || hidden) return;
    const h = heard.current;
    if (card.id !== h.id) {
      if (!card.leaving) playPerkins(card.kind === 'radio' ? 'radio' : 'alert');
    } else if (card.leaving === 'cut' && h.leaving !== 'cut') playPerkins('cut');
    else if (card.rev > h.rev) playPerkins('pop');
    heard.current = { id: card.id, leaving: card.leaving, rev: card.rev };
  }, [card, hidden]);

  // Where the card ends, for what sits under it (the Static's warning, the teammate being watched): set on its parent.
  // While it shows (`rn-on`), it is the HUD's box at the top centre: the world cards under it make room (hud-insets).
  // The wrapper reaches from the arena's top to the card's foot (app.css: its room above is padding), so its own box
  // says where the card ends: measured when the card changes, and whenever that box changes size (beta 1.2: the
  // Núcleo's bar coming or going moves the card, and what sat under it was left where it was). Layout sizes, so the
  // card's own entrance (a transform) and the large screens' zoom (the same on what sits under it) change nothing.
  const wrap = useRef<HTMLDivElement>(null);
  const showing = !!card && !card.leaving && !hidden;
  const shows = useRef(showing);
  const measure = useRef(() => {
    const el = wrap.current;
    const box = el?.firstElementChild;
    el?.parentElement?.style.setProperty('--rn-bottom', `${shows.current && box ? el.offsetTop + el.offsetHeight : 0}px`);
  });
  useLayoutEffect(() => {
    shows.current = showing;
    measure.current();
  }, [showing, card?.id, card?.rev, card?.text]);
  useEffect(() => {
    const el = wrap.current;
    const host = el?.parentElement;
    const watch = el && typeof ResizeObserver === 'function' ? new ResizeObserver(() => measure.current()) : null;
    // Its border box: what changes when the Núcleo's bar goes is its padding over the card, not the card.
    if (el) watch?.observe(el, { box: 'border-box' });
    return () => {
      watch?.disconnect();
      host?.style.removeProperty('--rn-bottom');
    };
  }, []);

  return (
    <div ref={wrap} className={`rn-wrap${hidden ? ' rn-hide' : ''}${showing ? ' rn-on' : ''}`}>
      {card ? <CommsCardView key={card.id} card={card} queue={state.view.queue} reduced={reduced} loot={state.loot} /> : null}
    </div>
  );
}

function CommsCardView({ card, queue, reduced, loot }: { card: CommsCard; queue: CommsView['queue']; reduced: boolean; loot: Loot | null }) {
  const parts = useMemo(() => parseRich(card.text), [card.text]);
  const radio = card.kind === 'radio';
  const total = richUnits(parts);
  const typed = radio && !reduced ? typedAt(parts, card.t) : total;
  const typing = typed < total;
  const motion = card.leaving ? (reduced ? 'rn-fadeout' : card.leaving === 'cut' ? 'rn-cut' : 'rn-out') : reduced ? 'rn-fade' : card.kind === 'danger' && !card.resumed ? 'rn-in rn-glitch' : 'rn-in';
  // A radio line is read once by the screen reader; the alerts are read by the HUD's live region (announce.ts).
  const a11y = radio ? { role: 'status' as const, 'aria-label': card.who } : { 'aria-hidden': true as const };
  const chips = loot ? ORDER.filter((k) => (loot[k] ?? 0) > 0) : [];
  return (
    <div className={`rn-card t-${card.kind} ${motion}`} {...a11y}>
      <span className="rn-por" aria-hidden="true">
        <PerkinsPortrait mood={moodOf(card, typing)} />
        <i className="rn-scan" />
      </span>
      <div className="rn-body">
        <div className="rn-head" aria-hidden="true">
          <b className="rn-who">{card.who}</b>
          <span className="rn-tag">
            <i />
            {t.tags[card.kind]}
          </span>
          {card.resumed ? <span className="rn-again">{t.again}</span> : null}
          {queue.length > 0 ? (
            <span className="rn-q">
              <small>{t.queued}</small>
              {queue.slice(0, 6).map((q, i) => (
                <i key={i} className={`t-${q.kind}${q.held ? ' rn-held' : ''}`} />
              ))}
            </span>
          ) : null}
        </div>
        <p className="rn-text">
          {radio ? <span className="sr-only">{richPlain(parts)}</span> : null}
          <span className="rn-ghost" aria-hidden="true">
            <RichText parts={parts} />
          </span>
          <span className="rn-typed" aria-hidden="true">
            <RichText parts={typing ? richSlice(parts, typed) : parts} />
            {typing ? <i className="rn-caret" /> : null}
          </span>
        </p>
        {chips.length > 0 ? (
          <div className={`rn-chips${card.rev > 0 ? ' rn-more' : ''}`} aria-hidden="true">
            {chips.map((k) => (
              <span key={k} className={`rn-chip k-${k}`}>
                <Icon name={resourceIcon(k)} />
                <b key={card.rev}>{t.chip(k, loot![k]!)}</b>
              </span>
            ))}
          </div>
        ) : null}
      </div>
      <span className="rn-time" aria-hidden="true">
        <TimeBar key={`${card.rev}:${card.duration}`} t={card.t} duration={card.duration} />
      </span>
    </div>
  );
}

/**
 * The time a card has left, a CSS animation (app.css `rn-time`) from where its time stands when it is drawn: once per
 * card, and again when loot joining it gives it more. The channel's pause (`rn-hide`) pauses it too.
 */
function TimeBar({ t: at, duration }: { t: number; duration: number }) {
  const [from] = useState(() => ({ left: Math.max(0, 1 - at / duration), ms: Math.max(0, Math.round(duration - at)) }));
  return <i style={{ '--rn-left': from.left.toFixed(4), '--rn-ms': `${from.ms}ms` } as CSSProperties} />;
}
