import { adminBalanceQuerySchema } from '@galaxy/shared';
import type { FastifyInstance } from 'fastify';
import { requireAdmin } from '../auth/guards';
import { adminBalance, type BalanceDeps, balanceCsv } from './balance';

// «Equilibrio»'s routes (beta 1.2, E1): admins signed in with TOTP only; reading, so nothing is audited. The same
// query as JSON for the page, or as CSV to take away.

export function registerBalanceRoutes(api: FastifyInstance, deps: BalanceDeps): void {
  api.get('/galaxy/api/admin/balance', async (req) => {
    requireAdmin(req);
    return adminBalance(deps, adminBalanceQuerySchema.parse(req.query));
  });

  api.get('/galaxy/api/admin/balance.csv', async (req, reply) => {
    requireAdmin(req);
    const b = await adminBalance(deps, adminBalanceQuerySchema.parse(req.query));
    return reply
      .header('content-type', 'text/csv; charset=utf-8')
      .header('content-disposition', `attachment; filename="equilibrio-${b.mode}-${b.from}-${b.to}.csv"`)
      .send(balanceCsv(b));
  });
}
