import { botInput, botPick, type Content, createSim, DEFAULT_CONTENT, DEFAULT_COOP_RULES, type Sim, type SimOptions, stateHash, step, type StatBonus } from '../src/index';

// Golden runs of the solo game (multiplayer plan): fixed seeds and bot inputs, their state hash every 20 s. The same
// table is checked in Node (golden.test.ts) and in real browsers (test/browser/determinism.browser.test.ts): the
// co-op lockstep needs every engine to play a run the same. A CODE change that moves these hashes changes how runs
// play: it needs a SIM_VERSION bump (and new goldens). They play DEFAULT_CONTENT, so new or retuned content data moves
// them too: that needs only new goldens (published runs carry their own content version; docs/CONTENIDO.md A3). The
// co-op mode must leave them untouched.

/** `extractFrom`: the layer the bot starts going for the beacon (99: never, so it goes deep). */
export function playGolden(sim: Sim, until = 3600 * 2, every = 1200, extractFrom = 1): string[] {
  const out: string[] = [];
  while (sim.tick < until && (sim.status === 'running' || sim.status === 'choosing')) {
    if (sim.status === 'choosing') step(sim, sim.probes.map((p) => ({ mx: 0, my: 0, aim: -1, pick: p.offer ? botPick(p.offer) : -1 })));
    else step(sim, sim.probes.map((p) => botInput(sim, p.index, extractFrom)));
    if (sim.status === 'running' && sim.tick % every === 0) out.push(`${sim.tick}:${stateHash(sim)}`);
  }
  return out;
}

const C = DEFAULT_CONTENT;

export const GOLDEN_RUNS: { name: string; options: () => SimOptions; hashes: string[] }[] = [
  {
    name: 'una sonda en el primer sector',
    options: () => ({ seed: '9001', content: C, sector: C.sectors[0]!.id, probes: [{ probe: C.probes[0]!.id, relics: [] }] }),
    hashes: ['1200:4c49686fbc2c72d7', '2400:ec9389b2f96a3ae1', '3600:119b8ac3d34a8583', '4800:b5a39e7d7fbccd86', '6000:9c9c7336dcededea', '7200:99ce935e257b0811'],
  },
  {
    name: 'otra sonda en otro sector',
    options: () => ({ seed: '31337', content: C, sector: C.sectors[2]!.id, probes: [{ probe: C.probes[2]!.id, relics: [] }] }),
    hashes: ['1200:322ca9dd368ab32a', '2400:5d728bdfafaa98fd', '3600:f9335155fa48315f', '4800:5a27b9069521e331', '6000:20c9da8ff5b32275', '7200:11927944425c7895'],
  },
  {
    name: 'dos sondas',
    options: () => ({
      seed: '271828',
      content: C,
      sector: C.sectors[0]!.id,
      probes: [
        { probe: C.probes[1]!.id, relics: [] },
        { probe: C.probes[3]!.id, relics: [] },
      ],
    }),
    hashes: ['1200:999ad90dc37a68fe', '2400:2ecfcc985dacaa5a', '3600:fc6b366297d10ae4', '4800:13903f57eca45891', '6000:dcd2872b1e063bc8', '7200:cbed35f39ea526b6'],
  },
  {
    // The Escarcha anomaly (lote 1.1, SIM 1.22.0): its ice and its own random stream, the same in every engine.
    name: 'una sonda con la Escarcha',
    options: () => ({ seed: '1225', content: C, sector: C.sectors[1]!.id, probes: [{ probe: C.probes[1]!.id, relics: [] }], anomaly: 'frost-trail' }),
    hashes: ['1200:4fd5efa16b63b5f8', '2400:7431f0feac006bc9', '3600:7123b0d313fd0e04', '4800:b9bd7bad6a65c5d9', '6000:c79618bd466a66e4', '7200:91136e6a02ae5e5a'],
  },
];

export const goldenSim = (run: (typeof GOLDEN_RUNS)[number]) => createSim(run.options());

/**
 * Deep golden runs (pending minor, 2026-11-16): the ones above stop at 2 minutes, before any deep layer. These play the
 * default content with 30-second layers, a 5-second beacon, a 30-enemy pool and strong probes that never extract, so in
 * 10 minutes they reach layers 5–6 with the pool full (the Núcleo's `makeRoom`), the crowd per layer, the Núcleos'
 * rise and the life per level. Checked in Node and in browsers like the others. The Núcleos fall in one second (lote
 * 1.1, SIM 1.22.0), so the layers still come as fast.
 */
export function deepContent(): Content {
  const c = structuredClone(DEFAULT_CONTENT);
  for (const s of c.sectors) {
    s.layerSeconds = 30;
    s.beacon = { ...s.beacon, seconds: 5 };
  }
  c.limits = { ...c.limits, enemies: 30 };
  c.coreFall = { ...c.coreFall, seconds: 1, deepSeconds: 1 };
  return c;
}

const STRONG: StatBonus[] = [
  { stat: 'maxHp', value: 3 },
  { stat: 'damage', value: 12 },
  { stat: 'armor', value: 0.4 },
  { stat: 'regen', value: 3 },
];

export const DEEP_UNTIL = 3600 * 10;
export const DEEP_EVERY = 3600;

export const DEEP_RUNS: { name: string; options: () => SimOptions; hashes: string[] }[] = [
  {
    name: 'una sonda hasta las capas profundas',
    options: () => {
      const c = deepContent();
      return { seed: '1618', content: c, sector: c.sectors[0]!.id, probes: [{ probe: c.probes[0]!.id, relics: [], bonuses: STRONG }] };
    },
    hashes: ['3600:d2c81ff6ae4159a7', '7200:06fbda3bedf97b98', '10800:4d9fe33f47fdf4cc', '14400:1c8c44bf59c9623e', '18000:a816b879dacceeed', '21600:34876853990fec8e', '25200:bf4b1d6728fc13da', '28800:5e7b56bf663dbda4', '32400:3792cac4b29c2c34', '36000:2ff17e75466e14d6'],
  },
  {
    name: 'cuatro sondas en grupo hasta las capas profundas',
    options: () => {
      const c = deepContent();
      return { seed: '2718', content: c, sector: c.sectors[1]!.id, coop: DEFAULT_COOP_RULES, probes: [0, 1, 2, 3].map((i) => ({ probe: c.probes[i]!.id, relics: [], bonuses: STRONG })) };
    },
    hashes: ['3600:017c4e5b67105a78', '7200:f0c36d8313bb6e3a', '10800:abc5990e93ea2859', '14400:74b2d9eb6a0b1265', '18000:349d2cf7dfb08dc1', '21600:40d4ebd2993cd788', '25200:91ae645a90ee1577', '28800:324d86cfbedb2d18', '32400:cda084a09258fc36', '36000:36d4f0367c70805b'],
  },
];

export const playDeep = (run: (typeof DEEP_RUNS)[number]) => playGolden(createSim(run.options()), DEEP_UNTIL, DEEP_EVERY, 99);

