import { type Content, isLoot, type SimEvent } from '@galaxy/sim';
import { coreRadio } from '../codex/texts';
import { copy } from '../copy/es';
import { parseRich, type RichPart, richUnitAt, richUnits } from '../perkins/rich';
import { eventName } from './event-names';

// PERKINS's channel in a run (lote 1.1, the owner's demo «perkins»; before, 2026-11-16, plain centre-screen notices and
// a radio at the bottom). Everything the run says goes through one channel under the HUD, one card at a time, in his
// rich text (perkins/rich.ts):
//   - alerts: ALERTA (danger), BOTÍN (loot) and AVISO (info), about 3.2 s each;
//   - his radio lines, 7 s while they type themselves out.
// The queue ranks them: an alert cuts the radio and the radio picks up where it was after it; loot within 1.5 s joins one
// card; the radio never cuts an alert. Its clock stops while the level-up cards or the pause are open. The run's
// settings turn the alerts off (`runNotices`); the radio still talks. Only my own pickups and my own Static speak (in a
// group, the others' are theirs). Pure: the screen drives it (arena/hud/Comms.tsx) and the screen reader's live region
// reads the same moments (announce.ts).

export type CommsKind = 'danger' | 'loot' | 'info' | 'radio';
export type LootResource = 'coins' | 'dust' | 'components' | 'signal';
export type Loot = Partial<Record<LootResource, number>>;

/** Something to say: an alert or a radio line. */
export interface CommsLine {
  kind: CommsKind;
  /** Rich text. Loot: its headline when it is the first (or only) one on its card. */
  text: string;
  /** Loot: the same inside a joined headline («Nave saqueada y cápsula abierta»). */
  tail?: string;
  /** Loot: what it gave, from the event. */
  loot?: Loot;
  /** Radio: who speaks (PERKINS when absent). */
  who?: string;
  /** Radio: the line's id (arena/settings.ts radioSeen), so the same line never waits twice. */
  id?: string;
}

/** The card on the channel (or folding away). */
export interface CommsCard {
  /** Unique for each showing: a radio picked up again comes back as a new card, and its entrance plays again. */
  id: number;
  kind: CommsKind;
  text: string;
  who: string;
  loot: Loot | null;
  /** Grows each time more loot joins the card. */
  rev: number;
  /** Ms on air; a radio picked up again goes on from where it was cut (its typing too). */
  t: number;
  duration: number;
  /** A radio line picked up after an alert cut it («Sigue»). */
  resumed: boolean;
  /** Folding away: its time is up (`out`), or an alert or the alerts' switch cut it (`cut`). */
  leaving: null | 'out' | 'cut';
}

export interface CommsView {
  card: CommsCard | null;
  /** What waits, in order, and the radio line an alert cut (`held`). */
  queue: { kind: CommsKind; held: boolean }[];
}

export const ALERT_MS = 3200;
export const RADIO_MS = 7000;
/** Loot this soon after the last joins its card. */
export const MERGE_MS = 1500;
/** The fold away (a CRT switching off), a cut, and the fade with reduced motion. */
export const OUT_MS = 340;
export const CUT_MS = 200;
export const FADE_MS = 220;
/** A radio picked up again, or a card more loot joined, stays at least this long more. */
const RESUME_MS = 2400;
const JOINED_MS = 2600;
/** A radio line stays this long after it has typed out. */
const READ_MS = 3500;
/** A danger or a notice that waited this long says nothing about now: it goes unsaid (loot and radio wait). */
export const STALE_MS = 9000;
/** At most this many alerts wait: a notice says what is happening now, not a minute ago. */
const KEEP = 4;
const PRIORITY: Record<CommsKind, number> = { danger: 0, loot: 1, info: 2, radio: 3 };

// The typewriter's pace, as the tutorial's (perkins/useTypewriter.ts): a letter, a breath after punctuation, a chip.
const LETTER = 17;
const PAUSE = 70;
const CHIP = 90;

/** How many units of a rich text are typed `ms` after it starts (perkins/rich.ts: a letter or a chip is one). */
export function typedAt(parts: readonly RichPart[], ms: number): number {
  const total = richUnits(parts);
  let at = 0;
  for (let i = 0; i < total; i++) {
    const prev = i > 0 ? richUnitAt(parts, i - 1) : null;
    at += !prev ? LETTER : prev.chip ? CHIP : /[.,:;?!]/.test(prev.ch) ? PAUSE : LETTER;
    if (at > ms) return i;
  }
  return total;
}

