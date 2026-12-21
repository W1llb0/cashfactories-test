export type ProductId = string;
export type StoreId = string;
export type StoreKind = 'kiosk' | 'shop';
export type Stage = 'kiosk' | 'shop' | 'network';
export type SupplierId = 'base' | 'express';

export type OpType =
  | 'capital'
  | 'delivery'
  | 'sale'
  | 'writeoff'
  | 'rent'
  | 'wage'
  | 'growth'
  | 'withdraw'
  | 'invest'
  | 'transferOut'
  | 'transferIn'
  | 'loan'
  | 'debtPay';

export type OpSource = 'player' | 'auto' | 'customer' | 'calendar';

/** Строка операции по одному товару. qty со знаком: плюс приход, минус расход. */
export interface OpLine {
  productId: ProductId;
  qty: number;
  /** цена за штуку: продажная для продажи, закупочная для поставки */
  price: number;
  /** на сколько изменилась стоимость запаса по себестоимости (со знаком) */
  cost: number;
  before: number;
  after: number;
}

export interface Operation {
  id: number;
  type: OpType;
  source: OpSource;
  storeId: StoreId;
  day: number;
  minute: number;
  lines: OpLine[];
  /** доставка, входит в cashDelta поставки */
  fee: number;
  /** расход периода, начисленный этой операцией (аренда, зарплата, доставка, развитие) */
  expense: number;
  cashDelta: number;
  cashAfter: number;
  pocketDelta: number;
  debtDelta: number;
  /** номер заказа, по которому пришла поставка */
  orderId?: number;
  /** парная операция при перемещении между магазинами */
  pairId?: number;
  note?: string;
}

export interface StockItem {
  qty: number;
  /** себестоимость всего остатка, целые рубли */
  value: number;
  price: number;
}

export interface OrderLine {
  productId: ProductId;
  qty: number;
  price: number;
}

export interface Order {
  id: number;
  storeId: StoreId;
  supplier: SupplierId;
  source: 'player' | 'auto';
  lines: OrderLine[];
  goods: number;
  fee: number;
  placedDay: number;
  placedMinute: number;
  arriveDay: number;
  arriveMinute: number;
  waiting: boolean;
}

export interface Rule {
  id: number;
  productId: ProductId;
  /** срабатывает, когда остаток вместе с едущим товаром не больше порога */
  threshold: number;
  mode: 'fixed' | 'forecast';
  /** сколько заказать в режиме fixed */
  qty: number;
  /** на сколько дней хватит заказа в режиме forecast */
  days: number;
  supplier: SupplierId;
  enabled: boolean;
  /** день, за который уже записана неудача, чтобы не писать её каждые 15 минут */
  failedDay: number;
}

export interface AutoLogEntry {
  id: number;
  day: number;
  minute: number;
  storeId: StoreId;
  ruleId: number;
  productId: ProductId;
  threshold: number;
  stock: number;
  onWay: number;
  wanted: number;
  ordered: number;
  sum: number;
  orderId?: number;
  reason?: string;
  /** заполняется, когда заказ принят */
  delivery?: { opId: number; day: number; minute: number; before: number; after: number };
}

export interface DayStat {
  asked: number;
  sold: number;
  noStock: number;
  tooPricey: number;
}

export interface Adaptation {
  /** индекс спроса по товарам, 1 = как в начале */
  demand: Record<ProductId, number>;
  /** сглаженный спрос в штуках за день, null пока нет данных */
  daily: Record<ProductId, number | null>;
  /** доверие покупателей, 0..100 */
  loyalty: number;
}

export interface AdaptSettings {
  enabled: boolean;
  /** доля нового дня в сглаживании, 0.05..0.6 */
  rate: number;
}

export interface AdaptLogItem extends DayStat {
  productId: ProductId;
  demandBefore: number;
  demandAfter: number;
  dailyAfter: number;
}

export interface AdaptLogEntry {
  day: number;
  storeId: StoreId;
  visitors: number;
  happy: number;
  loyaltyBefore: number;
  loyaltyAfter: number;
  items: AdaptLogItem[];
}

export interface Store {
  id: StoreId;
  name: string;
  district: string;
  kind: StoreKind;
  openedDay: number;
  cash: number;
  debt: number;
  stock: Record<ProductId, StockItem>;
  orders: Order[];
  rules: Rule[];
  adapt: Adaptation;
  today: { visitors: number; happy: number; products: Record<ProductId, DayStat> };
}

export interface Game {
  version: number;
  rng: number;
  day: number;
  minute: number;
  stage: Stage;
  stores: Store[];
  /** деньги, которые игрок забрал себе */
  pocket: number;
  ops: Operation[];
  autoLog: AutoLogEntry[];
  adaptLog: AdaptLogEntry[];
  adaptSettings: AdaptSettings;
  nextOrderId: number;
  nextRuleId: number;
  nextAutoLogId: number;
}

export type Result<T = undefined> = { ok: true; value: T } | { ok: false; reason: string };

export type VisitOutcome = 'bought' | 'partial' | 'noStock' | 'tooPricey';

export interface Visit {
  storeId: StoreId;
  outcome: VisitOutcome;
  sum: number;
  bought: ProductId[];
  missed: ProductId[];
}
