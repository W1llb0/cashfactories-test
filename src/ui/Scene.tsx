import { useEffect, useRef, useState } from 'react';
import { assortment, product } from '../game/catalog';
import type { Game, Store, Visit } from '../game/types';
import { useSession } from '../session';
import { clock, rub } from './format';
import { GoodsAt } from './icons';

const W = 1200;
const H = 330;
const GROUND = 262;
const DOOR = 600;
const MAX_WALKERS = 14;

const COATS = ['#c8232c', '#2f7d46', '#7a4fa3', '#d9763a', '#1b4f86', '#3b4a59', '#b8517a', '#8a6b2f'];
const SKINS = ['#f1c9a5', '#e0ac7e', '#b97f55', '#f6d7bd'];

interface Walker {
  key: number;
  fromLeft: boolean;
  coat: string;
  skin: string;
  lane: number;
  delay: number;
  text: string;
  good: boolean;
}

function describe(v: Visit): { text: string; good: boolean } {
  if (v.outcome === 'bought') return { text: `+${v.sum} ₽`, good: true };
  if (v.outcome === 'partial') return { text: `+${v.sum} ₽, но не всё`, good: true };
  if (v.outcome === 'tooPricey') return { text: 'Дорого!', good: false };
  return { text: `Нет ${product(v.missed[0]).gen}`, good: false };
}

type Rgb = [number, number, number];
const SKY: [number, Rgb][] = [
  [8, [190, 222, 236]],
  [16, [174, 214, 235]],
  [18.5, [240, 196, 160]],
  [20, [98, 104, 150]],
  [22, [34, 48, 86]],
];

function sky(minute: number): string {
  const h = minute / 60;
  const i = Math.max(1, SKY.findIndex(([at]) => h <= at));
  const [a, ca] = SKY[i - 1];
  const [b, cb] = SKY[i];
  const k = Math.min(1, Math.max(0, (h - a) / (b - a)));
  return `rgb(${ca.map((c, j) => Math.round(c + (cb[j] - c) * k)).join(',')})`;
}

function Houses({ dark }: { dark: boolean }) {
  // панельные дома: x, ширина, этажи
  const blocks = [[-20, 190, 5], [185, 130, 9], [330, 170, 5], [720, 150, 5], [885, 120, 9], [1020, 210, 5]];
  return (
    <g>
      {blocks.map(([x, w, floors], b) => {
        const h = floors * 21 + 14;
        const cols = Math.floor((w - 12) / 22);
        return (
          <g key={x}>
            <rect x={x} y={GROUND - 12 - h} width={w} height={h} fill={dark ? '#4a5878' : b % 2 ? '#d3dde2' : '#c4d1d8'} />
            {Array.from({ length: floors * cols }, (_, i) => {
              const lit = dark && (i * 7 + b * 5) % 3 !== 0;
              return (
                <rect
                  key={i}
                  x={x + 10 + (i % cols) * 22}
                  y={GROUND - h + Math.floor(i / cols) * 21}
                  width="12"
                  height="11"
                  fill={lit ? '#ffd87a' : dark ? '#33405f' : '#9db4c1'}
                />
              );
            })}
          </g>
        );
      })}
    </g>
  );
}

function Awning({ x, y, w, h, stripes }: { x: number; y: number; w: number; h: number; stripes: number }) {
  const s = w / stripes;
  return (
    <g>
      {Array.from({ length: stripes }, (_, i) => (
        <path
          key={i}
          d={`M${x + i * s} ${y}h${s}v${h}a${s / 2} ${s / 2.6} 0 0 1 ${-s} 0z`}
          fill={i % 2 ? '#fff' : '#c8232c'}
        />
      ))}
    </g>
  );
}

/** Витрина показывает настоящие остатки: пусто, один, два или три ряда. */
function Showcase({ game, store, x, y, cols, cell }: { game: Game; store: Store; x: number; y: number; cols: number; cell: number }) {
  return (
    <g>
      {assortment(game.stage).map((p, i) => {
        const qty = store.stock[p.id].qty;
        const copies = qty === 0 ? 0 : qty < 8 ? 1 : qty < 20 ? 2 : 3;
        const cx = x + (i % cols) * cell;
        const cy = y + Math.floor(i / cols) * (cell + 5);
        return (
          <g key={p.id}>
            <rect x={cx} y={cy + cell - 3} width={cell - 3} height="3" fill="#8b9dab" />
            {Array.from({ length: copies }, (_, c) => (
              <GoodsAt key={c} id={p.id} size={cell * 0.72} x={cx + 1 + c * (cell * 0.12)} y={cy + cell * 0.22 - 1} />
            ))}
          </g>
        );
      })}
    </g>
  );
}

