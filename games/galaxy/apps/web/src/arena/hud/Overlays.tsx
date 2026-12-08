import type { HudSnapshot } from '@galaxy/sim';
import { type CSSProperties, useEffect, useMemo } from 'react';
import { copy } from '../../copy/es';
import { playPerkins } from '../../perkins/perkins-sfx';
import { PerkinsPortrait } from '../../perkins/Portrait';
import { parseRich, richSlice } from '../../perkins/rich';
import { RichText, richPlain } from '../../perkins/RichText';
import { useTypewriter } from '../../perkins/useTypewriter';
import { useReducedMotion } from '../../ui/motion';

// Boss bar and PERKINS on the radio (DESIGN_SYSTEM §8 quinquies). The beacon's and the events' cards are world cards
// now (pins.ts, WorldPins.tsx).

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

/** «PERKINS: …» names who speaks; a line without a name in capitals is his too (the tutorial's coaching). */
export function radioSpeaker(text: string): { who: string; line: string } {
  const m = /^([A-ZÁÉÍÓÚÑ][A-ZÁÉÍÓÚÑ0-9 .-]{1,23}): (.*)$/s.exec(text);
  return m ? { who: m[1]!, line: m[2]! } : { who: copy.perkins.name, line: text };
}

/** PERKINS on the radio (tutorial v2): his portrait talking while the line types itself out, after a short blip. */
export function Radio({ text, onClose }: { text: string; onClose: () => void }) {
  const { who, line } = radioSpeaker(text);
  const reduced = useReducedMotion();
  const parts = useMemo(() => parseRich(line), [line]);
  const { shown, done } = useTypewriter(parts, { instant: reduced, voice: false });
  useEffect(() => playPerkins('radio'), [text]);
  return (
    <div className="hud-radio lip panel" role="status" aria-label="PERKINS">
      <span className="pk-por" aria-hidden="true">
        <PerkinsPortrait mood={done ? 'idle' : 'talk'} />
      </span>
      <p>
        <span className="hud-radio-who">
          {who}
          <span className="sr-only">: </span>
        </span>
        <span className="sr-only">{richPlain(parts)}</span>
        <span className="pk-text" aria-hidden="true">
          <span className="pk-ghost">
            <RichText parts={parts} />
          </span>
          <span className="pk-typed">
            <RichText parts={richSlice(parts, shown)} />
          </span>
        </span>
      </p>
      <button type="button" className="hud-radio-close" onClick={onClose} aria-label={copy.arena.closeRadio}>
        ×
      </button>
    </div>
  );
}
