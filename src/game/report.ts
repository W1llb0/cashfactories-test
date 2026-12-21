import type { Game, Operation, OpType, ProductId, StoreId } from './types';

export interface Period {
  from: number;
  to: number;
  storeId?: StoreId;
}

export interface Report {
  revenue: number;
  cogs: number;
  writeoff: number;
  shipping: number;
  rent: number;
  wage: number;
  growth: number;
  /** выручка минус себестоимость, списания, доставка, аренда и зарплата */
  operating: number;
  /** operating минус вложения в развитие */
  net: number;
  unitsSold: number;
  receipts: number;
  cashStart: number;
  cashEnd: number;
  /** движение денег по типам операций, со знаком */
  cashBy: Partial<Record<OpType, number>>;
  countBy: Partial<Record<OpType, number>>;
}

const costOf = (op: Operation) => op.lines.reduce((n, l) => n + l.cost, 0);

/** Отчёт строится только по журналу. Текущее состояние магазина сюда не попадает. */
export function buildReport(ops: Operation[], p: Period): Report {
  const r: Report = {
    revenue: 0, cogs: 0, writeoff: 0, shipping: 0, rent: 0, wage: 0, growth: 0, operating: 0, net: 0,
    unitsSold: 0, receipts: 0, cashStart: 0, cashEnd: 0, cashBy: {}, countBy: {},
  };
  for (const op of ops) {
    if (op.day > p.to) break;
    if (p.storeId && op.storeId !== p.storeId) continue;
    if (op.day < p.from) {
      r.cashStart += op.cashDelta;
      continue;
    }
    r.cashBy[op.type] = (r.cashBy[op.type] ?? 0) + op.cashDelta;
    r.countBy[op.type] = (r.countBy[op.type] ?? 0) + 1;
    switch (op.type) {
      case 'sale':
        r.revenue += op.cashDelta;
        r.cogs -= costOf(op);
        r.receipts++;
        for (const l of op.lines) r.unitsSold -= l.qty;
        break;
      case 'writeoff':
        r.writeoff -= costOf(op);
        break;
      case 'delivery':
        r.shipping += op.expense;
        break;
      case 'rent':
      case 'wage':
      case 'growth':
        r[op.type] += op.expense;
        break;
    }
  }
  r.operating = r.revenue - r.cogs - r.writeoff - r.shipping - r.rent - r.wage;
  r.net = r.operating - r.growth;
  r.cashEnd = r.cashStart + Object.values(r.cashBy).reduce((a, b) => a + b, 0);
  return r;
}

export interface DayPoint {
  day: number;
  revenue: number;
  operating: number;
}

export function dailySeries(ops: Operation[], p: Period): DayPoint[] {
  const points = new Map<number, DayPoint>();
  for (let day = p.from; day <= p.to; day++) points.set(day, { day, revenue: 0, operating: 0 });
  for (const op of ops) {
    const point = points.get(op.day);
    if (!point || (p.storeId && op.storeId !== p.storeId)) continue;
    if (op.type === 'sale') {
      point.revenue += op.cashDelta;
      point.operating += op.cashDelta + costOf(op);
    } else if (op.type === 'writeoff') {
      point.operating += costOf(op);
    } else if (op.type !== 'growth') {
      point.operating -= op.expense;
    }
  }
  return [...points.values()];
}

export interface Check {
  label: string;
  ledger: number;
  actual: number;
  unit: '₽' | 'шт.';
}

export interface StoreAudit {
  storeId: StoreId;
  checks: Check[];
  /** записи, у которых "было" не совпало с "стало" предыдущей записи */
  brokenOps: number[];
}

export interface Audit {
  ok: boolean;
  stores: StoreAudit[];
  company: Check[];
}

/**
 * Сверка. Проигрываем журнал с нуля и сравниваем с тем, что лежит в состоянии игры.
 * Заодно проверяем цепочку "было, стало" по кассе и каждому товару.
 */
export function audit(g: Game, productName: (id: ProductId) => string): Audit {
  let pocket = 0;
  let capital = 0;
  const replay = new Map<StoreId, { cash: number; debt: number; qty: Record<ProductId, number>; value: number; broken: number[] }>();
  for (const s of g.stores) replay.set(s.id, { cash: 0, debt: 0, qty: {}, value: 0, broken: [] });

  for (const op of g.ops) {
    const r = replay.get(op.storeId)!;
    r.cash += op.cashDelta;
    r.debt += op.debtDelta;
    pocket += op.pocketDelta;
    if (op.type === 'capital') capital += op.cashDelta;
    let broken = r.cash !== op.cashAfter;
    for (const l of op.lines) {
      const before = r.qty[l.productId] ?? 0;
      if (before !== l.before || before + l.qty !== l.after || l.after < 0) broken = true;
      r.qty[l.productId] = before + l.qty;
      r.value += l.cost;
    }
    if (broken) r.broken.push(op.id);
  }

  let assets = 0;
  const stores = g.stores.map((s): StoreAudit => {
    const r = replay.get(s.id)!;
    const value = Object.values(s.stock).reduce((n, i) => n + i.value, 0);
    assets += s.cash + value - s.debt;
    return {
      storeId: s.id,
      brokenOps: r.broken,
      checks: [
        { label: 'Деньги в кассе', ledger: r.cash, actual: s.cash, unit: '₽' },
        { label: 'Долг', ledger: r.debt, actual: s.debt, unit: '₽' },
        { label: 'Запас по себестоимости', ledger: r.value, actual: value, unit: '₽' },
        ...Object.entries(s.stock).map(
          ([id, item]): Check => ({ label: productName(id), ledger: r.qty[id] ?? 0, actual: item.qty, unit: 'шт.' }),
        ),
      ],
    };
  });

  const net = buildReport(g.ops, { from: 1, to: Infinity }).net;
  const company: Check[] = [
    { label: 'Забрали себе', ledger: pocket, actual: g.pocket, unit: '₽' },
    { label: 'Стартовые деньги плюс результат равны имуществу и кошельку', ledger: capital + net, actual: assets + g.pocket, unit: '₽' },
  ];
  const good = (c: Check) => c.ledger === c.actual;
  return {
    ok: company.every(good) && stores.every((s) => !s.brokenOps.length && s.checks.every(good)),
    stores,
    company,
  };
}
