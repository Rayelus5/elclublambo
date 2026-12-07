import { useState } from 'react';
import { GalaxyCard } from '../cards/GalaxyCard';
import { copy } from '../copy/es';
import { RelicSheet } from '../hangar/RelicSheet';
import type { SheetGalaxy } from '../hangar/relic-sheet';
import { Icon } from '../ui/Icon';

// A galaxy of a trade, of the board or of their composers, seen up close (plan «lote 1.1», PR1: «trades can't be
// previewed»). Its card is a button, as in the market (`.market-card-see`, `.gcard-hit`), that opens its relic sheet:
// the card in 3D and every power, titled by whose it is and saying which side of the deal it is on. In the other
// player's picker the sheet is where one asks for it, as the hangar's picker equips from its sheet.

const s = copy.trades.see;

/** A galaxy's card that opens its sheet. */
export function TradeSeeCard({
  galaxy,
  size,
  owner,
  side,
  action,
}: {
  galaxy: SheetGalaxy;
  /** The card's width in CSS pixels. */
  size: number;
  /** Whose it is; none for one's own. */
  owner?: string;
  /** Which side of the deal it is on, in words. */
  side: string;
  /** What the sheet offers beside «Cerrar» (asking for it, in the other player's picker); it closes the sheet. */
  action?: { label: string; onClick: () => void };
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <GalaxyCard galaxy={galaxy} size={size} interactive>
        <button type="button" className="gcard-hit trade-see" aria-haspopup="dialog" aria-label={s.open(galaxy.name)} onClick={() => setOpen(true)} />
      </GalaxyCard>
      {open ? (
        <RelicSheet
          mode="view"
          galaxy={galaxy}
          heading={owner ? s.theirs(galaxy.name, owner) : s.mine(galaxy.name)}
          extra={
            <p className="trade-see-side" data-whose={owner ? 'theirs' : 'mine'}>
              <Icon name="flip" />
              <span>{side}</span>
            </p>
          }
          actions={
            action ? (
              <button
                type="button"
                className="lip pill pill-solar"
                data-autofocus
                onClick={() => {
                  setOpen(false);
                  action.onClick();
                }}
              >
                <Icon name="plus" />
                <span>{action.label}</span>
              </button>
            ) : undefined
          }
          onClose={() => setOpen(false)}
        />
      ) : null}
    </>
  );
}
