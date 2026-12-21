import type { OpSource, OpType, VisitOutcome } from '../game/types';

const nf = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 0 });
export const num = (n: number) => nf.format(n);
export const rub = (n: number) => `${nf.format(n)}\u00a0₽`;
export const signedRub = (n: number) => (n > 0 ? '+' : '') + rub(n);
export const signed = (n: number) => (n > 0 ? '+' : '') + nf.format(n);

export const clock = (minute: number) =>
  `${String(Math.floor(minute / 60)).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}`;
export const when = (day: number, minute: number) => `День ${day}, ${clock(minute)}`;

export function plural(n: number, one: string, few: string, many: string): string {
  const d = Math.abs(n) % 100;
  const u = d % 10;
  const word = d > 10 && d < 20 ? many : u === 1 ? one : u >= 2 && u <= 4 ? few : many;
  return `${num(n)}\u00a0${word}`;
}

export const OP_NAMES: Record<OpType, string> = {
  sale: 'Продажа',
  delivery: 'Поставка',
  writeoff: 'Списание',
  rent: 'Аренда',
  wage: 'Зарплата',
  growth: 'Развитие',
  withdraw: 'Забрали себе',
  invest: 'Внесли свои',
  transferOut: 'Отправили в другой магазин',
  transferIn: 'Получили из другого магазина',
  loan: 'Заём',
  debtPay: 'Возврат долга',
  capital: 'Стартовые деньги',
};

export const SOURCE_NAMES: Record<OpSource, string> = {
  player: 'вы',
  auto: 'автозаказ',
  customer: 'покупатель',
  calendar: 'по расписанию',
};

export const VISIT_NAMES: Record<VisitOutcome, string> = {
  bought: 'купил всё',
  partial: 'купил часть',
  noStock: 'не нашёл товар',
  tooPricey: 'дорого',
};
