import { createHash } from 'node:crypto';
import type { GuideConfigs, GuideFacts } from '@galaxy/shared';
import type { ConfigReader } from '../config/reader';

// The Guide's live numbers (beta 1.2, G1–G2; GDD §12.2): what the in-game Guide tells about the rules, read from the live
// configuration the server itself plays and pays with, so a value retuned from the admin panel changes the Guide without
// a deploy. The route reads the keys here; @galaxy/shared's `guideFacts` shapes them. The content's own numbers
// (sectors, the truce, the account level's enemy life, the coin decay) the web reads from GET /content.

export { type GuideConfigs, guideFacts } from '@galaxy/shared';

/** Reads every key the Guide needs (each one cached by the config service). */
export async function readGuideConfigs(config: ConfigReader): Promise<GuideConfigs> {
  const [account, runs, coop, market, chat, clans, social, redshift, gacha, galaxies, sectors, relics, station, lab, probes, cosmetics, season, seasonRoute, missions, achievements, events, content] = await Promise.all([
    config.get('account'),
    config.get('runs'),
    config.get('coop'),
    config.get('market'),
    config.get('chat'),
    config.get('clans'),
    config.get('social'),
    config.get('redshift'),
    config.get('gacha'),
    config.get('galaxies'),
    config.get('sectors'),
    config.get('relics'),
    config.get('station'),
    config.get('lab'),
    config.get('probes'),
    config.get('cosmetics'),
    config.get('season'),
    config.get('seasonRoute'),
    config.get('missions'),
    config.get('achievements'),
    config.get('events'),
    config.get('content'),
  ]);
  return { account, runs, coop, market, chat, clans, social, redshift, gacha, galaxies, sectors, relics, station, lab, probes, cosmetics, season, seasonRoute, missions, achievements, events, content };
}

/** The ETag of the facts: their own hash, so any key that changes them (or a deploy that reshapes them) changes it. */
export function guideEtag(facts: GuideFacts): string {
  return `"guide-${createHash('sha256').update(JSON.stringify(facts)).digest('hex').slice(0, 16)}"`;
}
