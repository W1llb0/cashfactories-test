import { useState } from 'react';
import { assortment, product } from '../game/catalog';
import { DEMAND_MAX, DEMAND_MIN, START_LOYALTY, demandIndex, demandTarget, forecast, resetLearning, visitorsPerDay } from '../game/demand';
import type { AdaptLogEntry, Store } from '../game/types';
import { session, useSession } from '../session';
import { num, plural } from './format';
import { GoodsIcon } from './icons';
import { Modal } from './parts';

const pct = (x: number) => `${Math.round(x * 100)}%`;

function IndexBar({ value }: { value: number }) {
  const pos = (v: number) => ((v - DEMAND_MIN) / (DEMAND_MAX - DEMAND_MIN)) * 100;
  const a = pos(Math.min(1, value));
  const b = pos(Math.max(1, value));
  return (
    <span className="index-bar" aria-hidden="true">
      <i className={value >= 1 ? 'up' : 'down'} style={{ left: `${a}%`, width: `${b - a}%` }} />
      <em style={{ left: `${pos(1)}%` }} />
    </span>
  );
}

function Spark({ values }: { values: number[] }) {
  if (values.length < 2) return <span className="muted">мало данных</span>;
  const W = 96;
  const H = 26;
  const x = (i: number) => 4 + (i / (values.length - 1)) * (W - 8);
  const y = (v: number) => 3 + ((DEMAND_MAX - v) / (DEMAND_MAX - DEMAND_MIN)) * (H - 6);
  return (
    <svg className="spark" width={W} height={H} role="img" aria-label={`Индекс за ${plural(values.length, 'день', 'дня', 'дней')}: от ${pct(values[0])} до ${pct(values[values.length - 1])}`}>
      <path d={`M0 ${y(1)}H${W}`} className="grid" />
      <polyline points={values.map((v, i) => `${x(i)},${y(v)}`).join(' ')} />
      <circle cx={x(values.length - 1)} cy={y(values[values.length - 1])} r="3.5" />
    </svg>
  );
}

