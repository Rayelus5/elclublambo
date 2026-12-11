import type { HudSnapshot } from '@galaxy/sim';
import type { CSSProperties } from 'react';
import { copy } from '../../copy/es';

// The Núcleo's bar and its fall (DESIGN_SYSTEM §8 quinquies). The beacon's and the events' cards are world cards now (pins.ts,
// WorldPins.tsx), and PERKINS talks on his channel (Comms.tsx).

export function BossBar({ boss }: { boss: NonNullable<HudSnapshot['boss']> }) {
  const p = Math.max(0, Math.min(100, (boss.hp / boss.maxHp) * 100));
  return (
    <div className="hud-boss" role="group" aria-label={`${boss.title}: ${boss.name}`}>
      <span className="hud-boss-title">{boss.title}</span>
      <b className="hud-boss-name">{boss.name}</b>
      {/* Lote 1.1: while it chains two attacks, a chip on its bar says so. */}
      {boss.combo ? (
        <span className="atk-combo" role="status">
          {copy.arena.combo}
        </span>
      ) : null}
      <div className="hud-boss-bar" role="progressbar" aria-label={boss.name} aria-valuemin={0} aria-valuemax={Math.round(boss.maxHp)} aria-valuenow={Math.round(boss.hp)} style={{ '--p': `${p}%` } as CSSProperties}>
        <i />
      </div>
    </div>
  );
}

/**
 * A Núcleo's fall (lote 1.1; the owner's demo «caída»): its bar, now «Núcleo purgado», turns to light and drains as the
 * Núcleo fills with white; `gone` once it has burst (it fades out).
 */
export function FallBar({ fall, gone = false }: { fall: NonNullable<HudSnapshot['fall']>; gone?: boolean }) {
  const p = Math.max(0, Math.min(100, (1 - fall.progress) * 100));
  return (
    <div className={`hud-boss cine-fall${gone ? ' is-gone' : ''}`} role="group" aria-label={`${copy.arena.fall.title}: ${fall.name}`}>
      <span className="hud-boss-title cine-fall-title">{copy.arena.fall.title}</span>
      <b className="hud-boss-name">{fall.name}</b>
      <div className="hud-boss-bar cine-fall-bar" aria-hidden="true" style={{ '--p': `${p}%` } as CSSProperties}>
        <i />
      </div>
    </div>
  );
}
