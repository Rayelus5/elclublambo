import { type LandingSeasonView, landingSeasonView } from '@galaxy/shared';
import type { ConfigReader } from './config/reader';
import type { SeasonStore } from './season/records';

// The season the landing shows (portada v2, PR 2): the open one, or the next starting within 45 days, with what it
// brings from the live config (its anomaly, the skins of its shop, its events). apps/server/src/landing.ts fills the
// home with it on each request.

/** Reads the landing's season at a moment; the config only when there is a season to show. */
export function landingSeasonReader(store: SeasonStore, config: ConfigReader): (now: Date) => Promise<LandingSeasonView | null> {
  return async (now) => {
    const seasons = await store.list();
    if (!landingSeasonView({ now, seasons, anomalies: [], skins: [], events: [] })) return null;
    const [content, cosmetics, events] = await Promise.all([config.get('content'), config.get('cosmetics'), config.get('events')]);
    return landingSeasonView({ now, seasons, anomalies: content.anomalies, skins: cosmetics.skins, events: events.list });
  };
}
