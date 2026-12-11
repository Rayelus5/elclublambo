import { appendFileSync, readFileSync } from 'node:fs';
import { drawTraits, subRng } from '@galaxy/engine';
import { describe, expect, test } from 'vitest';
import { botInput, botPick, type Content, createSim, DEFAULT_CONTENT, IDLE, type Offer, type RelicInput, type StatBonus, step } from '../src/index';
import { VETERAN } from './proving';

// The difficulty curve (enemy life plan, 2026-11-15, after Nov plan B1). In the Nebula a beginner reaches layer 2, almost
// 3 (≈ 10–14 min) and beats the first Núcleo in most runs; a medium player reaches layer 3; a veteran layer 3–4; an
// advanced player (six top relics) layer 4, almost 5 (≈ 22–30 min). Standing still is no way to farm: the advanced
// player who stands still 80 % of the time lasts at most 60 % of what they last playing. A Núcleo fight lasts about 45 s for the medium
// player on layer 1 and at most 90 s for the advanced one on any layer. Every next sector shortens the times by 2–30 %
// (aimed at 10–15 %), the season's sector the hardest. The bot never extracts: it measures how long a run lasts. Soft
// checks: every sector and profile is measured before the verdict. GALAXY_CALIBRATE=1 runs it; GALAXY_SECTOR /
// GALAXY_PROFILE narrow it while tuning.

const LONG = process.env['GALAXY_CALIBRATE'] === '1';
// While tuning: GALAXY_CURVE_TRY=<json> merges trial values into the content before measuring:
// { sectors: { id: {...} }, bosses: { id: {...} }, enemies: { id: {...} }, passives: { id: {...} }, enemyHpScale: n, bossHpScale: n, hitCap: n }
// (the two scales multiply the life of every enemy and every Núcleo). GALAXY_CURVE_OUT=<file> appends every measurement as a JSON line.
const TRY = process.env['GALAXY_CURVE_TRY'];
// GALAXY_ACCOUNT_LEVEL=<n> plays every profile at that account level (beta 1.2, `accountScaling`).
const ACCOUNT_LEVEL = Number(process.env['GALAXY_ACCOUNT_LEVEL'] ?? '') || null;
const OUT = process.env['GALAXY_CURVE_OUT'];
interface Trial {
  sectors?: Record<string, object>;
  bosses?: Record<string, object>;
  enemies?: Record<string, object>;
  /** Passives by id (their levels, 2026-11-16: the Amplificador's). */
  passives?: Record<string, object>;
  enemyHpScale?: number;
  bossHpScale?: number;
  hitCap?: number;
  healing?: Partial<Content['healing']>;
  stillness?: Partial<Content['stillness']>;
}
function contentToMeasure(): Content {
  if (!TRY) return DEFAULT_CONTENT;
  const t = JSON.parse(readFileSync(TRY, 'utf8')) as Trial;
  const c = structuredClone(DEFAULT_CONTENT);
  for (const s of c.sectors) {
    const over = structuredClone(t.sectors?.[s.id] ?? {}) as Partial<typeof s>;
    // `scaling` and `density` merge field by field, so a trial can name just the knob it tries.
    if (over.scaling) over.scaling = { ...s.scaling, ...over.scaling };
    if (over.density) over.density = { ...s.density, ...over.density };
    Object.assign(s, over);
  }
  for (const b of c.bosses) {
    Object.assign(b, structuredClone(t.bosses?.[b.id] ?? {}));
    b.hp *= t.bossHpScale ?? 1;
  }
  for (const e of c.enemies) {
    Object.assign(e, structuredClone(t.enemies?.[e.id] ?? {}));
    e.hp *= t.enemyHpScale ?? 1;
  }
  for (const pv of c.passives) Object.assign(pv, structuredClone(t.passives?.[pv.id] ?? {}));
  if (t.hitCap !== undefined) c.hitCap = t.hitCap;
  // The healing budget and «La Estática te alcanza» (2026-11-16), field by field.
  if (t.healing) c.healing = { ...c.healing, ...t.healing };
  if (t.stillness) c.stillness = { ...c.stillness, ...t.stillness };
  return c;
}
// 16 seeds and the mean of the middle half: 8 seeds and a median moved ±20 % between runs of the same settings.
const SEEDS = Array.from({ length: 16 }, (_, i) => String(11 + i));

function relic(seed: string, j: number, tier: number, level: number): RelicInput {
  const s = BigInt(seed) * 31n + BigInt(j);
  return { id: `${seed}-${j}`, seed: s.toString(), tier, level, traits: drawTraits(subRng(s, 'traits')) as unknown as Record<string, string> };
}

