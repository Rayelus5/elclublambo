import { expect, test } from 'vitest';
import { watchColorOf } from '../src/admin/WatchScreen';
import { coopSocketPath } from '../src/coop/socket-path';

// Blue/green minors (M11, 2026-12-15): watching a run of the old color during a handover asks the porter for that color
// (?color=); anything but blue or green is ignored, and a player's socket never carries it.

test('ver en directo lleva el color de la partida, si es uno de los dos', () => {
  expect(watchColorOf('?color=blue')).toBe('blue');
  expect(watchColorOf('?color=green&x=1')).toBe('green');
  expect(watchColorOf('?color=red')).toBeNull();
  expect(watchColorOf('')).toBeNull();
});

test('el socket de ver en directo pide ese color; el de jugar, nunca', () => {
  expect(coopSocketPath(true, 'r 1', 'blue')).toBe('/galaxy/api/admin/coop/watch/ws?run=r%201&color=blue');
  expect(coopSocketPath(true, 'r1', null)).toBe('/galaxy/api/admin/coop/watch/ws?run=r1');
  expect(coopSocketPath(false, 'r1', 'blue')).toBe('/galaxy/api/coop/play/ws?run=r1');
});
