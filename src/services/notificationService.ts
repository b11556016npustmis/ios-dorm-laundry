import type { AppNotification } from '../domain/notification';

/** 站內通知：以 eventKey 去重，同一事件不因每秒重算而重複發出。 */
export class NotificationService {
  private seen = new Set<string>();
  private listeners = new Set<(n: AppNotification) => void>();

  onNotify(cb: (n: AppNotification) => void): () => void {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  }

  /** 回傳是否真的發出（重複事件回傳 false） */
  notify(n: AppNotification): boolean {
    if (this.seen.has(n.eventKey)) return false;
    this.seen.add(n.eventKey);
    for (const cb of this.listeners) cb(n);
    return true;
  }


  clear(): void {
    this.seen.clear();
  }
}