function DayEntry({ e }: { e: AdaptLogEntry }) {
  const moved = [...e.items].sort((a, b) => Math.abs(b.demandAfter - b.demandBefore) - Math.abs(a.demandAfter - a.demandBefore));
  const top = moved.slice(0, 3).map((i) => `${product(i.productId).name} ${pct(i.demandBefore)} → ${pct(i.demandAfter)}`);
  return (
    <details>
      <summary>
        День {e.day}: доверие {Math.round(e.loyaltyBefore)}% → {Math.round(e.loyaltyAfter)}%. {top.join(', ')}
      </summary>
      <p className="muted">Зашли {e.visitors}, нашли всё {e.happy} ({pct(e.happy / e.visitors)}). К этой доле и сдвинулось доверие.</p>
      <div className="table-wrap">
        <table>
          <thead><tr><th>Товар</th><th className="r">Спросили</th><th className="r">Купили</th><th className="r">Не было</th><th className="r">Дорого</th><th className="r">Цель</th><th className="r">Индекс</th></tr></thead>
          <tbody>
            {e.items.map((i) => (
              <tr key={i.productId}>
                <td>{product(i.productId).name}</td>
                <td className="r">{i.asked}</td>
                <td className="r">{i.sold}</td>
                <td className="r">{i.noStock}</td>
                <td className="r">{i.tooPricey}</td>
                <td className="r">{pct(demandTarget(i))}</td>
                <td className="r">{pct(i.demandBefore)} → {pct(i.demandAfter)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}

export function DemandTab({ store }: { store: Store }) {
  const g = useSession().game;
  const [asking, setAsking] = useState(false);
  const [days, setDays] = useState(10);
  const { enabled, rate } = g.adaptSettings;
  const log = g.adaptLog.filter((e) => e.storeId === store.id);
  const last = log.at(-1);
  const now = visitorsPerDay(store);
  const start = visitorsPerDay(store, START_LOYALTY);

  return (
    <div className="with-side">
      <div>
        <section className="panel">
          <h2>Как изменился спрос</h2>
          <p>
            Доверие <b>{Math.round(store.adapt.loyalty)}%</b>, в начале было {START_LOYALTY}%. Поэтому завтра ждём около{' '}
            <b>{plural(Math.round(now), 'покупателя', 'покупателей', 'покупателей')}</b> вместо {num(start)}.
          </p>
          <div className="table-wrap">
            <table className="demand">
              <thead><tr><th>Товар</th><th>Индекс спроса</th><th>По дням</th><th className="r">Берут в день</th><th>Вчерашние сигналы</th></tr></thead>
              <tbody>
                {assortment(g.stage).map((p) => {
                  const idx = demandIndex(store, p.id);
                  const sig = last?.items.find((i) => i.productId === p.id);
                  const history = log.slice(-21).flatMap((e) => e.items.filter((i) => i.productId === p.id).map((i) => i.demandAfter));
                  return (
                    <tr key={p.id}>
                      <td><span className="with-icon"><GoodsIcon id={p.id} size={24} />{p.name}</span></td>
                      <td><span className="with-icon"><IndexBar value={idx} /><b>{pct(idx)}</b></span></td>
                      <td><Spark values={history} /></td>
                      <td className="r">{num(forecast(g, store, p.id))}</td>
                      <td>{sig ? `спросили ${sig.asked}, купили ${sig.sold}${sig.noStock ? `, не было ${sig.noStock}` : ''}${sig.tooPricey ? `, дорого ${sig.tooPricey}` : ''}` : <span className="muted">нет данных</span>}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>

        <section className="panel">
          <h2>Что и когда повлияло</h2>
          {!log.length ? (
            <p className="empty">Записей нет. Первая появится после закрытия дня.</p>
          ) : (
            <>
              {log.slice(-days).reverse().map((e) => <DayEntry key={e.day} e={e} />)}
              {log.length > days && <button className="btn" onClick={() => setDays(days + 20)}>Показать раньше</button>}
            </>
          )}
        </section>
      </div>

      <aside className="side">
        <section className="panel form">
          <h2>Настройки адаптации</h2>
          <label className="check">
            <input type="checkbox" checked={enabled} onChange={(e) => session.act((x) => { x.adaptSettings.enabled = e.target.checked; return { ok: true, value: undefined }; }, e.target.checked ? 'Спрос снова учится на продажах' : 'Спрос заморожен на текущих значениях')} />
            Спрос меняется от продаж
          </label>
          <label>Скорость: новый день весит {pct(rate)}
            <input type="range" min="5" max="60" step="5" value={Math.round(rate * 100)} disabled={!enabled} onChange={(e) => session.act((x) => { x.adaptSettings.rate = Number(e.target.value) / 100; return { ok: true, value: undefined }; })} />
          </label>
          <div className="muted stack">
            <p>После закрытия дня индекс товара сдвигается к цели. Если купили все, кто спросил, цель 140%. Если никто, то 50%.</p>
            <p>Пустая полка и высокая цена снижают индекс. Полные полки и привычная цена поднимают.</p>
            <p>Доверие так же движется к доле покупателей, которые нашли всё, что хотели.</p>
            <p>Прошлые операции не меняются. Новые значения действуют со следующего дня.</p>
          </div>
          <button className="btn wide" onClick={() => setAsking(true)}>Сбросить накопленное</button>
        </section>
      </aside>

      {asking && (
        <Modal title="Сбросить адаптацию?" onClose={() => setAsking(false)}>
          <p>Индексы вернутся к 100%, доверие к {START_LOYALTY}%, скорость к 25%, журнал изменений спроса очистится. Это коснётся всех магазинов. Деньги, товары и операции останутся.</p>
          <div className="row">
            <button className="btn primary" onClick={() => { session.act((x) => { resetLearning(x); return { ok: true, value: undefined }; }, 'Адаптация сброшена, операции не изменились'); setAsking(false); }}>Сбросить</button>
            <button className="btn" onClick={() => setAsking(false)}>Оставить</button>
          </div>
        </Modal>
      )}
    </div>
  );
}
