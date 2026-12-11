// The Season 3 trailer «El Gran Frío» (about 1 min, 16:9 and 9:16): what goes where, the footage it is cut from and
// every word on screen. The edit (src/s3/*.tsx) builds the picture from this; the captures (capture/*.capture.tsx)
// record the footage listed here. Bars are trailer bars (src/s3/beats.ts): 2 s each, a downbeat every 120 frames.

import { MUSIC } from './beats';

export const PROBES = ['lumen', 'bastion', 'spark', 'sentinel', 'anchor', 'prism', 'comet', 'echo'] as const;
export type Probe = (typeof PROBES)[number];

/** The 8 Escarcha skins, in the order they are shown (the shop's order). Names as the game writes them. */
export const SKINS: { probe: Probe; id: string; name: string }[] = [
  { probe: 'lumen', id: 'skin-lumen-escarcha', name: 'Lumen escarcha' },
  { probe: 'bastion', id: 'skin-bastion-escarcha', name: 'Bastión escarcha' },
  { probe: 'spark', id: 'skin-spark-escarcha', name: 'Chispa escarcha' },
  { probe: 'sentinel', id: 'skin-sentinel-escarcha', name: 'Vigía escarcha' },
  { probe: 'anchor', id: 'skin-anchor-escarcha', name: 'Áncora escarcha' },
  { probe: 'prism', id: 'skin-prism-escarcha', name: 'Prisma escarcha' },
  { probe: 'comet', id: 'skin-comet-escarcha', name: 'Cometa escarcha' },
  { probe: 'echo', id: 'skin-echo-escarcha', name: 'Eco escarcha' },
];

/**
 * The footage (public/footage/<id>.mp4, 60 fps, H.264). Arena clips come in both shapes, recorded natively: <id>.mp4
 * at 1920×1080 and <id>-v.mp4 at 1080×1920, at the same art-pixel size. Menu clips are 16:9 only (the menus are a
 * desktop layout): the vertical shows a 1080×1080 square of them, where `marks` says.
 * `frames` is the planned length; the capture writes what it really got, and its key moments, to the marks files.
 */
export const FOOTAGE = {
  // Arena (capture/arena.capture.tsx; marks in src/s3/marks-arena.json).
  's3-frost': { shapes: 'both', frames: 720, what: 'Escarcha on the ice biome: ice-blue frosty enemies laying melting ice, the probe (Chispa escarcha) skidding across it with shards, a dash over a patch' },
  's3-skin-lumen': { shapes: 'both', frames: 240, what: 'Close-up: Lumen escarcha flying through a light swarm on ice, its white and cyan flame, its own weapon' },
  's3-skin-bastion': { shapes: 'both', frames: 240, what: 'Close-up: Bastión escarcha, as above' },
  's3-skin-spark': { shapes: 'both', frames: 240, what: 'Close-up: Chispa escarcha, as above' },
  's3-skin-sentinel': { shapes: 'both', frames: 240, what: 'Close-up: Vigía escarcha, as above' },
  's3-skin-anchor': { shapes: 'both', frames: 240, what: 'Close-up: Áncora escarcha, as above' },
  's3-skin-prism': { shapes: 'both', frames: 240, what: 'Close-up: Prisma escarcha, as above' },
  's3-skin-comet': { shapes: 'both', frames: 240, what: 'Close-up: Cometa escarcha, as above' },
  's3-skin-echo': { shapes: 'both', frames: 240, what: 'Close-up: Eco escarcha, as above' },
  's3-coop-a': { shapes: 'both', frames: 600, what: 'Co-op: Lumen, Bastión, Chispa and Vigía escarcha together on ice with Escarcha, a horde, names over the teammates' },
  's3-coop-b': { shapes: 'both', frames: 600, what: 'Co-op: Áncora, Prisma, Cometa and Eco escarcha, as above' },
  's3-boss': { shapes: 'both', frames: 1000, what: "The glacier Núcleo of frost-rings: its new attacks (four beams and their replicas, cross, shadows, gravity, rain), the probe dodging and hitting, the kill and the 7 s fall" },
  // Menus (capture/ui.capture.tsx at CAPTURE_SCALE=1.5; marks in src/s3/marks-ui.json).
  's3-shop': { shapes: 'h', frames: 480, what: 'Season shop: the 8 Escarcha skins at 900 Esquirlas, one bought with its celebration' },
  's3-route': { shapes: 'h', frames: 480, what: 'Season route: 32 steps scrolling, the titles Caminante del hielo and Corazón de hielo, the legendary galaxy at the end' },
  's3-event-fuegos': { shapes: 'h', frames: 360, what: 'Scanner with the Fuegos de Año Nuevo banner and its featured comet galaxy' },
  's3-event-corazones': { shapes: 'h', frames: 360, what: 'Scanner with the Corazones gemelos banner and its featured merger galaxy' },
  's3-taller': { shapes: 'h', frames: 360, what: 'Taller: flicking through the Escarcha skins on the big probe (optional, for the montage)' },
} as const satisfies Record<string, { shapes: 'both' | 'h'; frames: number; what: string }>;
export type FootageId = keyof typeof FOOTAGE;

