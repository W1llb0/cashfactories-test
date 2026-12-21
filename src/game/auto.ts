import { SUPPLIERS } from './catalog';
import { forecast } from './demand';
import { getStore } from './ledger';
import { createOrder, fitToBudget, freeCash, freeSpace, linesSum, onWay, priceLines } from './orders';
import type { AutoLogEntry, Game, Result, Rule, Store, StoreId, SupplierId } from './types';

const AUTO_LOG_LIMIT = 3000;

export type RuleInput = Omit<Rule, 'id' | 'failedDay'>;

export function saveRule(g: Game, storeId: StoreId, input: RuleInput): Result<Rule> {
  const whole = (n: number, min: number, max: number) => Number.isInteger(n) && n >= min && n <= max;
  if (!whole(input.threshold, 0, 500)) return { ok: false, reason: 'Порог: целое число от 0 до 500' };
  if (input.mode === 'fixed' && !whole(input.qty, 1, 500)) return { ok: false, reason: 'Количество: целое число от 1 до 500' };
  if (input.mode === 'forecast' && !whole(input.days, 1, 14)) return { ok: false, reason: 'Запас: от 1 до 14 дней' };
  const store = getStore(g, storeId);
  const existing = store.rules.find((r) => r.productId === input.productId);
  if (existing) {
    Object.assign(existing, input, { failedDay: 0 });
    return { ok: true, value: existing };
  }
  const rule: Rule = { ...input, id: g.nextRuleId++, failedDay: 0 };
  store.rules.push(rule);
  return { ok: true, value: rule };
}

export function removeRule(g: Game, storeId: StoreId, ruleId: number): void {
  const store = getStore(g, storeId);
  store.rules = store.rules.filter((r) => r.id !== ruleId);
}

export function wantedQty(g: Game, s: Store, r: Rule): number {
  if (r.mode === 'fixed') return r.qty;
  const have = s.stock[r.productId].qty + onWay(s, r.productId);
  return Math.max(1, Math.ceil(forecast(g, s, r.productId) * r.days) - have);
}

/** Проверяет правила магазина. Товары одного поставщика едут одним заказом, чтобы не платить за доставку дважды. */
export function runRules(g: Game, s: Store): void {
  const due = s.rules.filter(
    (r) => r.enabled && s.stock[r.productId].qty + onWay(s, r.productId) <= r.threshold,
  );
  if (!due.length) return;

  for (const supplier of Object.keys(SUPPLIERS) as SupplierId[]) {
    const rules = due.filter((r) => r.supplier === supplier);
    if (!rules.length) continue;

    const wants = rules.map((r) => ({ productId: r.productId, qty: wantedQty(g, s, r) }));
    const units = wants.reduce((n, w) => n + w.qty, 0);
    const space = freeSpace(s);
    const fits = units <= space ? wants : wants.map((w) => ({ ...w, qty: Math.floor((w.qty * space) / units) }));
    const priced = priceLines(g, supplier, fits);
    const budget = freeCash(s) - SUPPLIERS[supplier].fee;
    const lines = budget > 0 ? fitToBudget(priced, budget) : [];
    const order = lines.length ? createOrder(g, s, supplier, lines, 'auto') : undefined;

    rules.forEach((r, i) => {
      const line = lines.find((l) => l.productId === r.productId);
      if (!line && r.failedDay === g.day) return;
      const entry: AutoLogEntry = {
        id: g.nextAutoLogId++,
        day: g.day,
        minute: g.minute,
        storeId: s.id,
        ruleId: r.id,
        productId: r.productId,
        threshold: r.threshold,
        stock: s.stock[r.productId].qty,
        onWay: onWay(s, r.productId) - (line?.qty ?? 0),
        wanted: wants[i].qty,
        ordered: line?.qty ?? 0,
        sum: line ? line.qty * line.price : 0,
      };
      if (line) entry.orderId = order!.id;
      else r.failedDay = g.day;
      if (entry.ordered < entry.wanted) {
        const cutBySpace = fits[i].qty < wants[i].qty;
        const cutByMoney = linesSum(priced) > budget;
        entry.reason = [cutBySpace && 'мало места на складе', cutByMoney && 'не хватило свободных денег']
          .filter(Boolean)
          .join(', ');
      }
      g.autoLog.push(entry);
    });
  }
  if (g.autoLog.length > AUTO_LOG_LIMIT) g.autoLog.splice(0, g.autoLog.length - AUTO_LOG_LIMIT);
}
