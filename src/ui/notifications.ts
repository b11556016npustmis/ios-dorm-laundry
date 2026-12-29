import type { AppNotification } from '../domain/notification';
import { el, icon } from './dom';

/** 動態島通知：佇列依序顯示，不互相覆蓋。 */
export class IslandNotifier {
  private queue: AppNotification[] = [];
  private showing = false;
  private timer: number | null = null;

  constructor(
    private root: HTMLElement,
    private idleText: () => string,
  ) {}

  /** 清除佇列與顯示中通知（DEMO 重置時避免上一輪舊通知殘留） */
  clear(): void {
    this.queue = [];
    this.showing = false;
    if (this.timer !== null) {
      window.clearTimeout(this.timer);
      this.timer = null;
    }
    this.showIdle();
  }

  push(n: AppNotification): void {
    this.queue.push(n);
    if (!this.showing) this.next();
  }

  showIdle(): void {
    if (this.showing) return;
    this.root.replaceChildren(
      icon('washing-machine', 'w-4 h-4 shrink-0 text-[#64D2FF]'),
      el('span', undefined, this.idleText()),
    );
  }

  private next(): void {
    const n = this.queue.shift();
    if (!n) {
      this.showing = false;
      this.showIdle();
      return;
    }
    this.showing = true;
    const span = el('span', 'truncate', n.message);
    this.root.replaceChildren(icon(n.icon, 'w-4 h-4 shrink-0', n.color), span);
    if (this.timer !== null) window.clearTimeout(this.timer);
    this.timer = window.setTimeout(() => this.next(), 4200);
  }
}
