import { CLOSE_MINUTE, OPEN_MINUTE, STEPS_PER_DAY, STEP_MINUTES, STORE_KINDS, assortment, district, product } from './catalog';
import { runRules } from './auto';
import { WANTS_PER_VISIT, acceptChance, basketFactor, emptyStat, learn, visitorsPerDay, wantWeight } from './demand';
import { post } from './ledger';
import { acceptOrder } from './orders';
import { binomial, pickWeighted, poisson, random } from './rng';
import type { Game, OpType, Store, Visit } from './types';

/** Три пика: перед работой, в обед и вечером. */
function rush(minute: number): number {
  const h = minute / 60;
  const bump = (at: number, width: number) => Math.exp(-(((h - at) / width) ** 2));
  return 0.45 + 0.9 * bump(9, 1.2) + 0.6 * bump(13, 1.3) + 1.2 * bump(18.5, 1.7);
}

const rushTotal = Array.from({ length: STEPS_PER_DAY }, (_, i) => rush(OPEN_MINUTE + i * STEP_MINUTES)).reduce(
  (a, b) => a + b,
  0,
);

function serveVisitor(g: Game, s: Store, factor: number): Visit {
  const goods = assortment(g.stage);
  const weights = goods.map((p) => wantWeight(s, p.id));
  // от одного до четырёх разных товаров, в среднем WANTS_PER_VISIT * factor
  const extra = ((WANTS_PER_VISIT * factor - 1) / 3);
  const wants = 1 + binomial(g, 3, Math.min(0.95, Math.max(0.02, extra)));

  const visit: Visit = { storeId: s.id, outcome: 'bought', sum: 0, bought: [], missed: [] };
  const lines: { productId: string; qty: number; price: number }[] = [];
  let pricey = false;

  for (let i = 0; i < wants; i++) {
    const p = pickWeighted(g, goods, weights);
    weights[goods.indexOf(p)] = 0;
    const item = s.stock[p.id];
    const stat = (s.today.products[p.id] ??= emptyStat());
    stat.asked++;
    if (item.qty === 0) {
      stat.noStock++;
      visit.missed.push(p.id);
    } else if (random(g) > acceptChance(item.price, p.refPrice)) {
      stat.tooPricey++;
      pricey = true;
      visit.missed.push(p.id);
    } else {
      stat.sold++;
      visit.bought.push(p.id);
      visit.sum += item.price;
      lines.push({ productId: p.id, qty: -1, price: item.price });
    }
  }

  if (lines.length) post(g, { type: 'sale', source: 'customer', storeId: s.id, lines, cash: visit.sum });
  s.today.visitors++;
  if (!visit.missed.length) s.today.happy++;
  else if (lines.length) visit.outcome = 'partial';
  else visit.outcome = pricey ? 'tooPricey' : 'noStock';
  return visit;
}

/** Обязательный платёж: платим сколько есть, остальное становится долгом. Расход начисляется полностью. */
function charge(g: Game, s: Store, type: OpType, due: number, note?: string): void {
  if (due <= 0) return;
  const paid = Math.min(due, s.cash);
  post(g, {
    type,
    source: 'calendar',
    storeId: s.id,
    cash: -paid,
    debt: due - paid,
    expense: due,
    note: paid < due ? `В кассе не хватило, ${due - paid} ₽ записаны в долг` : note,
  });
}

function closeStore(g: Game, s: Store): void {
  learn(g, s);
  const worked = Object.values(s.today.products).some((p) => p.sold > 0);
  s.today = { visitors: 0, happy: 0, products: {} };

  const spoiled = Object.entries(s.stock)
    .map(([productId, item]) => ({ productId, qty: -binomial(g, item.qty, product(productId).spoil), price: 0 }))
    .filter((l) => l.qty < 0);
  if (spoiled.length) {
    post(g, { type: 'writeoff', source: 'calendar', storeId: s.id, lines: spoiled, note: 'Испортилось за день' });
  }

  const kind = STORE_KINDS[s.kind];
  charge(g, s, 'rent', Math.round(kind.rent * district(s.district).rent));
  // за день без единой продажи продавцу не платим, иначе пустой магазин копил бы долг бесконечно
  if (worked) charge(g, s, 'wage', kind.wage);

  const pay = Math.min(s.debt, Math.floor(s.cash * 0.3));
  if (pay > 0) {
    post(g, { type: 'debtPay', source: 'calendar', storeId: s.id, cash: -pay, debt: -pay, note: 'Каждый вечер до 30% кассы' });
  }
}

export interface StepResult {
  visits: Visit[];
  dayClosed: boolean;
}

/**
 * 15 минут игрового времени. Живая игра и промотка используют один и тот же шаг,
 * поэтому записи получаются одинаковыми по правилам.
 */
export function step(g: Game, autoAccept: boolean): StepResult {
  const visits: Visit[] = [];
  for (const s of g.stores) {
    for (const o of [...s.orders]) {
      if (!o.waiting && (o.arriveDay < g.day || (o.arriveDay === g.day && o.arriveMinute <= g.minute))) o.waiting = true;
      if (o.waiting && (autoAccept || o.source === 'auto')) acceptOrder(g, s.id, o.id, true);
    }
    runRules(g, s);

    const factor = basketFactor(g, s);
    const count = poisson(g, (visitorsPerDay(s) * rush(g.minute)) / rushTotal);
    for (let i = 0; i < count; i++) visits.push(serveVisitor(g, s, factor));
  }

  g.minute += STEP_MINUTES;
  if (g.minute < CLOSE_MINUTE) return { visits, dayClosed: false };

  for (const s of g.stores) closeStore(g, s);
  g.day++;
  g.minute = OPEN_MINUTE;
  return { visits, dayClosed: true };
}

/** Промотка до закрытия N дней. Поставки в это время принимает продавец. */
export function simulateDays(g: Game, days: number): void {
  const until = g.day + days;
  while (g.day < until) step(g, true);
}
