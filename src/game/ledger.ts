import type { Game, Operation, OpSource, OpType, ProductId, Store, StoreId } from './types';

export interface DraftLine {
  productId: ProductId;
  qty: number;
  price: number;
  /** нужна только приходу без закупки: перемещение приносит себестоимость с собой */
  cost?: number;
}

export interface Draft {
  type: OpType;
  source: OpSource;
  storeId: StoreId;
  lines?: DraftLine[];
  fee?: number;
  expense?: number;
  cash?: number;
  pocket?: number;
  debt?: number;
  orderId?: number;
  pairId?: number;
  note?: string;
}

export class LedgerError extends Error {}

export function getStore(g: Game, id: StoreId): Store {
  const s = g.stores.find((x) => x.id === id);
  if (!s) throw new Error(`Нет магазина ${id}`);
  return s;
}

/**
 * Единственное место, где меняются деньги, остатки, долг и кошелёк игрока.
 * Сначала всё проверяем, потом применяем: операция проходит целиком или не проходит совсем.
 */
export function post(g: Game, d: Draft): Operation {
  const store = getStore(g, d.storeId);
  const cash = d.cash ?? 0;
  const pocket = d.pocket ?? 0;
  const debt = d.debt ?? 0;

  if (store.cash + cash < 0) throw new LedgerError('В кассе не хватает денег');
  if (g.pocket + pocket < 0) throw new LedgerError('В кошельке не хватает денег');
  if (store.debt + debt < 0) throw new LedgerError('Долг меньше этой суммы');

  const lines = (d.lines ?? []).map((l) => {
    const item = store.stock[l.productId];
    const before = item?.qty ?? 0;
    const after = before + l.qty;
    if (after < 0) throw new LedgerError('Такого количества товара нет на складе');
    let cost: number;
    if (l.qty >= 0) {
      cost = l.cost ?? l.qty * l.price;
    } else {
      // средняя себестоимость; последняя штука забирает остаток, поэтому рубли не теряются
      cost = after === 0 ? -item.value : -Math.round((item.value * -l.qty) / before);
    }
    return { productId: l.productId, qty: l.qty, price: l.price, cost, before, after };
  });
  if (new Set(lines.map((l) => l.productId)).size !== lines.length) {
    throw new LedgerError('Товар повторяется в одной операции');
  }

  for (const l of lines) {
    const item = (store.stock[l.productId] ??= { qty: 0, value: 0, price: 0 });
    item.qty = l.after;
    item.value += l.cost;
  }
  store.cash += cash;
  store.debt += debt;
  g.pocket += pocket;

  const op: Operation = {
    id: g.ops.length + 1,
    type: d.type,
    source: d.source,
    storeId: d.storeId,
    day: g.day,
    minute: g.minute,
    lines,
    fee: d.fee ?? 0,
    expense: d.expense ?? 0,
    cashDelta: cash,
    cashAfter: store.cash,
    pocketDelta: pocket,
    debtDelta: debt,
  };
  if (d.orderId !== undefined) op.orderId = d.orderId;
  if (d.pairId !== undefined) op.pairId = d.pairId;
  if (d.note) op.note = d.note;
  g.ops.push(op);
  return op;
}
