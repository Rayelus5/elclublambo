import type { Wallet } from '@galaxy/shared';
import { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router';
import { useGacha } from '../api/economy';
import { copy, fmt } from '../copy/es';
import { Icon } from '../ui/Icon';
import { useReducedMotion } from '../ui/motion';
import { resourceIcon, type ResourceTone } from '../ui/resources';

/** How long a number climbs: 0.7 s for a little, up to 2.4 s for a big purchase (shop and lab plan, F5). */
export function climbMs(delta: number): number {
  return Math.round(Math.min(2400, 700 + 400 * Math.log10(Math.max(1, delta / 10))));
}

/** A number that climbs to its new value when it grows (longer the more it grows, eased); at once with reduced motion. */
function useCountUp(value: number): { shown: number; climbing: boolean } {
  const reduced = useReducedMotion();
  const last = useRef(value);
  const [shown, setShown] = useState<number | null>(null);
  useEffect(() => {
    const from = last.current;
    last.current = value;
    if (reduced || value <= from || typeof requestAnimationFrame !== 'function') return;
    const start = performance.now();
    const ms = climbMs(value - from);
    let raf = requestAnimationFrame(function tick(now: number) {
      const k = Math.min(1, (now - start) / ms);
      setShown(k >= 1 ? null : Math.round(from + (value - from) * (1 - (1 - k) ** 3)));
      if (k < 1) raf = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(raf);
  }, [value, reduced]);
  return { shown: shown ?? value, climbing: shown !== null };
}

/** Where a chip leads: a screen (not shown as a link when you are already there) or an action on this screen. */
type Lead = { to: string; label: string } | { onOpen: () => void; label: string };

/** A resource's chip: its icon and colour from the registry (ui/resources.ts), its number, its sentence. */
export function Resource({ kind, amount, label, lead }: { kind: ResourceTone; amount: number; label: string; lead?: Lead }) {
  const { shown, climbing } = useCountUp(amount);
  const loc = useLocation();
  const className = `res ${kind}${climbing ? ' climbing' : ''}`;
  const body = (
    <>
      <Icon name={resourceIcon(kind)} />
      <b aria-hidden="true">{fmt(shown)}</b>
    </>
  );
  const here = lead && 'to' in lead && `${loc.pathname}${loc.search}` === lead.to;
  if (lead && !here) {
    const name = `${label}. ${lead.label}`;
    if ('to' in lead) {
      return (
        <Link to={lead.to} className={`${className} res-link`} aria-label={name} title={name} data-sfx="hover">
          {body}
        </Link>
      );
    }
    return (
      <button type="button" className={`${className} res-link`} onClick={lead.onOpen} aria-label={name} title={name}>
        {body}
      </button>
    );
  }
  return (
    <span className={className} role="img" aria-label={label} title={label}>
      {body}
    </span>
  );
}

/** The event signals held for the event scanners open now (each event's own `signal:<id>`, together). */
export function eventTickets(wallet: Wallet | undefined, currencies: readonly string[]): number {
  if (!wallet) return 0;
  return [...new Set(currencies)].reduce((n, c) => n + (wallet[c] ?? 0), 0);
}

/**
 * Dust, coins and signals (DESIGN_SYSTEM §7), each read as a whole sentence; a braille spinner until it loads. The
 * event signals (open beta) have their own ticket, the signals' with a Solar star, only while an event scanner is open
 * (what is left when it closes becomes star dust). Where components are spent (the Hangar's probe levels, M4b-1) they
 * join, and in the station material too (it opens the refinery that turns it into components). Each chip leads where
 * its resource is used: the signals to the Escáner, the event ones to its event tab. On the season screen the season
 * currency joins at the end (season shop plan, PR 4), with its live name and its Sky shard, counting up the same. Every
 * chip's icon and colour come from the resource registry (DESIGN_SYSTEM §2.1 «Recursos»).
 */
export function WalletBar({
  wallet,
  components = false,
  material,
  season,
}: {
  wallet: Wallet | undefined;
  components?: boolean;
  material?: { onOpen: () => void };
  season?: { name: string; balance: number };
}) {
  const gacha = useGacha().data;
  const eventCurrencies = (gacha?.banners ?? []).filter((b) => b.kind === 'event').map((b) => b.currency);
  // Coins, dust and components lead to their tab of the resource shop while it is open for this account (shop and lab
  // plan, F5).
  const shop = gacha?.shop?.open === true;
  if (!wallet) {
    return (
      <span className="res pending" role="img" aria-label={copy.loading}>
        ⠋⠙⠹
      </span>
    );
  }
  const r = copy.hub.resource;
  const events = eventTickets(wallet, eventCurrencies);
  return (
    <>
      {material ? (
        <Resource kind="material" amount={wallet['material'] ?? 0} label={copy.station.resource.material(wallet['material'] ?? 0)} lead={{ onOpen: material.onOpen, label: r.goTo.refinery }} />
      ) : null}
      {components ? (
        <Resource
          kind="components"
          amount={wallet['components'] ?? 0}
          label={copy.station.resource.components(wallet['components'] ?? 0)}
          lead={shop ? { to: '/tienda?pestana=componentes', label: r.goTo.shop } : undefined}
        />
      ) : null}
      <Resource kind="dust" amount={wallet.dust} label={r.dust(wallet.dust)} lead={shop ? { to: '/tienda?pestana=polvo', label: r.goTo.shop } : undefined} />
      <Resource kind="coins" amount={wallet.coins} label={r.coins(wallet.coins)} lead={shop ? { to: '/tienda?pestana=monedas', label: r.goTo.shop } : undefined} />
      <Resource kind="signal" amount={wallet.signal} label={r.signal(wallet.signal)} lead={{ to: '/escaner', label: r.goTo.scanner }} />
      {eventCurrencies.length > 0 ? (
        <Resource kind="event-signal" amount={events} label={r.eventSignal(events)} lead={{ to: '/escaner?tipo=evento', label: r.goTo.eventScanner }} />
      ) : null}
      {season ? <Resource kind="shards" amount={season.balance} label={r.season(season.balance, season.name)} /> : null}
    </>
  );
}
