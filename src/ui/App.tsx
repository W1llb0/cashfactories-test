import { useEffect, useRef, useState } from 'react';
import { LOAN_SUM, product } from '../game/catalog';
import { canLoan, freeCash, invest, payDebt, takeLoan, withdraw } from '../game/orders';
import { buildReport } from '../game/report';
import type { Game, Store } from '../game/types';
import { session, useSession, type Summary, type Toast } from '../session';
import { AutoTab } from './AutoTab';
import { DemandTab } from './DemandTab';
import { GrowthTab } from './GrowthTab';
import { NO_FILTER, OpsTab, type OpsFilter } from './OpsTab';
import { ReportTab } from './ReportTab';
import { Scene } from './Scene';
import { ShelfTab } from './ShelfTab';
import { clock, num, plural, rub } from './format';
import { TAB_ICONS } from './icons';
import { Modal, NumberField, Segmented } from './parts';

const TABS = [
  { id: 'shelf', name: 'Прилавок' },
  { id: 'ops', name: 'Операции' },
  { id: 'report', name: 'Итоги' },
  { id: 'auto', name: 'Автозаказ' },
  { id: 'demand', name: 'Спрос' },
  { id: 'growth', name: 'Развитие' },
] as const;
type TabId = (typeof TABS)[number]['id'];

const STAGE_NAMES = { kiosk: 'Ларёк', shop: 'Магазин', network: 'Сеть' };

function MoneyDialog({ store, onClose }: { store: Store; onClose: () => void }) {
  const g = useSession().game;
  const free = freeCash(store);
  const [sum, setSum] = useState(Math.min(1000, free));
  return (
    <Modal title="Деньги магазина и ваши" onClose={onClose}>
      <dl className="sums">
        <div><dt>В кассе «{store.name}»</dt><dd>{rub(store.cash)}</dd></div>
        <div><dt>Из них свободно</dt><dd>{rub(free)}</dd></div>
        <div className="total"><dt>Вы забрали себе</dt><dd>{rub(g.pocket)}</dd></div>
        {store.debt > 0 && <div><dt>Долг магазина</dt><dd>{rub(store.debt)}</dd></div>}
      </dl>
      <label className="stack">Сумма, ₽
        <NumberField label="Сумма" value={sum} onChange={setSum} />
      </label>
      <div className="row">
        {[0.25, 0.5, 1].map((k) => (
          <button key={k} className="btn" onClick={() => setSum(Math.floor(free * k))}>{k === 1 ? 'Всё свободное' : k === 0.5 ? 'Половина' : 'Четверть'}</button>
        ))}
      </div>
      <div className="row">
        <button className="btn primary" onClick={() => session.act((x) => withdraw(x, store.id, sum), `Вы забрали себе ${rub(sum)}`)}>Забрать себе</button>
        <button className="btn" disabled={!g.pocket} onClick={() => session.act((x) => invest(x, store.id, sum), `В кассу внесено ${rub(sum)}`)}>Вернуть в кассу</button>
        {store.debt > 0 && <button className="btn" onClick={() => session.act((x) => payDebt(x, store.id, sum), `Погашено ${rub(sum)} долга`)}>Погасить долг</button>}
      </div>
      <p className="muted">Забранные деньги уходят из кассы, но не считаются расходом магазина. Чем больше заберёте, тем меньше останется на закупки и рост.</p>
      {canLoan(g, store) && (
        <p>
          Касса и полки почти пусты.{' '}
          <button className="link" onClick={() => session.act((x) => takeLoan(x, store.id), 'Заём получен, вечером из кассы будет уходить до 30% на его возврат')}>
            Взять заём {rub(LOAN_SUM[store.kind])}
          </button>
        </p>
      )}
    </Modal>
  );
}

