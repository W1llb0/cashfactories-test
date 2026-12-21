import { useEffect, useMemo, useState } from 'react';
import { PRODUCTS, product } from '../game/catalog';
import type { Operation, OpSource, OpType } from '../game/types';
import { useSession } from '../session';
import { OP_NAMES, SOURCE_NAMES, clock, num, plural, rub, signed, signedRub } from './format';
import { Pager } from './parts';

export interface OpsFilter {
  query: string;
  storeId: string;
  type: OpType | 'all';
  source: OpSource | 'all';
  productId: string;
  from: number | null;
  to: number | null;
}

export const NO_FILTER: OpsFilter = { query: '', storeId: 'all', type: 'all', source: 'all', productId: 'all', from: null, to: null };

const PAGE = 50;

function matches(op: Operation, f: OpsFilter, q: string): boolean {
  if (f.storeId !== 'all' && op.storeId !== f.storeId) return false;
  if (f.type !== 'all' && op.type !== f.type) return false;
  if (f.source !== 'all' && op.source !== f.source) return false;
  if (f.from !== null && op.day < f.from) return false;
  if (f.to !== null && op.day > f.to) return false;
  if (f.productId !== 'all' && !op.lines.some((l) => l.productId === f.productId)) return false;
  if (!q) return true;
  return (
    String(op.id) === q ||
    OP_NAMES[op.type].toLowerCase().includes(q) ||
    (op.note?.toLowerCase().includes(q) ?? false) ||
    op.lines.some((l) => product(l.productId).name.toLowerCase().includes(q))
  );
}