/** Every word on screen, in one place so the owner can change them. Spanish, de tú, short, no final period. */
export const COPY = {
  season: 'Temporada 3',
  title: 'El Gran Frío',
  anomaly: ['Nueva anomalía', 'Escarcha'],
  anomalyHow: ['Algunos enemigos dejan hielo', 'que te frena'],
  skins: 'Skins de temporada',
  skinsWhere: 'En la tienda de temporada',
  shop: ['Tienda de temporada', 'Con Esquirlas que ganas jugando'],
  route: ['Ruta de temporada', 'Títulos y una galaxia legendaria'],
  fuegos: ['Fuegos de Año Nuevo', 'En enero'],
  corazones: ['Corazones gemelos', 'En febrero'],
  nucleos: ['Núcleos', 'Con ataques nuevos'],
  out: 'Ya disponible',
  play: 'galaxysurvivor.es',
} as const;

/**
 * The timeline: what each stretch shows, by trailer bar [from, to). The edit cuts inside each stretch on beats (30
 * frames) or half-bars (60); every slam, title and section change lands on a downbeat.
 */
export const SECTIONS = [
  { id: 'cold', bars: [0, 4], music: MUSIC.intro, shows: 'Cold open. Dark, frost creeping over the frame from the edges, glimpses of the iced arena (s3-frost) on beats, «Temporada 3» in thin; bar 3 is the build: faster flashes and a riser' },
  { id: 'title', bars: [4, 5], music: MUSIC.drop, shows: 'The drop: «El Gran Frío» slams with an ice shatter over the iced arena' },
  { id: 'anomaly', bars: [5, 8], music: MUSIC.drop, shows: 'Escarcha: COPY.anomaly then COPY.anomalyHow over s3-frost, a co-op flash on ice; beat cuts' },
  { id: 'skins', bars: [8, 16], music: MUSIC.drop, shows: 'The 8 Escarcha skins, one per bar in SKINS order: half a bar of showcase (the strip big at a whole scale on frost, the name slammed), half a bar of s3-skin-<probe>; COPY.skins over the first, COPY.skinsWhere over the last' },
  { id: 'shop', bars: [16, 17], music: MUSIC.drop, shows: 's3-shop with COPY.shop' },
  { id: 'route', bars: [17, 18], music: MUSIC.drop, shows: 's3-route with COPY.route' },
  { id: 'fuegos', bars: [18, 19], music: MUSIC.break, shows: 'The break, a breath: s3-event-fuegos with COPY.fuegos' },
  { id: 'corazones', bars: [19, 20], music: MUSIC.rise, shows: 'The build: s3-event-corazones with COPY.corazones, cuts quickening into the climax' },
  { id: 'nucleo', bars: [20, 24], music: MUSIC.climax, shows: 'The climax: s3-boss, COPY.nucleos on bar 20, the new attacks on beat cuts, the fall landing on bar 23' },
  { id: 'montage', bars: [24, 26], music: MUSIC.fade, shows: 'Frenetic montage on beats: coop-a, coop-b, frost, skins' },
  { id: 'end', bars: [26, 29], music: MUSIC.fade, shows: 'End card: the logo with no sticker, COPY.season and COPY.title, COPY.out, COPY.play; an ice shatter on bar 26' },
] as const;
