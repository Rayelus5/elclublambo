import { copy, fmt } from '../../copy/es';
import { Icon } from '../../ui/Icon';
import { resourceLook } from '../../ui/resources';
import type { CodexBlock, CodexEntry } from '../model';
import { eventsText, galaxiesText } from '../texts-galaxias';
import { useCodex } from './context';
import { Block, FightList, Mini } from './parts';

// The blocks of Galaxias y reliquias and Sucesos (1.1, C3; approved demo D0): a value by rarity as bars in each
// rarity's colour, what a loot event gives layer by layer (with the resources' own icons and colours), the other records
// of its kind as tiles, and a relic's «Cómo se usa». Values come formatted from the builders.

const t = copy.codex;

/** Draws a block of the C3 kinds (anything else: nothing). */
export function GalaxiesBlock({ block, entry }: { block: CodexBlock; entry: CodexEntry }) {
  const d = useCodex();
  switch (block.kind) {
    case 'tiers':
      return (
        <Block title={block.title} icon={block.icon}>
          <div className="cx-grow cx-gal-tiers">
            {block.rows.map((r) => (
              <div key={r.tier} className={`cx-gal-tierrow${r.here ? ' cx-here' : ''}`} data-tier={r.tier} aria-current={r.here ? 'true' : undefined}>
                <span>{r.label}</span>
                <span className="cx-growbar">
                  <i style={{ width: `${Math.round(Math.max(0, Math.min(1, r.k)) * 100)}%` }} />
                </span>
                <b>{r.value}</b>
              </div>
            ))}
            <p className="cx-note">{block.note}</p>
          </div>
        </Block>
      );
    case 'loot':
      return (
        <Block title={eventsText.blocks.loot} icon="coin">
          <div className="cx-grow cx-suc-loot">
            {block.rows.map((r) => (
              <div key={r.layer} className="cx-suc-lootrow">
                <span>{t.layerN(r.layer)}</span>
                <span className="cx-suc-res">
                  {r.items.map((x) => {
                    const look = resourceLook(x.res);
                    return (
                      <span key={x.res} className={`cx-suc-chip ${look.className}`}>
                        <Icon name={look.icon} />
                        <b aria-hidden="true">{fmt(x.n)}</b>
                        <span className="sr-only">{look.amount(x.n)}</span>
                      </span>
                    );
                  })}
                </span>
              </div>
            ))}
            <p className="cx-note">{block.note}</p>
          </div>
        </Block>
      );
    case 'siblings': {
      const list = block.ids.flatMap((id) => d.byId.get(id) ?? []);
      if (list.length === 0) return null;
      return (
        <Block title={block.title} icon="list">
          <div className="cx-rel">
            {list.map((x) => (
              <Mini key={x.id} e={x} showSection={x.section !== entry.section} />
            ))}
          </div>
        </Block>
      );
    }
    case 'howto':
      return entry.fight?.length ? (
        <Block title={galaxiesText.blocks.howto} icon="check">
          <FightList tips={entry.fight} />
        </Block>
      ) : null;
    default:
      return null;
  }
}
