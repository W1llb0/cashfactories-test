import { useState } from 'react';
import { GROWTH, PRODUCTS, STORE_KINDS, assortment, district, product } from '../game/catalog';
import { copyRules, freeDistricts, nextStage, openBranch, upgrade } from '../game/growth';
import { freeCash, stockUnits, transferCash, transferGoods } from '../game/orders';
import { buildReport } from '../game/report';
import type { Stage, Store } from '../game/types';
import { session, useSession } from '../session';
import { num, plural, rub } from './format';
import { Meter, Modal, NumberField } from './parts';

const names = (stage: Stage) => PRODUCTS.filter((p) => p.from === stage).map((p) => p.name.toLowerCase()).join(', ');

const STAGES: { id: Stage; title: string; gives: string[] }[] = [
  {
    id: 'kiosk',
    title: 'Ларёк',
    gives: [`Шесть товаров: ${names('kiosk')}`, `Около ${STORE_KINDS.kiosk.visitors} покупателей в день`, `Аренда ${STORE_KINDS.kiosk.rent} ₽ в день, продаёте сами`],
  },
  {
    id: 'shop',
    title: 'Магазин',
    gives: [`Новые товары: ${names('shop')}`, `Покупателей почти втрое больше, склад на ${STORE_KINDS.shop.capacity} шт.`, 'Скидка 7% на партии от 40 штук', `Аренда ${rub(STORE_KINDS.shop.rent)} и зарплата ${rub(STORE_KINDS.shop.wage)} в день`],
  },
  {
    id: 'network',
    title: 'Торговая сеть',
    gives: [`Новые товары: ${names('network')}`, 'До четырёх филиалов в районах со своими вкусами', 'Перемещение товара и денег между магазинами', 'Общий отчёт по сети'],
  },
];

function StageCard({ index, current }: { index: number; current: number }) {
  const g = useSession().game;
  const st = STAGES[index];
  const next = index === current + 1 ? nextStage(g) : null;
  return (
    <li className={index < current ? 'stage done' : index === current ? 'stage now' : 'stage'}>
      <h3>{st.title}</h3>
      <p className="muted">{index < current ? 'Пройдено' : index === current ? 'Вы здесь' : 'Впереди'}</p>
      <ul>{st.gives.map((x) => <li key={x}>{x}</li>)}</ul>
      {next && (
        <div className="stack">
          {next.conditions.map((c) => (
            <div key={c.label}>
              <p className="cond"><span>{c.label}</span><b>{num(c.current)} из {num(c.target)} {c.unit}</b></p>
              <Meter value={c.current} target={c.target} label={c.label} />
            </div>
          ))}
          <button className="btn primary wide" disabled={!next.ready} onClick={() => session.act(upgrade, `Готово: теперь у вас ${st.title.toLowerCase()}`)}>
            {next.stage === 'shop' ? 'Перестроить' : 'Создать сеть'} за {rub(GROWTH[next.stage].cost)}
          </button>
          <p className="muted">Остальные {rub(GROWTH[next.stage].reserve)} останутся в кассе на закупку новых товаров.</p>
        </div>
      )}
    </li>
  );
}

function Transfers({ store }: { store: Store }) {
  const g = useSession().game;
  const others = g.stores.filter((x) => x.id !== store.id);
  const [to, setTo] = useState('');
  const [id, setId] = useState('bread');
  const [qty, setQty] = useState(10);
  const [sum, setSum] = useState(1000);
  const target = others.find((x) => x.id === to) ?? others[0];
  if (!target) return null;
  return (
    <section className="panel form">
      <h2>Помочь другому магазину</h2>
      <p className="muted">Отправляет «{store.name}». Другой магазин можно выбрать вверху страницы.</p>
      <label>Куда
        <select className="field" value={target.id} onChange={(e) => setTo(e.target.value)}>
          {others.map((x) => <option key={x.id} value={x.id}>{x.name}: касса {num(x.cash)} ₽</option>)}
        </select>
      </label>
      <label>Товар
        <select className="field" value={id} onChange={(e) => setId(e.target.value)}>
          {assortment(g.stage).map((p) => <option key={p.id} value={p.id}>{p.name}: здесь {store.stock[p.id].qty}, там {target.stock[p.id].qty}</option>)}
        </select>
      </label>
      <div className="row">
        <NumberField label="Сколько штук" value={qty} min={1} max={9999} onChange={setQty} />
        <button className="btn" onClick={() => session.act((x) => transferGoods(x, store.id, target.id, id, qty), `${product(id).name}, ${qty} шт. отправлено в «${target.name}»`)}>Отправить товар</button>
      </div>
      <div className="row">
        <NumberField label="Сколько денег" value={sum} min={1} onChange={setSum} />
        <button className="btn" onClick={() => session.act((x) => transferCash(x, store.id, target.id, sum), `${rub(sum)} переведено в «${target.name}»`)}>Перевести деньги</button>
      </div>
      {store.rules.length > 0 && (
        <button className="btn" onClick={() => session.act((x) => ({ ok: true, value: copyRules(x, store.id, target.id) }), (n) => `${plural(n, 'правило скопировано', 'правила скопированы', 'правил скопировано')} в «${target.name}»`)}>
          Скопировать правила автозаказа
        </button>
      )}
    </section>
  );
}

