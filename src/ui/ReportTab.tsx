import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { product } from '../game/catalog';
import { audit, buildReport, dailySeries, type Check, type DayPoint } from '../game/report';
import type { OpType } from '../game/types';
import { useSession } from '../session';
import { OP_NAMES, num, plural, rub, signedRub } from './format';
import { NO_FILTER, type OpsFilter } from './OpsTab';
import { NumberField } from './parts';

const CHART_DAYS = 31;

/** Круглый шаг сетки: 1, 2 или 5 на степень десяти */
function niceStep(range: number): number {
  const raw = range / 4;
  const pow = 10 ** Math.floor(Math.log10(raw));
  return [1, 2, 5, 10].find((k) => k * pow >= raw)! * pow;
}

function DayChart({ points }: { points: DayPoint[] }) {
  const [active, setActive] = useState<number | null>(null);
  const box = useRef<HTMLElement>(null);
  const [W, setW] = useState(720);
  useLayoutEffect(() => {
    const watch = new ResizeObserver(([entry]) => setW(Math.max(280, Math.round(entry.contentRect.width))));
    watch.observe(box.current!);
    return () => watch.disconnect();
  }, []);
  const H = 240;
  const left = 58;
  const bottom = 24;
  const top = 10;
  const max = Math.max(1, ...points.map((p) => p.revenue));
  const min = Math.min(0, ...points.map((p) => p.operating));
  const step = niceStep(max - min);
  const hi = Math.ceil(max / step) * step;
  const lo = Math.floor(min / step) * step;
  const y = (v: number) => top + ((hi - v) / (hi - lo)) * (H - top - bottom);
  const slot = (W - left) / points.length;
  const bar = Math.min(22, Math.max(2, (slot - 6) / 2));
  const ticks = Array.from({ length: Math.round((hi - lo) / step) + 1 }, (_, i) => lo + i * step);
  const every = Math.ceil(points.length / Math.min(31, Math.floor(W / 34)));

  const column = (x: number, v: number, cls: string) => {
    const h = Math.abs(y(v) - y(0));
    if (h < 0.5) return null;
    const r = Math.min(4, bar / 2, h);
    const s = v >= 0 ? -1 : 1;
    return (
      <path className={cls} d={`M${x} ${y(0)}v${s * (h - r)}q0 ${s * r} ${r} ${s * r}h${bar - 2 * r}q${r} 0 ${r} ${-s * r}v${-s * (h - r)}z`} />
    );
  };
  const point = active === null ? null : points[active];

  return (
    <figure className="chart" ref={box}>
      <figcaption>
        <span className="legend"><i className="k-revenue" />Выручка</span>
        <span className="legend"><i className="k-result" />Прибыль от работы</span>
        <span className="chart-tip" aria-live="polite">
          {point ? `День ${point.day}: выручка ${rub(point.revenue)}, прибыль ${rub(point.operating)}` : 'Выберите день, чтобы увидеть суммы'}
        </span>
      </figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} height={H} role="group" aria-label="Выручка и прибыль по дням" onPointerLeave={() => setActive(null)}>
        {ticks.map((t) => (
          <g key={t}>
            <path d={`M${left} ${y(t)}H${W}`} className={t === 0 ? 'axis' : 'grid'} />
            <text x={left - 8} y={y(t) + 4} textAnchor="end">{num(t)}</text>
          </g>
        ))}
        {points.map((p, i) => {
          const mid = left + slot * (i + 0.5);
          return (
            <g key={p.day} tabIndex={0} aria-label={`День ${p.day}: выручка ${rub(p.revenue)}, прибыль ${rub(p.operating)}`} onPointerEnter={() => setActive(i)} onFocus={() => setActive(i)} onBlur={() => setActive(null)}>
              <rect x={left + slot * i} y={top} width={slot} height={H - top - bottom} className={active === i ? 'hit on' : 'hit'} />
              {column(mid - bar - 1, p.revenue, 'k-revenue')}
              {column(mid + 1, p.operating, 'k-result')}
              {i % every === 0 && <text x={mid} y={H - 6} textAnchor="middle">{p.day}</text>}
            </g>
          );
        })}
      </svg>
    </figure>
  );
}

