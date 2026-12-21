import { useMemo, useState } from 'react';
import { CATEGORY_NAMES, STORE_KINDS, SUPPLIERS, assortment, product, type Product } from '../game/catalog';
import { forecast } from '../game/demand';
import {
  acceptOrder,
  buyPrice,
  freeCash,
  freeSpace,
  linesSum,
  onWay,
  orderTotal,
  placeOrder,
  priceLines,
  refuseOrder,
  reserved,
  setPrice,
  stockUnits,
} from '../game/orders';
import type { Order, ProductId, Store, SupplierId } from '../game/types';
import { session, useSession } from '../session';
import { clock, num, plural, rub } from './format';
import { GoodsIcon } from './icons';
import { NumberField, Segmented } from './parts';

type StockFilter = 'all' | 'low' | 'none' | 'way';
type SortKey = 'name' | 'qty' | 'way' | 'buy' | 'price' | 'markup' | 'sold' | 'forecast' | 'value';

interface Row {
  p: Product;
  qty: number;
  way: number;
  buy: number;
  price: number;
  markup: number;
  sold: number;
  forecast: number;
  value: number;
}

const COLUMNS: { key: SortKey; label: string }[] = [
  { key: 'name', label: 'Товар' },
  { key: 'qty', label: 'Остаток' },
  { key: 'way', label: 'Едет' },
  { key: 'buy', label: 'Закупка' },
  { key: 'price', label: 'Цена' },
  { key: 'markup', label: 'Наценка' },
  { key: 'sold', label: 'Продано сегодня' },
  { key: 'forecast', label: 'Спрос в день' },
  { key: 'value', label: 'Стоимость запаса' },
];

function change(store: Store, id: ProductId, price: number) {
  session.act((g) => setPrice(g, store.id, id, price));
}

function PriceTag({ store, row }: { store: Store; row: Row }) {
  const ratio = row.price / row.p.refPrice;
  const hint = ratio > 1.15 ? 'дороже привычного' : ratio < 0.9 ? 'дешевле привычного' : `привычная ${row.p.refPrice} ₽`;
  return (
    <div className="tag">
      <span className="tag-name">{row.p.name}</span>
      <div className="tag-price">
        <button aria-label={`Снизить цену: ${row.p.name}`} onClick={() => change(store, row.p.id, row.price - 1)}>-</button>
        <NumberField label={`Цена: ${row.p.name}`} value={row.price} min={1} max={9999} onChange={(n) => change(store, row.p.id, n)} />
        <span aria-hidden="true">₽</span>
        <button aria-label={`Поднять цену: ${row.p.name}`} onClick={() => change(store, row.p.id, row.price + 1)}>+</button>
      </div>
      <span className="tag-hint">{hint}</span>
    </div>
  );
}

function QtyStepper({ name, value, onChange }: { name: string; value: number; onChange: (n: number) => void }) {
  return (
    <div className="stepper">
      <button aria-label={`Меньше в заказ: ${name}`} disabled={!value} onClick={() => onChange(Math.max(0, value - 5))}>-5</button>
      <NumberField label={`В заказ: ${name}`} value={value} max={999} onChange={onChange} />
      <button aria-label={`Больше в заказ: ${name}`} onClick={() => onChange(value + 5)}>+5</button>
    </div>
  );
}

function Incoming({ store, order }: { store: Store; order: Order }) {
  const g = useSession().game;
  const total = orderTotal(order);
  const lack = total - store.cash;
  return (
    <li className={order.waiting ? 'incoming here' : 'incoming'}>
      <div>
        <strong>
          Заказ №{order.id}
          {order.source === 'auto' && ', автозаказ'}
        </strong>
        <p>{order.lines.map((l) => `${product(l.productId).name} ${l.qty}`).join(', ')}</p>
        <p>
          {rub(order.goods)} за товар и {rub(order.fee)} за доставку.{' '}
          {order.waiting ? 'Машина у входа.' : `Приедет ${order.arriveDay > g.day ? 'завтра ' : ''}в ${clock(order.arriveMinute)}.`}
        </p>
        {order.waiting && lack > 0 && (
          <p className="warn">Не хватает {rub(lack)}. Продайте что-нибудь, внесите свои деньги или примите часть.</p>
        )}
      </div>
      <div className="row">
        {order.waiting && lack <= 0 && (
          <button className="btn primary" onClick={() => session.act((x) => acceptOrder(x, store.id, order.id), (op) => `Поставка принята: касса ${rub(op.cashDelta)}, на полках ${plural(op.lines.reduce((n, l) => n + l.qty, 0), 'новый товар', 'новых товара', 'новых товаров')}`)}>
            Принять за {rub(total)}
          </button>
        )}
        {order.waiting && lack > 0 && (
          <button className="btn primary" onClick={() => session.act((x) => acceptOrder(x, store.id, order.id, true), (op) => `Принята часть заказа, касса ${rub(op.cashDelta)}`)}>
            Принять на что хватит
          </button>
        )}
        <button className="btn" onClick={() => session.act((x) => refuseOrder(x, store.id, order.id), 'Заказ отменён, деньги не списаны')}>
          {order.waiting ? 'Отказаться' : 'Отменить'}
        </button>
      </div>
    </li>
  );
}