/** How long a rich text takes to type out. */
export function typingMs(parts: readonly RichPart[]): number {
  const total = richUnits(parts);
  let at = 0;
  for (let i = 0; i < total; i++) {
    const prev = i > 0 ? richUnitAt(parts, i - 1) : null;
    at += !prev ? LETTER : prev.chip ? CHIP : /[.,:;?!]/.test(prev.ch) ? PAUSE : LETTER;
  }
  return at;
}

const t = copy.arena.notices;

/** A name from the content inside rich text: its markup characters go, so it can never open a chip or a keyword. */
const safe = (name: string) => name.replace(/[[\]{}]/g, '').replace(/\|/g, ' ');

function lootOf(r: { coins?: number; dust?: number; components?: number }): Loot {
  const out: Loot = {};
  if ((r.coins ?? 0) > 0) out.coins = r.coins!;
  if ((r.dust ?? 0) > 0) out.dust = r.dust!;
  if ((r.components ?? 0) > 0) out.components = r.components!;
  return out;
}

/** The alerts of a step. `me`: my probe (my pickups, my Static). `sector`: the run's, for the hazards' own names. */
export function noticesFor(events: readonly SimEvent[], me: number, content: Content, sector = ''): CommsLine[] {
  const out: CommsLine[] = [];
  for (const e of events) {
    if (e.t === 'layer') out.push({ kind: 'info', text: t.layer(e.layer) });
    else if (e.t === 'bossSpawn') out.push({ kind: 'danger', text: t.boss(safe(content.bosses.find((b) => b.id === e.boss)?.name ?? '')) });
    else if (e.t === 'beaconOpen') out.push({ kind: 'info', text: t.beacon });
    else if (e.t === 'satellite' && e.what === 'appear') out.push({ kind: 'info', text: t.satellite });
    else if (e.t === 'pickup' && e.probe === me && e.kind === 'signal') out.push({ kind: 'loot', text: t.loot.signal.title, tail: t.loot.signal.tail, loot: { signal: e.value } });
    else if (e.t === 'static' && e.probe === me && e.what === 'warn') out.push({ kind: 'danger', text: t.staticWarn });
    else if (e.t === 'static' && e.probe === me && e.what === 'start') out.push({ kind: 'danger', text: t.staticStart });
    // In-run events (2026-11-16): one comes, what it dropped, or that it was lost. The group shares them.
    else if (e.t === 'worldEvent' && e.what === 'appear') {
      if (isLoot(e.kind)) out.push({ kind: 'info', text: t.event[e.kind] });
      else out.push({ kind: 'danger', text: t.hazard[e.kind](safe(eventName(e.kind, sector, content))) });
    } else if (e.t === 'worldEvent' && e.what === 'done' && isLoot(e.kind))
      out.push({ kind: 'loot', text: t.loot[e.kind].title, tail: t.loot[e.kind].tail, loot: lootOf(e) });
    else if (e.t === 'worldEvent' && e.what === 'fail' && isLoot(e.kind)) out.push({ kind: 'info', text: t.eventFail[e.kind] });
  }
  return out;
}

