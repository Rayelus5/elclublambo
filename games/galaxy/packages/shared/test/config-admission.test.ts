import { describe, expect, it } from 'vitest';
import { configSchemas } from '../src/config/registry';

describe('configuración de la sala de espera', () => {
  it('la sala de espera viene encendida con 500 dentro como máximo', () => {
    expect(configSchemas.admission.parse({})).toEqual({ enabled: true, maxOnline: 500 });
  });

  it('rechaza un tope de 0 o de más de 100.000, y los campos que no conoce', () => {
    expect(configSchemas.admission.safeParse({ maxOnline: 0 }).success).toBe(false);
    expect(configSchemas.admission.safeParse({ maxOnline: 100_001 }).success).toBe(false);
    expect(configSchemas.admission.safeParse({ maxOnline: 1.5 }).success).toBe(false);
    expect(configSchemas.admission.safeParse({ extra: 1 }).success).toBe(false);
    expect(configSchemas.admission.parse({ enabled: false, maxOnline: 1 })).toEqual({ enabled: false, maxOnline: 1 });
  });
});
