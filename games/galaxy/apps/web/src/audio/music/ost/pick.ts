import { OST_CATALOG, OST_CORES, OST_SECTORS, ostPieceFiles, type OstCore, type OstSector } from '@galaxy/shared';
import type { Biome } from '../compositions';
import type { MusicScene } from '../engine';
import type { Layer } from '../styles';

// Which OST piece plays in a scene and which of its layers sound (lote 1.1, PR13; the composer's guide, sections 2, 5
// and 6). The menu is a playlist of whole pieces; the shop (and the market and the trades), the station (and the lab),
// the scanner, the lobby and each result are loops; a sector plays in four layers by intensity (base always, calm,
// combat, danger over combat); a Núcleo in two (its capa3 joins in its last phases). What is missing is covered by the
// OST first — another sector, another Núcleo theme or the sector's most intense version, the other result, the menu —
// and only when none of it is there does the generated music play (null). Pure, so it is tested as a table.

/** The sector folder of each biome (the arena's). */
export const SECTOR_OF: Readonly<Record<Biome, OstSector>> = { nebula: 'nebulosa', ice: 'hielo', reef: 'arrecife', forge: 'forja', rift: 'fisura' };
/** Each sector's own Núcleo theme (the deep one is always the Eco). */
export const CORE_OF: Readonly<Record<Biome, OstCore>> = { nebula: 'colmena', ice: 'glaciar', reef: 'anemona', forge: 'yunque', rift: 'senal' };

export interface OstPick {
  /** The track's identity: a change of key is a change of piece (a crossfade on the bar); the same key only moves layers. */
  key: string;
  kind: 'stream' | 'loop';
  /** The files: a loop's layers (lowest first) or, for the menu, its playlist. */
  layers: { id: string; layer: number }[];
  /** Each layer's level (0 or 1); for the menu, all 1. */
  levels: number[];
}

/** The layers that sound at an intensity: a sector's base with calm, combat or combat and danger; a Núcleo's capa3 in danger. */
export function ostLevels(layers: readonly number[], intensity: Layer): number[] {
  const on = (l: number) => {
    if (l === 0) return true;
    if (l === 1) return intensity === 1;
    if (l === 2) return intensity >= 2;
    return intensity >= 3;
  };
  return layers.map((l) => (on(l) ? 1 : 0));
}

type Has = (id: string) => boolean;

function piece(piece: string, has: Has, intensity: Layer | 'all'): OstPick | null {
  const layers = ostPieceFiles(piece)
    .filter((e) => has(e.id))
    .map((e) => ({ id: e.id, layer: e.layer }));
  // A layered piece needs its base.
  if (layers.length === 0 || layers[0]!.layer !== 0) return null;
  return { key: piece, kind: 'loop', layers, levels: intensity === 'all' ? layers.map(() => 1) : ostLevels(layers.map((l) => l.layer), intensity) };
}

function menu(has: Has): OstPick | null {
  const layers = OST_CATALOG.filter((e) => e.folder === 'menu' && has(e.id)).map((e) => ({ id: e.id, layer: 0 }));
  return layers.length ? { key: 'menu', kind: 'stream', layers, levels: layers.map(() => 1) } : null;
}

function sector(biome: Biome, intensity: Layer, has: Has): OstPick | null {
  const own = SECTOR_OF[biome];
  for (const s of [own, ...OST_SECTORS.filter((x) => x !== own)]) {
    const p = piece(`sectores/${s}`, has, intensity);
    if (p) return p;
  }
  return null;
}

function core(theme: OstCore, intensity: Layer, has: Has): OstPick | null {
  for (const c of [theme, ...OST_CORES.filter((x) => x !== theme)]) {
    const p = piece(`nucleos/${c}`, has, intensity);
    if (p) return p;
  }
  return null;
}

const first = (...picks: (() => OstPick | null)[]): OstPick | null => {
  for (const p of picks) {
    const hit = p();
    if (hit) return hit;
  }
  return null;
};

/** The piece and layers for a scene, or null when the OST has nothing for it (the generated music plays). */
export function ostPick(scene: MusicScene, has: Has): OstPick | null {
  const loop = (id: string) => () => piece(id, has, 'all');
  const theMenu = () => menu(has);
  switch (scene.kind) {
    case 'menu':
      return theMenu();
    case 'shop':
      return first(loop('tienda/tienda'), theMenu);
    case 'station':
      return first(loop('estacion/estacion'), theMenu);
    case 'scanner':
      return first(loop('escaner/escaner'), theMenu);
    case 'lobby':
      return first(loop('sala/sala'), theMenu);
    case 'results': {
      const mine = scene.outcome === 'extracted' ? 'resultados/extraccion' : 'resultados/caida';
      const other = mine === 'resultados/caida' ? 'resultados/extraccion' : 'resultados/caida';
      return first(loop(mine), loop(other), theMenu);
    }
    case 'run': {
      if (!scene.boss) return sector(scene.biome, scene.intensity, has);
      const theme: OstCore = scene.boss.deep ? 'eco' : CORE_OF[scene.boss.sector ?? scene.biome];
      return first(
        () => core(theme, scene.intensity, has),
        () => sector(scene.boss!.sector ?? scene.biome, 3, has),
      );
    }
  }
}

/** The files worth decoding before they are needed: in a sector its Núcleo and the stingers, in the lobby its sector. */
export function likelyNext(scene: MusicScene, has: Has): string[] {
  const ids = (p: OstPick | null) => (p?.kind === 'loop' ? p.layers.map((l) => l.id) : []);
  const stingers = OST_CATALOG.filter((e) => e.kind === 'stinger' && has(e.id)).map((e) => e.id);
  if (scene.kind === 'lobby') return ids(sector(scene.biome ?? 'nebula', 1, has));
  if (scene.kind !== 'run') return [];
  if (scene.boss) return stingers;
  return [...ids(ostPick({ ...scene, boss: { deep: false, form: 1, sector: scene.biome }, intensity: 2 }, has)), ...stingers];
}