/** PERKINS's radio lines for a step's moments, each with its id (said once per player: arena/settings.ts). */
export function radioFor(events: readonly SimEvent[], content: Content): { id: string; text: string }[] {
  const r = copy.arena.radio;
  const out: { id: string; text: string }[] = [];
  for (const e of events) {
    if (e.t === 'bossSpawn') {
      const line = coreRadio(content, e.boss);
      out.push(line ? { id: `boss:${e.boss}`, text: line } : { id: 'boss', text: r.boss });
    }
    // Lote 1.1: the Núcleo's fall ends in its burst, which opens the beacon in the same tick: he celebrates first.
    else if (e.t === 'coreBurst') out.push({ id: 'coreDown', text: r.coreDown });
    else if (e.t === 'beaconOpen') out.push({ id: 'beacon', text: r.beacon });
    else if (e.t === 'satellite' && e.what === 'appear') out.push({ id: 'satellite', text: r.satellite });
    else if (e.t === 'worldEvent' && e.what === 'appear') out.push({ id: `event:${e.kind}`, text: r.events[e.kind] });
    else if (e.t === 'layer') out.push({ id: 'layer', text: r.layer(e.layer) });
    // Lote 1.1 (SIM 1.23.0): the first time a Núcleo uses each new attack, and the first time it chains two.
    else if (e.t === 'telegraph' && r.attacks[e.kind]) out.push({ id: `attack:${e.kind}`, text: r.attacks[e.kind]! });
    else if (e.t === 'bossCombo') out.push({ id: 'combo', text: r.combo });
    // Beta 1.2 (SIM 1.24.0): fewer coins in a long run; one id for every step, so he says it once.
    else if (e.t === 'lootFade' && e.res === 'coins') out.push({ id: 'lootFade', text: r.lootFade(e.keep) });
  }
  return out;
}

/** «PERKINS: …» names who speaks; a line without a name in capitals is his too (the tutorial's coaching). */
export function radioLine(text: string, id?: string): CommsLine {
  const m = /^([A-ZÁÉÍÓÚÑ][A-ZÁÉÍÓÚÑ0-9 .-]{1,23}): (.*)$/s.exec(text);
  return { kind: 'radio', id, who: m ? m[1]! : copy.perkins.name, text: m ? m[2]! : text };
}

interface Item {
  id: number;
  kind: CommsKind;
  who: string;
  text: string;
  /** Loot: the headlines that joined, in order. */
  heads: { text: string; tail: string }[];
  loot: Loot | null;
  rev: number;
  t: number;
  duration: number;
  resumed: boolean;
  leaving: null | 'out' | 'cut';
  outT: number;
  outMs: number;
  /** When it was pushed (the channel's clock), and when loot last joined it. */
  at: number;
  lastLoot: number;
  line?: string;
}

export interface Comms {
  /** Queues what a step said (at the channel's clock). */
  push(lines: readonly CommsLine[]): void;
  /**
   * Moves the channel to `now` (ms, any clock that only goes forward): its own clock stands still while `hidden` (the
   * cards or the pause open). With `reduced`, a card fades instead of folding.
   */
  tick(now: number, opts?: { hidden?: boolean; reduced?: boolean }): CommsView;
  /** The run's settings turned the alerts off (or on): only the radio talks. */
  setAlertsOff(off: boolean): void;
  /** A radio line on air, cut or waiting (the tutorial's coaching waits for silence). */
  radioBusy(): boolean;
}