/** Six top relics at level 10: two Mythic and four Legendary, every slot open. */
const TOP = (seed: string) => [relic(seed, 0, 5, 10), relic(seed, 1, 5, 10), relic(seed, 2, 4, 10), relic(seed, 3, 4, 10), relic(seed, 4, 4, 10), relic(seed, 5, 4, 10)];

interface Profile {
  relics: (seed: string) => RelicInput[];
  bonuses: StatBonus[];
  /** Minutes the run should last in the Nebula, ± band (none: judged against another profile). */
  target?: number;
  band?: number;
  /** Stands still (no moving, no dash) this share of the time: the bot plays 1 second and idles the rest. */
  still?: number;
  /** Only wiggles in place, this many units side to side (2026-11-16: dodging «La Estática te alcanza» that way). */
  wiggle?: number;
  /** Takes these upgrades first whenever a card offers them (2026-11-16: the Sifón build). */
  prefer?: string[];
  /**
   * Its account level (beta 1.2, SIM 1.24.0: `accountScaling` gives the fauna and the Núcleos more life from level
   * `from`). Missing: 1. The curve was measured before it, so every profile stays at or below `from` (the same runs as
   * before) until the players' real levels are known.
   */
  accountLevel?: number;
}

/**
 * Who plays: their relics and their permanent bonuses (probe level and Laboratorio). Targets measured with the truce of
 * life (SIM 1.20.0, 2026-11-18): whoever lives past minute 8 plays the frozen stretch, and from minute 30 the doubling
 * ends the run. Before it (SIM 1.19.0) they were 9.4, 12.5, 14.3 and 17.2 minutes, with the field piling up.
 */
export const PROFILES = {
  /** A new account: the starting probe, nothing equipped, no Laboratorio. */
  novato: { relics: (_seed: string): RelicInput[] => [], bonuses: [] as StatBonus[], target: 9, band: 2, accountLevel: 1 },
  /** A few weeks in: the welcome Legendary and an Uncommon at level 1, half the Laboratorio and probe levels. */
  medio: { relics: (seed: string) => [relic(seed, 0, 4, 1), relic(seed, 1, 1, 1)], bonuses: VETERAN.map((b) => ({ ...b, value: b.value / 2 })), target: 23.5, band: 6, accountLevel: 5 },
  /** Months in: four levelled relics (Legendary, Epic, two Rare) and the whole Laboratorio at probe level 10. */
  veterano: { relics: (seed: string) => [relic(seed, 0, 4, 5), relic(seed, 1, 3, 5), relic(seed, 2, 2, 4), relic(seed, 3, 2, 3)], bonuses: VETERAN, target: 38.5, band: 5, accountLevel: 5 },
  /** The strongest account: six top relics at level 10 and the whole Laboratorio. */
  avanzado: { relics: TOP, bonuses: VETERAN, target: 42.5, band: 5, accountLevel: 5 },
  /** The same account standing still 80 % of the run (the farm the owner reported): it moves 1 second out of 5. */
  quieto: { relics: TOP, bonuses: VETERAN, still: 0.8 },
  /** «La Estática te alcanza» (2026-11-16): the same account never moving at all. */
  plantado: { relics: TOP, bonuses: VETERAN, still: 1 },
  /** The same account wiggling in place, ±20 units: a small area is still standing still. */
  campero: { relics: TOP, bonuses: VETERAN, wiggle: 20 },
  /** The Sifón build (2026-11-16): the same account taking Sifón first, then playing as usual. */
  sifon: { relics: TOP, bonuses: VETERAN, prefer: ['siphon'] },
} satisfies Record<string, Profile>;
export type ProfileId = keyof typeof PROFILES;

/** The standing-still advanced player lasts at most this share of the moving one. */
const STILL_SHARE = 0.6;
/** Never moving (or only wiggling in place) lasts at most this share of playing (2026-11-16). */
const PLANTED_SHARE = 0.25;
/** The Sifón build lasts at most this much more than the usual build: no more endless runs (2026-11-16). */
const SIPHON_SHARE = 1.15;
/** The truce of life (2026-11-18): past it the doubling ends the run, so no profile's middle lasts beyond this. */
const LONGEST = 45;
/** …and at most this many of the seeds reach the bot's 50-minute limit. */
const AT_LIMIT = 2;
/** …and during the truce the field does not pile up: fauna alive on average at minutes 20 and 30, in the Nebula. */
const CROWD_MAX = 150;

