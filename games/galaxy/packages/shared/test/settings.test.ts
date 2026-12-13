import { expect, test } from 'vitest';
import { accountSettingsSchema, SETTINGS_HUD_SCALE } from '../src/api/settings';

// The run's HUD scale travels with the account (the owner, 2026-12-13): a percent from 75 to 150 in steps of 5, the
// slider's own range; the server keeps nothing else.
test('la escala del HUD de la cuenta va del 75 al 150 de 5 en 5', () => {
  expect(SETTINGS_HUD_SCALE).toEqual({ min: 75, max: 150, step: 5, base: 100 });
  for (const hudScale of [75, 100, 115, 150]) expect(accountSettingsSchema.safeParse({ v: 1, hudScale }).success, `${hudScale}`).toBe(true);
  for (const hudScale of [70, 155, 117, 100.5]) expect(accountSettingsSchema.safeParse({ v: 1, hudScale }).success, `${hudScale}`).toBe(false);
  // A row saved before the setting existed is still valid.
  expect(accountSettingsSchema.safeParse({ v: 1 }).success).toBe(true);
});
