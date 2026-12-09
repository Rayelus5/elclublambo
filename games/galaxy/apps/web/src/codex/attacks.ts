import type { Behavior, BossPattern, Content } from '@galaxy/sim';
import { copy } from '../copy/es';
import type { AttackView, SheetRow } from './model';

// The attacks the Códice explains (1.1, C1): a Núcleo's patterns and a creature's behaviour, each with its name, what it
// does and its live numbers (seconds, degrees, counts) formatted from the content, never written by hand. A field's
// unit depends on its kind (a spiral's `step` is degrees, a barrage's is seconds), so each kind says its own.

const t = copy.codex;
/** Seconds, degrees, degrees a second, a share, or world units a second (a speed: how hard a pulse pulls). */
type Unit = 's' | 'deg' | 'degs' | 'pct' | 'ups';
const PATTERN_UNITS: Record<string, Record<string, Unit>> = {
  aimed: { spread: 'deg' },
  spiral: { duration: 's', every: 's', step: 'deg' },
  charge: { windup: 's', dashTime: 's' },
  wall: { gap: 'deg' },
  mines: { delay: 's' },
  blink: { windup: 's' },
  laser: { windup: 's', duration: 's', sweep: 'deg' },
  closing: { delay: 's', gap: 'deg' },
  barrage: { delay: 's', step: 's' },
  // Lote 1.1 (SIM 1.23.0).
  gravity: { windup: 's', duration: 's', pull: 'ups' },
  shadows: { windup: 's', spread: 'deg' },
  cross: { windup: 's', duration: 's', turn: 'deg' },
  rain: { step: 's', delay: 's' },
};
const BEHAVIOR_UNITS: Record<string, Record<string, Unit>> = {
  charge: { windup: 's', dashTime: 's', cooldown: 's' },
  shooter: { cooldown: 's', spread: 'deg' },
  armored: { arc: 'deg', reduction: 'pct', turnRate: 'degs' },
  summoner: { cooldown: 's' },
  orbit: { turn: 'degs', every: 's', diveTime: 's' },
  support: { amount: 'pct', cooldown: 's' },
  blink: { windup: 's', cooldown: 's' },
  lancer: { windup: 's', cooldown: 's' },
};
/** Labels that change with the kind (a barrage's `step` is the beat between blasts; a mine's `spread` is a distance). */
const PATTERN_LABELS: Record<string, Record<string, string>> = {
  summon: { count: t.nums['summon']! },
  barrage: { step: t.nums['beat']!, count: t.nums['blasts']! },
  mines: { spread: t.nums['scatter']!, count: t.nums['blasts']! },
  closing: { radius: t.nums['ringRadius']! },
  gravity: { count: t.nums['ringBullets']! },
  shadows: { count: t.nums['replicas']!, offset: t.nums['replicaOffset']! },
  cross: { count: t.nums['arms']! },
  rain: { step: t.nums['beat']!, count: t.nums['blasts']! },
};
const BEHAVIOR_LABELS: Record<string, Record<string, string>> = {
  orbit: { radius: t.nums['orbit']!, every: t.nums['diveEvery']! },
  support: { range: t.nums['reach']! },
};
/** The order the numbers are told in; anything else comes after, in the content's order. */
const ORDER = ['windup', 'delay', 'duration', 'sweep', 'length', 'width', 'count', 'shots', 'gap', 'spread', 'every', 'step', 'radius', 'pull', 'spacing', 'offset', 'range', 'keep', 'arc', 'reduction', 'turnRate', 'turn', 'dashTime', 'dashSpeed', 'diveSpeed', 'diveTime', 'speed', 'bulletSpeed', 'amount', 'effect', 'damage', 'bulletDamage', 'minion', 'weakTo', 'cooldown'];
const rank = (k: string) => (ORDER.includes(k) ? ORDER.indexOf(k) : ORDER.length);

/** An enemy's name for «un grupo de…»: its first word in plural and in lower case («Ácaro de estática»: ácaros de estática). */
export function pluralName(name: string): string {
  const [first = '', ...rest] = name.split(' ');
  const w = first.toLowerCase();
  let plural: string;
  if (/[aeiouáéó]$/.test(w)) plural = `${w}s`;
  else if (w.endsWith('z')) plural = `${w.slice(0, -1)}ces`;
  // A stressed last syllable loses its accent in the plural (escorpión: escorpiones).
  else plural = `${w.replace(/[áéíóú](?=[^aeiouáéíóú]*$)/, (c) => 'aeiou'['áéíóú'.indexOf(c)]!)}es`;
  return [plural, ...rest].join(' ');
}

const enemyName = (content: Content, id: string) => content.enemies.find((e) => e.id === id)?.name ?? id;

/** One number (or name) of an attack as the Códice tells it. */
function value(unit: Unit | undefined, key: string, v: unknown, content: Content): string | null {
  if (typeof v === 'number') {
    if (unit === 's') return t.secs(v);
    if (unit === 'deg') return t.deg(v);
    if (unit === 'degs') return `${t.deg(v)}/s`;
    if (unit === 'pct') return t.pct(v);
    if (unit === 'ups') return t.perSecond(v);
    return t.num(v);
  }
  if (typeof v === 'string') {
    if (key === 'minion') return enemyName(content, v);
    if (key === 'effect') return t.supportEffect[v] ?? v;
    if (key === 'weakTo') return copy.hangar.elements[v as keyof typeof copy.hangar.elements] ?? v;
  }
  return null;
}

/** The numbers of an attack, labelled and in a steady order (its kind and its summoned species left out). */
function numbers(raw: Record<string, unknown>, content: Content, units: Record<string, Unit>, labels: Record<string, string>): SheetRow[] {
  const keys = Object.keys(raw)
    .filter((k) => k !== 'kind' && k !== 'enemy')
    .sort((a, b) => rank(a) - rank(b));
  const out: SheetRow[] = [];
  for (const k of keys) {
    const label = labels[k] ?? t.nums[k];
    const v = value(units[k], k, raw[k], content);
    if (label && v !== null) out.push([label, v]);
  }
  return out;
}

/** A Núcleo's attack: its name, what it does and its numbers. */
export function patternView(p: BossPattern, content: Content): AttackView {
  const raw = p as unknown as Record<string, unknown>;
  const known = t.patterns[p.kind];
  const explain = p.kind === 'summon' ? t.summonOf(pluralName(enemyName(content, p.enemy))) : (known?.explain ?? t.patternOther);
  const nums = numbers(raw, content, PATTERN_UNITS[p.kind] ?? {}, PATTERN_LABELS[p.kind] ?? {});
  return { kind: p.kind, name: known?.name ?? p.kind, explain, nums, raw };
}

/** A creature's way of moving and attacking, with its numbers. */
export function behaviorView(b: Behavior, content: Content): AttackView {
  const raw = b as unknown as Record<string, unknown>;
  const known = t.behaviors[b.kind];
  const nums = numbers(raw, content, BEHAVIOR_UNITS[b.kind] ?? {}, BEHAVIOR_LABELS[b.kind] ?? {});
  return { kind: b.kind, name: known?.name ?? b.kind, explain: known?.explain ?? t.patternOther, nums, raw };
}
