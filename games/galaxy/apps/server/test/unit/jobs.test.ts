import { afterAll, beforeAll, describe, expect, test, vi } from 'vitest';
import { buildApp } from '../../src/app';
import { CoopService } from '../../src/coop/service';
import { createDb } from '../../src/db';
import { createJobs } from '../../src/jobs';
import { testEnv } from '../helpers';

// Blue/green deploys (scaling step 4b): the background jobs live in one registry, so the drain (stop them, keep serving)
// and the shutdown (stop them, then close) use the same list and nothing is stopped twice or forgotten.

describe('el registro de trabajos de fondo', () => {
  test('parar todos los trabajos para cada uno una sola vez, aunque se pida dos veces', async () => {
    const jobs = createJobs();
    const a = vi.fn();
    const b = vi.fn(async () => {});
    jobs.add('a', a);
    jobs.add('b', b);
    expect(jobs.names()).toEqual(['a', 'b']);
    await Promise.all([jobs.stopAll(), jobs.stopAll()]);
    await jobs.stopAll();
    expect(a).toHaveBeenCalledTimes(1);
    expect(b).toHaveBeenCalledTimes(1);
  });

  test('un trabajo que falla al pararse no impide parar los demás, y se apunta', async () => {
    const error = vi.fn();
    const jobs = createJobs({ error });
    const after = vi.fn();
    jobs.add('roto', () => {
      throw new Error('boom');
    });
    jobs.add('lento', async () => Promise.reject(new Error('later')));
    jobs.add('bien', after);
    await jobs.stopAll();
    expect(after).toHaveBeenCalledTimes(1);
    expect(error).toHaveBeenCalledWith({ job: 'roto', err: 'Error' }, 'job_stop_failed');
    expect(error).toHaveBeenCalledWith({ job: 'lento', err: 'Error' }, 'job_stop_failed');
  });

  test('un trabajo que llega cuando ya se ha parado todo se para al momento', async () => {
    const jobs = createJobs();
    await jobs.stopAll();
    const late = vi.fn();
    jobs.add('tarde', late);
    await Promise.resolve();
    expect(late).toHaveBeenCalledTimes(1);
  });
});

describe('la app apunta sus trabajos de fondo', () => {
  // A database that does not answer is enough: nothing here waits for one (metrics-app.test.ts does the same).
  const env = testEnv({ DATABASE_URL: 'postgresql://galaxy_api:x@127.0.0.1:1/postgres' });
  const db = createDb(env.DATABASE_URL, { connectionTimeoutMillis: 500 });
  let app: Awaited<ReturnType<typeof buildApp>>;
  beforeAll(async () => {
    app = await buildApp({ env, db, jobs: { mail: true, seasons: true, tournaments: true }, seasons: true });
  });
  afterAll(async () => {
    await app.close();
    await db.destroy();
  });

  test('importación de temporadas, correo, temporadas, torneos, salas, feeds en solitario y recuperación de partidas', () => {
    expect([...app.jobs.names()].sort()).toEqual(['coop-recover', 'mail', 'room-sweep', 'season-import', 'seasons', 'solo-sweep', 'tournaments']);
  });
});

describe('la recuperación de partidas en grupo', () => {
  test('parar la recuperación antes de su primera vuelta no deja ninguna pendiente', async () => {
    vi.useFakeTimers();
    const recover = vi.spyOn(CoopService.prototype, 'recover').mockResolvedValue(undefined as never);
    try {
      const coop = new CoopService({ db: {} as never, config: {} as never, autoRecover: true });
      coop.stopRecovery();
      await vi.advanceTimersByTimeAsync(10 * 60_000);
      expect(recover).not.toHaveBeenCalled();
    } finally {
      recover.mockRestore();
      vi.useRealTimers();
    }
  });
});
