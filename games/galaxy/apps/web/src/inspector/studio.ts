import {
  AdditiveBlending,
  BackSide,
  BoxGeometry,
  CanvasTexture,
  Color,
  DirectionalLight,
  DoubleSide,
  Group,
  HemisphereLight,
  Mesh,
  MeshBasicMaterial,
  NotEqualStencilFunc,
  KeepStencilOp,
  PlaneGeometry,
  PMREMGenerator,
  Scene,
  SRGBColorSpace,
  type Texture,
  Vector3,
  type WebGLRenderer,
} from 'three';
import { type Bag, keep, PORTAL_STENCIL } from './card-body';

// The light the inspector's card is shot in (plan «inspector 3D profesional»): a photo studio built in code, since the
// CSP allows no outside files. A dark room with a few soft light boxes, prefiltered by PMREM into an environment map,
// gives the varnish, the metal edge and the glass their reflections: small and soft, moving across the card as it
// leans. Every specular comes from that map, never from a point light: a point light on a smooth varnish or glass is a
// blinding spot, which burnt the window white. The print's own light is a sky-and-floor light from the upper left: it
// lifts the print to its own colours and raises the braille relief, whose dots then read by their shadow. Behind the
// card, fixed in the room, a halo of its tier and its soft shadow, both kept out of the window (the stencil) so nothing
// shows through it.

/** Where the light comes from (up and to the left, in front): the relief's shadows fall down and to the right. */
export const KEY_LIGHT = new Vector3(-0.55, 1, 0.45);

/** The studio as a prefiltered environment map: a dark room, a soft box up left, a strip right, a top light. */
export function studioEnvironment(renderer: WebGLRenderer): Texture {
  const room = new Scene();
  const made: { dispose(): void }[] = [];
  const box = new BoxGeometry(24, 24, 24);
  const walls = new MeshBasicMaterial({ color: '#12142a', side: BackSide });
  made.push(box, walls);
  room.add(new Mesh(box, walls));
  const panel = (w: number, h: number, at: [number, number, number], intensity: number, tint = '#ffffff') => {
    const g = new PlaneGeometry(w, h);
    const m = new MeshBasicMaterial({ color: new Color(tint).multiplyScalar(intensity), side: DoubleSide });
    made.push(g, m);
    const mesh = new Mesh(g, m);
    mesh.position.set(...at);
    mesh.lookAt(0, 0, 0);
    room.add(mesh);
  };
  // The key: a soft box up and to the left, in front. Lean the card towards it and its varnish and glass catch it.
  panel(3.6, 2.6, [-6.5, 6, 7.5], 3.2);
  // A strip on the right, a light overhead, a big dim panel behind the camera (a faint sheen even face on) and a
  // little bounce from the floor.
  panel(1.6, 8, [8.5, 0.5, 5], 1.3, '#e9eeff');
  panel(9, 1.6, [0, 10, -1], 0.8);
  panel(14, 6, [0, 2.5, 13], 0.25, '#dfe6ff');
  panel(8, 3, [0, -9, 4], 0.22, '#8890c4');
  const pmrem = new PMREMGenerator(renderer);
  const env = pmrem.fromScene(room, 0.02).texture;
  pmrem.dispose();
  for (const m of made) m.dispose();
  return env;
}

/**
 * The lights: the sky (warm white, up and to the left) and the floor (a dim blue), which light the print without any
 * specular. The classic view, with no environment map, adds a weak key light so its metal edge still shines.
 */
export function studioLights(lit: boolean): Group {
  const g = new Group();
  const sky = new HemisphereLight('#fff8ee', '#262a4c', lit ? 4.2 : 3.8);
  sky.position.copy(KEY_LIGHT);
  g.add(sky);
  if (!lit) {
    const key = new DirectionalLight('#fff6ea', 0.6);
    key.position.copy(KEY_LIGHT);
    g.add(key);
  }
  return g;
}

/** A soft radial spot, white so a colour tints it. */
function softSpot(size = 256): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.4, 'rgba(255,255,255,.45)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  return c;
}

/** The card's shadow on the backdrop: a blurred rounded rectangle (made with a canvas shadow, never `ctx.filter`). */
function softCard(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 320;
  c.height = 420;
  const ctx = c.getContext('2d')!;
  ctx.shadowColor = '#000';
  ctx.shadowBlur = 36;
  ctx.shadowOffsetX = 1000;
  ctx.beginPath();
  ctx.roundRect(60 - 1000, 60, 200, 300, 22);
  ctx.fill();
  return c;
}

const outsideWindow = { stencilWrite: true, stencilRef: PORTAL_STENCIL, stencilFunc: NotEqualStencilFunc, stencilFail: KeepStencilOp, stencilZFail: KeepStencilOp, stencilZPass: KeepStencilOp };

export interface Backdrop {
  group: Group;
  /** Follows the card's turn: a card turned sideways casts a narrower shadow. */
  pose(yaw: number, pitch: number): void;
}

/** The halo of the card's tier and its soft shadow, behind it and fixed in the room. */
export function buildBackdrop({ tint, mythic, inverted }: { tint: Color; mythic: boolean; inverted: boolean }, bag: Bag): Backdrop {
  const group = new Group();
  const spot = new CanvasTexture(softSpot());
  spot.colorSpace = SRGBColorSpace;
  const cardShadow = new CanvasTexture(softCard());
  cardShadow.colorSpace = SRGBColorSpace;
  bag.textures.push(spot, cardShadow);

  const halo = new Mesh(
    keep(bag, new PlaneGeometry(13, 15)),
    keep(bag, new MeshBasicMaterial({ map: spot, color: mythic ? new Color('#ff4fd8') : tint, blending: AdditiveBlending, transparent: true, opacity: inverted ? 0.26 : 0.4, depthWrite: false, toneMapped: false, ...outsideWindow })),
  );
  halo.position.set(0, 0.2, -3.4);
  halo.renderOrder = -6;
  group.add(halo);
  if (mythic) {
    const second = new Mesh(halo.geometry, keep(bag, new MeshBasicMaterial({ map: spot, color: '#6fe3ff', blending: AdditiveBlending, transparent: true, opacity: 0.16, depthWrite: false, toneMapped: false, ...outsideWindow })));
    second.position.set(0.9, -1.1, -3.5);
    second.scale.setScalar(0.8);
    second.renderOrder = -6;
    group.add(second);
  }

  const shadow = new Mesh(keep(bag, new PlaneGeometry(1, 1)), keep(bag, new MeshBasicMaterial({ map: cardShadow, color: '#000000', transparent: true, opacity: 0.8, depthWrite: false, toneMapped: false, ...outsideWindow })));
  shadow.renderOrder = -5;
  group.add(shadow);
  // On the backdrop 2.8 behind the card, down and to the right of it (the key light is up and to the left); sized so
  // its core matches the card seen from the camera, its blur spilling round it.
  const base = { w: 5.6 * (320 / 200), h: 7.9 * (420 / 300) };
  return {
    group,
    pose(yaw, pitch) {
      const wide = Math.max(0.06, Math.abs(Math.cos(yaw)));
      const tall = Math.max(0.2, Math.abs(Math.cos(pitch)));
      shadow.scale.set(base.w * wide, base.h * tall, 1);
      shadow.position.set(0.35 + Math.sin(yaw) * 0.6, -0.7 - Math.sin(pitch) * 0.6, -2.8);
    },
  };
}