export interface Outcome {
  /**
   * Minutes played: the run's clock without the Núcleos' falls (lote 1.1, SIM 1.22.0). A fall is a show of 7–9 s where
   * nobody fights; an advanced run sees seven or eight, so its clock gains about a minute that is not play. The bands
   * below were set on play time, and the bot's 50-minute limit counts it too.
   */
  minutes: number;
  layer: number;
  /** The team's level at the end. */
  level: number;
  /** Lived to see the first Núcleo, and beat it. */
  sawBoss: boolean;
  beatBoss: boolean;
  /** Seconds each Núcleo took to fall, by its layer (a fight the probe did not survive is not here). */
  fights: { layer: number; seconds: number }[];
  /** Reached the time limit in a Núcleo fight that had lasted over 5 minutes: neither side could win it. */
  stuck: boolean;
  /** Fauna alive at minutes 10, 20, 30 and 40 (null: the run had ended), to see the pile-up (the truce of life, 2026-11-18). */
  crowd: (number | null)[];
}

/** The minutes the crowd is sampled at. */
const CROWD_AT = [10, 20, 30, 40];

/** The bot's card, or the profile's preferred upgrade when the card offers it. */
function pickFor(p: Profile, offer: readonly Offer[]): number {
  const want = p.prefer ? offer.findIndex((o) => p.prefer!.includes(o.id)) : -1;
  return want >= 0 ? want : botPick(offer);
}

/** True while a profile that stands still part of the time is idling: it plays the first second of each window. */
function idles(p: Profile, tick: number): boolean {
  if (!p.still) return false;
  const window = Math.round(60 / (1 - p.still));
  return tick % window >= 60;
}

export function botOutcome(content: Content, sector: string, profile: ProfileId, seed: string, maxMinutes = 50, anomaly?: string): Outcome {
  const p: Profile = PROFILES[profile];
  const accountLevel = ACCOUNT_LEVEL ?? p.accountLevel ?? 1;
  const sim = createSim({ seed, content, sector, probes: [{ probe: 'lumen', relics: p.relics(seed), bonuses: p.bonuses, accountLevel }], ...(anomaly ? { anomaly } : {}) });
  let sawBoss = false;
  let beatBoss = false;
  let bossAt = -1;
  const fights: Outcome['fights'] = [];
  const crowd: Outcome['crowd'] = CROWD_AT.map(() => null);
  let falling = 0;
  while (sim.tick - falling < maxMinutes * 3600 && (sim.status === 'running' || sim.status === 'choosing')) {
    const probe = sim.probes[0]!;
    if (sim.status === 'choosing') step(sim, [{ mx: 0, my: 0, aim: -1, pick: probe.offer ? pickFor(p, probe.offer) : -1 }]);
    else if (p.wiggle) step(sim, [{ ...IDLE, mx: Math.floor(sim.tick / Math.max(1, Math.round(p.wiggle / 2))) % 2 === 0 ? 127 : -127 }]);
    else step(sim, [idles(p, sim.tick) ? IDLE : botInput(sim, 0, 99)]);
    if (sim.phase === 'fall') falling++;
    const at = CROWD_AT.indexOf(sim.tick / 3600);
    if (at >= 0) crowd[at] = sim.enemies.count - (sim.boss ? 1 : 0);
    for (const e of sim.events) {
      if (e.t === 'bossSpawn') {
        bossAt = sim.tick;
        if (e.layer === 1) sawBoss = true;
      }
      if (e.t === 'bossDown') {
        fights.push({ layer: sim.layer, seconds: (sim.tick - bossAt) / 60 });
        if (sim.layer === 1) beatBoss = true;
      }
    }
  }
  const stuck = sim.status !== 'dead' && sim.phase === 'boss' && bossAt >= 0 && sim.tick - bossAt > 300 * 60;
  return { minutes: (sim.tick - falling) / 3600, layer: sim.layer, level: Math.max(...sim.probes.map((q) => q.level)), sawBoss, beatBoss, fights, stuck, crowd };
}

/** The mean of the middle half (a trimmed mean): steadier than a median with the bot's long tails. */
export const median = (xs: readonly number[]) => {
  if (xs.length === 0) return Number.NaN;
  const s = [...xs].sort((a, b) => a - b);
  const q = Math.floor(s.length / 4);
  const mid = s.slice(q, s.length - q);
  return mid.reduce((a, b) => a + b, 0) / mid.length;
};

