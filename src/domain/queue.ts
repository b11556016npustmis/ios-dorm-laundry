export interface QueueEntry {
  queueId: string;
  machineId: string;
  userId: string;
  joinedAt: number;
  state: 'waiting' | 'notified' | 'done' | 'left';
}

/** 結構化排隊：防重複加入、可取消、依加入時間排序、依序處理。 */
export class QueueBook {
  private entries: QueueEntry[] = [];
  private seq = 0;

  join(machineId: string, userId: string, now: number): QueueEntry | null {
    if (this.positionOf(machineId, userId) !== null) return null; // 防重複
    const entry: QueueEntry = {
      queueId: `q-${++this.seq}`,
      machineId,
      userId,
      joinedAt: now,
      state: 'waiting',
    };
    this.entries.push(entry);
    return entry;
  }

  /** 種子/情境用：直接登記（仍防重複） */
  seed(machineId: string, userId: string, joinedAt: number): void {
    this.join(machineId, userId, joinedAt);
  }

  cancel(machineId: string, userId: string): boolean {
    const e = this.entries.find(
      (x) => x.machineId === machineId && x.userId === userId && x.state !== 'done' && x.state !== 'left',
    );
    if (!e) return false;
    e.state = 'left';
    return true;
  }

  /** 完成排隊（已開始使用） */
  complete(machineId: string, userId: string): void {
    const e = this.entries.find(
      (x) => x.machineId === machineId && x.userId === userId && (x.state === 'waiting' || x.state === 'notified'),
    );
    if (e) e.state = 'done';
  }

  active(machineId: string): QueueEntry[] {
    return this.entries
      .filter((x) => x.machineId === machineId && (x.state === 'waiting' || x.state === 'notified'))
      .sort((a, b) => a.joinedAt - b.joinedAt);
  }

  count(machineId: string): number {
    return this.active(machineId).length;
  }

  head(machineId: string): QueueEntry | null {
    return this.active(machineId)[0] ?? null;
  }

  /** 1-based 順位；不在隊伍中回傳 null */
  positionOf(machineId: string, userId: string): number | null {
    const idx = this.active(machineId).findIndex((x) => x.userId === userId);
    return idx === -1 ? null : idx + 1;
  }

}