function Kiosk({ game, store, dark }: { game: Game; store: Store; dark: boolean }) {
  return (
    <g>
      <rect x="478" y="116" width="244" height="150" rx="4" fill="#1b4f86" />
      <rect x="478" y="236" width="244" height="30" fill="#143d69" />
      <rect x="496" y="150" width="208" height="76" fill={dark ? '#fff1c4' : '#e3f0f6'} />
      <Showcase game={game} store={store} x={502} y={152} cols={6} cell={33} />
      <path d="M496 192h208" stroke="#1b4f86" strokeWidth="4" />
      <rect x="566" y="194" width="68" height="32" fill={dark ? '#ffe08a' : '#b9d3e0'} />
      <circle cx="600" cy="206" r="8" fill="#f1c9a5" />
      <path d="M586 226c0-12 28-12 28 0z" fill="#2f7d46" />
      <path d="M592 203c2-7 14-7 16 0z" fill="#fff" />
      <rect x="558" y="226" width="84" height="6" fill="#d7e1e7" />
      <Awning x={466} y={112} w={268} h={22} stripes={14} />
      <rect x="524" y="80" width="152" height="32" rx="3" fill="#ffd21f" />
      <text x="600" y="104" textAnchor="middle" className="scene-sign" fontSize="27">Ларёк</text>
    </g>
  );
}

function Shop({ game, store, dark, network }: { game: Game; store: Store; dark: boolean; network: boolean }) {
  const glass = dark ? '#fff1c4' : '#e3f0f6';
  return (
    <g>
      <rect x="400" y="88" width="400" height="178" fill="#e9e2d3" />
      <rect x="400" y="246" width="400" height="20" fill="#8f9ba5" />
      <rect x="392" y="60" width="416" height="42" rx="3" fill="#1b4f86" />
      <text x="600" y="90" textAnchor="middle" className="scene-sign light" fontSize="30">
        {network ? `Сеть «У дома», ${store.name}` : 'Магазин «У дома»'}
      </text>
      <rect x="414" y="132" width="146" height="108" fill={glass} />
      <rect x="640" y="132" width="146" height="108" fill={glass} />
      <Showcase game={game} store={store} x={418} y={134} cols={network ? 5 : 4} cell={network ? 28 : 31} />
      <circle cx="684" cy="180" r="10" fill="#f1c9a5" />
      <path d="M666 214c0-26 36-26 36 0z" fill="#2f7d46" />
      <path d="M674 176c2-9 18-9 20 0z" fill="#fff" />
      <rect x="652" y="212" width="122" height="28" fill="#b98a4e" />
      <rect x="724" y="194" width="32" height="18" rx="2" fill="#3b4a59" />
      <rect x="729" y="198" width="14" height="7" fill="#9fe0b4" />
      <rect x="572" y="138" width="56" height="128" fill="#143d69" />
      <rect x="577" y="144" width="22" height="116" fill={glass} />
      <rect x="601" y="144" width="22" height="116" fill={glass} />
      <Awning x={406} y={110} w={160} h={14} stripes={10} />
      <Awning x={634} y={110} w={160} h={14} stripes={10} />
      {network && (
        <g>
          <path d="M420 60V34M780 60V34" stroke="#5b6b78" strokeWidth="3" />
          <path d="M420 34h30l-6 8 6 8h-30zM780 34h-30l6 8-6 8h30z" fill="#c8232c" />
        </g>
      )}
    </g>
  );
}

function Truck({ waiting }: { waiting: boolean }) {
  return (
    <g className={waiting ? 'truck here' : 'truck'}>
      <rect x="826" y="196" width="112" height="66" rx="3" fill="#f7f9fa" />
      <path d="M826 218h112v10H826z" fill="#c8232c" />
      <path d="M938 214h28l18 24v24h-46z" fill="#2f7fc4" />
      <path d="M946 220h17l12 17h-29z" fill="#cfe6f2" />
      {[850, 916, 962].map((cx) => (
        <g key={cx}>
          <circle cx={cx} cy="264" r="12" fill="#26333f" />
          <circle cx={cx} cy="264" r="5" fill="#a9b7c2" />
        </g>
      ))}
    </g>
  );
}