/** The median fight of each layer reached by at least a quarter of the runs. */
function fightsByLayer(runs: readonly Outcome[]): Record<number, number> {
  const out: Record<number, number> = {};
  const all = runs.flatMap((r) => r.fights);
  for (const layer of new Set(all.map((f) => f.layer))) {
    const xs = all.filter((f) => f.layer === layer).map((f) => f.seconds);
    if (xs.length >= runs.length / 4) out[layer] = median(xs);
  }
  return out;
}

describe.skipIf(!LONG)('curva de dificultad (GALAXY_CALIBRATE=1)', () => {
  const onlySector = process.env['GALAXY_SECTOR'];
  const onlyProfile = process.env['GALAXY_PROFILE'];
  const sectors = DEFAULT_CONTENT.sectors.map((s) => s.id).filter((id) => !onlySector || id === onlySector);
  const profiles = (Object.keys(PROFILES) as ProfileId[]).filter((id) => !onlyProfile || onlyProfile.split(',').includes(id));

  test('cada jugador dura lo que debe, quedarse quieto no compensa y cada sector es más difícil que el anterior', () => {
    const medians: Record<string, Record<string, number>> = {};
    for (const profile of profiles) {
      medians[profile] = {};
      for (const sector of sectors) {
        const content = contentToMeasure();
        const runs = SEEDS.map((seed) => botOutcome(content, sector, profile, seed));
        const m = median(runs.map((r) => r.minutes));
        medians[profile]![sector] = m;
        const saw = runs.filter((r) => r.sawBoss).length;
        const beat = runs.filter((r) => r.beatBoss).length;
        const fights = fightsByLayer(runs);
        const levels = runs.map((r) => r.level);
        const stuck = runs.filter((r) => r.stuck).length;
        const crowd = CROWD_AT.map((_, k) => runs.map((r) => r.crowd[k]).filter((c): c is number => c !== null));
        if (OUT) appendFileSync(OUT, JSON.stringify({ profile, sector, median: m, minutes: runs.map((r) => +r.minutes.toFixed(2)), layers: runs.map((r) => r.layer), levels, saw, beat, fights, stuck, crowd }) + String.fromCharCode(10));
        console.log(
          `curva ${profile} ${sector}: mediana ${m.toFixed(1)} min · capas ${runs.map((r) => r.layer).join(',')} · niveles ${levels.join(',')} · ven el Núcleo ${saw}/${SEEDS.length}, lo vencen ${beat}/${SEEDS.length} · combates ${Object.entries(fights)
            .map(([l, s]) => `c${l} ${s.toFixed(0)} s`)
            .join(', ')}`,
        );
        expect.soft(stuck, `${profile} en ${sector}: ningún combate contra un Núcleo queda en tablas hasta el límite`).toBe(0);
        expect.soft(m, `${profile} en ${sector}: pasada la tregua toca extraer o caer`).toBeLessThanOrEqual(LONGEST);
        expect.soft(runs.filter((r) => r.minutes >= 50).length, `${profile} en ${sector}: casi nadie llega al límite`).toBeLessThanOrEqual(AT_LIMIT);
        if (sector !== 'outer-nebula') continue;
        for (const k of [1, 2]) {
          const alive = crowd[k]!;
          if (alive.length > 0) expect.soft(alive.reduce((a, b) => a + b, 0) / alive.length, `${profile}: en la tregua no se acumulan (minuto ${CROWD_AT[k]})`).toBeLessThanOrEqual(CROWD_MAX);
        }
        const p: Profile = PROFILES[profile];
        if (p.target !== undefined && p.band !== undefined) {
          expect.soft(m, `${profile} en la Nebulosa`).toBeGreaterThanOrEqual(p.target - p.band);
          expect.soft(m, `${profile} en la Nebulosa`).toBeLessThanOrEqual(p.target + p.band);
        }
        if (profile === 'novato') {
          expect.soft(beat, 'quien empieza vence al primer Núcleo en la mayoría de las partidas').toBeGreaterThanOrEqual(10);
          if (fights[1] !== undefined) expect.soft(fights[1], 'su primer Núcleo cae en 90 s como mucho').toBeLessThanOrEqual(90);
        }
        if (profile === 'medio' && fights[1] !== undefined) {
          expect.soft(fights[1], 'el medio tarda unos 45 s con el primer Núcleo').toBeGreaterThanOrEqual(30);
          expect.soft(fights[1], 'el medio tarda unos 45 s con el primer Núcleo').toBeLessThanOrEqual(60);
        }
        if (profile === 'avanzado') {
          for (const [layer, s] of Object.entries(fights)) expect.soft(s, `el avanzado vence al Núcleo de la capa ${layer} en 90 s como mucho`).toBeLessThanOrEqual(90);
        }
        if (profile === 'quieto' && medians['avanzado']?.[sector] !== undefined) {
          expect.soft(m, 'quedarse quieto el 80 % del tiempo dura como mucho el 60 % de lo que dura jugando').toBeLessThanOrEqual(medians['avanzado'][sector]! * STILL_SHARE);
        }
        if ((profile === 'plantado' || profile === 'campero') && medians['avanzado']?.[sector] !== undefined) {
          expect.soft(m, `${profile}: no moverse (o moverse en el sitio) dura como mucho el 25 % de lo que dura jugando`).toBeLessThanOrEqual(medians['avanzado'][sector]! * PLANTED_SHARE);
        }
        if (profile === 'sifon' && medians['avanzado']?.[sector] !== undefined) {
          expect.soft(m, 'la build de Sifón dura como mucho un 15 % más que la de siempre').toBeLessThanOrEqual(medians['avanzado'][sector]! * SIPHON_SHARE);
        }
      }
      // Each sector shorter than the one before (aimed at 10–15 %; with the bot's noise, between 2 and 30 % passes). Not
      // for a beginner, who only ever plays the Nebula first (the next sector opens by beating its Núcleo), nor for the
      // one standing still, measured against the moving one.
      if (profile === 'novato' || profile === 'quieto' || profile === 'plantado' || profile === 'campero' || profile === 'sifon') continue;
      const order = sectors.filter((s) => s !== 'signal-rift');
      for (let k = 1; k < order.length; k++) {
        const ratio = medians[profile]![order[k]!]! / medians[profile]![order[k - 1]!]!;
        expect.soft(ratio, `${profile}: ${order[k]} frente a ${order[k - 1]}`).toBeLessThanOrEqual(0.98);
        expect.soft(ratio, `${profile}: ${order[k]} frente a ${order[k - 1]}`).toBeGreaterThanOrEqual(0.7);
      }
      if (medians[profile]!['signal-rift'] !== undefined && order.length > 0) {
        expect.soft(medians[profile]!['signal-rift']!, `${profile}: la Fisura es la más difícil`).toBeLessThanOrEqual(Math.min(...order.map((s) => medians[profile]![s]!)));
      }
    }
  }, 14_400_000);
});

