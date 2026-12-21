import type { ReactNode } from 'react';
import type { ProductId } from '../game/types';

/** Рисунки товаров, 48 на 48. Одни и те же на полке, в таблицах и в витрине на улице. */
const GOODS: Record<ProductId, ReactNode> = {
  bread: (
    <>
      <path d="M5 25c0-8 8-13 19-13s19 5 19 13c0 4-2 5-2 5v8a3 3 0 0 1-3 3H10a3 3 0 0 1-3-3v-8s-2-1-2-5z" fill="#c98338" />
      <path d="M9 25c0-6 6-9 15-9s15 3 15 9c0 3-2 4-2 4v8H11v-8s-2-1-2-4z" fill="#eab568" />
      <path d="M17 21l4 6M25 20l4 6" stroke="#c98338" strokeWidth="2.5" strokeLinecap="round" />
    </>
  ),
  milk: (
    <>
      <path d="M14 16l4-8h12l4 8v27H14z" fill="#f7fbff" />
      <path d="M14 16l4-8h12l4 8z" fill="#bcd6ea" />
      <rect x="17" y="4" width="14" height="5" rx="1" fill="#2f7fc4" />
      <path d="M14 25h20v11H14z" fill="#2f7fc4" />
      <path d="M24 27c2 3 3 4 3 5.5a3 3 0 0 1-6 0c0-1.5 1-2.5 3-5.5z" fill="#fff" />
    </>
  ),
  water: (
    <>
      <rect x="20" y="3" width="8" height="5" rx="1" fill="#1b4f86" />
      <path d="M20 8h8v5c0 3 5 4 5 9v19a4 4 0 0 1-4 4H19a4 4 0 0 1-4-4V22c0-5 5-6 5-9z" fill="#9fd8f0" />
      <path d="M15 24h18v11H15z" fill="#fff" />
      <path d="M17 30c3-3 5 3 8 0 2-2 4 0 6 0" stroke="#2f7fc4" strokeWidth="2" fill="none" />
    </>
  ),
  coffee: (
    <>
      <path d="M12 15h24l-3 28a2 2 0 0 1-2 2H17a2 2 0 0 1-2-2z" fill="#fff" />
      <path d="M13.5 23h21l-1.5 13H15z" fill="#7a4a2b" />
      <rect x="10" y="10" width="28" height="6" rx="2" fill="#3c2415" />
      <path d="M20 3c-2 2 2 3 0 5M27 3c-2 2 2 3 0 5" stroke="#a9b7c2" strokeWidth="2" fill="none" strokeLinecap="round" />
    </>
  ),
  choco: (
    <>
      <rect x="11" y="6" width="26" height="38" rx="2" fill="#5a2f1b" />
      <path d="M24 6v18M11 15h26" stroke="#7c4a30" strokeWidth="2" />
      <path d="M9 22l4 3 4-3 4 3 4-3 4 3 4-3 4 3 2-2v20a2 2 0 0 1-2 2H11a2 2 0 0 1-2-2z" fill="#c8232c" />
      <rect x="15" y="31" width="18" height="6" rx="1" fill="#ffd21f" />
    </>
  ),
  chips: (
    <>
      <path d="M11 5h26l-2 5 2 28-1 6H12l-1-6 2-28z" fill="#e2502d" />
      <path d="M11 5h26l-2 5H13zM11.5 39h25L36 44H12z" fill="#b93a1c" />
      <ellipse cx="24" cy="25" rx="9" ry="7" fill="#ffd21f" transform="rotate(-18 24 25)" />
      <path d="M18 27c4 1 8-1 11-4" stroke="#d99a00" strokeWidth="1.5" fill="none" />
    </>
  ),
  eggs: (
    <>
      <ellipse cx="14" cy="24" rx="6" ry="8" fill="#f3d9bd" />
      <ellipse cx="24" cy="22" rx="6" ry="8" fill="#fff3e4" />
      <ellipse cx="34" cy="24" rx="6" ry="8" fill="#f3d9bd" />
      <path d="M4 26h40l-3 14a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2z" fill="#7d93a3" />
      <path d="M14 30v8M24 30v8M34 30v8" stroke="#63798a" strokeWidth="2" />
    </>
  ),
  cheese: (
    <>
      <path d="M4 25L34 9c6 2 10 8 10 14v2z" fill="#ffe071" />
      <path d="M4 25h40v15H4z" fill="#f4bd23" />
      <circle cx="14" cy="33" r="3" fill="#d99a00" />
      <circle cx="28" cy="35" r="2.5" fill="#d99a00" />
      <circle cx="37" cy="30" r="2" fill="#d99a00" />
    </>
  ),
  apples: (
    <>
      <path d="M24 15c5-5 17-3 17 9 0 10-7 19-12 19-2 0-3-1-5-1s-3 1-5 1C14 43 7 34 7 24c0-12 12-14 17-9z" fill="#4e9f3d" />
      <path d="M24 15c0-5 2-8 5-10" stroke="#6b4526" strokeWidth="2.5" fill="none" strokeLinecap="round" />
      <path d="M13 22c1-3 3-4 5-4" stroke="#a8d79c" strokeWidth="2.5" fill="none" strokeLinecap="round" />
    </>
  ),
  pasta: (
    <>
      <rect x="11" y="5" width="26" height="39" rx="2" fill="#1f6b52" />
      <rect x="15" y="17" width="18" height="21" rx="2" fill="#fff3d6" />
      <path d="M18 18v19M21 18v19M24 18v19M27 18v19M30 18v19" stroke="#e0a83a" strokeWidth="1.6" />
      <rect x="15" y="9" width="18" height="4" fill="#ffd21f" />
    </>
  ),
  soap: (
    <>
      <rect x="5" y="20" width="38" height="20" rx="8" fill="#e58fa8" />
      <rect x="10" y="24" width="28" height="11" rx="5" fill="#f3b6c6" />
      <circle cx="33" cy="12" r="4" fill="#cfe9f7" />
      <circle cx="24" cy="9" r="2.5" fill="#cfe9f7" />
      <circle cx="39" cy="17" r="2" fill="#cfe9f7" />
    </>
  ),
  lunch: (
    <>
      <path d="M4 20h40l-4 21a2 2 0 0 1-2 2H10a2 2 0 0 1-2-2z" fill="#3b4a59" />
      <ellipse cx="24" cy="20" rx="20" ry="7" fill="#fff" />
      <ellipse cx="17" cy="19" rx="8" ry="4" fill="#d9763a" />
      <ellipse cx="30" cy="18" rx="7" ry="3.5" fill="#5da04a" />
      <ellipse cx="27" cy="22" rx="8" ry="2.5" fill="#f4d58a" />
    </>
  ),
  petfood: (
    <>
      <rect x="9" y="11" width="30" height="32" rx="3" fill="#7a4fa3" />
      <ellipse cx="24" cy="11" rx="15" ry="4" fill="#d7dee4" />
      <path d="M16 22l3 4h10l3-4v10a8 6 0 0 1-16 0z" fill="#ffd21f" />
      <circle cx="21" cy="30" r="1.5" fill="#3b2454" />
      <circle cx="27" cy="30" r="1.5" fill="#3b2454" />
    </>
  ),
  flowers: (
    <>
      <path d="M24 22v14M15 20l8 16M33 20l-8 16" stroke="#2f7d46" strokeWidth="2.5" />
      <circle cx="14" cy="15" r="7" fill="#e2502d" />
      <circle cx="34" cy="15" r="7" fill="#e58fa8" />
      <circle cx="24" cy="12" r="8" fill="#c8232c" />
      <circle cx="24" cy="12" r="3" fill="#ffd21f" />
      <path d="M14 28h20l-6 17h-8z" fill="#9fc6dd" />
    </>
  ),
};