function CheckRow({ c }: { c: Check }) {
  const diff = c.actual - c.ledger;
  const show = (n: number) => (c.unit === '₽' ? rub(n) : `${num(n)} шт.`);
  return (
    <tr>
      <td>{c.label}</td>
      <td className="r">{show(c.ledger)}</td>
      <td className="r">{show(c.actual)}</td>
      <td className={diff ? 'r minus' : 'r plus'}>{diff ? `расходится на ${show(diff)}` : 'сходится'}</td>
    </tr>
  );
}

export function ReportTab({ openOps }: { openOps: (f: OpsFilter) => void }) {
  const s = useSession();
  const g = s.game;
  const [preset, setPreset] = useState<'today' | 'yesterday' | 'week' | 'all' | 'own'>('week');
  const [own, setOwn] = useState({ from: 1, to: 1 });
  const [storeId, setStoreId] = useState('all');

  const range = {
    today: { from: g.day, to: g.day },
    yesterday: { from: Math.max(1, g.day - 1), to: Math.max(1, g.day - 1) },
    week: { from: Math.max(1, g.day - 7), to: g.day },
    all: { from: 1, to: g.day },
    own: { from: Math.min(own.from, own.to), to: Math.max(own.from, own.to) },
  }[preset];
  const period = { ...range, storeId: storeId === 'all' ? undefined : storeId };

  const deps = [g, g.ops.length, range.from, range.to, storeId];
  const r = useMemo(() => buildReport(g.ops, period), deps);
  const series = useMemo(() => dailySeries(g.ops, { ...period, from: Math.max(range.from, range.to - CHART_DAYS + 1) }), deps);
  const check = useMemo(() => audit(g, (id) => product(id).name), [g, s.rev]);

  const show = (type: OpType | 'all') => openOps({ ...NO_FILTER, type, storeId, from: range.from, to: range.to });
  const line = (label: string, sum: number, type: OpType) => (
    <div>
      <dt><button className="link" onClick={() => show(type)}>{label}</button></dt>
      <dd>{sum ? signedRub(sum) : rub(0)}</dd>
    </div>
  );
  const flows = (Object.keys(OP_NAMES) as OpType[]).filter((t) => r.countBy[t] && r.cashBy[t] !== undefined && (r.cashBy[t] !== 0 || t === 'rent' || t === 'wage'));

  return (
    <div>
      <div className="toolbar">
        <select className="field" aria-label="Период" value={preset} onChange={(e) => {
          const v = e.target.value as typeof preset;
          if (v === 'own') setOwn(range);
          setPreset(v);
        }}>
          <option value="today">Сегодня</option>
          <option value="yesterday">Вчера</option>
          <option value="week">Последние 7 дней и сегодня</option>
          <option value="all">Всё время</option>
          <option value="own">Выбрать дни</option>
        </select>
        {preset === 'own' && (
          <span className="days">
            Дни с <NumberField className="slim" label="С какого дня" value={own.from} min={1} max={g.day} onChange={(from) => setOwn({ ...own, from })} />
            по <NumberField className="slim" label="По какой день" value={own.to} min={1} max={g.day} onChange={(to) => setOwn({ ...own, to })} />
          </span>
        )}
        {g.stores.length > 1 && (
          <select className="field" aria-label="Магазин" value={storeId} onChange={(e) => setStoreId(e.target.value)}>
            <option value="all">Вся сеть</option>
            {g.stores.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
          </select>
        )}
        <p className="muted">Дни {range.from}-{range.to}. {plural(r.receipts, 'чек', 'чека', 'чеков')}, продано {num(r.unitsSold)} шт.</p>
      </div>

      <div className="two">
        <section className="receipt">
          <h2>Заработали или нет</h2>
          <dl className="sums">
            {line('Выручка', r.revenue, 'sale')}
            {line('Себестоимость проданного', -r.cogs, 'sale')}
            {line('Испортилось', -r.writeoff, 'writeoff')}
            {line('Доставка', -r.shipping, 'delivery')}
            {line('Аренда', -r.rent, 'rent')}
            {line('Зарплата', -r.wage, 'wage')}
            <div className="total"><dt>Прибыль от работы</dt><dd>{rub(r.operating)}</dd></div>
            {line('Вложения в развитие', -r.growth, 'growth')}
            <div className="total"><dt>Результат за период</dt><dd>{rub(r.net)}</dd></div>
          </dl>
          <p className="muted">
            Закупка сама по себе не расход: деньги превратились в товар. Расходом становится себестоимость того, что
            продали или списали. Деньги, которые вы забрали себе, и займы на результат не влияют.
          </p>
        </section>

        <section className="receipt">
          <h2>Куда двигались деньги</h2>
          <dl className="sums">
            <div className="total"><dt>В кассе на начало</dt><dd>{rub(r.cashStart)}</dd></div>
            {flows.map((t) => (
              <div key={t}>
                <dt><button className="link" onClick={() => show(t)}>{OP_NAMES[t]}</button> <span className="muted">{num(r.countBy[t] ?? 0)}</span></dt>
                <dd>{r.cashBy[t] ? signedRub(r.cashBy[t]!) : rub(0)}</dd>
              </div>
            ))}
            <div className="total"><dt>В кассе на конец</dt><dd>{rub(r.cashEnd)}</dd></div>
          </dl>
          <p className="muted">
            Здесь поставка видна целиком, вместе с доставкой. Поэтому касса и прибыль за период почти никогда не совпадают.
            Всего вы забрали себе {rub(g.pocket)}, эти деньги лежат отдельно от кассы.
          </p>
        </section>
      </div>

      <section className="panel">
        <h2>По дням</h2>
        <DayChart points={series} />
        {range.to - range.from + 1 > CHART_DAYS && <p className="muted">На графике последние {CHART_DAYS} дней периода.</p>}
      </section>

      <section className="panel">
        <h2>Сверка с журналом</h2>
        <p className={check.ok ? 'verdict good' : 'verdict bad'}>
          {check.ok
            ? `Всё сходится: ${plural(g.ops.length, 'запись проверена', 'записи проверены', 'записей проверено')} с начала игры`
            : 'Есть расхождения, они отмечены в таблице'}
        </p>
        <p className="muted">
          Журнал проигрывается с первой записи, и полученные деньги и остатки сравниваются с текущими. Отдельно проверяется,
          что «было» каждой записи равно «стало» предыдущей.
        </p>
        <div className="table-wrap">
          <table>
            <thead><tr><th>Вся компания</th><th className="r">По журналу</th><th className="r">На самом деле</th><th className="r">Итог</th></tr></thead>
            <tbody>{check.company.map((c) => <CheckRow key={c.label} c={c} />)}</tbody>
          </table>
        </div>
        {check.stores.map((a) => {
          const name = g.stores.find((x) => x.id === a.storeId)!.name;
          const bad = a.checks.filter((c) => c.ledger !== c.actual).length + a.brokenOps.length;
          return (
            <details key={a.storeId} open={g.stores.length === 1 || bad > 0}>
              <summary>{name}: {bad ? `расхождений ${bad}` : `${plural(a.checks.length, 'показатель', 'показателя', 'показателей')}, всё сходится`}</summary>
              {a.brokenOps.length > 0 && <p className="warn">Нарушена цепочка в записях: {a.brokenOps.slice(0, 20).join(', ')}</p>}
              <div className="table-wrap">
                <table>
                  <thead><tr><th>Показатель</th><th className="r">По журналу</th><th className="r">На самом деле</th><th className="r">Итог</th></tr></thead>
                  <tbody>{a.checks.map((c) => <CheckRow key={c.label} c={c} />)}</tbody>
                </table>
              </div>
            </details>
          );
        })}
      </section>
    </div>
  );
}
