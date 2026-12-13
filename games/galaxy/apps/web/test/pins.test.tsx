import { createSim, DEFAULT_CONTENT, type SatelliteState, type Sim, startEvent, ticks } from '@galaxy/sim';
import { act, render } from '@testing-library/react';
import { Profiler } from 'react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { createWorldPins, pinCards, pinPoints } from '../src/arena/hud/pins';
import { WorldPins } from '../src/arena/hud/WorldPins';
import type { StageView } from '../src/arena/stage/camera';
import { copy } from '../src/copy/es';
import { resetPrefs, setPrefs } from '../src/settings/prefs';

// The world cards (plan del lote 1.1, PR2): what each one says is redrawn by React ten times a second; where it sits is
// written every frame, straight to the CSSOM, from the stage's own view of the world. Moving the camera never renders
// React, never reads the layout, and a target near the screen's edge never flickers between the two looks.

const ev = copy.arena.events;
const P = copy.arena.pins;

function quietSim(): Sim {
  const content = structuredClone(DEFAULT_CONTENT);
  for (const s of content.sectors) {
    s.waves = [];
    s.density = { ...s.density, base: 0, perMinute: 0, max: 0 };
  }
  return createSim({ seed: '7', content, sector: 'outer-nebula', probes: [{ probe: 'lumen', relics: [] }] });
}

function openBeacon(sim: Sim, x: number, y: number, held = 0): void {
  const bc = sim.sector.beacon;
  sim.phase = 'beacon';
  // 11.5 s left: «12 s».
  sim.beacon = { x, y, t: ticks(11.5), hold: ticks(held), holdNeeded: ticks(bc.hold), radius: bc.radius };
}

function satellite(x: number, y: number, px = x, py = y, until = 600): SatelliteState {
  return { x, y, px, py, vx: 0, vy: 0, hp: 10, maxHp: 10, radius: 8, until, flashT: 0, shot: 0, shotGen: 0, touchT: 0 };
}

describe('dónde está cada objetivo en este fotograma', () => {
  test('la baliza, donde la dibuja el escenario', () => {
    const sim = quietSim();
    openBeacon(sim, 300.6, -120.2);
    expect(pinPoints(sim, 0.5, { x: 0, y: 0 }, [])).toEqual([{ key: 'beacon', x: 300, y: -121 }]);
  });

  test('el satélite más cercano a donde mira la cámara, entre su tick anterior y el actual', () => {
    const sim = quietSim();
    sim.world.satellites.push(satellite(400, 0), satellite(-1000, 40, -1010, 40));
    // The camera follows a teammate far to the left: the other satellite is the one that counts.
    const [p] = pinPoints(sim, 0.25, { x: -900, y: 0 }, []);
    expect(p).toEqual({ key: 'satellite', x: Math.round(-1010 + 10 * 0.25), y: 40 });
  });

  test('el cazarrecompensas se interpola como lo pinta el escenario', () => {
    const sim = quietSim();
    const e = startEvent(sim, 'bounty', 0);
    const en = sim.enemies;
    en.px[e.enemy] = en.x[e.enemy]! - 8;
    const [p] = pinPoints(sim, 0.5, { x: 0, y: 0 }, []);
    expect(p!.key).toBe(`ev:${e.layer}:${e.seq}`);
    expect(p!.x).toBe(Math.round(en.x[e.enemy]! - 4));
  });

  // Beta 1.2: the Núcleo's fall point is a target too, where the stage draws the falling Núcleo (rounded).
  test('el Núcleo que cae, donde lo dibuja el escenario', () => {
    const sim = quietSim();
    sim.fall = { x: 410.6, y: -220.4, boss: 'glacier', deep: false, start: sim.tick, total: 420 };
    expect(pinPoints(sim, 0.5, { x: 0, y: 0 }, [])).toEqual([{ key: 'fall', x: 411, y: -220 }]);
  });

  test('los avisos del grupo, donde se marcaron', () => {
    const sim = quietSim();
    expect(pinPoints(sim, 0, { x: 0, y: 0 }, [{ id: 3, slot: 1, kind: 'here', x: 40.4, y: -9.6 }])).toEqual([{ key: 'mark:3', x: 40, y: -10 }]);
  });
});