export function createComms(): Comms {
  let clock = 0;
  let last: number | null = null;
  let seq = 0;
  let cur: Item | null = null;
  let held: Item | null = null;
  let waiting: Item[] = [];
  let alertsOff = false;
  let reduced = false;
  let lastText: string | null = null;
  let lastAt = -Infinity;

  const sort = () => {
    waiting = waiting.map((w, i) => [w, i] as const).sort((a, b) => PRIORITY[a[0].kind] - PRIORITY[b[0].kind] || a[1] - b[1]).map(([w]) => w);
  };
  const joined = (it: Item) => (it.heads.length === 1 ? it.heads[0]!.text : t.joined(it.heads.map((h, i) => (i === 0 ? h.text : h.tail))));

  function make(line: CommsLine): Item {
    const item: Item = {
      id: ++seq,
      kind: line.kind,
      who: line.who ?? copy.perkins.name,
      text: line.text,
      heads: [{ text: line.text, tail: line.tail ?? line.text }],
      loot: line.kind === 'loot' ? { ...(line.loot ?? {}) } : null,
      rev: 0,
      t: 0,
      duration: ALERT_MS,
      resumed: false,
      leaving: null,
      outT: 0,
      outMs: OUT_MS,
      at: clock,
      lastLoot: clock,
      line: line.id,
    };
    if (line.kind === 'radio') {
      // Long lines stay until they can be read.
      item.duration = Math.max(RADIO_MS, typingMs(parseRich(line.text)) + READ_MS);
    }
    return item;
  }

  function addLoot(into: Item, line: CommsLine): void {
    for (const [k, n] of Object.entries(line.loot ?? {}) as [LootResource, number][]) into.loot![k] = (into.loot![k] ?? 0) + n;
    into.heads.push({ text: line.text, tail: line.tail ?? line.text });
    into.text = joined(into);
    into.lastLoot = clock;
    into.rev++;
  }

  function leave(it: Item, how: 'out' | 'cut'): Item {
    return { ...it, leaving: how, outT: 0, outMs: reduced ? FADE_MS : how === 'cut' ? CUT_MS : OUT_MS };
  }

  function next(): void {
    const alertWaits = waiting.some((w) => w.kind !== 'radio');
    if (held && !alertWaits) {
      // The radio an alert cut picks up where it was, with a moment more to finish.
      const h = held;
      held = null;
      cur = { ...h, id: ++seq, resumed: true, leaving: null, duration: Math.max(h.duration, h.t + RESUME_MS) };
      return;
    }
    const n = waiting.shift();
    if (n) cur = n;
  }

  const fresh = (w: Item) => w.kind === 'loot' || w.kind === 'radio' || clock - w.at <= STALE_MS;

  const view = (): CommsView => ({
    card: cur ? { id: cur.id, kind: cur.kind, text: cur.text, who: cur.who, loot: cur.loot ? { ...cur.loot } : null, rev: cur.rev, t: cur.t, duration: cur.duration, resumed: cur.resumed, leaving: cur.leaving } : null,
    queue: [...waiting.map((w) => ({ kind: w.kind, held: false })), ...(held ? [{ kind: held.kind, held: true }] : [])],
  });

  return {
    push(lines) {
      for (const line of lines) {
        if (line.kind === 'radio') {
          // The same line already on air, cut or waiting is not queued again.
          if (line.id !== undefined && [cur, held, ...waiting].some((w) => w && w.kind === 'radio' && w.line === line.id)) continue;
          waiting.push(make(line));
          continue;
        }
        if (alertsOff) continue;
        if (line.kind === 'loot') {
          const open = (w: Item | null) => !!w && w.kind === 'loot' && !w.leaving && clock - w.lastLoot <= MERGE_MS;
          const into = open(cur) ? cur : waiting.find(open);
          if (into) {
            addLoot(into, line);
            if (into === cur) into.duration = Math.max(into.duration, into.t + JOINED_MS);
            continue;
          }
        } else {
          // The same alert again within its time is dropped (the Static warns again only after a while).
          if (line.text === lastText && clock - lastAt < ALERT_MS) continue;
          lastText = line.text;
          lastAt = clock;
        }
        const item = make(line);
        if (line.kind === 'danger' && cur?.kind === 'radio' && !cur.leaving) {
          // An alert cuts the radio; the radio waits to pick up where it was.
          held = cur;
          cur = leave(cur, 'cut');
        }
        waiting.push(item);
        sort();
        const alerts = waiting.filter((w) => w.kind !== 'radio');
        if (alerts.length > KEEP) {
          // The least important go first (info before loot before danger), and within a kind the oldest.
          const byLoss = [...alerts].sort((a, b) => PRIORITY[b.kind] - PRIORITY[a.kind] || a.id - b.id);
          const drop = new Set(byLoss.slice(0, alerts.length - KEEP));
          waiting = waiting.filter((w) => !drop.has(w));
        }
      }
    },
    tick(now, opts = {}) {
      reduced = !!opts.reduced;
      const dt = last === null ? 0 : Math.max(0, Math.min(1000, now - last));
      last = now;
      if (opts.hidden) return view();
      clock += dt;
      waiting = waiting.filter(fresh);
      if (cur?.leaving) {
        cur.outT += dt;
        if (cur.outT >= cur.outMs) cur = null;
      }
      if (!cur) next();
      if (cur && !cur.leaving) {
        cur.t += dt;
        if (cur.t >= cur.duration) cur = leave(cur, 'out');
      }
      return view();
    },
    setAlertsOff(off) {
      alertsOff = off;
      if (!off) return;
      waiting = waiting.filter((w) => w.kind === 'radio');
      if (cur && cur.kind !== 'radio' && !cur.leaving) cur = leave(cur, 'cut');
    },
    radioBusy() {
      return (cur?.kind === 'radio' && !cur.leaving) || held !== null || waiting.some((w) => w.kind === 'radio');
    },
  };
}