function SummaryDialog({ data, openOps, onTab }: { data: Summary; openOps: (f: OpsFilter) => void; onTab: (t: TabId) => void }) {
  const g = useSession().game;
  const ops = g.ops.slice(data.opsFrom, data.opsTo);
  const r = buildReport(ops, { from: 1, to: Infinity });
  const auto = g.autoLog.filter((e) => e.id >= data.autoFrom);
  const trouble = auto.filter((e) => e.reason).length;
  const days = g.adaptLog.filter((e) => e.day >= data.fromDay && e.day <= data.toDay);

  const missed = new Map<string, number>();
  let visitors = 0;
  let happy = 0;
  for (const e of days) {
    visitors += e.visitors;
    happy += e.happy;
    for (const i of e.items) if (i.noStock) missed.set(i.productId, (missed.get(i.productId) ?? 0) + i.noStock);
  }
  const worst = [...missed].sort((a, b) => b[1] - a[1]).slice(0, 3);
  const one = data.fromDay === data.toDay;
  const close = () => session.closeSummary();

  return (
    <Modal title={one ? `День ${data.fromDay} закрыт` : `Прошли дни ${data.fromDay}-${data.toDay}`} onClose={close}>
      <div className="big-pair">
        <p><span>Выручка</span><b>{rub(r.revenue)}</b></p>
        <p><span>Прибыль от работы</span><b className={r.operating < 0 ? 'minus' : 'plus'}>{rub(r.operating)}</b></p>
      </div>
      <ul className="facts">
        <li>В журнал добавлено {plural(ops.length, 'операция', 'операции', 'операций')}, из них продаж {num(r.receipts)}.</li>
        {visitors > 0 && <li>Зашли {num(visitors)}, нашли всё {num(happy)}.</li>}
        {worst.length > 0 && <li>Не хватило: {worst.map(([id, n]) => `${product(id).name.toLowerCase()} (${n})`).join(', ')}. Держите больше запаса, иначе спрос упадёт.</li>}
        {r.writeoff > 0 && <li>Испортилось товара на {rub(r.writeoff)}.</li>}
        {auto.length > 0
          ? <li>Автозаказ сработал {plural(auto.length, 'раз', 'раза', 'раз')}{trouble > 0 && `, с проблемами ${trouble}`}. <button className="link" onClick={() => { close(); onTab('auto'); }}>Подробнее</button></li>
          : <li>Автозаказ не срабатывал. <button className="link" onClick={() => { close(); onTab('auto'); }}>Настроить правило</button></li>}
        <li>Спрос пересчитан по этим продажам. <button className="link" onClick={() => { close(); onTab('demand'); }}>Что изменилось</button></li>
      </ul>
      <div className="row">
        <button className="btn primary" autoFocus onClick={() => session.closeSummary(one ? 1 : 0)}>{one ? `Начать день ${g.day}` : 'Продолжить'}</button>
        <button className="btn" onClick={() => { close(); openOps({ ...NO_FILTER, from: data.fromDay, to: data.toDay }); }}>Смотреть операции</button>
      </div>
    </Modal>
  );
}

/** Popover поднимает сообщения над открытым окном: иначе ошибка в окне «Деньги» пряталась бы под затемнением. */
function Toasts({ list }: { list: Toast[] }) {
  const ref = useRef<HTMLDivElement>(null);
  const last = list.at(-1)?.id;
  useEffect(() => {
    const el = ref.current;
    if (!el?.showPopover) return;
    if (el.matches(':popover-open')) el.hidePopover();
    if (last !== undefined) el.showPopover();
  }, [last]);
  return (
    <div ref={ref} popover="manual" className="toasts" role="status">
      {list.map((t) => (
        <button key={t.id} className={`toast ${t.kind}`} onClick={() => session.dismiss(t.id)}>{t.text}</button>
      ))}
    </div>
  );
}

function firstSteps(g: Game): { text: string; tab: TabId }[] {
  const has = (type: string, min = 1) => g.ops.some((o) => o.type === type && (o.orderId ?? 0) >= min);
  const steps = [
    { done: has('delivery'), text: 'Примите первую поставку: машина уже у ларька', tab: 'shelf' as const },
    { done: g.ops.some((o) => o.type === 'sale'), text: 'Откройте ларёк кнопкой «Открыть» и дождитесь первой продажи', tab: 'shelf' as const },
    { done: has('delivery', 2) || g.stores.some((s) => s.orders.some((o) => o.id > 1)), text: 'Закажите товар, который заканчивается', tab: 'shelf' as const },
    { done: g.stores.some((s) => s.rules.length > 0) || g.autoLog.length > 0, text: 'Настройте автозаказ, чтобы не следить за каждой полкой', tab: 'auto' as const },
    { done: g.day > 4, text: 'Промотайте несколько дней и посмотрите, как изменился спрос', tab: 'demand' as const },
  ];
  return steps.filter((x) => !x.done);
}

