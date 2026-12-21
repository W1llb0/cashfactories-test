import type { Game, Operation } from './game/types';
import { SAVE_VERSION } from './game/growth';

const DB = 'larek';
const CHUNK = 500;

type SavedState = Omit<Game, 'ops'> & { opsCount: number };

function done(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

function result<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function open(): Promise<IDBDatabase> {
  const req = indexedDB.open(DB, 1);
  req.onupgradeneeded = () => {
    req.result.createObjectStore('state');
    req.result.createObjectStore('ops');
  };
  return result(req);
}

/**
 * Журнал только растёт, поэтому он лежит пачками по 500 записей и при сохранении
 * переписываются лишь последние пачки. Состояние и журнал пишутся одной транзакцией:
 * после сбоя не бывает так, что деньги новые, а записи старые.
 */
export class SaveFile {
  private saved = 0;
  private constructor(private db: IDBDatabase) {}

  static async open(): Promise<SaveFile> {
    return new SaveFile(await open());
  }

  async load(): Promise<Game | null> {
    const tx = this.db.transaction(['state', 'ops']);
    const [state, chunks] = await Promise.all([
      result(tx.objectStore('state').get('game') as IDBRequest<SavedState | undefined>),
      result(tx.objectStore('ops').getAll() as IDBRequest<Operation[][]>),
    ]);
    if (!state) return null;
    const ops = chunks.flat();
    if (state.version !== SAVE_VERSION) throw new Error('Сохранение от другой версии игры');
    if (ops.length !== state.opsCount) throw new Error('Журнал операций в сохранении неполный');
    this.saved = ops.length;
    const { opsCount: _, ...rest } = state;
    return { ...rest, ops };
  }

  async save(game: Game): Promise<void> {
    const { ops, ...rest } = game;
    const count = ops.length;
    const tx = this.db.transaction(['state', 'ops'], 'readwrite');
    const finished = done(tx);
    tx.objectStore('state').put({ ...rest, opsCount: count } satisfies SavedState, 'game');
    for (let i = Math.floor(this.saved / CHUNK); i * CHUNK < count; i++) {
      tx.objectStore('ops').put(ops.slice(i * CHUNK, (i + 1) * CHUNK), i);
    }
    await finished;
    this.saved = count;
  }

  async clear(): Promise<void> {
    const tx = this.db.transaction(['state', 'ops'], 'readwrite');
    const finished = done(tx);
    tx.objectStore('state').clear();
    tx.objectStore('ops').clear();
    await finished;
    this.saved = 0;
  }
}
