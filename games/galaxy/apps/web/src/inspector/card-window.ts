import {
  AdditiveBlending,
  BackSide,
  type Blending,
  BufferAttribute,
  BufferGeometry,
  Color,
  EqualStencilFunc,
  Group,
  KeepStencilOp,
  Mesh,
  MeshBasicMaterial,
  NormalBlending,
  PlaneGeometry,
  Points,
  ShaderMaterial,
  SphereGeometry,
  type Texture,
} from 'three';
import { ART_WINDOW, type Bag, extrude, FRONT_Z, keep, PORTAL_STENCIL, windowShape } from './card-body';

// What the card's window opens onto (plan «inspector 3D profesional», the owner's request of 2026-11-28): a portal. It
// is drawn only where the window wrote the stencil (card-body.ts), so it can never show outside the card at any angle.
// Looking in, from the glass back: the window's cut edge (an inner wall with a thin rim of the tier's light at its lip),
// dust motes just under the glass, the galaxy's glow, the galaxy on its own plane, a nebula haze in its palette, stars
// at many depths and, behind everything, a dome of deep space that closes every line of sight, so no angle shows an
// empty strip. Each layer at its own depth gives its own parallax. An antimatter galaxy (an inverted palette) opens
// onto warm white paper instead: light walls, dark motes for stars, the galaxy and its haze laid on as images.

/** How deep the window's cut edge goes behind the front. */
export const TUNNEL = 0.3;
/** The steepest view the layers are sized for; past it the dome still closes the view. */
export const MAX_ANGLE = (50 * Math.PI) / 180;

/**
 * Half the side a layer `depth` behind the front must have to fill a window `half` wide at `angle`: a ray through
 * the window's edge that clears the tunnel (`tunnel` deep) is (depth − tunnel)·tan(angle) further out at that depth.
 */
export function coverHalf(half: number, depth: number, tunnel: number, angle: number): number {
  return half + Math.max(0, depth - tunnel) * Math.tan(angle);
}

/** The engine's paper for inverted palettes (palettes.yaml, antimatter: background ECE8DF). */
export const PAPER = '#ece8df';

/** What the window opens onto. */
export interface WindowOptions {
  galaxy: Texture;
  glow?: Texture;
  haze?: Texture;
  /** The palette's tones (`#rrggbb`), for the stars' tints. */
  tones: readonly string[];
  seed: string;
  /** The tier's colour: the light on the window's lip. */
  rim: Color;
  inverted: boolean;
  /** The pro view's extras: the glow, the haze and the dust. */
  pro: boolean;
}

/** The window's content, in a group that turns with the card. */
export interface CardWindow {
  group: Group;
  /** Sets how many drawing-buffer pixels a unit is at a distance of one (stars are sized in the card's units). */
  setScale(pixelsPerUnit: number): void;
}

/** A material that draws only through the window. */
const portal = { stencilWrite: true, stencilRef: PORTAL_STENCIL, stencilFunc: EqualStencilFunc, stencilFail: KeepStencilOp, stencilZFail: KeepStencilOp, stencilZPass: KeepStencilOp };

const DOME_VERTEX = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = normalize(position);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;
// Deep space (or paper): the colour straight behind the window, darker towards the dome's rim.
const DOME_FRAGMENT = /* glsl */ `
uniform vec3 uCentre;
uniform vec3 uEdge;
varying vec3 vDir;
void main() {
  float k = clamp(-vDir.z, 0.0, 1.0);
  gl_FragColor = vec4(mix(uEdge, uCentre, k * k), 1.0);
  #include <colorspace_fragment>
}`;

