import { STORE_KINDS, assortment, district, product } from './catalog';
import type { AdaptLogEntry, Adaptation, DayStat, Game, ProductId, Store } from './types';

export const DEMAND_MIN = 0.4;
export const DEMAND_MAX = 1.6;
export const START_LOYALTY = 50;
export const START_RATE = 0.25;
/** В среднем покупатель хочет столько разных товаров. */
export const WANTS_PER_VISIT = 1.75;
const ADAPT_LOG_LIMIT = 600;

const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));

export function freshAdaptation(): Adaptation {
  return { demand: {}, daily: {}, loyalty: START_LOYALTY };
}

export const demandIndex = (s: Store, id: ProductId) => s.adapt.demand[id] ?? 1;

/** Вероятность, что покупателя устроит цена. При привычной цене около 86%, при полуторной около 23%. */
export function acceptChance(price: number, ref: number): number {
  return 1 / (1 + Math.exp(6 * (price / ref - 1.3)));
}

export function visitorsPerDay(s: Store, loyalty = s.adapt.loyalty): number {
  return STORE_KINDS[s.kind].visitors * district(s.district).traffic * (0.6 + 0.8 * (loyalty / 100));
}

/** Вес товара в выборе покупателя: каталог, вкусы района и накопленный индекс спроса. */
export function wantWeight(s: Store, id: ProductId): number {
  const p = product(id);
  return p.weight * (district(s.district).taste[p.category] ?? 1) * demandIndex(s, id);
}

/** Насколько товары в целом стали интереснее. Сдвигает размер корзины, а не только доли внутри неё. */
export function basketFactor(g: Game, s: Store): number {
  let now = 0;
  let base = 0;
  for (const p of assortment(g.stage)) {
    const w = wantWeight(s, p.id);
    now += w;
    base += w / demandIndex(s, p.id);
  }
  return now / base;
}

/** Прогноз продаж за день в штуках. Пока данных нет, считаем по каталогу. */
export function forecast(g: Game, s: Store, id: ProductId): number {
  const learned = s.adapt.daily[id];
  if (learned !== null && learned !== undefined) return learned;
  const total = assortment(g.stage).reduce((n, p) => n + wantWeight(s, p.id), 0);
  const asked = (visitorsPerDay(s) * WANTS_PER_VISIT * basketFactor(g, s) * wantWeight(s, id)) / total;
  return asked * acceptChance(s.stock[id]?.price || product(id).refPrice, product(id).refPrice);
}

export const emptyStat = (): DayStat => ({ asked: 0, sold: 0, noStock: 0, tooPricey: 0 });

/** К чему стремится индекс: 0.5, если все ушли без товара, 1.4, если все купили. */
export const demandTarget = (stat: DayStat) => 0.5 + 0.9 * (stat.sold / stat.asked);

/**
 * Вызывается один раз при закрытии дня. Читает статистику дня, меняет только параметры,
 * от которых зависят следующие дни. Проведённые операции не трогает.
 */
export function learn(g: Game, s: Store): void {
  const { enabled, rate } = g.adaptSettings;
  if (!enabled || s.today.visitors === 0) return;

  const loyaltyBefore = s.adapt.loyalty;
  const entry: AdaptLogEntry = {
    day: g.day,
    storeId: s.id,
    visitors: s.today.visitors,
    happy: s.today.happy,
    loyaltyBefore,
    loyaltyAfter: loyaltyBefore,
    items: [],
  };

  for (const p of assortment(g.stage)) {
    const stat = s.today.products[p.id];
    if (!stat || stat.asked === 0) continue;
    const before = demandIndex(s, p.id);
    // пара случайных покупателей не должна дёргать индекс так же, как полсотни
    const trust = Math.min(1, stat.asked / 5);
    const after = clamp(before + rate * trust * (demandTarget(stat) - before), DEMAND_MIN, DEMAND_MAX);

    // пустая полка не значит, что товар не нужен: достраиваем продажи, которых не случилось
    const lost = stat.noStock * acceptChance(s.stock[p.id].price, p.refPrice);
    const wanted = stat.sold + lost;
    const prev = s.adapt.daily[p.id];
    const daily = prev === null || prev === undefined ? wanted : prev + rate * (wanted - prev);

    s.adapt.demand[p.id] = after;
    s.adapt.daily[p.id] = daily;
    entry.items.push({ productId: p.id, ...stat, demandBefore: before, demandAfter: after, dailyAfter: daily });
  }

  const happyShare = (100 * s.today.happy) / s.today.visitors;
  s.adapt.loyalty = clamp(loyaltyBefore + rate * (happyShare - loyaltyBefore), 0, 100);
  entry.loyaltyAfter = s.adapt.loyalty;

  g.adaptLog.push(entry);
  if (g.adaptLog.length > ADAPT_LOG_LIMIT) g.adaptLog.splice(0, g.adaptLog.length - ADAPT_LOG_LIMIT);
}

/** Сброс возвращает стартовые параметры. Операции и деньги остаются как были. */
export function resetLearning(g: Game): void {
  for (const s of g.stores) s.adapt = freshAdaptation();
  g.adaptLog = [];
  g.adaptSettings = { enabled: true, rate: START_RATE };
}