describe('qué dice cada tarjeta', () => {
  test('la baliza dice qué hacer, a qué distancia de donde miras y cuánto le queda', () => {
    const sim = quietSim();
    openBeacon(sim, 1000, 0);
    const [c] = pinCards({ sim, focus: { x: 990, y: 0 } });
    expect(c).toMatchObject({ key: 'beacon', name: P.beacon, line: `${P.act.beacon} · ${copy.arena.beaconDistance(10)} · ${ev.left(12)}` });
    expect(c!.here).toMatchObject({ kind: 'bar', title: copy.arena.reachBeacon, progress: 0, text: copy.arena.beaconLeft(12) });
  });

  test('mientras se extrae, la tarjeta sobre la baliza dice «Quédate dentro» y cuánto lleva', () => {
    const sim = quietSim();
    openBeacon(sim, 0, 0, sim.sector.beacon.hold / 2);
    const [c] = pinCards({ sim, focus: { x: 0, y: 0 } });
    expect(c!.here).toMatchObject({ kind: 'bar', title: P.stayInside, progress: 0.5, text: '50 %' });
    expect(c!.line).toBe(`${copy.arena.extracting} · 50 %`);
  });

  test('un evento dice qué es, qué hacer, a qué distancia y cuánto le queda', () => {
    const sim = quietSim();
    const e = startEvent(sim, 'bounty', 0);
    const en = sim.enemies;
    const d = Math.round(Math.hypot(en.x[e.enemy]!, en.y[e.enemy]!));
    const [c] = pinCards({ sim, focus: { x: 0, y: 0 } });
    expect(c).toMatchObject({ name: ev.bounty.name, line: `${P.act.bounty} · ${copy.arena.beaconDistance(d)} · ${ev.left(Math.ceil(e.t / 60))}` });
    expect(c!.here).toBeUndefined();
    expect(c!.label).toContain(ev.bounty.name);
  });

  test('el satélite dice su distancia y cuándo se aleja', () => {
    const sim = quietSim();
    sim.world.satellites.push(satellite(0, -700, 0, -700, sim.tick + 25 * 60));
    const [c] = pinCards({ sim, focus: { x: 0, y: 0 } });
    expect(c).toMatchObject({ key: 'satellite', name: ev.satellite.name, line: `${P.act.satellite} · ${copy.arena.beaconDistance(700)} · ${ev.left(25)}` });
  });

  test('la nave que se está saqueando lleva su barra en pantalla', () => {
    const sim = quietSim();
    const e = startEvent(sim, 'wreck', 0);
    e.progress = ticks(sim.content.events.wreck.hold) / 2;
    const [c] = pinCards({ sim, focus: { x: 0, y: 0 } });
    expect(c!.here).toMatchObject({ kind: 'bar', title: ev.wreck.name, progress: 0.5, text: ev.looting(50) });
  });

  test('un peligro lleva el nombre de su sector', () => {
    const content = structuredClone(DEFAULT_CONTENT);
    const sim = createSim({ seed: '7', content, sector: 'broken-forge', probes: [{ probe: 'lumen', relics: [] }] });
    startEvent(sim, 'storm', 0);
    const [c] = pinCards({ sim, focus: { x: 0, y: 0 } });
    expect(c!.name).toBe(ev.bySector['broken-forge']!.storm);
  });

  test('el Núcleo que cae dice qué hacer, a qué distancia y cuánto le falta para estallar', () => {
    const sim = quietSim();
    sim.fall = { x: 0, y: -600, boss: 'glacier', deep: false, start: sim.tick - 60, total: 420 };
    const [c] = pinCards({ sim, focus: { x: 0, y: 0 } });
    expect(c).toMatchObject({ key: 'fall', tone: 'fall', name: copy.arena.fall.title, line: `${P.act.fall} · ${copy.arena.beaconDistance(600)} · ${ev.left(6)}` });
    expect(c!.here).toBeUndefined();
    expect(c!.label).toContain(copy.arena.fall.title);
  });

  test('un aviso del grupo lleva quién lo dio, en su color, y su distancia', () => {
    const sim = quietSim();
    const m = copy.coop.marks;
    const [c] = pinCards({ sim, focus: { x: 0, y: 0 }, marks: [{ id: 1, slot: 1, kind: 'danger', x: 300, y: 400 }], players: [{ username: 'yo' }, { username: 'vega' }], me: 0 });
    expect(c).toMatchObject({ key: 'mark:1', name: m.kinds.danger, line: `vega · ${copy.arena.beaconDistance(500)}`, label: m.label('vega', m.kinds.danger), here: { kind: 'pin' } });
    expect(c!.tint).toMatch(/^#[0-9a-f]{6}$/);
  });
});

describe('cada fotograma, solo el CSSOM', () => {
  const view = (camX: number, over: Partial<StageView> = {}): StageView => ({ zoom: 2, posX: 640 - camX * 2, posY: 360, w: 1280, h: 720, camX, camY: 0, bars: 0, ...over });
  let unmount: (() => void) | null = null;
  afterEach(() => {
    unmount?.();
    unmount = null;
  });

  function mount(sim: Sim) {
    const pins = createWorldPins();
    let renders = 0;
    const cards = pinCards({ sim, focus: { x: 0, y: 0 } });
    const r = render(
      <Profiler id="pins" onRender={() => renders++}>
        <WorldPins pins={pins} cards={cards} />
      </Profiler>,
    );
    unmount = () => {
      r.unmount();
      pins.destroy();
    };
    const root = (key: string) => r.container.querySelector<HTMLElement>(`[data-pin="${key}"]`)!;
    return { pins, root, renders: () => renders };
  }

  test('mover la cámara recoloca las tarjetas sin volver a pintar React ni leer el layout', () => {
    const sim = quietSim();
    openBeacon(sim, 2000, 400);
    const { pins, root, renders } = mount(sim);
    const before = renders();
    const layout = [vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect'), vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get'), vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get'), vi.spyOn(window, 'getComputedStyle')];
    const seen = new Set<string>();
    act(() => {
      for (let f = 0; f < 30; f++) {
        pins.frame(sim, 0, view(f * 10, { posY: 360 + (f % 5) - 2 }));
        seen.add(root('beacon').querySelector<HTMLElement>('.edge-card')!.style.translate);
      }
    });
    expect(renders()).toBe(before);
    for (const spy of layout) expect(spy).not.toHaveBeenCalled();
    layout.forEach((s) => s.mockRestore());
    expect(root('beacon').dataset.edge).toBe('1');
    // The card slid along the edge as the camera moved, every frame.
    expect(seen.size).toBeGreaterThan(15);
    // The arrow aims at where the last frame drew the beacon (camera at 290, shake +2).
    const arrow = root('beacon').querySelector<HTMLElement>('.edge-arrow')!;
    expect(Number.parseFloat(arrow.style.getPropertyValue('--pin-a'))).toBeCloseTo(Math.atan2(400 * 2 + 2, (2000 - 290) * 2), 3);
  });

  test('en pantalla la tarjeta de encima sigue a la baliza; fuera, la de borde con su flecha', () => {
    const sim = quietSim();
    openBeacon(sim, 100, 0);
    const { pins, root } = mount(sim);
    act(() => pins.frame(sim, 0, view(0)));
    expect(root('beacon').dataset.edge).toBe('0');
    const here = root('beacon').querySelector<HTMLElement>('.pin-here')!;
    const [x] = here.style.translate.split(' ').map((v) => Number.parseFloat(v));
    // Centred over the beacon (screen x 640 + 100·2), whatever its measured width.
    expect(x! + 160 / 2).toBeCloseTo(840, 0);
    act(() => pins.frame(sim, 0, view(-600)));
    expect(root('beacon').dataset.edge).toBe('1');
  });

  // Plan «pulir los detalles» (2026-12-12): while my probe's death leans the camera in and tilts it, a card would sit
  // off its target (the tilt is not the cards'), so they step aside until the camera is back.
  test('mientras la cámara de la muerte se acerca, las tarjetas se apartan y vuelven después', () => {
    const sim = quietSim();
    openBeacon(sim, 100, 0);
    const { pins, root } = mount(sim);
    act(() => pins.frame(sim, 0, view(0)));
    expect(root('beacon').dataset.edge).toBe('0');
    act(() => pins.frame(sim, 0, view(0, { lens: true })));
    expect(root('beacon').dataset.edge).toBe('off');
    act(() => pins.frame(sim, 0, view(0)));
    expect(root('beacon').dataset.edge).toBe('0');
  });

  test('un objetivo en el borde no parpadea al temblar la cámara', () => {
    const sim = quietSim();
    // Right on the line (16 px inside the right side at zoom 2), shaking 4 px either way: in the hysteresis band.
    openBeacon(sim, (640 - 16) / 2, 0);
    const { pins, root } = mount(sim);
    const states = new Set<string>();
    act(() => {
      for (let f = 0; f < 40; f++) {
        pins.frame(sim, 0, view(0, { posX: 640 + ((f % 4) - 2) * 2 }));
        states.add(root('beacon').dataset.edge!);
      }
    });
    expect(states.size).toBe(1);
  });

  test('cuando el Núcleo cae lejos, su tarjeta sale en el borde y apunta a él', () => {
    const sim = quietSim();
    sim.fall = { x: -1500, y: 0, boss: 'glacier', deep: false, start: sim.tick, total: 420 };
    const { pins, root } = mount(sim);
    act(() => pins.frame(sim, 0, view(0)));
    expect(root('fall').dataset.edge).toBe('1');
    const arrow = root('fall').querySelector<HTMLElement>('.edge-arrow')!;
    expect(Number.parseFloat(arrow.style.getPropertyValue('--pin-a'))).toBeCloseTo(Math.PI, 3);
  });

  // Beta 1.2: at 2560 and up the layer says the cards are drawn a quarter bigger (--pin-k, app.css); each is placed by
  // the size it shows, so none pokes out of the screen. Read when React draws the cards, never in a frame.
  test('a 2560 (--pin-k) cada tarjeta se coloca por el tamaño con que se ve, dentro de la pantalla', () => {
    const sim = quietSim();
    // On screen, near the right side (screen x 1240): its card over it is held inside.
    openBeacon(sim, 300, 0);
    const { pins, root } = mount(sim);
    const layer = root('beacon').parentElement!;
    layer.style.setProperty('--pin-k', '1.25');
    pins.refresh();
    act(() => pins.frame(sim, 0, view(0)));
    expect(root('beacon').dataset.edge).toBe('0');
    const here = root('beacon').querySelector<HTMLElement>('.pin-here')!;
    const [x] = here.style.translate.split(' ').map((v) => Number.parseFloat(v));
    // Scaled from its bottom centre: 160 px wide drawn as 200, its right side 8 px in.
    expect(x! + 80 + 100).toBeLessThanOrEqual(1280 - 8);
    // Far up and to the right, in the corner: the edge card, scaled from its centre (180 × 46 drawn as 225 × 57.5),
    // keeps a margin from both sides that grew with it.
    openBeacon(sim, 4000, -4000);
    act(() => pins.frame(sim, 0, view(0)));
    expect(root('beacon').dataset.edge).toBe('1');
    const card = root('beacon').querySelector<HTMLElement>('.edge-card')!;
    const [cx, cy] = card.style.translate.split(' ').map((v) => Number.parseFloat(v));
    expect(cx! + 90 + 225 / 2).toBeLessThanOrEqual(1280 - 10 + 0.5);
    expect(cy! + 23 - 57.5 / 2).toBeGreaterThanOrEqual(10 - 0.5);
  });

  test('un objetivo que ya no está se esconde', () => {
    const sim = quietSim();
    openBeacon(sim, 2000, 0);
    const { pins, root } = mount(sim);
    act(() => pins.frame(sim, 0, view(0)));
    sim.beacon = null;
    act(() => pins.frame(sim, 0, view(0)));
    expect(root('beacon').dataset.edge).toBe('off');
  });
});

// The HUD scale changes from the run's pause (Ajustes › Gráficos, 2026-12-13): the cards' layer reads its size again.
test('al cambiar la escala de HUD, la capa de tarjetas vuelve a leer su tamaño', () => {
  const pins = { attach: vi.fn(), refresh: vi.fn(), place: vi.fn() } as unknown as Parameters<typeof WorldPins>[0]['pins'];
  const cards: Parameters<typeof WorldPins>[0]['cards'] = [];
  render(<WorldPins pins={pins} cards={cards} />);
  const before = vi.mocked(pins.refresh).mock.calls.length;
  act(() => setPrefs({ hudScale: 130 }));
  expect(vi.mocked(pins.refresh).mock.calls.length).toBeGreaterThan(before);
  resetPrefs();
});
