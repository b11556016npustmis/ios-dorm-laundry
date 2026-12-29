import type { DataSource } from '../data/dataSource';
import type { AppSnapshot } from '../data/types';

/** 統一 Store：UI 只從這裡讀資料，不直接依賴 Provider 內部實作。 */
export class AppStore {
  private snapshot: AppSnapshot;
  private listeners = new Set<(s: AppSnapshot) => void>();

  constructor(private source: DataSource) {
    this.snapshot = source.getSnapshot();
    source.subscribe((s) => {
      this.snapshot = s;
      for (const cb of this.listeners) cb(s);
    });
  }

  get(): AppSnapshot {
    return this.snapshot;
  }

  get dataSource(): DataSource {
    return this.source;
  }

  subscribe(cb: (s: AppSnapshot) => void): () => void {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  }
}
