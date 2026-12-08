import type { Sim } from '../types';
import { spawnBoss } from './boss';
import { layerSeconds } from './director';
import { burstCore } from './fall';
import { PROBE_RADIUS } from './probes';
import { reenter } from './coop';

// Layers (GDD §5.1): each layer lasts layerSeconds and ends with the Static Core. Beating it starts its fall (lote 1.1,
// systems/fall.ts), which ends dropping a chest and opening the extraction beacon: every living probe inside its radius
// for `hold` seconds extracts the run with all its loot; if it closes first, the run goes one layer deeper (harder,
// and its loot counts more on the server).

export function updateLayer(sim: Sim): void {
  if (sim.status !== 'running') return;
  if (sim.phase === 'waves') {
    if (layerSeconds(sim) >= sim.sector.layerSeconds) {
      sim.phase = 'boss';
      sim.phaseTick = 0;
      spawnBoss(sim);
    }
    return;
  }
  // The Núcleo's fall bursts on its last tick.
  if (sim.phase === 'fall') {
    if (sim.fall && sim.tick - sim.fall.start >= sim.fall.total) burstCore(sim);
    return;
  }
  if (sim.phase === 'beacon' && sim.beacon) {
    const b = sim.beacon;
    b.t--;
    let alive = 0;
    let inside = 0;
    for (const p of sim.probes) {
      if (!p.alive) continue;
      alive++;
      const dx = p.x - b.x;
      const dy = p.y - b.y;
      const r = b.radius + PROBE_RADIUS;
      if (dx * dx + dy * dy <= r * r) inside++;
    }
    if (alive > 0 && inside === alive) b.hold++;
    if (b.hold >= b.holdNeeded) {
      sim.status = 'extracted';
      sim.events.push({ t: 'extracted' });
      return;
    }
    if (b.t <= 0) {
      sim.events.push({ t: 'beaconClosed' });
      nextLayer(sim);
    }
  }
}

export function nextLayer(sim: Sim): void {
  sim.layer++;
  sim.loot.push({ coins: 0, dust: 0, components: 0, signals: 0 });
  sim.clocks['layerStart'] = sim.tick;
  sim.phase = 'waves';
  sim.phaseTick = 0;
  sim.beacon = null;
  sim.fall = null;
  sim.events.push({ t: 'layer', layer: sim.layer });
  // Co-op: who was out comes back, and the layer is scaled for the players still in.
  reenter(sim);
}
