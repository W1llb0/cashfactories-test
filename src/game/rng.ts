import type { Game } from './types';

/** mulberry32. Состояние лежит в игре, поэтому после перезапуска случайность продолжается с того же места. */
export function random(g: Game): number {
  g.rng = (g.rng + 0x6d2b79f5) | 0;
  let t = Math.imul(g.rng ^ (g.rng >>> 15), 1 | g.rng);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

export function poisson(g: Game, mean: number): number {
  const limit = Math.exp(-mean);
  let k = 0;
  let p = random(g);
  while (p > limit) {
    k++;
    p *= random(g);
  }
  return k;
}

export function binomial(g: Game, n: number, p: number): number {
  if (p <= 0) return 0;
  let hits = 0;
  for (let i = 0; i < n; i++) if (random(g) < p) hits++;
  return hits;
}

export function pickWeighted<T>(g: Game, items: T[], weights: number[]): T {
  let total = 0;
  for (const w of weights) total += w;
  let roll = random(g) * total;
  for (let i = 0; i < items.length; i++) {
    roll -= weights[i];
    if (roll < 0) return items[i];
  }
  return items[items.length - 1];
}
