import { describe, expect, test } from 'vitest';
import { checkOstManifest, OST_CATALOG, ostBarSeconds, ostEntry, ostLoopSeconds, ostManifestSchema, OST_LIMITS, type OstTrack } from '../src/index';

// The original soundtrack (lote 1.1, PR13; the composer's guide the owner approved, docs/ost/guia-compositor.html):
// 51 files, 52 with the optional mythic reveal layer, in the guide's folders and names; the sectors in 4 layers
// (capa0 base … capa3 danger), the Núcleos in 2 (capa0 and capa3). `pistas.json` says each file's tempo, metre, bars,
// loop and gain trim; its checks keep the loops inside the memory budget (≤ 64 bars and ≤ 90 s).

describe('el catálogo de la guía', () => {
  test('51 archivos y la capa mítica opcional, con los nombres y carpetas de la sección 9', () => {
    expect(OST_CATALOG).toHaveLength(52);
    expect(OST_CATALOG.filter((e) => !e.optional)).toHaveLength(51);
    expect(OST_CATALOG.filter((e) => e.optional).map((e) => e.id)).toEqual(['escaner/revelado-mitica']);
    const ids = OST_CATALOG.map((e) => e.id);
    expect(ids).toEqual([
      'menu/menu-1',
      'menu/menu-2',
      'menu/menu-3',
      'menu/menu-4',
      'tienda/tienda',
      'estacion/estacion',
      'escaner/escaner',
      'escaner/revelado-base',
      'escaner/revelado-rara',
      'escaner/revelado-epica',
      'escaner/revelado-legendaria',
      'escaner/revelado-mitica',
      'sala/sala',
      ...['nebulosa', 'hielo', 'arrecife', 'forja', 'fisura'].flatMap((s) => [0, 1, 2, 3].map((l) => `sectores/${s}-capa${l}`)),
      ...['colmena', 'glaciar', 'anemona', 'yunque', 'senal', 'eco'].flatMap((n) => [`nucleos/${n}-capa0`, `nucleos/${n}-capa3`]),
      'resultados/extraccion',
      'resultados/caida',
      'remates/capa',
      'remates/extraccion',
      'remates/sonda-caida',
      'remates/nucleo-cayendo',
      'remates/nucleo-derrotado',
    ]);
  });

  test('el menú se escucha entero, los remates una vez y todo lo demás en bucle', () => {
    expect(ostEntry('menu/menu-3')).toMatchObject({ kind: 'stream', piece: 'menu/menu-3', layer: 0 });
    expect(ostEntry('remates/nucleo-cayendo')).toMatchObject({ kind: 'stinger' });
    expect(ostEntry('resultados/caida')).toMatchObject({ kind: 'loop', piece: 'resultados/caida' });
    expect(ostEntry('tienda/tienda')).toMatchObject({ kind: 'loop', piece: 'tienda/tienda' });
    expect(ostEntry('no/existe')).toBeNull();
  });

  test('las capas de una pieza: los sectores 0 a 3, los Núcleos 0 y 3, el revelado de la base a la mítica', () => {
    const layers = (piece: string) => OST_CATALOG.filter((e) => e.piece === piece).map((e) => e.layer);
    expect(layers('sectores/hielo')).toEqual([0, 1, 2, 3]);
    expect(layers('nucleos/glaciar')).toEqual([0, 3]);
    expect(layers('escaner/revelado')).toEqual([0, 1, 2, 3, 4]);
    expect(ostEntry('sectores/forja-capa2')).toMatchObject({ kind: 'loop', folder: 'sectores', name: 'forja-capa2', layer: 2 });
  });
});