function downloadCsv(ops: Operation[], storeName: (id: string) => string) {
  const head = ['Номер', 'День', 'Время', 'Магазин', 'Операция', 'Кто', 'Товар', 'Количество', 'Цена', 'Себестоимость', 'Остаток до', 'Остаток после', 'Касса до', 'Изменение кассы', 'Касса после', 'Себе', 'Долг', 'Расход', 'Примечание'];
  const rows: (string | number)[][] = [head];
  for (const op of ops) {
    // денежные суммы только в первой строке операции, чтобы колонку можно было просуммировать
    const lines = op.lines.length ? op.lines : [null];
    lines.forEach((l, i) => {
      rows.push([
        op.id, op.day, clock(op.minute), storeName(op.storeId), OP_NAMES[op.type], SOURCE_NAMES[op.source],
        l ? product(l.productId).name : '', l?.qty ?? '', l?.price ?? '', l?.cost ?? '', l?.before ?? '', l?.after ?? '',
        ...(i === 0 ? [op.cashAfter - op.cashDelta, op.cashDelta, op.cashAfter, op.pocketDelta, op.debtDelta, op.expense, op.note ?? ''] : ['', '', '', '', '', '', '']),
      ]);
    });
  }
  const text = rows.map((r) => r.map((c) => (/[;"\n]/.test(String(c)) ? `"${String(c).replace(/"/g, '""')}"` : c)).join(';')).join('\r\n');
  const url = URL.createObjectURL(new Blob(['\ufeff' + text], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = 'operations.csv';
  a.click();
  URL.revokeObjectURL(url);
}

export function OpsTab({ filter, onFilter }: { filter: OpsFilter; onFilter: (f: OpsFilter) => void }) {
  const s = useSession();
  const g = s.game;
  const [page, setPage] = useState(0);
  const [oldFirst, setOldFirst] = useState(false);
  const set = (patch: Partial<OpsFilter>) => onFilter({ ...filter, ...patch });
  useEffect(() => setPage(0), [filter, oldFirst]);

  const { list, income, outcome, units } = useMemo(() => {
    const q = filter.query.trim().toLowerCase();
    const list = g.ops.filter((op) => matches(op, filter, q));
    let income = 0;
    let outcome = 0;
    let units = 0;
    for (const op of list) {
      if (op.cashDelta > 0) income += op.cashDelta;
      else outcome += op.cashDelta;
      for (const l of op.lines) if (filter.productId === 'all' || l.productId === filter.productId) units += l.qty;
    }
    return { list, income, outcome, units };
  }, [g, g.ops.length, filter]);

  const pages = Math.max(1, Math.ceil(list.length / PAGE));
  const at = Math.min(page, pages - 1);
  const shown = oldFirst ? list.slice(at * PAGE, (at + 1) * PAGE) : list.slice(Math.max(0, list.length - (at + 1) * PAGE), list.length - at * PAGE).reverse();
  const storeName = (id: string) => g.stores.find((x) => x.id === id)?.name ?? id;
  const many = g.stores.length > 1;
  const active = JSON.stringify(filter) !== JSON.stringify(NO_FILTER);
  const dayValue = (v: string) => (v === '' ? null : Math.max(1, Number(v)));

  return (
    <div>
      <div className="toolbar">
        <input className="field grow" type="search" placeholder="Товар, номер или примечание" aria-label="Поиск по операциям" value={filter.query} onChange={(e) => set({ query: e.target.value })} />
        <select className="field" aria-label="Тип операции" value={filter.type} onChange={(e) => set({ type: e.target.value as OpsFilter['type'] })}>
          <option value="all">Все операции</option>
          {Object.entries(OP_NAMES).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
        </select>
        <select className="field" aria-label="Товар" value={filter.productId} onChange={(e) => set({ productId: e.target.value })}>
          <option value="all">Все товары</option>
          {PRODUCTS.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
        <select className="field" aria-label="Кто провёл" value={filter.source} onChange={(e) => set({ source: e.target.value as OpsFilter['source'] })}>
          <option value="all">Кто угодно</option>
          {Object.entries(SOURCE_NAMES).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
        </select>
        {many && (
          <select className="field" aria-label="Магазин" value={filter.storeId} onChange={(e) => set({ storeId: e.target.value })}>
            <option value="all">Все магазины</option>
            {g.stores.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
          </select>
        )}
        <span className="days">
          Дни с <input className="field num slim" type="number" min="1" max={g.day} aria-label="С какого дня" value={filter.from ?? ''} onChange={(e) => set({ from: dayValue(e.target.value) })} />
          по <input className="field num slim" type="number" min="1" max={g.day} aria-label="По какой день" value={filter.to ?? ''} onChange={(e) => set({ to: dayValue(e.target.value) })} />
        </span>
      </div>

      <div className="found">
        <p aria-live="polite">
          <b>{plural(list.length, 'операция', 'операции', 'операций')}</b>
          <span>пришло {rub(income)}</span>
          <span>ушло {rub(-outcome)}</span>
          <span>итог {signedRub(income + outcome)}</span>
          <span>товара {signed(units)} шт.</span>
        </p>
        <div className="row">
          {active && <button className="btn" onClick={() => onFilter(NO_FILTER)}>Сбросить фильтры</button>}
          <button className="btn" onClick={() => setOldFirst(!oldFirst)}>{oldFirst ? 'Сначала новые' : 'Сначала старые'}</button>
          <button className="btn" disabled={!list.length} onClick={() => downloadCsv(list, storeName)}>Скачать CSV</button>
        </div>
      </div>

      {!list.length ? (
        <p className="empty">Таких операций нет. Измените условия поиска.</p>
      ) : (
        <div className="table-wrap">
          <table className="ops">
            <thead>
              <tr>
                <th className="r">№</th>
                <th>Когда</th>
                {many && <th>Магазин</th>}
                <th>Операция</th>
                <th>Товары: было и стало</th>
                <th className="r">Деньги</th>
                <th className="r">Касса: было и стало</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((op) => (
                <tr key={op.id}>
                  <td className="r muted c-id">{op.id}</td>
                  <td className="c-when">{op.day} д. {clock(op.minute)}</td>
                  {many && <td className="c-store">{storeName(op.storeId)}</td>}
                  <td className="c-type">
                    <b>{OP_NAMES[op.type]}</b> <span className="muted">{SOURCE_NAMES[op.source]}</span>
                    {op.note && <small>{op.note}</small>}
                  </td>
                  <td className="c-lines">
                    {op.lines.map((l) => (
                      <span key={l.productId} className="op-line">
                        {product(l.productId).name} <b>{signed(l.qty)}</b>
                        {l.price > 0 && ` по ${l.price} ₽`} <span className="muted">({l.before} → {l.after})</span>
                      </span>
                    ))}
                    {op.fee > 0 && <span className="op-line">Доставка {rub(op.fee)}</span>}
                    {op.debtDelta !== 0 && <span className="op-line">Долг {signedRub(op.debtDelta)}</span>}
                    {op.pocketDelta !== 0 && <span className="op-line">Кошелёк {signedRub(op.pocketDelta)}</span>}
                  </td>
                  <td className={`r c-cash ${op.cashDelta > 0 ? 'plus' : op.cashDelta < 0 ? 'minus' : ''}`}>{op.cashDelta ? signedRub(op.cashDelta) : '0 ₽'}</td>
                  <td className="r c-after">{num(op.cashAfter - op.cashDelta)} → {num(op.cashAfter)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Pager page={at} pages={pages} onPage={setPage} />
    </div>
  );
}