function Person({ w }: { w: Walker }) {
  return (
    <g className={`walker ${w.fromLeft ? 'from-left' : 'from-right'}`} style={{ animationDelay: `${w.delay}s` }}>
      <g transform={`translate(0 ${w.lane})`}>
        <g className="legs">
          <path className="leg a" d="M-4 -26v24" />
          <path className="leg b" d="M4 -26v24" />
        </g>
        <path d="M-10 -25v-18a10 10 0 0 1 20 0v18z" fill={w.coat} />
        <circle cy="-60" r="8" fill={w.skin} />
        <path d="M-8 -61a8 8 0 0 1 16 0c-4-3-12-3-16 0z" fill="#3c2a20" />
        <g className="bubble" style={{ animationDelay: `${w.delay}s` }}>
          <rect x={-w.text.length * 3.9 - 9} y="-103" width={w.text.length * 7.8 + 18} height="25" rx="4" fill={w.good ? '#157a4e' : '#b51d26'} />
          <text y="-85" textAnchor="middle" fill="#fff" fontSize="15" fontWeight="600">{w.text}</text>
        </g>
      </g>
    </g>
  );
}

export function Scene({ store }: { store: Store }) {
  const s = useSession();
  const g = s.game;
  const [walkers, setWalkers] = useState<Walker[]>([]);
  const key = useRef(0);

  useEffect(() => {
    const visits = s.visits.filter((v) => v.storeId === store.id);
    if (!visits.length) return;
    const fresh = visits.slice(0, 5).map((v, i): Walker => {
      const n = key.current++;
      return {
        key: n,
        fromLeft: n % 2 === 0,
        coat: COATS[(n * 5) % COATS.length],
        skin: SKINS[(n * 3) % SKINS.length],
        lane: (n * 11) % 34,
        delay: i * 0.35,
        ...describe(v),
      };
    });
    setWalkers((old) => [...old, ...fresh].slice(-MAX_WALKERS));
    // визиты меняются вместе со счётчиком visitsAt
  }, [s.visitsAt, store.id]);

  useEffect(() => setWalkers([]), [store.id, s.sceneId]);

  const dark = g.minute >= 19 * 60;
  const waiting = store.orders.some((o) => o.waiting);
  const today = store.today;

  return (
    <section className={`scene speed-${s.speed}`} aria-label="Улица перед магазином">
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMax slice" role="img" aria-label={`${store.name}, ${clock(g.minute)}. Сегодня покупателей: ${today.visitors}`}>
        <rect width={W} height={H} fill={sky(g.minute)} />
        {dark ? <circle cx="250" cy="44" r="16" fill="#f4f0d8" /> : <circle cx={120 + ((g.minute - 480) / 660) * 840} cy="38" r="20" fill="#ffd21f" />}
        <Houses dark={dark} />
        <rect y={GROUND - 12} width={W} height="16" fill={dark ? '#3f6152' : '#83ae7b'} />
        <rect y={GROUND + 4} width={W} height={H - GROUND} fill={dark ? '#5d6880' : '#b4bfc6'} />
        <path d={`M0 ${GROUND + 5}H${W}`} stroke={dark ? '#76829b' : '#dbe2e6'} strokeWidth="3" />
        {store.kind === 'kiosk' ? <Kiosk game={g} store={store} dark={dark} /> : <Shop game={g} store={store} dark={dark} network={g.stage === 'network'} />}
        {waiting && <Truck waiting />}
        <g transform={`translate(${DOOR} ${GROUND + 26})`}>
          {walkers.map((w) => (
            <g key={w.key} onAnimationEnd={(e) => e.animationName.startsWith('walk') && setWalkers((old) => old.filter((x) => x.key !== w.key))}>
              <Person w={w} />
            </g>
          ))}
        </g>
      </svg>
      <p className="scene-note">
        {today.visitors
          ? `Сегодня зашли ${today.visitors}, довольны ${today.happy}. Доверие ${Math.round(store.adapt.loyalty)}%`
          : `Покупателей сегодня ещё не было. Доверие ${Math.round(store.adapt.loyalty)}%`}
        {store.debt > 0 && `. Долг ${rub(store.debt)}`}
      </p>
    </section>
  );
}
