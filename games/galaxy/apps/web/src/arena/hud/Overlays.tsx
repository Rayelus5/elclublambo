import type { HudSnapshot } from '@galaxy/sim';
import type { CSSProperties } from 'react';

// The Núcleo's bar (DESIGN_SYSTEM §8 quinquies). The beacon's and the events' cards are world cards now (pins.ts,
// WorldPins.tsx), and PERKINS talks on his channel (Comms.tsx).

export function BossBar({ boss }: { boss: NonNullable<HudSnapshot['boss']> }) {
  const p = Math.max(0, Math.min(100, (boss.hp / boss.maxHp) * 100));
  return (
    <div className="hud-boss" role="group" aria-label={`${boss.title}: ${boss.name}`}>
      <span className="hud-boss-title">{boss.title}</span>
      <b className="hud-boss-name">{boss.name}</b>
      <div className="hud-boss-bar" role="progressbar" aria-label={boss.name} aria-valuemin={0} aria-valuemax={Math.round(boss.maxHp)} aria-valuenow={Math.round(boss.hp)} style={{ '--p': `${p}%` } as CSSProperties}>
        <i />
      </div>
    </div>
  );
}
