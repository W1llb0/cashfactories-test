import { describe, expect, test } from 'vitest';
import { newGame } from '../src/game/growth';
import { LedgerError, post } from '../src/game/ledger';
import { acceptOrder, fitToBudget, freeCash, invest, placeOrder, stockValue, withdraw } from '../src/game/orders';
import { audit, buildReport } from '../src/game/report';
import { step } from '../src/game/simulate';
import { check, openedGame } from './helpers';

describe('поставка и продажа', () => {
  test('приёмка увеличивает запас и уменьшает деньги ровно на сумму заказа', () => {
    const g = newGame(1);
    const s = g.stores[0];
    const order = s.orders[0];
    const res = acceptOrder(g, s.id, order.id);
    expect(res.ok).toBe(true);
    expect(s.cash).toBe(6000 - order.goods - order.fee);
    expect(s.stock.bread.qty).toBe(14);
    expect(stockValue(s)).toBe(order.goods);
    expect(s.orders).toHaveLength(0);
  });

  test('заказ сам по себе денег не списывает, но занимает их', () => {
    const g = openedGame();
    const s = g.stores[0];
    const cash = s.cash;
    const res = placeOrder(g, s.id, 'base', [{ productId: 'bread', qty: 10 }]);
    expect(res.ok).toBe(true);
    expect(s.cash).toBe(cash);
    expect(freeCash(s)).toBe(cash - 280 - 120);
  });

  test('машину в пути принять нельзя', () => {
    const g = openedGame();
    const res = placeOrder(g, 'yard', 'base', [{ productId: 'bread', qty: 10 }]);
    if (!res.ok) throw new Error(res.reason);
    expect(acceptOrder(g, 'yard', res.value.id)).toMatchObject({ ok: false });
  });

  test('заказ дороже свободных денег отклоняется, в причине есть нехватка', () => {
    const g = openedGame();
    const free = freeCash(g.stores[0]);
    const res = placeOrder(g, 'yard', 'base', [{ productId: 'chips', qty: 100 }]);
    expect(res).toMatchObject({ ok: false });
    if (!res.ok) expect(res.reason).toContain(`Не хватает ${100 * 70 + 120 - free} ₽`);
  });

  test('если к приёмке деньги кончились, можно взять часть', () => {
    const g = newGame(1);
    const s = g.stores[0];
    post(g, { type: 'rent', source: 'calendar', storeId: s.id, cash: -5000, expense: 5000 });
    expect(acceptOrder(g, s.id, 1)).toMatchObject({ ok: false });
    expect(acceptOrder(g, s.id, 1, true)).toMatchObject({ ok: true });
    expect(s.cash).toBeGreaterThanOrEqual(0);
    expect(check(g).ok).toBe(true);
  });

  test('продать больше остатка нельзя, и неудачная операция ничего не меняет', () => {
    const g = openedGame();
    const before = JSON.stringify(g);
    expect(() =>
      post(g, {
        type: 'sale', source: 'customer', storeId: 'yard', cash: 500,
        lines: [{ productId: 'milk', qty: -1, price: 89 }, { productId: 'bread', qty: -15, price: 45 }],
      }),
    ).toThrow(LedgerError);
    expect(JSON.stringify(g)).toBe(before);
  });

  test('себестоимость не теряет рубли, когда товар распродан', () => {
    const g = openedGame();
    const s = g.stores[0];
    post(g, { type: 'delivery', source: 'player', storeId: 'yard', cash: -100, lines: [{ productId: 'bread', qty: 3, price: 33 }] });
    const value = s.stock.bread.value;
    let sold = 0;
    while (s.stock.bread.qty) {
      sold -= post(g, { type: 'sale', source: 'customer', storeId: 'yard', cash: 45, lines: [{ productId: 'bread', qty: -1, price: 45 }] }).lines[0].cost;
    }
    expect(sold).toBe(value);
    expect(s.stock.bread.value).toBe(0);
  });
});

test('fitToBudget не выходит за сумму и не добавляет лишнего', () => {
  const lines = [{ productId: 'a', qty: 10, price: 30 }, { productId: 'b', qty: 5, price: 100 }];
  for (const budget of [0, 29, 30, 250, 799, 800, 5000]) {
    const cut = fitToBudget(lines, budget);
    expect(cut.reduce((n, l) => n + l.qty * l.price, 0)).toBeLessThanOrEqual(budget);
    for (const l of cut) expect(l.qty).toBeLessThanOrEqual(lines.find((x) => x.productId === l.productId)!.qty);
  }
});

describe('деньги игрока отдельно от кассы', () => {
  test('вывод уменьшает кассу, но не прибыль', () => {
    const g = openedGame();
    const before = buildReport(g.ops, { from: 1, to: 1 });
    expect(withdraw(g, 'yard', 1000).ok).toBe(true);
    const after = buildReport(g.ops, { from: 1, to: 1 });
    expect(g.pocket).toBe(1000);
    expect(after.cashEnd).toBe(before.cashEnd - 1000);
    expect(after.net).toBe(before.net);
    expect(check(g).ok).toBe(true);
  });

  test('нельзя забрать деньги, обещанные поставщику, и внести больше кошелька', () => {
    const g = openedGame();
    placeOrder(g, 'yard', 'base', [{ productId: 'bread', qty: 20 }]);
    expect(withdraw(g, 'yard', freeCash(g.stores[0]) + 1).ok).toBe(false);
    expect(invest(g, 'yard', 1).ok).toBe(false);
  });
});

test('сверка замечает подмену денег, остатков и старых записей', () => {
  const g = openedGame();
  for (let i = 0; i < 20; i++) step(g, true);
  expect(check(g).ok).toBe(true);
  g.stores[0].cash += 1;
  expect(check(g).ok).toBe(false);
  g.stores[0].cash -= 1;
  const sale = g.ops.find((o) => o.type === 'sale')!;
  sale.cashDelta += 10;
  expect(audit(g, (x) => x).stores[0].brokenOps).toContain(sale.id);
});
