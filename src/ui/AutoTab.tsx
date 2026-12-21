import { useEffect, useState } from 'react';
import { removeRule, saveRule, wantedQty, type RuleInput } from '../game/auto';
import { SUPPLIERS, assortment, product } from '../game/catalog';
import { forecast } from '../game/demand';
import { buyPrice, onWay } from '../game/orders';
import type { Rule, Store, SupplierId } from '../game/types';
import { session, useSession } from '../session';
import { clock, num, plural, rub } from './format';
import { GoodsIcon } from './icons';
import { NumberField, Pager, Segmented } from './parts';

const PAGE = 30;

const about = (r: RuleInput) =>
  `Когда останется ${r.threshold} или меньше, заказать ${r.mode === 'fixed' ? `${r.qty} шт.` : `запас на ${plural(r.days, 'день', 'дня', 'дней')}`} у поставщика «${SUPPLIERS[r.supplier].name}»`;

export function AutoTab({ store }: { store: Store }) {
  const g = useSession().game;
  const goods = assortment(g.stage);
  const suggest = (productId: string): RuleInput => {
    const existing = store.rules.find((r) => r.productId === productId);
    if (existing) {
      const { id: _i, failedDay: _f, ...input } = existing;
      return input;
    }
    const daily = forecast(g, store, productId);
    return { productId, threshold: Math.ceil(daily * 0.6), mode: 'forecast', qty: Math.ceil(daily * 2), days: 2, supplier: 'base', enabled: true };
  };
  const [form, setForm] = useState<RuleInput>(() => suggest(goods[0].id));
  const [page, setPage] = useState(0);
  const [problems, setProblems] = useState(false);
  useEffect(() => {
    setForm(suggest(goods[0].id));
    setPage(0);
  }, [store.id]);

  const now = store.stock[form.productId].qty + onWay(store, form.productId);
  const wouldBuy = wantedQty(g, store, form as Rule);
  const existing = store.rules.some((r) => r.productId === form.productId);

  const log = g.autoLog.filter((e) => e.storeId === store.id && (!problems || e.reason)).reverse();
  const pages = Math.max(1, Math.ceil(log.length / PAGE));
  const at = Math.min(page, pages - 1);

  return (
    <div className="with-side">
      <div>
        <section className="panel">
          <h2>Правила магазина</h2>
          {!store.rules.length ? (
            <p className="empty">
              Правил пока нет, за остатками следите вы сами. Настройте правило в форме или{' '}
              <button className="link" onClick={() => session.act((x) => {
                for (const p of goods) saveRule(x, store.id, suggest(p.id));
                return { ok: true, value: undefined };
              }, 'Правила созданы на все товары')}>создайте сразу на все товары</button>.
            </p>
          ) : (
            <ul className="plain rules">
              {store.rules.map((r) => (
                <li key={r.id} className={r.enabled ? '' : 'off'}>
                  <GoodsIcon id={r.productId} size={34} />
                  <div>
                    <strong>{product(r.productId).name}</strong>
                    <p>{about(r)}</p>
                  </div>
                  <div className="row">
                    <label className="check">
                      <input type="checkbox" checked={r.enabled} onChange={(e) => session.act((x) => saveRule(x, store.id, { ...r, enabled: e.target.checked }))} />
                      Работает
                    </label>
                    <button className="btn" onClick={() => setForm(suggest(r.productId))}>Изменить</button>
                    <button className="btn" onClick={() => session.act((x) => { removeRule(x, store.id, r.id); return { ok: true, value: undefined }; }, `Правило удалено: ${product(r.productId).name}`)}>Удалить</button>
                  </div>
                </li>
              ))}
            </ul>
          )}
          {store.rules.length > 0 && store.rules.length < goods.length && (
            <button className="btn" onClick={() => session.act((x) => {
              for (const p of goods) if (!store.rules.some((r) => r.productId === p.id)) saveRule(x, store.id, suggest(p.id));
              return { ok: true, value: undefined };
            }, 'Правила добавлены')}>Добавить правила для остальных товаров</button>
          )}
        </section>

        <section className="panel">
          <div className="panel-head">
            <h2>Когда правила срабатывали</h2>
            {g.autoLog.length > 0 && (
              <label className="check"><input type="checkbox" checked={problems} onChange={(e) => { setProblems(e.target.checked); setPage(0); }} />Только с проблемами</label>
            )}
          </div>
          {!log.length ? (
            <p className="empty">{problems ? 'Проблемных срабатываний нет.' : 'Срабатываний ещё не было. Они появятся, когда остаток опустится до порога.'}</p>
          ) : (
            <div className="table-wrap">
              <table className="autolog">
                <thead><tr><th>Когда</th><th>Товар</th><th>Почему</th><th className="r">Заказано</th><th>Что изменилось</th></tr></thead>
                <tbody>
                  {log.slice(at * PAGE, (at + 1) * PAGE).map((e) => (
                    <tr key={e.id}>
                      <td>{e.day} д. {clock(e.minute)}</td>
                      <td><b>{product(e.productId).name}</b></td>
                      <td>остаток {e.stock}{e.onWay > 0 && ` и ${e.onWay} в пути`}, порог {e.threshold}</td>
                      <td className="r">{e.ordered} из {e.wanted}{e.sum > 0 && <small>{rub(e.sum)}</small>}</td>
                      <td>
                        {e.delivery
                          ? `Принято ${e.delivery.day} д. ${clock(e.delivery.minute)}: ${e.delivery.before} → ${e.delivery.after} шт., операция №${e.delivery.opId}`
                          : e.orderId && store.orders.some((o) => o.id === e.orderId) ? `Заказ №${e.orderId} в пути` : ''}
                        {e.reason && <small className="warn">{e.reason}</small>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <Pager page={at} pages={pages} onPage={setPage} />
        </section>
      </div>

      <aside className="side">
        <section className="panel form">
          <h2>{existing ? 'Изменить правило' : 'Новое правило'}</h2>
          <label>Товар
            <select className="field" value={form.productId} onChange={(e) => setForm(suggest(e.target.value))}>
              {goods.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </label>
          <label>Заказывать, когда останется, шт.
            <NumberField label="Порог остатка" value={form.threshold} max={500} onChange={(threshold) => setForm({ ...form, threshold })} />
          </label>
          <div>
            <span className="label">Сколько заказывать</span>
            <Segmented label="Способ расчёта" value={form.mode} onChange={(mode) => setForm({ ...form, mode })} options={[{ value: 'forecast', label: 'По спросу' }, { value: 'fixed', label: 'Одинаково' }]} />
          </div>
          {form.mode === 'fixed' ? (
            <label>Количество, шт.
              <NumberField label="Количество" value={form.qty} min={1} max={500} onChange={(qty) => setForm({ ...form, qty })} />
            </label>
          ) : (
            <label>На сколько дней хватит
              <NumberField label="Дней запаса" value={form.days} min={1} max={14} onChange={(days) => setForm({ ...form, days })} />
            </label>
          )}
          <label>Поставщик
            <select className="field" value={form.supplier} onChange={(e) => setForm({ ...form, supplier: e.target.value as SupplierId })}>
              {Object.entries(SUPPLIERS).map(([id, x]) => <option key={id} value={id}>{x.name}: {x.about}</option>)}
            </select>
          </label>
          <p className="muted">
            Сейчас есть и едет {now} шт., берут около {num(forecast(g, store, form.productId))} в день.{' '}
            {now <= form.threshold
              ? `Правило сработает сразу и закажет ${wouldBuy} шт. на ${rub(wouldBuy * buyPrice(g, form.supplier, form.productId, wouldBuy))}.`
              : `До порога ещё ${now - form.threshold} шт.`}
          </p>
          <button className="btn primary wide" onClick={() => session.act((x) => saveRule(x, store.id, { ...form, enabled: true }), `Правило сохранено: ${product(form.productId).name}`)}>
            Сохранить правило
          </button>
          <p className="muted">Товары одного поставщика едут одной машиной. Такие поставки продавец принимает сам. Если денег мало, заказ уменьшится, причина будет в таблице.</p>
        </section>
      </aside>
    </div>
  );
}
