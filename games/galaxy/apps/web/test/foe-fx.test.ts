import { describe, expect, test } from 'vitest';
import { createFoeFx, FOE_BLAST_LIFE } from '../src/arena/stage/foe-fx';
import { stagePalette } from '../src/arena/stage/palette';

// Beta 1.2, V2 (DESIGN_SYSTEM §8 quater, «Lenguaje visual de los ataques»; the demo's lenguaje.js): the enemies' blasts
// are flat. One ring in the palette's danger colour out to its reach and a few square texels: no glow, no white flash,
// only matter (never light that adds up). Under protan and deutan, that palette's danger.

interface Put {
  x: number;
  y: number;
  c: number;
  a: number;
}

function brush(): { put: (x: number, y: number, c: number, a: number) => void; puts: Put[] } {
  const puts: Put[] = [];
  return { puts, put: (x, y, c, a) => void puts.push({ x, y, c, a }) };
}

describe('la explosión enemiga', () => {
  test('plana: solo los colores de peligro y de lo malo, sin blanco, y su anillo crece hasta su alcance', () => {
    for (const mode of ['none', 'protan', 'deutan', 'tritan'] as const) {
      const pal = stagePalette(mode);
      const fx = createFoeFx({ reduced: false, seed: 3 });
      fx.blast(100, 100, 40, pal.danger, pal.bad);
      expect(fx.rings).toBe(1);
      expect(fx.bits).toBe(10);
      let far = 0;
      for (let t = 0; t < FOE_BLAST_LIFE; t += 1 / 60) {
        const b = brush();
        fx.frame(1 / 60, b);
        for (const p of b.puts) {
          expect([pal.danger, pal.bad], `${mode} #${p.c.toString(16)}`).toContain(p.c);
          expect(p.c).not.toBe(0xffffff);
          if (p.c === pal.danger) far = Math.max(far, Math.hypot(p.x - 100, p.y - 100));
        }
      }
      // Out to its reach, never far past it (the texels fly a little beyond).
      expect(far).toBeGreaterThan(36);
      expect(far).toBeLessThan(80);
      fx.frame(1, brush());
      expect(fx.rings).toBe(0);
      expect(fx.bits).toBe(0);
    }
  });

  test('con movimiento reducido, la mitad de píxeles; y nunca más de 24 anillos a la vez', () => {
    const fx = createFoeFx({ reduced: true, seed: 3 });
    fx.blast(0, 0, 30, 0xff4d6d, 0xff6b7a);
    expect(fx.bits).toBe(5);
    for (let k = 0; k < 40; k++) fx.blast(k, 0, 30, 0xff4d6d, 0xff6b7a);
    expect(fx.rings).toBe(24);
    fx.clear();
    expect(fx.rings + fx.bits).toBe(0);
  });
});
