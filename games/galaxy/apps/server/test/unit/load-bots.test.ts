import { coopClientMessageSchema, finishRunRequestSchema, soloStreamMessageSchema } from '@galaxy/shared';
import { describe, expect, test } from 'vitest';
import { assertLocalBase, counterDelta, counterRate, createWindow, histogramQuantile, MENU_MIX, parseProm, resumeIndex, soloTemplate, walkInput } from '../../load/lib';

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

// Load test minors (2026-12-15): counters that restart, reads that fail, the window and [::1].
describe('las cuentas de la prueba de carga', () => {
  test('el generador acepta también [::1]', () => {
    expect(assertLocalBase('http://[::1]:8090/galaxy').hostname).toBe('[::1]');
  });

  test('lo que crece un contador suma sus series y deja fuera lo filtrado', () => {
    const before = parseProm('c{route="/a"} 10\nc{route="/b"} 4\nc_other 99\n');
    const after = parseProm('c{route="/a"} 15\nc{route="/b"} 6\nc{route="/nueva"} 3\nc_other 500\n');
    expect(counterDelta(before, after, 'c')).toBe(10);
    expect(counterDelta(before, after, 'c', (l) => !l.includes('/b'))).toBe(8);
    expect(counterDelta(new Map(), parseProm('cpu 7\n'), 'cpu')).toBe(7);
  });

  test('un contador que vuelve a cero (el servidor se reinició) cuenta desde cero, como Prometheus', () => {
    const before = parseProm('c{route="/a"} 100\nc{route="/b"} 5\n');
    const after = parseProm('c{route="/a"} 30\nc{route="/b"} 9\n');
    expect(counterDelta(before, after, 'c')).toBe(34);
  });

  test('el cuantil aguanta un reinicio del servidor entre las dos lecturas', () => {
    const before = parseProm('d_bucket{le="0.1"} 500\nd_bucket{le="0.5"} 800\nd_bucket{le="1"} 1000\nd_bucket{le="+Inf"} 1000\n');
    const after = parseProm('d_bucket{le="0.1"} 10\nd_bucket{le="0.5"} 90\nd_bucket{le="1"} 100\nd_bucket{le="+Inf"} 100\n');
    expect(histogramQuantile(before, after, 'd', 0.95)).toBeCloseTo(0.75, 6);
  });

  test('una lectura fallida de las cifras del servidor no da número, en vez de uno falso', () => {
    const before = parseProm('cpu 10\n');
    const after = parseProm('cpu 40\n');
    expect(counterRate(before, after, 'cpu', 60)).toBeCloseTo(0.5, 6);
    expect(counterRate(null, after, 'cpu', 60)).toBeNull();
    expect(counterRate(before, null, 'cpu', 60)).toBeNull();
  });

  test('solo cuenta la petición que empieza y acaba dentro de la ventana de medida', () => {
    const w = createWindow();
    const early = w.mark();
    w.open();
    expect(w.holds(early)).toBe(false);
    const inside = w.mark();
    expect(w.holds(inside)).toBe(true);
    const late = w.mark();
    w.close();
    expect(w.holds(late)).toBe(false);
    w.open();
    // Started in the last stage's window, ended in this one's.
    expect(w.holds(inside)).toBe(false);
    expect(w.holds(w.mark())).toBe(true);
  });
});
