import { expect, test } from 'vitest';
import { replayCoopLog } from '../../src/coop/replay-log';
import { playedCoopRun } from '../played-coop-run';

// Paying a group run the server lost (a restart, a thread that died) replays its saved log: the replay must end where
// the referee ended it, with the same view, the same players gone and the same players per layer.

test('repetir el registro de una partida en grupo da lo mismo que vio su árbitro', () => {
  const { input, ending } = playedCoopRun(10);
  const replay = replayCoopLog(input);
  expect(replay.view).toEqual(ending.view);
  expect(replay.gone).toEqual(ending.gone);
  expect(replay.playersByLayer).toEqual(ending.playersByLayer);
  expect(replay.gone[0]).not.toBeNull();
});

test('una partida sin registro guardado se repite sin entradas hasta sus pasos', () => {
  const { input } = playedCoopRun(2);
  const replay = replayCoopLog({ ...input, inputs: null, ticks: 30 });
  expect(replay.view.tick).toBeGreaterThanOrEqual(30);
  expect(replay.gone).toEqual([null, null]);
});
