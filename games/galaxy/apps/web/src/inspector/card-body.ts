import type { Finish } from '@galaxy/shared';
import {
  AdditiveBlending,
  AlwaysStencilFunc,
  type BufferGeometry,
  Color,
  ExtrudeGeometry,
  Group,
  type Material,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  type Path,
  PlaneGeometry,
  ReplaceStencilOp,
  Shape,
  ShapeGeometry,
  ShaderMaterial,
  type Texture,
  Vector2,
} from 'three';
import { toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import { FOIL_FRAGMENT, FOIL_VERTEX, foilUniforms, type FoilUniforms } from './foil';

// The inspector's card as a physical object (plan «inspector 3D profesional», the owner's request of 2026-11-28): a
// rounded slab 5 × 7 and 0.12 thick with a small bevel, its edge in its tier's metal (the mythic's iridescent), the
// front and back printed on its faces with a clear varnish, and the art window cut through the front. The window does
// not show the layers by itself: it writes its shape into the stencil buffer, and the portal (card-window.ts) draws
// only there, so nothing behind it can ever show outside the card, at any angle or while it turns. Over the window go
// a faint glass, the level and finish chips, and on the frame the finish's foil (foil.ts). Units: the card's centre is
// the origin, the front faces +z.

/** The card: 5 × 7 with corners of 0.35 (70 px of the 1000 px face), 0.12 thick, a bevel 0.02 round its edge. */
export const CARD = { w: 5, h: 7, r: 0.35, thickness: 0.12, bevel: 0.02 } as const;
/** The art window: a 4.5 square with corners of 0.225, its centre 1.0 above the card's (textures.ts WINDOW). */
export const ART_WINDOW = { x: 0, y: 1, size: 4.5, r: 0.225 } as const;
/** Where the front face is. */
export const FRONT_Z = CARD.thickness / 2;
/** The stencil value the window writes and the portal draws on. */
export const PORTAL_STENCIL = 1;

/** Everything a part of the scene made, to free it when the inspector closes. */
export interface Bag {
  geometries: BufferGeometry[];
  materials: Material[];
  textures: Texture[];
}
/** Puts `thing` (a geometry or a material) in `bag`, to be freed with it, and hands it back. */
export const keep = <T extends BufferGeometry | Material>(bag: Bag, thing: T): T => {
  if ('isMaterial' in thing) bag.materials.push(thing as Material);
  else bag.geometries.push(thing as BufferGeometry);
  return thing;
};

/** A rounded rectangle centred at `cx`, `cy` traced into `path` (a shape, or a hole in one). */
export function roundedRect<T extends Path>(path: T, cx: number, cy: number, w: number, h: number, r: number): T {
  const [x0, x1, y0, y1] = [cx - w / 2, cx + w / 2, cy - h / 2, cy + h / 2];
  path.moveTo(x0 + r, y0);
  path.absarc(x1 - r, y0 + r, r, -Math.PI / 2, 0, false);
  path.absarc(x1 - r, y1 - r, r, 0, Math.PI / 2, false);
  path.absarc(x0 + r, y1 - r, r, Math.PI / 2, Math.PI, false);
  path.absarc(x0 + r, y0 + r, r, Math.PI, Math.PI * 1.5, false);
  path.closePath();
  return path;
}

/** The card's outline. */
export const cardShape = () => roundedRect(new Shape(), 0, 0, CARD.w, CARD.h, CARD.r);
/** The art window's outline. */
export const windowShape = () => roundedRect(new Shape(), ART_WINDOW.x, ART_WINDOW.y, ART_WINDOW.size, ART_WINDOW.size, ART_WINDOW.r);

/** A flat face of `shape` with its texture coordinates over the whole card (0–1 from the bottom left corner). */
function face(shape: Shape): ShapeGeometry {
  const g = new ShapeGeometry(shape, 24);
  const pos = g.getAttribute('position');
  const uv = g.getAttribute('uv');
  for (let i = 0; i < pos.count; i++) uv.setXY(i, (pos.getX(i) + CARD.w / 2) / CARD.w, (pos.getY(i) + CARD.h / 2) / CARD.h);
  uv.needsUpdate = true;
  return g;
}

/**
 * `shape` extruded `depth` deep from z 0 (plus its bevel), with smooth normals round its corners and along the bevel.
 * Its first group is the two lids, its second the sides.
 */
export function extrude(shape: Shape, depth: number, bevel = 0): BufferGeometry {
  const g = new ExtrudeGeometry(shape, { depth, curveSegments: 24, steps: 1, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 4 });
  return toCreasedNormals(g, Math.PI / 3);
}

/** What the card's body is made of. */
export interface CardBodyOptions {
  front: Texture;
  frontNormal?: Texture;
  back: Texture;
  backNormal?: Texture;
  badges?: Texture;
  mask: Texture;
  finish: Finish;
  /** The tier's colour, its metal. */
  metal: Color;
  mythic: boolean;
  /** An antimatter galaxy's light paper in the window: no glass over it, whose reflection greyed its dark ink. */
  paper?: boolean;
  /** The studio's environment map, if the scene has it: without it a metal would be black, so the edge is less metallic. */
  env: Texture | null;
}

/** The card's body, and its foil's uniforms for the scene to drive. */
export interface CardBody {
  group: Group;
  /** The finish's light (none for the normal finish). */
  foil: ShaderMaterial | null;
  uniforms: FoilUniforms | null;
}

/** The printed card stock: matt under a soft clear varnish, its relief (if any) under both. */
function print(map: Texture, normal?: Texture): MeshPhysicalMaterial {
  return new MeshPhysicalMaterial({
    map,
    roughness: 0.62,
    metalness: 0,
    specularIntensity: 0.5,
    clearcoat: 0.45,
    clearcoatRoughness: 0.26,
    ...(normal ? { normalMap: normal, normalScale: new Vector2(1.6, 1.6), clearcoatNormalMap: normal, clearcoatNormalScale: new Vector2(0.9, 0.9) } : {}),
  });
}

/** Builds the card's body into a group: edge, faces, the window's stencil, its glass, the chips and the foil. */
export function buildCardBody(o: CardBodyOptions, bag: Bag): CardBody {
  const group = new Group();
  const hidden = keep(bag, new MeshBasicMaterial({ visible: false }));

  // The edge: the slab's sides and bevel in the tier's metal. Its own lids are hidden: the printed faces are the lids.
  const edgeGeometry = keep(bag, extrude(cardShape(), CARD.thickness - 2 * CARD.bevel, CARD.bevel));
  edgeGeometry.translate(0, 0, -(CARD.thickness - 2 * CARD.bevel) / 2);
  const metal = new Color(o.metal).lerp(new Color('#ffffff'), o.mythic ? 0.55 : 0.18);
  const edgeMaterial = keep(
    bag,
    new MeshPhysicalMaterial({
      color: metal,
      metalness: o.env ? 0.92 : 0.35,
      roughness: o.mythic ? 0.22 : 0.3,
      clearcoat: 0.5,
      clearcoatRoughness: 0.2,
      ...(o.mythic ? { iridescence: 1, iridescenceIOR: 1.75, iridescenceThicknessRange: [180, 640] as [number, number] } : {}),
    }),
  );
  group.add(new Mesh(edgeGeometry, [hidden, edgeMaterial]));

  // The front, with the window cut through it.
  const frontShape = cardShape();
  frontShape.holes.push(windowShape());
  const front = new Mesh(keep(bag, face(frontShape)), keep(bag, print(o.front, o.frontNormal)));
  front.position.z = FRONT_Z;
  group.add(front);

  // The back, turned to face −z (so its print reads from behind).
  const backGeometry = keep(bag, face(cardShape()));
  backGeometry.rotateY(Math.PI);
  const back = new Mesh(backGeometry, keep(bag, print(o.back, o.backNormal)));
  back.position.z = -FRONT_Z;
  group.add(back);

  // The window writes its shape into the stencil, first of all, and draws nothing: the portal draws where it says.
  const opening = keep(bag, new ShapeGeometry(windowShape(), 24));
  const stencil = new Mesh(
    opening,
    keep(bag, new MeshBasicMaterial({ colorWrite: false, depthWrite: false, stencilWrite: true, stencilRef: PORTAL_STENCIL, stencilFunc: AlwaysStencilFunc, stencilZPass: ReplaceStencilOp })),
  );
  stencil.position.z = FRONT_Z + 0.0005;
  stencil.renderOrder = -10;
  group.add(stencil);

  // A faint glass over the window: only what it reflects of the studio's light boxes, more at a glancing angle
  // (Fresnel). The studio has no point light, whose spot on smooth glass burnt the window white. None over an
  // antimatter galaxy's paper: added light can only grey its dark ink, and the paper reads as a window without it.
  if (o.env && !o.paper) {
    const glass = new Mesh(opening, keep(bag, new MeshPhysicalMaterial({ color: 0x000000, roughness: 0.1, metalness: 0, envMapIntensity: 0.4, transparent: true, blending: AdditiveBlending, depthWrite: false })));
    glass.position.z = FRONT_Z + 0.001;
    glass.renderOrder = 6;
    group.add(glass);
  }

  // The finish's foil, on the frame only.
  let foil: ShaderMaterial | null = null;
  let uniforms: FoilUniforms | null = null;
  if (o.finish !== 'normal') {
    uniforms = foilUniforms(o.finish, o.mask);
    foil = keep(bag, new ShaderMaterial({ vertexShader: FOIL_VERTEX, fragmentShader: FOIL_FRAGMENT, uniforms, blending: AdditiveBlending, transparent: true, depthWrite: false }));
    const sheen = new Mesh(keep(bag, new PlaneGeometry(CARD.w, CARD.h)), foil);
    sheen.position.z = FRONT_Z + 0.0012;
    sheen.renderOrder = 7;
    group.add(sheen);
  }

  // The level and finish chips, printed on the glass.
  if (o.badges) {
    const chips = new Mesh(keep(bag, new PlaneGeometry(ART_WINDOW.size, ART_WINDOW.size)), keep(bag, new MeshBasicMaterial({ map: o.badges, transparent: true, depthWrite: false, toneMapped: false })));
    chips.position.set(ART_WINDOW.x, ART_WINDOW.y, FRONT_Z + 0.0015);
    chips.renderOrder = 8;
    group.add(chips);
  }
  return { group, foil, uniforms };
}
