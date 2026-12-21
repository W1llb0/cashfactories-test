import { assortment, product } from '../src/game/catalog';
import { saveRule } from '../src/game/auto';
import { newGame } from '../src/game/growth';
import { acceptOrder } from '../src/game/orders';
import { audit } from '../src/game/report';
import type { Game, Rule } from '../src/game/types';

export const check = (g: Game) => audit(g, (id) => product(id).name);

/** Игра, в которой первая поставка уже принята. */
export function openedGame(seed = 7): Game {
  const g = newGame(seed);
  const res = acceptOrder(g, 'yard', g.stores[0].orders[0].id);
  if (!res.ok) throw new Error(res.reason);
  return g;
}

export function rulesForAll(g: Game, over: Partial<Rule> = {}, storeId = 'yard'): void {
  for (const p of assortment(g.stage)) {
    const res = saveRule(g, storeId, {
      productId: p.id, threshold: 8, mode: 'forecast', qty: 20, days: 2, supplier: 'base', enabled: true, ...over,
    });
    if (!res.ok) throw new Error(res.reason);
  }
}
