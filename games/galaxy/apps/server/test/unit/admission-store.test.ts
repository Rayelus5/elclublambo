import { describe, expect, it } from 'vitest';
import type { Lane } from '../../src/admission/pass';
import { MemoryAdmissionStore } from '../../src/admission/store';

const t = (accountId: string, arrivedAt: number, lane: Lane = 'normal') => ({ accountId, arrivedAt, lane, touchedAt: arrivedAt });

describe('la cola de la sala de espera', () => {
  it('la fila VIP pasa antes aunque haya llegado después', () => {
    const s = new MemoryAdmissionStore();
    s.enqueue(t('a', 1_000), 1_000);
    s.enqueue(t('b', 2_000, 'vip'), 2_000);
    expect(s.position('b')).toEqual({ position: 1, lane: 'vip' });
    expect(s.position('a')).toEqual({ position: 2, lane: 'normal' });
    expect(s.queued()).toEqual({ vip: 1, normal: 1 });
  });

  it('a la misma fila, por orden de llegada', () => {
    const s = new MemoryAdmissionStore();
    s.enqueue(t('c', 3_000), 3_000);
    s.enqueue(t('a', 1_000), 3_000);
    s.enqueue(t('b', 2_000), 3_000);
    expect(['a', 'b', 'c'].map((id) => s.position(id)?.position)).toEqual([1, 2, 3]);
    expect(s.position('nadie')).toBeNull();
  });

  it('el proceso nuevo rehace el orden con las horas de los puestos', () => {
    const s = new MemoryAdmissionStore();
    s.enqueue(t('nuevo', 90_000), 90_000);
    s.enqueue(t('viejo', 10_000), 95_000);
    expect(s.position('viejo')?.position).toBe(1);
    s.enqueue(t('viejo', 50_000), 96_000);
    expect(s.position('viejo')?.position).toBe(1);
  });

  it('sin socket, el puesto se guarda 60 s y luego se pierde', () => {
    const s = new MemoryAdmissionStore();
    s.enqueue(t('a', 0), 0);
    s.enqueue(t('b', 0), 0);
    s.connected('b', 0);
    expect(s.tick(60_000, 0)).toEqual([]);
    expect(s.position('a')).not.toBeNull();
    s.tick(60_001, 0);
    expect(s.position('a')).toBeNull();
    expect(s.position('b')).not.toBeNull();
    s.disconnected('b', 70_000);
    s.tick(130_001, 0);
    expect(s.position('b')).toBeNull();
  });

  it('tick con sitio para 2 da turno a 2 y los cuenta dentro', () => {
    const s = new MemoryAdmissionStore();
    for (const [i, id] of ['a', 'b', 'c'].entries()) s.enqueue(t(id, i), 0);
    expect(s.inside()).toBe(0);
    expect(s.tick(1_000, 2)).toEqual(['a', 'b']);
    expect(s.inside()).toBe(2);
    expect(s.admitted('a')).toBe(true);
    expect(s.admitted('c')).toBe(false);
    expect(s.position('a')).toBeNull();
    expect(s.position('c')).toEqual({ position: 1, lane: 'normal' });
    expect(s.queued()).toEqual({ vip: 0, normal: 1 });
  });

  it('tick con sitio 0 no admite a nadie', () => {
    const s = new MemoryAdmissionStore();
    s.enqueue(t('a', 0), 0);
    expect(s.tick(1_000, 0)).toEqual([]);
    expect(s.tick(1_000, -3)).toEqual([]);
    expect(s.admitted('a')).toBe(false);
  });

  it('un turno sin reclamar caduca a los 60 s y deja el hueco', () => {
    const s = new MemoryAdmissionStore();
    s.enqueue(t('a', 0), 0);
    s.tick(1_000, 1);
    expect(s.inside()).toBe(1);
    s.tick(61_000, 0);
    expect(s.admitted('a')).toBe(true);
    s.tick(61_001, 0);
    expect(s.admitted('a')).toBe(false);
    expect(s.inside()).toBe(0);
    expect(s.claim('a', 61_002)).toBeNull();
  });

  it('reclamar el turno lo consume y cuenta como señal', () => {
    const s = new MemoryAdmissionStore();
    s.enqueue(t('a', 0, 'vip'), 0);
    s.tick(1_000, 1);
    expect(s.claim('a', 2_000)).toBe('vip');
    expect(s.admitted('a')).toBe(false);
    expect(s.claim('a', 2_001)).toBeNull();
    expect(s.inside()).toBe(1);
  });

  it('la señal caduca a los 2 min', () => {
    const s = new MemoryAdmissionStore();
    s.seen('a', 0);
    s.seen('b', 0);
    s.seen('b', 100_000);
    s.tick(120_000, 0);
    expect(s.inside()).toBe(2);
    s.tick(120_001, 0);
    expect(s.inside()).toBe(1);
  });

  it('perMinute cuenta los turnos reclamados de los últimos 10 min', () => {
    const s = new MemoryAdmissionStore();
    for (const id of ['a', 'b', 'c']) s.enqueue(t(id, 0), 0);
    s.tick(0, 3);
    s.claim('a', 0);
    s.claim('b', 300_000);
    s.claim('c', 500_000);
    expect(s.perMinute(500_000)).toBeCloseTo(0.3);
    expect(s.perMinute(600_001)).toBeCloseTo(0.2);
    expect(s.perMinute(1_200_000)).toBe(0);
  });

  it('quien ya está dentro se reconoce hasta que caduca su señal', () => {
    const s = new MemoryAdmissionStore();
    s.seen('a', 0);
    expect(s.present('a')).toBe(true);
    expect(s.present('b')).toBe(false);
    s.tick(120_001, 0);
    expect(s.present('a')).toBe(false);
  });

  it('quien tiene turno no vuelve a la cola', () => {
    const s = new MemoryAdmissionStore();
    s.enqueue(t('a', 0), 0);
    s.tick(1_000, 1);
    s.enqueue(t('a', 0), 2_000);
    expect(s.position('a')).toBeNull();
    expect(s.queued()).toEqual({ vip: 0, normal: 0 });
  });

  it('el puesto en memoria dice su fila y su llegada', () => {
    const s = new MemoryAdmissionStore();
    s.enqueue(t('a', 7_000, 'vip'), 9_000);
    expect(s.placeOf('a')).toEqual({ lane: 'vip', arrivedAt: 7_000 });
    expect(s.placeOf('b')).toBeNull();
  });

  it('las posiciones de todos salen de una vez, en el mismo orden', () => {
    const s = new MemoryAdmissionStore();
    s.enqueue(t('a', 1), 0);
    s.enqueue(t('v', 5, 'vip'), 0);
    const all = s.positions();
    expect(all.get('v')).toEqual({ position: 1, lane: 'vip' });
    expect(all.get('a')).toEqual({ position: 2, lane: 'normal' });
  });
});