export function GrowthTab({ store, onStore }: { store: Store; onStore: (id: string) => void }) {
  const s = useSession();
  const g = s.game;
  const [restart, setRestart] = useState(false);
  const current = STAGES.findIndex((x) => x.id === g.stage);
  const need = GROWTH.branch.cost + GROWTH.branch.startCash;

  return (
    <div className="stack-lg">
      <ol className="stages">{STAGES.map((x, i) => <StageCard key={x.id} index={i} current={current} />)}</ol>

      {g.stage === 'network' && (
        <div className="with-side">
          <div>
            <section className="panel">
              <h2>Магазины сети за последние 7 дней</h2>
              <div className="table-wrap">
                <table>
                  <thead><tr><th>Магазин</th><th className="r">Касса</th><th className="r">Товара</th><th className="r">Доверие</th><th className="r">Выручка</th><th className="r">Прибыль от работы</th></tr></thead>
                  <tbody>
                    {g.stores.map((x) => {
                      const r = buildReport(g.ops, { from: Math.max(1, g.day - 7), to: g.day, storeId: x.id });
                      return (
                        <tr key={x.id}>
                          <td><button className="link" onClick={() => onStore(x.id)}>{x.name}</button></td>
                          <td className="r">{rub(x.cash)}</td>
                          <td className="r">{num(stockUnits(x))}</td>
                          <td className="r">{Math.round(x.adapt.loyalty)}%</td>
                          <td className="r">{rub(r.revenue)}</td>
                          <td className={r.operating < 0 ? 'r minus' : 'r'}>{rub(r.operating)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>
            {freeDistricts(g).length > 0 && (
              <section className="panel">
                <h2>Открыть филиал</h2>
                <p>
                  Стоит {rub(need)} из кассы «{store.name}»: {rub(GROWTH.branch.cost)} на открытие и {rub(GROWTH.branch.startCash)} в кассу
                  филиала. Сейчас свободно {rub(freeCash(store))}.
                </p>
                <ul className="plain districts">
                  {freeDistricts(g).map((d) => (
                    <li key={d.id}>
                      <div>
                        <strong>{d.name}</strong>
                        <p>{d.about}. Аренда {rub(Math.round(STORE_KINDS.shop.rent * district(d.id).rent))} в день.</p>
                      </div>
                      <button className="btn" disabled={freeCash(store) < need} onClick={() => session.act((x) => openBranch(x, store.id, d.id), (b) => `Филиал «${b.name}» открыт. Закупите товар и скопируйте правила`) && onStore(d.id)}>Открыть</button>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </div>
          <aside className="side">
            {g.stores.length > 1 ? <Transfers store={store} /> : <section className="panel"><h2>Помочь другому магазину</h2><p className="muted">Перемещения появятся после открытия первого филиала.</p></section>}
          </aside>
        </div>
      )}

      <p className="muted">
        Прогресс сохраняется в этом браузере. <button className="link" onClick={() => setRestart(true)}>Начать игру заново</button>
      </p>
      {restart && (
        <Modal title="Начать заново?" onClose={() => setRestart(false)}>
          <p>Сохранение, все магазины и {plural(g.ops.length, 'операция', 'операции', 'операций')} удалятся. Вернуть их не получится.</p>
          <div className="row">
            <button className="btn danger" onClick={() => { void s.restart(); onStore('yard'); setRestart(false); }}>Удалить и начать заново</button>
            <button className="btn" onClick={() => setRestart(false)}>Продолжить эту игру</button>
          </div>
        </Modal>
      )}
    </div>
  );
}
