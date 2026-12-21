import {
  CLOSE_MINUTE,
  LOAN_SUM,
  OPEN_MINUTE,
  STORE_KINDS,
  SUPPLIERS,
  WHOLESALE_DISCOUNT,
  WHOLESALE_QTY,
  product,
} from './catalog';
import { getStore, post } from './ledger';
import type { Game, Operation, Order, OrderLine, ProductId, Result, Store, StoreId, SupplierId } from './types';

export const orderTotal = (o: Pick<Order, 'goods' | 'fee'>) => o.goods + o.fee;
export const reserved = (s: Store) => s.orders.reduce((sum, o) => sum + orderTotal(o), 0);
/** Свободные деньги: касса минус то, что уже обещано поставщикам. */
export const freeCash = (s: Store) => Math.max(0, s.cash - reserved(s));

export const stockUnits = (s: Store) => Object.values(s.stock).reduce((n, i) => n + i.qty, 0);
export const stockValue = (s: Store) => Object.values(s.stock).reduce((n, i) => n + i.value, 0);
export const onWayUnits = (s: Store) =>
  s.orders.reduce((n, o) => n + o.lines.reduce((m, l) => m + l.qty, 0), 0);
export const onWay = (s: Store, id: ProductId) =>
  s.orders.reduce((n, o) => n + (o.lines.find((l) => l.productId === id)?.qty ?? 0), 0);
export const freeSpace = (s: Store) =>
  Math.max(0, STORE_KINDS[s.kind].capacity - stockUnits(s) - onWayUnits(s));

export function buyPrice(g: Game, supplier: SupplierId, id: ProductId, qty: number): number {
  const wholesale = g.stage !== 'kiosk' && qty >= WHOLESALE_QTY ? 1 - WHOLESALE_DISCOUNT : 1;
  return Math.round(product(id).cost * SUPPLIERS[supplier].markup * wholesale);
}

export function priceLines(
  g: Game,
  supplier: SupplierId,
  want: { productId: ProductId; qty: number }[],
): OrderLine[] {
  return want
    .filter((w) => w.qty > 0)
    .map((w) => ({ ...w, price: buyPrice(g, supplier, w.productId, w.qty) }));
}

export const linesSum = (lines: OrderLine[]) => lines.reduce((n, l) => n + l.qty * l.price, 0);

/** Ужимает количества пропорционально, чтобы уложиться в сумму. Цена за штуку не меняется. */
export function fitToBudget(lines: OrderLine[], budget: number): OrderLine[] {
  const total = linesSum(lines);
  if (total <= budget) return lines;
  const k = Math.max(0, budget) / total;
  const cut = lines.map((l) => ({ ...l, qty: Math.floor(l.qty * k) }));
  let left = budget - linesSum(cut);
  for (const [i, l] of cut.entries()) {
    const extra = Math.min(Math.floor(left / l.price), lines[i].qty - l.qty);
    if (extra > 0) {
      l.qty += extra;
      left -= extra * l.price;
    }
  }
  return cut.filter((l) => l.qty > 0);
}

export function createOrder(
  g: Game,
  store: Store,
  supplier: SupplierId,
  lines: OrderLine[],
  source: Order['source'],
): Order {
  const { lead, fee } = SUPPLIERS[supplier];
  let arriveDay = g.day;
  let arriveMinute = g.minute + lead;
  if (arriveMinute >= CLOSE_MINUTE) {
    arriveDay++;
    arriveMinute = OPEN_MINUTE;
  }
  const order: Order = {
    id: g.nextOrderId++,
    storeId: store.id,
    supplier,
    source,
    lines,
    goods: linesSum(lines),
    fee,
    placedDay: g.day,
    placedMinute: g.minute,
    arriveDay,
    arriveMinute,
    waiting: false,
  };
  store.orders.push(order);
  return order;
}

