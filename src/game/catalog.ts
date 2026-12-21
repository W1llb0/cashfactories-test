import type { ProductId, Stage, StoreKind, SupplierId } from './types';

export interface Product {
  id: ProductId;
  name: string;
  /** винительный падеж для фраз "нет ..." */
  gen: string;
  category: 'food' | 'fresh' | 'drinks' | 'snacks' | 'home';
  cost: number;
  /** цена, к которой покупатели привыкли */
  refPrice: number;
  /** насколько часто спрашивают по сравнению с другими */
  weight: number;
  /** доля остатка, которая портится за ночь */
  spoil: number;
  from: Stage;
}

export const PRODUCTS: Product[] = [
  { id: 'bread', name: 'Хлеб', gen: 'хлеба', category: 'fresh', cost: 28, refPrice: 45, weight: 16, spoil: 0.06, from: 'kiosk' },
  { id: 'milk', name: 'Молоко', gen: 'молока', category: 'fresh', cost: 58, refPrice: 89, weight: 12, spoil: 0.05, from: 'kiosk' },
  { id: 'water', name: 'Вода', gen: 'воды', category: 'drinks', cost: 20, refPrice: 40, weight: 14, spoil: 0, from: 'kiosk' },
  { id: 'coffee', name: 'Кофе', gen: 'кофе', category: 'drinks', cost: 45, refPrice: 99, weight: 10, spoil: 0, from: 'kiosk' },
  { id: 'choco', name: 'Шоколад', gen: 'шоколада', category: 'snacks', cost: 52, refPrice: 85, weight: 9, spoil: 0, from: 'kiosk' },
  { id: 'chips', name: 'Чипсы', gen: 'чипсов', category: 'snacks', cost: 70, refPrice: 115, weight: 8, spoil: 0, from: 'kiosk' },
  { id: 'eggs', name: 'Яйца', gen: 'яиц', category: 'food', cost: 78, refPrice: 119, weight: 9, spoil: 0.02, from: 'shop' },
  { id: 'cheese', name: 'Сыр', gen: 'сыра', category: 'food', cost: 145, refPrice: 219, weight: 6, spoil: 0.02, from: 'shop' },
  { id: 'apples', name: 'Яблоки', gen: 'яблок', category: 'fresh', cost: 72, refPrice: 119, weight: 8, spoil: 0.05, from: 'shop' },
  { id: 'pasta', name: 'Макароны', gen: 'макарон', category: 'food', cost: 48, refPrice: 79, weight: 7, spoil: 0, from: 'shop' },
  { id: 'soap', name: 'Мыло', gen: 'мыла', category: 'home', cost: 40, refPrice: 75, weight: 4, spoil: 0, from: 'shop' },
  { id: 'lunch', name: 'Готовый обед', gen: 'обедов', category: 'fresh', cost: 130, refPrice: 229, weight: 7, spoil: 0.15, from: 'network' },
  { id: 'petfood', name: 'Корм для кошек', gen: 'корма', category: 'home', cost: 95, refPrice: 155, weight: 5, spoil: 0, from: 'network' },
  { id: 'flowers', name: 'Цветы', gen: 'цветов', category: 'home', cost: 210, refPrice: 390, weight: 3, spoil: 0.12, from: 'network' },
];

export const CATEGORY_NAMES: Record<Product['category'], string> = {
  food: 'Бакалея и сыр',
  fresh: 'Свежее',
  drinks: 'Напитки',
  snacks: 'Сладкое и снеки',
  home: 'Для дома',
};

const byId = new Map(PRODUCTS.map((p) => [p.id, p]));

export function product(id: ProductId): Product {
  const p = byId.get(id);
  if (!p) throw new Error(`Неизвестный товар ${id}`);
  return p;
}

const STAGE_LEVEL: Record<Stage, number> = { kiosk: 0, shop: 1, network: 2 };

export function assortment(stage: Stage): Product[] {
  return PRODUCTS.filter((p) => STAGE_LEVEL[p.from] <= STAGE_LEVEL[stage]);
}

export interface District {
  id: string;
  name: string;
  about: string;
  traffic: number;
  rent: number;
  taste: Partial<Record<Product['category'], number>>;
}

export const DISTRICTS: District[] = [
  { id: 'yard', name: 'Старый двор', about: 'Обычный двор, спрос ровный', traffic: 1, rent: 1, taste: {} },
  { id: 'station', name: 'Вокзал', about: 'Много людей, берут напитки и снеки, аренда дорогая', traffic: 1.3, rent: 1.45, taste: { drinks: 1.5, snacks: 1.4, home: 0.5 } },
  { id: 'campus', name: 'Студгородок', about: 'Любят снеки и свежее, аренда чуть ниже', traffic: 1.1, rent: 0.9, taste: { snacks: 1.7, fresh: 1.15, home: 0.6 } },
  { id: 'office', name: 'Деловой центр', about: 'Кофе и обеды, самая дорогая аренда', traffic: 1.25, rent: 1.6, taste: { drinks: 1.6, fresh: 1.3, food: 0.6 } },
  { id: 'newtown', name: 'Новостройки', about: 'Закупаются домой: бакалея, товары для дома', traffic: 1, rent: 0.8, taste: { food: 1.5, home: 1.5, snacks: 0.8 } },
];

export function district(id: string): District {
  const d = DISTRICTS.find((x) => x.id === id);
  if (!d) throw new Error(`Неизвестный район ${id}`);
  return d;
}

export const STORE_KINDS: Record<StoreKind, { visitors: number; capacity: number; rent: number; wage: number }> = {
  kiosk: { visitors: 46, capacity: 180, rent: 450, wage: 0 },
  shop: { visitors: 120, capacity: 900, rent: 1200, wage: 1500 },
};

export const SUPPLIERS: Record<SupplierId, { name: string; markup: number; fee: number; lead: number; about: string }> = {
  base: { name: 'Оптовая база', markup: 1, fee: 120, lead: 180, about: 'обычные цены, везёт 3 часа' },
  express: { name: 'Экспресс', markup: 1.12, fee: 60, lead: 45, about: 'на 12% дороже, везёт 45 минут' },
};

export const OPEN_MINUTE = 8 * 60;
export const CLOSE_MINUTE = 22 * 60;
export const STEP_MINUTES = 15;
export const STEPS_PER_DAY = (CLOSE_MINUTE - OPEN_MINUTE) / STEP_MINUTES;

export const START_CASH = 6000;
export const LOAN_SUM: Record<StoreKind, number> = { kiosk: 3000, shop: 12000 };
export const WHOLESALE_QTY = 40;
export const WHOLESALE_DISCOUNT = 0.07;

export const GROWTH = {
  // reserve: сколько должно остаться в кассе после оплаты, иначе новый магазин нечем заполнить
  shop: { days: 3, revenue: 15000, cost: 6000, reserve: 9000 },
  network: { weekRevenue: 90000, loyalty: 55, cost: 25000, reserve: 10000 },
  branch: { cost: 12000, startCash: 18000 },
};