// A season anomaly's sanity check (lote 1.1, Escarcha): GALAXY_ANOMALY=<id> plays the same seeds with and without it.
// An anomaly flavours the season, it is not a wall: with it a run lasts at least 90 % of what it lasts without (the
// first Núcleo's fight with and without it is logged too). GALAXY_SECTOR / GALAXY_PROFILE narrow it (default: the
// beginner, the medium and the advanced player in every sector).
const ANOMALY = process.env['GALAXY_ANOMALY'];
const ANOMALY_SHARE = 0.9;

describe.skipIf(!ANOMALY)('anomalía de temporada (GALAXY_ANOMALY)', () => {
  const onlySector = process.env['GALAXY_SECTOR'];
  const onlyProfile = process.env['GALAXY_PROFILE'];
  const sectors = DEFAULT_CONTENT.sectors.map((s) => s.id).filter((id) => !onlySector || id === onlySector);
  const profiles = (onlyProfile ? onlyProfile.split(',') : ['novato', 'medio', 'avanzado']) as ProfileId[];

  test(`con ${ANOMALY} se dura al menos el 90 % de lo que se dura sin ella`, () => {
    const content = contentToMeasure();
    for (const profile of profiles) {
      for (const sector of sectors) {
        const plain = SEEDS.map((seed) => botOutcome(content, sector, profile, seed));
        const odd = SEEDS.map((seed) => botOutcome(content, sector, profile, seed, 50, ANOMALY));
        const m = median(plain.map((r) => r.minutes));
        const a = median(odd.map((r) => r.minutes));
        const f = fightsByLayer(plain)[1];
        const fa = fightsByLayer(odd)[1];
        if (OUT) appendFileSync(OUT, JSON.stringify({ anomaly: ANOMALY, profile, sector, plain: m, with: a, ratio: a / m, fight: f, fightWith: fa }) + String.fromCharCode(10));
        console.log(`anomalía ${ANOMALY} ${profile} ${sector}: ${m.toFixed(1)} min sin ella, ${a.toFixed(1)} con ella (${((a / m) * 100).toFixed(0)} %) · primer Núcleo ${f?.toFixed(0)} s / ${fa?.toFixed(0)} s`);
        expect.soft(a, `${profile} en ${sector} con ${ANOMALY}`).toBeGreaterThanOrEqual(m * ANOMALY_SHARE);
      }
    }
  }, 14_400_000);
});