const WALL_VERTEX = /* glsl */ `
uniform float uTop;
uniform float uDepth;
varying float vDepth;
varying vec3 vInward;
void main() {
  vDepth = clamp((uTop - position.z) / uDepth, 0.0, 1.0);
  vInward = -normal;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;
// The window's cut edge: lit where it faces the studio's key light (up and to the left), darker deeper in, and a thin
// rim of the tier's light at the lip.
const WALL_FRAGMENT = /* glsl */ `
uniform vec3 uWall;
uniform vec3 uRim;
varying float vDepth;
varying vec3 vInward;
void main() {
  float lit = 0.35 + 0.65 * max(dot(normalize(vInward), normalize(vec3(-0.45, 0.6, 0.66))), 0.0);
  vec3 c = uWall * lit * (1.0 - 0.55 * vDepth);
  c = mix(c, uRim * (0.75 + 0.25 * lit), smoothstep(0.24, 0.02, vDepth));
  gl_FragColor = vec4(c, 1.0);
  #include <colorspace_fragment>
}`;

const MOTE_VERTEX = /* glsl */ `
uniform float uScale;
attribute float aSize;
attribute float aAlpha;
attribute vec3 aTint;
varying float vAlpha;
varying vec3 vTint;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = max(1.5, aSize * uScale / -mv.z);
  vAlpha = aAlpha;
  vTint = aTint;
  gl_Position = projectionMatrix * mv;
}`;
// A soft round point: light added to space, or a dark mote of ink on paper.
const MOTE_FRAGMENT = /* glsl */ `
uniform bool uInk;
varying float vAlpha;
varying vec3 vTint;
void main() {
  float r = length(gl_PointCoord - 0.5) * 2.0;
  if (r > 1.0) discard;
  float a = pow(1.0 - r, 1.6) * vAlpha;
  gl_FragColor = uInk ? vec4(vTint, a) : vec4(vTint * a, 1.0);
  #include <colorspace_fragment>
}`;

/** A seeded generator (Lehmer), so a galaxy's window always holds the same stars. */
function seeded(seed: string, salt: number): () => number {
  let s = Number((BigInt(seed) + BigInt(salt)) % 2147483646n) + 1;
  return () => (s = (s * 48271) % 2147483647) / 2147483647;
}

interface MoteSpec {
  x: number;
  y: number;
  z: number;
  size: number;
  alpha: number;
  tint: Color;
}

/** A cloud of soft points that draws only through the window. */
function motes(specs: readonly MoteSpec[], ink: boolean, bag: Bag): { points: Points; material: ShaderMaterial } {
  const n = specs.length;
  const position = new Float32Array(n * 3);
  const size = new Float32Array(n);
  const alpha = new Float32Array(n);
  const tint = new Float32Array(n * 3);
  specs.forEach((m, i) => {
    position.set([m.x, m.y, m.z], i * 3);
    size[i] = m.size;
    alpha[i] = m.alpha;
    tint.set([m.tint.r, m.tint.g, m.tint.b], i * 3);
  });
  const g = keep(bag, new BufferGeometry());
  g.setAttribute('position', new BufferAttribute(position, 3));
  g.setAttribute('aSize', new BufferAttribute(size, 1));
  g.setAttribute('aAlpha', new BufferAttribute(alpha, 1));
  g.setAttribute('aTint', new BufferAttribute(tint, 3));
  const material = keep(
    bag,
    new ShaderMaterial({ vertexShader: MOTE_VERTEX, fragmentShader: MOTE_FRAGMENT, uniforms: { uScale: { value: 1000 }, uInk: { value: ink } }, transparent: true, depthWrite: false, blending: ink ? NormalBlending : AdditiveBlending, ...portal }),
  );
  const points = new Points(g, material);
  points.frustumCulled = false;
  return { points, material };
}

/** A flat layer of the window (`map` on a square `size` wide, `depth` behind the front). */
function layer(map: Texture, size: number, depth: number, blending: Blending, opacity: number, bag: Bag): Mesh {
  const m = new Mesh(keep(bag, new PlaneGeometry(size, size)), keep(bag, new MeshBasicMaterial({ map, blending, opacity, transparent: true, depthWrite: false, toneMapped: false, ...portal })));
  m.position.set(ART_WINDOW.x, ART_WINDOW.y, FRONT_Z - depth);
  return m;
}

/** Builds what the window opens onto, in the card's own units (the card's group holds it, so it turns with it). */
export function buildWindow(o: WindowOptions, bag: Bag): CardWindow {
  const group = new Group();
  const half = ART_WINDOW.size / 2;
  const blend: Blending = o.inverted ? NormalBlending : AdditiveBlending;
  const materials: ShaderMaterial[] = [];

  // The dome of deep space (or of paper) that closes every line of sight.
  const domeGeometry = keep(bag, new SphereGeometry(7, 48, 24, 0, Math.PI * 2, 0, Math.PI / 2));
  domeGeometry.rotateX(-Math.PI / 2);
  const dome = new Mesh(
    domeGeometry,
    keep(
      bag,
      new ShaderMaterial({
        vertexShader: DOME_VERTEX,
        fragmentShader: DOME_FRAGMENT,
        uniforms: { uCentre: { value: new Color(o.inverted ? PAPER : '#090c24') }, uEdge: { value: new Color(o.inverted ? '#d9d2c4' : '#020309') } },
        side: BackSide,
        ...portal,
      }),
    ),
  );
  dome.position.set(ART_WINDOW.x, ART_WINDOW.y, FRONT_Z - TUNNEL);
  dome.renderOrder = 1;
  group.add(dome);

  // The window's cut edge, seen from inside.
  const wallGeometry = keep(bag, extrude(windowShape(), TUNNEL));
  wallGeometry.translate(0, 0, FRONT_Z - TUNNEL);
  const wall = keep(
    bag,
    new ShaderMaterial({
      vertexShader: WALL_VERTEX,
      fragmentShader: WALL_FRAGMENT,
      uniforms: { uTop: { value: FRONT_Z }, uDepth: { value: TUNNEL }, uWall: { value: new Color(o.inverted ? '#d3cbbb' : '#0d1030') }, uRim: { value: new Color(o.rim).lerp(new Color('#ffffff'), 0.35) } },
      side: BackSide,
      ...portal,
    }),
  );
  const walls = new Mesh(wallGeometry, [keep(bag, new MeshBasicMaterial({ visible: false })), wall]);
  walls.renderOrder = 1;
  group.add(walls);

  // Stars at many depths (dark motes on paper), spread to fill the window at the steepest view.
  const tones = o.tones.map((t) => new Color(t));
  const rand = seeded(o.seed, 11);
  const stars: MoteSpec[] = [];
  for (let i = 0; i < 760; i++) {
    const depth = 0.85 + 2.1 * Math.pow(rand(), 0.75);
    const reach = coverHalf(half, depth, TUNNEL, MAX_ANGLE);
    const bright = rand() < 0.07;
    const tint = o.inverted
      ? new Color('#2a2140').lerp(tones[2] ?? new Color('#4b3f6b'), rand() * 0.5)
      : new Color('#e8eeff').lerp(tones.length > 0 ? tones[Math.floor(rand() * tones.length)]! : new Color('#bfe3ff'), rand() < 0.3 ? 0.55 : 0.12);
    stars.push({
      x: ART_WINDOW.x + (rand() * 2 - 1) * reach,
      y: ART_WINDOW.y + (rand() * 2 - 1) * reach,
      z: FRONT_Z - depth,
      size: bright ? 0.055 + rand() * 0.04 : 0.018 + rand() * 0.022,
      alpha: o.inverted ? (bright ? 0.5 : 0.22 + rand() * 0.25) : bright ? 1 : 0.35 + rand() * 0.5,
      tint,
    });
  }
  const starfield = motes(stars, o.inverted, bag);
  starfield.points.renderOrder = 2;
  materials.push(starfield.material);
  group.add(starfield.points);

  // The nebula haze, between the stars and the galaxy.
  if (o.pro && o.haze) {
    const haze = layer(o.haze, 2 * coverHalf(half, 1.35, TUNNEL, MAX_ANGLE), 1.35, blend, o.inverted ? 0.8 : 0.7, bag);
    haze.renderOrder = 3;
    group.add(haze);
  }

  // The galaxy on its plane (light added to space; an antimatter one laid on as an image), and its glow nearer the glass.
  const galaxy = layer(o.galaxy, 4.85, 0.5, blend, 1, bag);
  galaxy.renderOrder = 4;
  group.add(galaxy);
  if (o.pro && o.glow && !o.inverted) {
    const glow = layer(o.glow, 5.3, 0.22, AdditiveBlending, 0.36, bag);
    glow.renderOrder = 5;
    group.add(glow);
  }

  // Dust just under the glass: a few soft, out of focus motes, the layer that shifts the least.
  if (o.pro) {
    const drift = seeded(o.seed, 23);
    const dust: MoteSpec[] = Array.from({ length: 64 }, () => ({
      x: ART_WINDOW.x + (drift() * 2 - 1) * (half - 0.15),
      y: ART_WINDOW.y + (drift() * 2 - 1) * (half - 0.15),
      z: FRONT_Z - 0.06 - drift() * 0.32,
      size: 0.03 + drift() * 0.05,
      alpha: o.inverted ? 0.1 + drift() * 0.12 : 0.1 + drift() * 0.2,
      tint: new Color(o.inverted ? '#3a3150' : '#dfe8ff'),
    }));
    const motesOfDust = motes(dust, o.inverted, bag);
    motesOfDust.points.renderOrder = 5;
    materials.push(motesOfDust.material);
    group.add(motesOfDust.points);
  }

  return {
    group,
    setScale(pixelsPerUnit) {
      for (const m of materials) m.uniforms['uScale']!.value = pixelsPerUnit;
    },
  };
}
