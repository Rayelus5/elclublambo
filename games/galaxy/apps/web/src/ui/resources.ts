import { copy } from '../copy/es';
import type { IconName } from './Icon';

// One colour and one icon for every resource, the same on every screen (the owner, 2026-12-04; DESIGN_SYSTEM §2.1
// «Recursos»): the wallet, the results, the shop, gifts and mail, missions, the season, tournaments, the lab, the
// station, the arena's HUD and the news read them here, and so will the tutorial's rich text. Coins Solar with the
// coin, star dust purple (UV-soft, as the paid shop always drew it), signals Nova with the ticket (an event's purple, as
// they always were, with the wallet's Solar star), raw material orange with the cube, components Terminal with their own nut (the wrench
// is only the «Reparar» and «Mejorar» actions'), and the season's currency Sky with its shard.

/** The resource families, as the CSS names them: `.res.<tone>` in a wallet, `.res-<tone>` for any chip or tile. */
export const RESOURCE_TONES = ['coins', 'dust', 'signal', 'event-signal', 'material', 'components', 'shards'] as const;
export type ResourceTone = (typeof RESOURCE_TONES)[number];

/** The wallet's own currencies (an event's signals and a season's currency carry an id: `signal:<id>`, `season:<id>`). */
export type BaseResource = 'coins' | 'dust' | 'signal' | 'material' | 'components';

export interface ResourceLook {
  /** Its family: the key the stylesheet paints by. */
  tone: ResourceTone;
  icon: IconName;
  /** Its colour, a `@theme` token of app.css (an event's signals share the signals'). */
  token: `--color-res-${string}`;
  /** `res-<tone>`: the class that sets `--k`, the colour chips, tiles and gift icons paint with. */
  className: `res-${ResourceTone}`;
  /** Its name, for one and for many («Componente», «Componentes»). */
  one: string;
  many: string;
  /** An amount in words: «20 componentes», «1 señal de galaxia». */
  amount: (n: number) => string;
}

/** The live names a resource may need: an event's (its signals) and the season currency's. */
export interface ResourceNames {
  eventName?: (id: string) => string;
  seasonName?: string;
}

const STYLE: Record<ResourceTone, { icon: IconName; token: ResourceLook['token'] }> = {
  coins: { icon: 'coin', token: '--color-res-coins' },
  dust: { icon: 'dust', token: '--color-res-dust' },
  signal: { icon: 'ticket', token: '--color-res-signal' },
  'event-signal': { icon: 'ticket', token: '--color-res-event-signal' },
  material: { icon: 'cube', token: '--color-res-material' },
  components: { icon: 'nut', token: '--color-res-components' },
  shards: { icon: 'shard', token: '--color-res-shards' },
};

const BASE = new Set<string>(['coins', 'dust', 'signal', 'material', 'components']);
const isTone = (x: string): x is ResourceTone => (RESOURCE_TONES as readonly string[]).includes(x);

/**
 * The family of a currency (`coins`, `signal:<id>`, `season:<id>`…) or of a screen's own name for one (`event-signal`,
 * `shards`). Anything else is a season's currency, as the gifts have always read it.
 */
export function resourceTone(currency: string): ResourceTone {
  if (currency.startsWith('signal:')) return 'event-signal';
  if (currency.startsWith('season:')) return 'shards';
  return isTone(currency) ? currency : 'shards';
}

/** A resource's icon, wherever it is drawn. */
export const resourceIcon = (currency: string): IconName => STYLE[resourceTone(currency)].icon;

const g = copy.gifts.amount;
const n = copy.resources;

/** A resource's icon, colour, names and words for an amount (`names` gives an event's and the season's live names). */
export function resourceLook(currency: string, names: ResourceNames = {}): ResourceLook {
  const tone = resourceTone(currency);
  const style = { tone, ...STYLE[tone], className: `res-${tone}` as const };
  if (BASE.has(currency)) {
    const c = currency as BaseResource;
    return { ...style, ...n[c], amount: g[c] };
  }
  if (tone === 'event-signal') {
    const id = currency.startsWith('signal:') ? currency.slice('signal:'.length) : '';
    const event = (id && names.eventName?.(id)) || id;
    // A screen's «event-signal» (every open event's together): «señales de evento».
    if (!event) return { ...style, ...n.eventSignal('evento'), amount: copy.hub.resource.eventSignal };
    return { ...style, ...n.eventSignal(event), amount: (k) => g.eventSignal(k, event) };
  }
  const name = names.seasonName;
  if (!name) return { ...style, ...n.season, amount: (k) => g.season(k, n.season.many.toLowerCase()) };
  return { ...style, one: name, many: name, amount: (k) => g.season(k, name) };
}
