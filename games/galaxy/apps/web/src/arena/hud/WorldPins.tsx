import { type CSSProperties, memo, useLayoutEffect, useRef } from 'react';
import { usePrefs } from '../../settings/prefs';
import { Icon } from '../../ui/Icon';
import { spriteDataUrl, spriteDef } from '../sprites';
import type { PinCard, WorldPins as Pins } from './pins';

// The world cards' React half (plan del lote 1.1, PR2; DESIGN_SYSTEM §8 quinquies): what each card says, redrawn with
// the HUD ten times a second. Where they sit is not React's: `pins.frame` writes it every frame (pins.ts), so nothing
// here sets a position. Each target draws both of its looks and `data-edge` picks one: at the edge, a compact card with
// its glyph, its name and a line, and the game's arrow outside it; on screen, a card with a bar over it (the beacon, a
// wreck being looted) or a mark's pin.

/** The glyph box (px): a sprite is drawn at the largest whole scale that fits. */
const GLYPH_W = 34;
const GLYPH_H = 30;

function Glyph({ glyph }: { glyph: PinCard['glyph'] }) {
  if ('icon' in glyph) return <Icon name={glyph.icon} />;
  const def = spriteDef(glyph.sprite);
  const scale = def ? Math.max(1, Math.floor(Math.min(GLYPH_W / def.w, GLYPH_H / def.h))) : 1;
  return <img src={spriteDataUrl(glyph.sprite, scale)} alt="" width={(def?.w ?? GLYPH_W) * scale} height={(def?.h ?? GLYPH_H) * scale} draggable={false} />;
}

const Pin = memo(function Pin({ card }: { card: PinCard }) {
  const here = card.here;
  return (
    <div className={`pin k-${card.tone}${here?.kind === 'pin' ? ` m-${here.mark}` : ''}`} data-pin={card.key} role="img" aria-label={card.label} style={card.tint ? ({ '--tone': card.tint } as CSSProperties) : undefined}>
      <div className="edge-card" aria-hidden="true">
        <span className="edge-glyph">
          <Glyph glyph={card.glyph} />
        </span>
        <span className="edge-txt">
          <b>{card.name}</b>
          <small>{card.line}</small>
        </span>
      </div>
      <span className="edge-arrow" aria-hidden="true">
        <Icon name="arrow" outline />
      </span>
      {here?.kind === 'bar' ? (
        <div className="pin-here" data-lift={here.lift} aria-hidden="true">
          <b>{here.title}</b>
          <span className="pin-bar">
            <i style={{ '--p': here.progress.toFixed(3) } as CSSProperties} />
          </span>
          <small>{here.text}</small>
        </div>
      ) : here?.kind === 'pin' ? (
        <div className="pin-mark" data-lift="0" aria-hidden="true">
          <b>{card.name}</b>
          {here.who ? <small>{here.who}</small> : null}
          <i className="pin-mark-drop" />
        </div>
      ) : null}
    </div>
  );
}, sameCard);

/** Two readings of a card that say the same thing (most of the ten a second): nothing to redraw. */
function sameCard(a: { card: PinCard }, b: { card: PinCard }): boolean {
  const x = a.card;
  const y = b.card;
  const g = (c: PinCard) => ('icon' in c.glyph ? c.glyph.icon : c.glyph.sprite);
  const h = (c: PinCard) => (c.here ? JSON.stringify(c.here) : '');
  return x.key === y.key && x.tone === y.tone && x.name === y.name && x.line === y.line && x.label === y.label && x.tint === y.tint && g(x) === g(y) && h(x) === h(y);
}

/** The layer of the world cards over the arena. `pins` places them every frame; `cards` is what they say. */
export function WorldPins({ pins, cards }: { pins: Pins; cards: readonly PinCard[] }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    pins.attach(ref.current);
    return () => pins.attach(null);
  }, [pins]);
  // The player's HUD scale (Ajustes › Gráficos, also from the pause) changes the cards' size (--pin-k): read it again.
  const scale = usePrefs((p) => p.hudScale);
  useLayoutEffect(() => pins.refresh(), [pins, cards, scale]);
  return (
    <div ref={ref} className="pin-layer">
      {cards.map((c) => (
        <Pin key={c.key} card={c} />
      ))}
    </div>
  );
}
