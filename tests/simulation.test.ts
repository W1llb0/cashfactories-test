import { describe, expect, test } from 'vitest';
import { saveRule } from '../src/game/auto';
import { product } from '../src/game/catalog';
import { forecast, resetLearning, visitorsPerDay } from '../src/game/demand';
import { copyRules, nextStage, openBranch, upgrade } from '../src/game/growth';
import { post } from '../src/game/ledger';
import { placeOrder, setPrice, takeLoan, transferCash, transferGoods } from '../src/game/orders';
import { buildReport, dailySeries } from '../src/game/report';
import { simulateDays, step } from '../src/game/simulate';
import { check, openedGame, rulesForAll } from './helpers';

const give = (cash: number, seed = 7) => {
  const g = openedGame(seed);
  post(g, { type: 'capital', source: 'player', storeId: 'yard', cash });
  return g;
};

describe('большой поток операций', () => {
  test('60 дней сети: тысячи записей, итоги сходятся до рубля', () => {
    const g = give(200000);
    rulesForAll(g);
    simulateDays(g, 10);
    expect(upgrade(g).ok).toBe(true);
    rulesForAll(g, { threshold: 20 });
    simulateDays(g, 12);
    expect(upgrade(g).ok).toBe(true);
    for (const id of ['station', 'campus']) {
      expect(openBranch(g, 'yard', id).ok).toBe(true);
      copyRules(g, 'yard', id);
    }
    simulateDays(g, 38);
    expect(g.day).toBe(61);
    expect(g.ops.length).toBeGreaterThan(8000);

    const a = check(g);
    expect(a.stores.flatMap((s) => s.brokenOps)).toEqual([]);
    expect(a.ok).toBe(true);
    for (const op of g.ops) {
      expect(op.cashAfter).toBeGreaterThanOrEqual(0);
      for (const l of op.lines) expect(l.after).toBeGreaterThanOrEqual(0);
    }

    // отчёт по сети равен сумме отчётов по магазинам, а период сумме дней
    const all = buildReport(g.ops, { from: 20, to: 50 });
    const parts = g.stores.map((s) => buildReport(g.ops, { from: 20, to: 50, storeId: s.id }));
    expect(parts.reduce((n, r) => n + r.net, 0)).toBe(all.net);
    expect(parts.reduce((n, r) => n + r.cashEnd, 0)).toBe(all.cashEnd);
    expect(dailySeries(g.ops, { from: 20, to: 50 }).reduce((n, d) => n + d.operating, 0)).toBe(all.operating);
  });

  test('одинаковое зерно даёт одинаковую историю, в том числе после сохранения посередине', () => {
    const a = openedGame(5);
    rulesForAll(a);
    simulateDays(a, 3);
    const b = JSON.parse(JSON.stringify(a)) as typeof a;
    simulateDays(a, 4);
    simulateDays(b, 4);
    expect(b).toEqual(a);
  });

  test('без закупок магазин не уходит в минус, неоплаченное видно как долг', () => {
    const g = openedGame();
    simulateDays(g, 40);
    const s = g.stores[0];
    expect(s.cash).toBeGreaterThanOrEqual(0);
    expect(s.debt).toBeGreaterThan(0);
    expect(check(g).ok).toBe(true);
    expect(takeLoan(g, 'yard').ok).toBe(true);
    expect(check(g).ok).toBe(true);
  });
});

describe('автозаказ', () => {
  const rule = { productId: 'bread', threshold: 10, mode: 'fixed' as const, qty: 25, days: 2, supplier: 'base' as const, enabled: true };

  test('срабатывает на пороге один раз, пока товар едет, и записывает результат приёмки', () => {
    const g = give(5000);
    saveRule(g, 'yard', rule);
    while (!g.autoLog.length) step(g, false);
    const entry = g.autoLog[0];
    expect(entry.stock).toBeLessThanOrEqual(10);
    expect(entry.ordered).toBe(25);
    step(g, false);
    expect(g.autoLog).toHaveLength(1);
    while (!entry.delivery) step(g, false);
    expect(entry.delivery.after - entry.delivery.before).toBe(25);
    const op = g.ops[entry.delivery.opId - 1];
    expect(op).toMatchObject({ type: 'delivery', source: 'auto', orderId: entry.orderId });
  });

  test('без денег не заказывает и объясняет причину один раз за день', () => {
    const g = openedGame();
    const s = g.stores[0];
    post(g, { type: 'withdraw', source: 'player', storeId: 'yard', cash: -s.cash, pocket: s.cash });
    s.stock.bread.price = 9999;
    saveRule(g, 'yard', { ...rule, threshold: 100, productId: 'bread' });
    step(g, false);
    step(g, false);
    expect(g.autoLog.filter((e) => e.ordered === 0)).toHaveLength(1);
    expect(g.autoLog[0].reason).toContain('не хватило свободных денег');
  });

  test('выключенное правило молчит, второе правило на тот же товар заменяет первое', () => {
    const g = openedGame();
    saveRule(g, 'yard', { ...rule, threshold: 100, enabled: false });
    step(g, false);
    expect(g.autoLog).toHaveLength(0);
    saveRule(g, 'yard', rule);
    expect(g.stores[0].rules).toHaveLength(1);
  });
});

