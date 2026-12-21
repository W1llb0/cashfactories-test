import { useSyncExternalStore } from 'react';
import { newGame } from './game/growth';
import { simulateDays, step } from './game/simulate';
import type { Game, Result, Visit } from './game/types';
import type { SaveFile } from './storage';

export type Speed = 0 | 1 | 3;
const STEP_MS: Record<Exclude<Speed, 0>, number> = { 1: 1300, 3: 420 };
const SAVE_DELAY = 500;

export interface Toast {
  id: number;
  kind: 'ok' | 'error';
  text: string;
}

/** Итог прожитого отрезка. Индексы показывают, какие записи журнала в него вошли. */
export interface Summary {
  fromDay: number;
  toDay: number;
  opsFrom: number;
  opsTo: number;
  autoFrom: number;
}

/**
 * Связывает ядро с React. Игра меняется на месте (копировать десятки тысяч записей на
 * каждый чек дорого), а компоненты узнают об изменениях по счётчику rev.
 */
class Session {
  game: Game = newGame(1);
  rev = 0;
  speed: Speed = 0;
  toasts: Toast[] = [];
  summary: Summary | null = null;
  visits: Visit[] = [];
  visitsAt = 0;
  /** растёт после промотки и новой игры: старых прохожих надо убрать с улицы */
  sceneId = 0;
  saveError = '';

  private file: SaveFile | null = null;
  private listeners = new Set<() => void>();
  private timer = 0;
  private saveTimer = 0;
  private saving: Promise<void> = Promise.resolve();
  private dayStart = { ops: 0, auto: 1 };
  private toastId = 0;

  start(file: SaveFile | null, game: Game | null): void {
    this.file = file;
    this.game = game ?? newGame(Date.now());
    this.markDayStart();
    if (!file) this.saveError = 'Браузер не даёт сохранять данные. Прогресс пропадёт после закрытия вкладки.';
    this.changed();
    addEventListener('pagehide', () => this.saveNow());
    document.addEventListener('visibilitychange', () => document.hidden && this.saveNow());
  }

  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };

  private emit(): void {
    this.rev++;
    this.listeners.forEach((fn) => fn());
  }

  private changed(): void {
    this.emit();
    if (this.file && !this.saveTimer) {
      this.saveTimer = window.setTimeout(() => this.saveNow(), SAVE_DELAY);
    }
  }

  private saveNow(): void {
    clearTimeout(this.saveTimer);
    this.saveTimer = 0;
    const file = this.file;
    if (!file) return;
    this.saving = this.saving
      .then(() => file.save(this.game))
      .then(() => {
        if (this.saveError) {
          this.saveError = '';
          this.emit();
        }
      })
      .catch((e: unknown) => {
        this.saveError = `Не удалось сохранить игру: ${e instanceof Error ? e.message : String(e)}`;
        this.emit();
      });
  }

  /** Выполняет действие игрока и показывает, чем оно закончилось. */
  act<T>(fn: (g: Game) => Result<T>, done?: string | ((value: T) => string)): boolean {
    const res = fn(this.game);
    if (res.ok) {
      if (done) this.toast('ok', typeof done === 'function' ? done(res.value) : done);
    } else {
      this.toast('error', res.reason);
    }
    this.changed();
    return res.ok;
  }

  toast(kind: Toast['kind'], text: string): void {
    const id = ++this.toastId;
    this.toasts = [...this.toasts.slice(-2), { id, kind, text }];
    this.emit();
    setTimeout(() => this.dismiss(id), kind === 'error' ? 8000 : 4000);
  }

  dismiss(id: number): void {
    this.toasts = this.toasts.filter((t) => t.id !== id);
    this.emit();
  }

  setSpeed(speed: Speed): void {
    clearInterval(this.timer);
    this.speed = speed;
    if (speed) {
      this.timer = window.setInterval(() => !document.hidden && this.tick(), STEP_MS[speed]);
    }
    this.emit();
  }

  private markDayStart(): void {
    this.dayStart = { ops: this.game.ops.length, auto: this.game.nextAutoLogId };
  }

  private tick(): void {
    const day = this.game.day;
    const { visits, dayClosed } = step(this.game, false);
    this.visits = visits;
    this.visitsAt++;
    if (dayClosed) {
      this.setSpeed(0);
      this.finish(day, day, this.dayStart);
    }
    this.changed();
  }

  private finish(fromDay: number, toDay: number, from: { ops: number; auto: number }): void {
    this.summary = { fromDay, toDay, opsFrom: from.ops, opsTo: this.game.ops.length, autoFrom: from.auto };
    this.markDayStart();
  }

  skip(days: number): void {
    this.setSpeed(0);
    const day = this.game.day;
    const from = { ops: this.game.ops.length, auto: this.game.nextAutoLogId };
    simulateDays(this.game, days);
    this.visits = [];
    this.sceneId++;
    this.finish(day, this.game.day - 1, from);
    this.changed();
  }

  closeSummary(speed: Speed = 0): void {
    this.summary = null;
    this.setSpeed(speed);
  }

  async restart(): Promise<void> {
    this.setSpeed(0);
    clearTimeout(this.saveTimer);
    this.saveTimer = 0;
    await this.saving;
    await this.file?.clear();
    this.game = newGame(Date.now());
    this.summary = null;
    this.visits = [];
    this.sceneId++;
    this.markDayStart();
    this.changed();
  }
}

export const session = new Session();
if (import.meta.env.DEV) Object.assign(window, { session });

export function useSession(): Session {
  useSyncExternalStore(session.subscribe, () => session.rev);
  return session;
}
