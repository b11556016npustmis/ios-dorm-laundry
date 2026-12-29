/**
 * 模擬時鐘：全域統一 Unix timestamp 毫秒。
 * 1x / 60x / 600x 共用同一套計算：simDelta = realDelta * speed；
 * 切換速度只改倍率、不動目前時間，因此倒數不會跳躍。
 */
export type SimSpeed = 1 | 60 | 600;

export class ClockService {
  private nowMs: number;
  private speed: SimSpeed = 1;

  constructor(baseMs: number) {
    this.nowMs = baseMs;
  }

  now(): number {
    return this.nowMs;
  }

  getSpeed(): SimSpeed {
    return this.speed;
  }

  setSpeed(speed: SimSpeed): void {
    this.speed = speed;
  }

  /** 以真實經過時間推進，回傳模擬經過毫秒 */
  advance(realDeltaMs: number): number {
    const simDelta = Math.max(0, realDeltaMs) * this.speed;
    this.nowMs += simDelta;
    return simDelta;
  }


  reset(baseMs: number): void {
    this.nowMs = baseMs;
    this.speed = 1;
  }
}

/** 剩餘時間格式化（毫秒 → m:ss，超過 60 分顯示 h:mm:ss） */
export function formatDuration(ms: number): string {
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  return `${m}:${String(s).padStart(2, '0')}`;
}

/**
 * 背景恢復校正：以真實間隔推進，但模擬時間上限 1 小時，
 * 避免長時間離開造成爆量運算。回傳應傳入 tick 的真實毫秒數。
 */
export function backgroundGapTickMs(gapMs: number, speed: number): number {
  return Math.min(Math.max(0, gapMs), 3_600_000 / Math.max(1, speed));
}
