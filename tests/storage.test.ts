import 'fake-indexeddb/auto';
import { expect, test } from 'vitest';
import { simulateDays } from '../src/game/simulate';
import { newGame } from '../src/game/growth';
import { SaveFile } from '../src/storage';
import { check, openedGame, rulesForAll } from './helpers';

test('прогресс переживает перезапуск, дозапись не портит старые пачки', async () => {
  const g = openedGame();
  rulesForAll(g);
  const file = await SaveFile.open();
  await file.save(g);
  for (let i = 0; i < 4; i++) {
    simulateDays(g, 5);
    await file.save(g);
  }
  expect(g.ops.length).toBeGreaterThan(500);

  const again = await SaveFile.open();
  const loaded = await again.load();
  expect(loaded).toEqual(g);
  expect(check(loaded!).ok).toBe(true);

  simulateDays(loaded!, 3);
  await again.save(loaded!);
  expect(await (await SaveFile.open()).load()).toEqual(loaded);

  await again.clear();
  expect(await again.load()).toBeNull();
  const fresh = newGame(3);
  await again.save(fresh);
  expect(await again.load()).toEqual(fresh);
});