export function GoodsIcon({ id, size = 40 }: { id: ProductId; size?: number }) {
  return (
    <svg className="goods-icon" viewBox="0 0 48 48" width={size} height={size} aria-hidden="true">
      {GOODS[id]}
    </svg>
  );
}

/** Для вставки внутрь другой SVG-сцены */
export function GoodsAt({ id, x, y, size }: { id: ProductId; x: number; y: number; size: number }) {
  return (
    <svg x={x} y={y} width={size} height={size} viewBox="0 0 48 48">
      {GOODS[id]}
    </svg>
  );
}

const line = { fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round' } as const;

export const TAB_ICONS: Record<string, ReactNode> = {
  shelf: <path d="M4 5h16M4 13h16M4 21h16M7 13V9h4v4M14 21v-5h4v5" {...line} />,
  ops: <path d="M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6" {...line} />,
  report: <path d="M4 20h16M7 20v-7M12 20V6M17 20v-10" {...line} />,
  auto: <path d="M20 11a8 8 0 0 0-14.5-4M4 4v4h4M4 13a8 8 0 0 0 14.5 4M20 20v-4h-4" {...line} />,
  demand: <path d="M3 17l6-6 4 4 8-9M15 6h6v6" {...line} />,
  growth: <path d="M4 21V11l4-3v13M8 21V5l8-3v19M16 21v-11l4 2v9M2 21h20M11.5 8h1M11.5 13h1" {...line} />,
};