describe('pistas.json', () => {
  const loop = (over: Partial<OstTrack> = {}): OstTrack => ({ bpm: 88, compas: '4/4', compases: 32, ganancia: 0, ...over });

  test('vacío vale: hoy no hay ninguna pista', () => {
    const m = ostManifestSchema.parse({ pistas: {} });
    expect(checkOstManifest(m)).toEqual([]);
  });

  test('el esquema rechaza campos de más y valores fuera de rango', () => {
    expect(ostManifestSchema.safeParse({ pistas: {}, otra: 1 }).success).toBe(false);
    expect(ostManifestSchema.safeParse({ pistas: { 'tienda/tienda': { bpm: 0, compases: 8 } } }).success).toBe(false);
    expect(ostManifestSchema.safeParse({ pistas: { 'tienda/tienda': { bpm: 90, compases: 8, compas: 'cuatro' } } }).success).toBe(false);
    // The metre and the gain trim have defaults.
    expect(ostManifestSchema.parse({ pistas: { 'tienda/tienda': { bpm: 90, compases: 8 } } }).pistas['tienda/tienda']).toMatchObject({ compas: '4/4', ganancia: 0 });
  });

  test('la duración de un compás y de un bucle salen del tempo y del compás', () => {
    expect(ostBarSeconds(loop({ bpm: 120 }))).toBe(2);
    expect(ostBarSeconds(loop({ bpm: 120, compas: '3/4' }))).toBe(1.5);
    expect(ostLoopSeconds(loop({ bpm: 120, compases: 16 }))).toBe(32);
    expect(ostLoopSeconds(loop({ bpm: 120, compases: 16, bucle: { desde: 4, hasta: 12 } }))).toBe(16);
  });

  test('una pista válida pasa; un nombre que no es de la guía, no', () => {
    expect(checkOstManifest({ pistas: { 'sectores/hielo-capa0': loop() } })).toEqual([]);
    expect(checkOstManifest({ pistas: { 'sectores/hielo-capa9': loop() } })).toEqual([expect.stringContaining('sectores/hielo-capa9')]);
  });

  test('los bucles necesitan tempo y compases, y caben en 64 compases y 90 s', () => {
    expect(checkOstManifest({ pistas: { 'sala/sala': { compas: '4/4', ganancia: 0 } } })).toEqual([expect.stringContaining('sala/sala')]);
    expect(checkOstManifest({ pistas: { 'sala/sala': loop({ compases: OST_LIMITS.loopBars + 4, bpm: 200 }) } })).toEqual([expect.stringContaining('64')]);
    // 60 bpm, 4/4, 32 bars = 128 s.
    expect(checkOstManifest({ pistas: { 'sala/sala': loop({ bpm: 60 }) } })).toEqual([expect.stringContaining('90')]);
  });

  test('los puntos de bucle van dentro de la pieza y en orden', () => {
    expect(checkOstManifest({ pistas: { 'sala/sala': loop({ bucle: { desde: 2, hasta: 32 } }) } })).toEqual([]);
    expect(checkOstManifest({ pistas: { 'sala/sala': loop({ bucle: { desde: 8, hasta: 40 } }) } })).toHaveLength(1);
    expect(checkOstManifest({ pistas: { 'sala/sala': loop({ bucle: { desde: 8, hasta: 8 } }) } })).toHaveLength(1);
  });

  test('las capas de una pieza comparten tempo, compás, compases y bucle', () => {
    expect(checkOstManifest({ pistas: { 'nucleos/eco-capa0': loop(), 'nucleos/eco-capa3': loop() } })).toEqual([]);
    expect(checkOstManifest({ pistas: { 'nucleos/eco-capa0': loop(), 'nucleos/eco-capa3': loop({ bpm: 90 }) } })).toEqual([expect.stringContaining('nucleos/eco')]);
    expect(checkOstManifest({ pistas: { 'nucleos/eco-capa0': loop(), 'nucleos/eco-capa3': loop({ compases: 16 }) } })).toHaveLength(1);
  });

  test('el menú necesita su tempo para los fundidos en el compás; los remates, nada', () => {
    expect(checkOstManifest({ pistas: { 'menu/menu-1': { compas: '4/4', ganancia: 0 } } })).toHaveLength(1);
    expect(checkOstManifest({ pistas: { 'menu/menu-1': { bpm: 70, compas: '4/4', ganancia: 0 } } })).toEqual([]);
    expect(checkOstManifest({ pistas: { 'remates/capa': { compas: '4/4', ganancia: -2 } } })).toEqual([]);
  });
});