export function ShelfTab({ store }: { store: Store }) {
  const s = useSession();
  const g = s.game;
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<StockFilter>('all');
  const [category, setCategory] = useState<'all' | Product['category']>('all');
  const [view, setView] = useState<'shelf' | 'table'>('shelf');
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: 'name', dir: 1 });
  const [supplier, setSupplier] = useState<SupplierId>('base');
  const [carts, setCarts] = useState<Record<string, Record<ProductId, number>>>({});
  const cart = carts[store.id] ?? {};
  const setQty = (id: ProductId, qty: number) =>
    setCarts((all) => ({ ...all, [store.id]: { ...(all[store.id] ?? {}), [id]: Math.min(999, qty) } }));

  const goods = assortment(g.stage);
  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    const all = goods.map((p): Row => {
      const item = store.stock[p.id];
      const buy = buyPrice(g, 'base', p.id, 1);
      return {
        p,
        qty: item.qty,
        way: onWay(store, p.id),
        buy,
        price: item.price,
        markup: Math.round((item.price / buy - 1) * 100),
        sold: store.today.products[p.id]?.sold ?? 0,
        forecast: forecast(g, store, p.id),
        value: item.value,
      };
    });
    return all
      .filter((r) => !q || r.p.name.toLowerCase().includes(q))
      .filter((r) => category === 'all' || r.p.category === category)
      .filter((r) =>
        filter === 'low' ? r.qty > 0 && r.qty < r.forecast : filter === 'none' ? r.qty === 0 : filter === 'way' ? r.way > 0 : true,
      )
      .sort((a, b) =>
        view === 'shelf' ? 0 : sort.key === 'name' ? a.p.name.localeCompare(b.p.name, 'ru') * sort.dir : (a[sort.key] - b[sort.key]) * sort.dir,
      );
  }, [s.rev, store, query, category, filter, view, sort]);

  const want = goods.map((p) => ({ productId: p.id, qty: cart[p.id] ?? 0 }));
  const lines = priceLines(g, supplier, want);
  const units = lines.reduce((n, l) => n + l.qty, 0);
  const total = lines.length ? linesSum(lines) + SUPPLIERS[supplier].fee : 0;
  const free = freeCash(store);
  const space = freeSpace(store);

  const send = () => {
    const ok = session.act(
      (x) => placeOrder(x, store.id, supplier, want),
      (o) => `Заказ на ${rub(orderTotal(o))} отправлен. Приедет ${o.arriveDay > g.day ? 'завтра ' : ''}в ${clock(o.arriveMinute)}, деньги спишутся при приёмке`,
    );
    if (ok) setCarts((all) => ({ ...all, [store.id]: {} }));
  };

  /** Добавляет в заказ столько, чтобы хватило на два дня */
  const fillUp = () => {
    for (const p of goods) {
      const need = Math.ceil(forecast(g, store, p.id) * 2) - store.stock[p.id].qty - onWay(store, p.id);
      setQty(p.id, Math.max(0, need));
    }
  };

  return (
    <div className="with-side">
      <div>
        <div className="toolbar">
          <input className="field grow" type="search" placeholder="Найти товар" aria-label="Найти товар" value={query} onChange={(e) => setQuery(e.target.value)} />
          <select className="field" aria-label="Наличие" value={filter} onChange={(e) => setFilter(e.target.value as StockFilter)}>
            <option value="all">Любое наличие</option>
            <option value="low">Меньше чем на день</option>
            <option value="none">Закончились</option>
            <option value="way">Уже едут</option>
          </select>
          <select className="field" aria-label="Категория" value={category} onChange={(e) => setCategory(e.target.value as typeof category)}>
            <option value="all">Все категории</option>
            {Object.entries(CATEGORY_NAMES).map(([id, name]) => (
              <option key={id} value={id}>{name}</option>
            ))}
          </select>
          <Segmented label="Вид" value={view} onChange={setView} options={[{ value: 'shelf', label: 'Полка' }, { value: 'table', label: 'Таблица' }]} />
        </div>

        {!rows.length && (
          <p className="empty">
            По этим условиям товаров нет.{' '}
            <button className="link" onClick={() => { setQuery(''); setFilter('all'); setCategory('all'); }}>Показать все</button>
          </p>
        )}

        {view === 'shelf' ? (
          <div className="shelf">
            {rows.map((r) => (
              <article key={r.p.id} className={r.qty === 0 ? 'slot out' : 'slot'}>
                <div className="slot-top">
                  <GoodsIcon id={r.p.id} size={64} />
                  <div className="slot-qty">
                    <b>{r.qty}</b>
                    <span>{r.qty === 0 ? 'закончился' : r.qty < r.forecast ? 'мало' : 'шт.'}</span>
                    {r.way > 0 && <span>едет {r.way}</span>}
                  </div>
                </div>
                <div className="board" />
                <PriceTag store={store} row={r} />
                <p className="slot-info">
                  Берут около {num(r.forecast)} в день, закупка {rub(buyPrice(g, supplier, r.p.id, Math.max(1, cart[r.p.id] ?? 0)))}
                </p>
                <QtyStepper name={r.p.name} value={cart[r.p.id] ?? 0} onChange={(n) => setQty(r.p.id, n)} />
              </article>
            ))}
          </div>
        ) : (
          rows.length > 0 && (
            <div className="table-wrap">
              <table className="goods">
                <thead>
                  <tr>
                    {COLUMNS.map((c) => (
                      <th key={c.key} className={c.key === 'name' ? '' : 'r'} aria-sort={sort.key === c.key ? (sort.dir === 1 ? 'ascending' : 'descending') : 'none'}>
                        <button onClick={() => setSort((o) => ({ key: c.key, dir: o.key === c.key ? (-o.dir as 1 | -1) : c.key === 'name' ? 1 : -1 }))}>
                          {c.label}
                          {sort.key === c.key && <span aria-hidden="true">{sort.dir === 1 ? ' ▲' : ' ▼'}</span>}
                        </button>
                      </th>
                    ))}
                    <th className="r">В заказ</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.p.id}>
                      <td><span className="with-icon"><GoodsIcon id={r.p.id} size={24} />{r.p.name}</span></td>
                      <td className="r">{r.qty}</td>
                      <td className="r">{r.way || ''}</td>
                      <td className="r">{rub(r.buy)}</td>
                      <td className="r"><NumberField className="slim" label={`Цена: ${r.p.name}`} value={r.price} min={1} max={9999} onChange={(n) => change(store, r.p.id, n)} /></td>
                      <td className="r">{r.markup}%</td>
                      <td className="r">{r.sold}</td>
                      <td className="r">{num(r.forecast)}</td>
                      <td className="r">{rub(r.value)}</td>
                      <td className="r"><NumberField className="slim" label={`В заказ: ${r.p.name}`} value={cart[r.p.id] ?? 0} max={999} onChange={(n) => setQty(r.p.id, n)} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        )}
      </div>

      <aside className="side">
        {store.orders.length > 0 && (
          <section className="panel">
            <h2>Поставки</h2>
            <ul className="plain">{store.orders.map((o) => <Incoming key={o.id} store={store} order={o} />)}</ul>
          </section>
        )}
        <section className="panel">
          <h2>Заказ поставщику</h2>
          <div className="choices" role="radiogroup" aria-label="Поставщик">
            {(Object.keys(SUPPLIERS) as SupplierId[]).map((id) => (
              <label key={id}>
                <input type="radio" name="supplier" checked={supplier === id} onChange={() => setSupplier(id)} />
                <span><b>{SUPPLIERS[id].name}</b>{SUPPLIERS[id].about}, доставка {rub(SUPPLIERS[id].fee)}</span>
              </label>
            ))}
          </div>
          {lines.length ? (
            <dl className="sums">
              {lines.map((l) => (
                <div key={l.productId}><dt>{product(l.productId).name}, {l.qty} × {l.price}</dt><dd>{rub(l.qty * l.price)}</dd></div>
              ))}
              <div><dt>Доставка</dt><dd>{rub(SUPPLIERS[supplier].fee)}</dd></div>
              <div className="total"><dt>Итого</dt><dd>{rub(total)}</dd></div>
            </dl>
          ) : (
            <p className="muted">Наберите количество под товарами или <button className="link" onClick={fillUp}>заполните на два дня</button>.</p>
          )}
          <dl className="sums">
            <div><dt>Свободно в кассе</dt><dd>{rub(free)}</dd></div>
            {reserved(store) > 0 && <div><dt>Обещано поставщикам</dt><dd>{rub(reserved(store))}</dd></div>}
            <div><dt>Занято на складе</dt><dd>{num(stockUnits(store))} из {num(STORE_KINDS[store.kind].capacity)}</dd></div>
          </dl>
          {total > free && <p className="warn">Не хватает {rub(total - free)}. Уменьшите заказ или сначала продайте товар.</p>}
          {units > space && <p className="warn">Не поместится: свободно места на {num(space)} шт.</p>}
          <button className="btn primary wide" disabled={!lines.length || total > free || units > space} onClick={send}>
            {lines.length ? `Заказать на ${rub(total)}` : 'Заказать'}
          </button>
          {g.stage !== 'kiosk' && <p className="muted">От 40 штук одного товара скидка 7%.</p>}
        </section>
      </aside>
    </div>
  );
}
