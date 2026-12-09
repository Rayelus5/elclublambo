import type { GuideFacts } from '@galaxy/shared';
import type { FastifyInstance } from 'fastify';
import { requireSession } from '../auth/guards';
import type { ConfigReader } from '../config/reader';
import { guideEtag, guideFacts, readGuideConfigs } from './facts';

// GET /galaxy/api/guide (beta 1.2, G1): the Guide's live numbers for a signed-in player, with their hash as an ETag so an
// unchanged answer is a 304 (the Guide asks again every few minutes while it is open).

export function registerGuideRoutes(api: FastifyInstance, deps: { config: ConfigReader }): void {
  api.get('/galaxy/api/guide', async (req, reply) => {
    requireSession(req);
    const facts: GuideFacts = guideFacts(await readGuideConfigs(deps.config));
    const etag = guideEtag(facts);
    reply.header('etag', etag).header('cache-control', 'private, max-age=60');
    if (req.headers['if-none-match'] === etag) return reply.code(304).send();
    return facts;
  });
}