export function placeOrder(
  g: Game,
  storeId: StoreId,
  supplier: SupplierId,
  want: { productId: ProductId; qty: number }[],
): Result<Order> {
  const store = getStore(g, storeId);
  if (want.some((w) => !Number.isInteger(w.qty) || w.qty < 0)) {
    return { ok: false, reason: 'Количество должно быть целым числом' };
  }
  const lines = priceLines(g, supplier, want);
  if (!lines.length) return { ok: false, reason: 'Добавьте в заказ хотя бы один товар' };
  const units = lines.reduce((n, l) => n + l.qty, 0);
  if (units > freeSpace(store)) {
    return { ok: false, reason: `Не поместится: места на ${freeSpace(store)} шт., в заказе ${units} шт.` };
  }
  const total = linesSum(lines) + SUPPLIERS[supplier].fee;
  const free = freeCash(store);
  if (total > free) {
    const held = reserved(store);
    const why = held > 0 ? ` В кассе ${store.cash} ₽, из них ${held} ₽ ждут другие поставки.` : '';
    return {
      ok: false,
      reason: `Не хватает ${total - free} ₽. Заказ стоит ${total} ₽, свободно ${free} ₽.${why} Уменьшите заказ или сначала продайте товар.`,
    };
  }
  return { ok: true, value: createOrder(g, store, supplier, lines, 'player') };
}

/** Приёмка. Только здесь запас растёт и деньги уходят поставщику. */
export function acceptOrder(g: Game, storeId: StoreId, orderId: number, partial = false): Result<Operation> {
  const store = getStore(g, storeId);
  const order = store.orders.find((o) => o.id === orderId);
  if (!order) return { ok: false, reason: 'Этой поставки уже нет' };
  if (!order.waiting) return { ok: false, reason: 'Машина ещё в пути' };

  let lines = order.lines;
  const total = orderTotal(order);
  if (total > store.cash) {
    if (!partial) {
      return {
        ok: false,
        reason: `Не хватает ${total - store.cash} ₽: поставка стоит ${total} ₽, в кассе ${store.cash} ₽. Можно принять часть, внести свои деньги или отказаться.`,
      };
    }
    lines = fitToBudget(order.lines, store.cash - order.fee);
    if (!lines.length) return { ok: false, reason: 'Денег не хватит даже на одну штуку с доставкой' };
  }

  const goods = linesSum(lines);
  const op = post(g, {
    type: 'delivery',
    source: order.source,
    storeId,
    lines: lines.map((l) => ({ productId: l.productId, qty: l.qty, price: l.price })),
    fee: order.fee,
    expense: order.fee,
    cash: -(goods + order.fee),
    orderId: order.id,
    note: lines === order.lines ? undefined : 'Принята часть заказа, на остальное не хватило денег',
  });
  store.orders = store.orders.filter((o) => o.id !== orderId);

  for (const entry of g.autoLog) {
    if (entry.orderId !== orderId) continue;
    const line = op.lines.find((l) => l.productId === entry.productId);
    if (line) entry.delivery = { opId: op.id, day: op.day, minute: op.minute, before: line.before, after: line.after };
    else entry.reason = 'При приёмке денег на этот товар не хватило';
  }
  return { ok: true, value: op };
}

export function refuseOrder(g: Game, storeId: StoreId, orderId: number): Result {
  const store = getStore(g, storeId);
  if (!store.orders.some((o) => o.id === orderId)) return { ok: false, reason: 'Этой поставки уже нет' };
  store.orders = store.orders.filter((o) => o.id !== orderId);
  for (const entry of g.autoLog) {
    if (entry.orderId === orderId) entry.reason = 'Вы отказались от поставки';
  }
  return { ok: true, value: undefined };
}

export function setPrice(g: Game, storeId: StoreId, id: ProductId, price: number): Result {
  if (!Number.isInteger(price) || price < 1 || price > 9999) {
    return { ok: false, reason: 'Цена должна быть целым числом от 1 до 9999 ₽' };
  }
  getStore(g, storeId).stock[id].price = price;
  return { ok: true, value: undefined };
}

const badSum = (sum: number) => !Number.isInteger(sum) || sum <= 0;