export function App() {
  const s = useSession();
  const g = s.game;
  const [tab, setTab] = useState<TabId>('shelf');
  const [storeId, setStoreId] = useState('yard');
  const [filter, setFilter] = useState<OpsFilter>(NO_FILTER);
  const [money, setMoney] = useState(false);
  const [days, setDays] = useState(7);
  const store = g.stores.find((x) => x.id === storeId) ?? g.stores[0];
  const openOps = (f: OpsFilter) => {
    setFilter(f);
    setTab('ops');
  };
  const steps = firstSteps(g);
  const waiting = store.orders.filter((o) => o.waiting && o.source === 'player').length;

  return (
    <>
      <header className="top">
        <div className="top-in">
          <div className="brand">
            <h1>От ларька до сети</h1>
            <p>{STAGE_NAMES[g.stage]}, день {g.day}, <time>{clock(g.minute)}</time></p>
          </div>
          <div className="purse">
            <p><span>Касса</span><b>{rub(store.cash)}</b></p>
            <p><span>Свободно</span><b>{rub(freeCash(store))}</b></p>
            <p className="mine"><span>Забрали себе</span><b>{rub(g.pocket)}</b></p>
            <button className="btn on-dark" onClick={() => setMoney(true)}>Деньги</button>
          </div>
          <div className="time">
            <button className="btn go" onClick={() => s.setSpeed(s.speed ? 0 : 1)}>{s.speed ? 'Пауза' : 'Открыть'}</button>
            <Segmented label="Скорость" value={s.speed === 3 ? 3 : 1} onChange={(v) => s.setSpeed(v)} options={[{ value: 1, label: '1×' }, { value: 3, label: '3×' }]} />
            <span className="skip">
              <select className="field" aria-label="Сколько дней промотать" value={days} onChange={(e) => setDays(Number(e.target.value))}>
                {[1, 3, 7, 14, 30].map((n) => <option key={n} value={n}>{plural(n, 'день', 'дня', 'дней')}</option>)}
              </select>
              <button className="btn on-dark" onClick={() => s.skip(days)}>Промотать</button>
            </span>
          </div>
        </div>
      </header>

      {s.saveError && <p className="banner" role="alert">{s.saveError}</p>}

      {g.stores.length > 1 && (
        <nav className="stores" aria-label="Магазины">
          {g.stores.map((x) => (
            <button key={x.id} aria-pressed={x.id === store.id} onClick={() => setStoreId(x.id)}>
              {x.name}<span>{rub(x.cash)}</span>
            </button>
          ))}
        </nav>
      )}

      <Scene store={store} />

      {steps.length > 0 && (
        <p className="hint">
          <b>Дальше:</b> {steps[0].text}.
          {steps[0].tab !== tab && <button className="link" onClick={() => setTab(steps[0].tab)}>Открыть «{TABS.find((t) => t.id === steps[0].tab)!.name}»</button>}
        </p>
      )}

      <nav className="tabs" aria-label="Разделы">
        {TABS.map((t) => (
          <button key={t.id} aria-current={t.id === tab ? 'page' : undefined} onClick={() => setTab(t.id)}>
            <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">{TAB_ICONS[t.id]}</svg>
            {t.name}
            {t.id === 'shelf' && waiting > 0 && <i aria-label="Ждёт поставка">{waiting}</i>}
          </button>
        ))}
      </nav>

      <main>
        {tab === 'shelf' && <ShelfTab store={store} />}
        {tab === 'ops' && <OpsTab filter={filter} onFilter={setFilter} />}
        {tab === 'report' && <ReportTab openOps={openOps} />}
        {tab === 'auto' && <AutoTab store={store} />}
        {tab === 'demand' && <DemandTab store={store} />}
        {tab === 'growth' && <GrowthTab store={store} onStore={setStoreId} />}
      </main>

      {money && <MoneyDialog store={store} onClose={() => setMoney(false)} />}
      {s.summary && <SummaryDialog data={s.summary} openOps={openOps} onTab={setTab} />}

      <Toasts list={s.toasts} />
    </>
  );
}
