import { DISTRICTS, GROWTH, START_CASH, assortment } from './catalog';
import { START_RATE, freshAdaptation } from './demand';
import { getStore, post } from './ledger';
import { createOrder, freeCash, priceLines } from './orders';
import type { Game, Result, Store, StoreId, StoreKind } from './types';

export const SAVE_VERSION = 1;

/** Добавляет в магазин карточки товаров, которые открылись на текущем этапе. */
function stockShelves(g: Game, s: Store): void {
  for (const p of assortment(g.stage)) s.stock[p.id] ??= { qty: 0, value: 0, price: p.refPrice };
}

function createStore(g: Game, districtId: string, name: string, kind: StoreKind): Store {
  const s: Store = {
    id: districtId,
    name,
    district: districtId,
    kind,
    openedDay: g.day,
    cash: 0,
    debt: 0,
    stock: {},
    orders: [],
    rules: [],
    adapt: freshAdaptation(),
    today: { visitors: 0, happy: 0, products: {} },
  };
  stockShelves(g, s);
  g.stores.push(s);
  return s;
}

export function newGame(seed: number): Game {
  const g: Game = {
    version: SAVE_VERSION,
    rng: seed | 0,
    day: 1,
    minute: 8 * 60,
    stage: 'kiosk',
    stores: [],
    pocket: 0,
    ops: [],
    autoLog: [],
    adaptLog: [],
    adaptSettings: { enabled: true, rate: START_RATE },
    nextOrderId: 1,
    nextRuleId: 1,
    nextAutoLogId: 1,
  };
  const s = createStore(g, 'yard', 'Старый двор', 'kiosk');
  post(g, { type: 'capital', source: 'player', storeId: s.id, cash: START_CASH, note: 'Стартовые деньги' });
  // первая машина уже стоит у ларька: с неё начинается знакомство с игрой
  const first = [
    { productId: 'bread', qty: 14 },
    { productId: 'milk', qty: 10 },
    { productId: 'water', qty: 14 },
    { productId: 'coffee', qty: 10 },
    { productId: 'choco', qty: 8 },
    { productId: 'chips', qty: 8 },
  ];
  const order = createOrder(g, s, 'base', priceLines(g, 'base', first), 'player');
  order.arriveMinute = g.minute;
  order.waiting = true;
  return g;
}

export interface Condition {
  label: string;
  current: number;
  target: number;
  unit: '₽' | '%' | 'дн.';
  done: boolean;
}

const condition = (label: string, current: number, target: number, unit: Condition['unit']): Condition => ({
  label,
  current,
  target,
  unit,
  done: current >= target,
});

function revenueSince(g: Game, day: number): number {
  let sum = 0;
  for (let i = g.ops.length - 1; i >= 0 && g.ops[i].day >= day; i--) {
    if (g.ops[i].type === 'sale') sum += g.ops[i].cashDelta;
  }
  return sum;
}

export function nextStage(g: Game): { stage: NextStage; conditions: Condition[]; ready: boolean } | null {
  const main = g.stores[0];
  let conditions: Condition[];
  let stage: NextStage;
  if (g.stage === 'kiosk') {
    stage = 'shop';
    conditions = [
      condition('Отработать дней', g.day - 1, GROWTH.shop.days, 'дн.'),
      condition('Выручка за всё время', revenueSince(g, 1), GROWTH.shop.revenue, '₽'),
      condition('Свободные деньги в кассе', freeCash(main), GROWTH.shop.cost + GROWTH.shop.reserve, '₽'),
    ];
  } else if (g.stage === 'shop') {
    stage = 'network';
    conditions = [
      condition('Выручка за последние 7 дней', revenueSince(g, Math.max(1, g.day - 7)), GROWTH.network.weekRevenue, '₽'),
      condition('Доверие покупателей', Math.floor(main.adapt.loyalty), GROWTH.network.loyalty, '%'),
      condition('Свободные деньги в кассе', freeCash(main), GROWTH.network.cost + GROWTH.network.reserve, '₽'),
    ];
  } else {
    return null;
  }
  return { stage, conditions, ready: conditions.every((c) => c.done) };
}
type NextStage = 'shop' | 'network';

export function upgrade(g: Game): Result {
  const next = nextStage(g);
  if (!next) return { ok: false, reason: 'Это последний этап' };
  if (!next.ready) {
    const left = next.conditions.filter((c) => !c.done).map((c) => c.label.toLowerCase());
    return { ok: false, reason: `Ещё не выполнено: ${left.join(', ')}` };
  }
  const cost = GROWTH[next.stage].cost;
  const main = g.stores[0];
  post(g, {
    type: 'growth',
    source: 'player',
    storeId: main.id,
    cash: -cost,
    expense: cost,
    note: next.stage === 'shop' ? 'Ларёк перестроен в магазин' : 'Открыт офис торговой сети',
  });
  g.stage = next.stage;
  main.kind = 'shop';
  for (const s of g.stores) stockShelves(g, s);
  return { ok: true, value: undefined };
}

export const freeDistricts = (g: Game) => DISTRICTS.filter((d) => !g.stores.some((s) => s.district === d.id));

export function openBranch(g: Game, payerId: StoreId, districtId: string): Result<Store> {
  if (g.stage !== 'network') return { ok: false, reason: 'Филиалы открываются на этапе сети' };
  const d = freeDistricts(g).find((x) => x.id === districtId);
  if (!d) return { ok: false, reason: 'В этом районе уже есть ваш магазин' };
  const payer = getStore(g, payerId);
  const { cost, startCash } = GROWTH.branch;
  if (freeCash(payer) < cost + startCash) {
    return {
      ok: false,
      reason: `Нужно ${cost + startCash} ₽ свободных денег, в магазине «${payer.name}» ${freeCash(payer)} ₽`,
    };
  }
  post(g, { type: 'growth', source: 'player', storeId: payer.id, cash: -cost, expense: cost, note: `Открытие филиала «${d.name}»` });
  const branch = createStore(g, d.id, d.name, 'shop');
  const out = post(g, {
    type: 'transferOut',
    source: 'player',
    storeId: payer.id,
    cash: -startCash,
    pairId: g.ops.length + 2,
    note: `В магазин «${d.name}» на первые закупки`,
  });
  post(g, { type: 'transferIn', source: 'player', storeId: branch.id, cash: startCash, pairId: out.id, note: `Из магазина «${payer.name}»` });
  return { ok: true, value: branch };
}

/** Копирует правила одного магазина в другой, чтобы не настраивать каждый филиал с нуля. */
export function copyRules(g: Game, from: StoreId, to: StoreId): number {
  const target = getStore(g, to);
  const source = getStore(g, from).rules;
  for (const r of source) {
    target.rules = target.rules.filter((x) => x.productId !== r.productId);
    target.rules.push({ ...r, id: g.nextRuleId++, failedDay: 0 });
  }
  return source.length;
}