export function withdraw(g: Game, storeId: StoreId, sum: number): Result {
  const store = getStore(g, storeId);
  if (badSum(sum)) return { ok: false, reason: 'Введите сумму целым числом больше нуля' };
  if (sum > freeCash(store)) {
    return { ok: false, reason: `Можно забрать не больше ${freeCash(store)} ₽: остальное нужно на заказанные поставки` };
  }
  post(g, { type: 'withdraw', source: 'player', storeId, cash: -sum, pocket: sum });
  return { ok: true, value: undefined };
}

export function invest(g: Game, storeId: StoreId, sum: number): Result {
  if (badSum(sum)) return { ok: false, reason: 'Введите сумму целым числом больше нуля' };
  if (sum > g.pocket) return { ok: false, reason: `В кошельке только ${g.pocket} ₽` };
  post(g, { type: 'invest', source: 'player', storeId, cash: sum, pocket: -sum });
  return { ok: true, value: undefined };
}

/** Заём доступен, только если продавать нечего и купить не на что. Иначе игру можно было бы закончить тупиком. */
export const canLoan = (g: Game, s: Store) => s.cash + g.pocket < 1500 && stockValue(s) < 1000;

export function takeLoan(g: Game, storeId: StoreId): Result {
  const store = getStore(g, storeId);
  if (!canLoan(g, store)) return { ok: false, reason: 'Заём дают, только когда касса и полки почти пусты' };
  post(g, { type: 'loan', source: 'player', storeId, cash: LOAN_SUM[store.kind], debt: LOAN_SUM[store.kind] });
  return { ok: true, value: undefined };
}

export function payDebt(g: Game, storeId: StoreId, sum: number): Result {
  const store = getStore(g, storeId);
  if (badSum(sum)) return { ok: false, reason: 'Введите сумму целым числом больше нуля' };
  if (sum > store.debt) return { ok: false, reason: `Долг меньше: ${store.debt} ₽` };
  if (sum > freeCash(store)) return { ok: false, reason: `Свободно только ${freeCash(store)} ₽` };
  post(g, { type: 'debtPay', source: 'player', storeId, cash: -sum, debt: -sum });
  return { ok: true, value: undefined };
}

export function transferGoods(g: Game, from: StoreId, to: StoreId, id: ProductId, qty: number): Result {
  const a = getStore(g, from);
  const b = getStore(g, to);
  if (from === to) return { ok: false, reason: 'Выберите два разных магазина' };
  if (badSum(qty)) return { ok: false, reason: 'Количество должно быть целым числом больше нуля' };
  if (qty > a.stock[id].qty) return { ok: false, reason: `В магазине «${a.name}» только ${a.stock[id].qty} шт.` };
  if (qty > freeSpace(b)) return { ok: false, reason: `В магазине «${b.name}» места на ${freeSpace(b)} шт.` };
  const out = post(g, {
    type: 'transferOut',
    source: 'player',
    storeId: from,
    lines: [{ productId: id, qty: -qty, price: 0 }],
    pairId: g.ops.length + 2,
    note: `В магазин «${b.name}»`,
  });
  post(g, {
    type: 'transferIn',
    source: 'player',
    storeId: to,
    lines: [{ productId: id, qty, price: 0, cost: -out.lines[0].cost }],
    pairId: out.id,
    note: `Из магазина «${a.name}»`,
  });
  return { ok: true, value: undefined };
}

export function transferCash(g: Game, from: StoreId, to: StoreId, sum: number): Result {
  const a = getStore(g, from);
  const b = getStore(g, to);
  if (from === to) return { ok: false, reason: 'Выберите два разных магазина' };
  if (badSum(sum)) return { ok: false, reason: 'Введите сумму целым числом больше нуля' };
  if (sum > freeCash(a)) return { ok: false, reason: `В магазине «${a.name}» свободно ${freeCash(a)} ₽` };
  const out = post(g, {
    type: 'transferOut',
    source: 'player',
    storeId: from,
    cash: -sum,
    pairId: g.ops.length + 2,
    note: `В магазин «${b.name}»`,
  });
  post(g, { type: 'transferIn', source: 'player', storeId: to, cash: sum, pairId: out.id, note: `Из магазина «${a.name}»` });
  return { ok: true, value: undefined };
}
