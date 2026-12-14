import { coopClientMessageSchema, finishRunRequestSchema, soloStreamMessageSchema } from '@galaxy/shared';
import { describe, expect, test } from 'vitest';
import { assertLocalBase, histogramQuantile, MENU_MIX, parseProm, resumeIndex, soloTemplate, walkInput } from '../../load/lib';

// The load test's bots (scaling step 2c, 2026-12-14): what they send must be what a real client sends, they never
// point anywhere but this computer, and the server's numbers are read like Prometheus reads them.

describe('el generador de carga', () => {
  test('el generador nunca apunta fuera de este ordenador', () => {
    for (const base of ['https://galaxysurvivor.es/galaxy', 'https://pre.elclub.party/galaxy', 'http://10.0.0.5:8080/galaxy', 'http://localhost.galaxysurvivor.es/galaxy']) {
      expect(() => assertLocalBase(base), base).toThrow();
    }
    expect(assertLocalBase('http://localhost:8090/galaxy').port).toBe('8090');
    expect(assertLocalBase('http://127.0.0.1:8090/galaxy/').hostname).toBe('127.0.0.1');
  });

  test('los movimientos del bot son mensajes válidos del socket de juego', () => {
    let seed = 7;
    const rng = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
    let prev: ReturnType<typeof walkInput> | undefined;
    for (let i = 0; i < 500; i++) {
      prev = walkInput(rng, prev);
      expect(coopClientMessageSchema.safeParse(prev).success, JSON.stringify(prev)).toBe(true);
    }
  });

  test('una partida en solitario de plantilla es un final válido que se emite por trozos', () => {
    const { finish, chunks } = soloTemplate(60, '20261214');
    expect(finishRunRequestSchema.safeParse(finish).success).toBe(true);
    expect(chunks.length).toBeGreaterThan(5);
    for (const c of chunks) expect(soloStreamMessageSchema.safeParse(c).success, JSON.stringify(c).slice(0, 80)).toBe(true);
    const pieces = chunks.filter((c) => c.t === 'f');
    // Each piece starts where the last one ended, and the last reaches the finish's tick.
    let at = 0;
    for (const p of pieces) {
      expect(p.at).toBeGreaterThanOrEqual(at);
      at = p.at;
    }
    expect(pieces.at(-1)!.to).toBe(finish.ticks);
    expect(chunks.at(-1)).toEqual({ t: 'end' });
  });

  test('las rutas de los menús son las que el cliente consulta, con su ritmo', () => {
    expect(MENU_MIX.length).toBeGreaterThan(5);
    for (const r of MENU_MIX) {
      expect(r.path).toMatch(/^\/api\/[a-z]/);
      expect(r.every).toBeGreaterThan(0);
    }
    expect(MENU_MIX.map((r) => r.path)).toEqual(expect.arrayContaining(['/api/boosts', '/api/missions', '/api/gacha/finds']));
  });

  test('las cifras del servidor se leen como las lee Prometheus', () => {
    const text = [
      '# HELP x A help line',
      '# TYPE x counter',
      'x{route="/galaxy/api/a",method="GET"} 3',
      'up 1',
      'h_bucket{le="+Inf",route="/a"} 12',
      '',
    ].join('\n');
    const m = parseProm(text);
    expect(m.get('x{method="GET",route="/galaxy/api/a"}')).toBe(3);
    expect(m.get('up')).toBe(1);
    expect(m.get('h_bucket{le="+Inf",route="/a"}')).toBe(12);
  });

  test('el cuantil del histograma coincide con el de Prometheus', () => {
    const before = parseProm('d_bucket{le="0.1"} 0\nd_bucket{le="0.5"} 0\nd_bucket{le="1"} 0\nd_bucket{le="+Inf"} 0\n');
    const after = parseProm('d_bucket{le="0.1"} 10\nd_bucket{le="0.5"} 90\nd_bucket{le="1"} 100\nd_bucket{le="+Inf"} 100\n');
    expect(histogramQuantile(before, after, 'd', 0.95)).toBeCloseTo(0.75, 6);
    expect(histogramQuantile(before, after, 'd', 0.5)).toBeCloseTo(0.3, 6);
    expect(histogramQuantile(before, before, 'd', 0.95)).toBeNull();
  });

  test('el cuantil suma las rutas y deja fuera las que se filtran', () => {
    const before = new Map<string, number>();
    const after = parseProm(
      [
        'd_bucket{le="1",route="/galaxy/api/a"} 10',
        'd_bucket{le="+Inf",route="/galaxy/api/a"} 10',
        'd_bucket{le="1",route="/galaxy/api/admin/x"} 0',
        'd_bucket{le="+Inf",route="/galaxy/api/admin/x"} 90',
      ].join('\n'),
    );
    // With the admin route the p50 is past the last finite bucket (Prometheus answers that bucket's bound).
    expect(histogramQuantile(before, after, 'd', 0.5)).toBe(1);
    expect(histogramQuantile(before, after, 'd', 0.5, (labels) => !labels.includes('/admin/'))).toBeCloseTo(0.5, 6);
  });

  test('la partida en solitario sigue desde el trozo que el servidor dice tener', () => {
    const { chunks } = soloTemplate(60, '20261214');
    const pieces = chunks.filter((c) => c.t === 'f');
    const end = chunks.length - 1;
    // The first hello says 0: from the start.
    expect(resumeIndex(chunks, 0)).toBe(0);
    // A later hello names the events the server holds: the first piece that starts there.
    const mid = pieces.find((c) => c.at > 0)!;
    expect(resumeIndex(chunks, mid.at)).toBe(chunks.indexOf(mid));
    // Everything in: only the end is left.
    const total = Math.max(...pieces.map((c) => c.at)) + 1;
    expect(resumeIndex(chunks, total + 10_000)).toBe(-1);
    expect(chunks[end]).toEqual({ t: 'end' });
    // A count that is no piece's start cannot be resumed.
    expect(resumeIndex(chunks, -1)).toBe(-1);
  });
});