describe('адаптация спроса', () => {
  test('полные полки поднимают спрос, пустые и дорогие опускают', () => {
    const full = give(50000);
    rulesForAll(full, { threshold: 15 });
    const greedy = give(50000);
    rulesForAll(greedy, { threshold: 15 });
    setPrice(greedy, 'yard', 'bread', Math.round(product('bread').refPrice * 1.8));
    simulateDays(full, 14);
    simulateDays(greedy, 14);
    expect(full.stores[0].adapt.demand.bread).toBeGreaterThan(1.1);
    expect(greedy.stores[0].adapt.demand.bread).toBeLessThan(0.8);
    expect(visitorsPerDay(full.stores[0])).toBeGreaterThan(visitorsPerDay(greedy.stores[0]));
  });

  test('обучение и сброс не меняют проведённые операции', () => {
    const g = give(20000);
    rulesForAll(g);
    simulateDays(g, 7);
    const ops = JSON.stringify(g.ops);
    const learned = forecast(g, g.stores[0], 'bread');
    expect(g.adaptLog.length).toBe(7);
    resetLearning(g);
    expect(JSON.stringify(g.ops)).toBe(ops);
    expect(g.stores[0].adapt).toEqual({ demand: {}, daily: {}, loyalty: 50 });
    expect(forecast(g, g.stores[0], 'bread')).not.toBe(learned);
    expect(check(g).ok).toBe(true);
  });

  test('выключенная адаптация держит параметры на месте', () => {
    const g = give(20000);
    g.adaptSettings.enabled = false;
    simulateDays(g, 5);
    expect(g.stores[0].adapt.loyalty).toBe(50);
    expect(g.adaptLog).toHaveLength(0);
  });
});

describe('рост и перемещения', () => {
  test('раньше срока магазин не открыть, список невыполненного понятен', () => {
    const g = openedGame();
    expect(nextStage(g)?.ready).toBe(false);
    const res = upgrade(g);
    expect(res.ok).toBe(false);
    expect(g.stage).toBe('kiosk');
  });

  test('перемещение товара и денег не меняет итог по сети', () => {
    const g = give(100000);
    g.stage = 'network';
    g.stores[0].kind = 'shop';
    for (const id of ['eggs', 'cheese', 'apples', 'pasta', 'soap', 'lunch', 'petfood', 'flowers']) {
      g.stores[0].stock[id] = { qty: 0, value: 0, price: product(id).refPrice };
    }
    expect(openBranch(g, 'yard', 'office').ok).toBe(true);
    const net = buildReport(g.ops, { from: 1, to: 1 }).net;
    expect(transferGoods(g, 'yard', 'office', 'milk', 4).ok).toBe(true);
    expect(transferGoods(g, 'yard', 'office', 'milk', 400).ok).toBe(false);
    expect(transferCash(g, 'yard', 'office', 500).ok).toBe(true);
    expect(g.stores[1].stock.milk).toMatchObject({ qty: 4, value: 4 * 58 });
    expect(buildReport(g.ops, { from: 1, to: 1 }).net).toBe(net);
    expect(g.ops.at(-1)?.pairId).toBe(g.ops.at(-2)?.id);
    expect(g.ops.at(-2)?.pairId).toBe(g.ops.at(-1)?.id);
    expect(check(g).ok).toBe(true);
  });

  test('заказ крупнее склада не принимается', () => {
    const g = give(100000);
    expect(placeOrder(g, 'yard', 'base', [{ productId: 'bread', qty: 500 }])).toMatchObject({ ok: false });
  });
});
