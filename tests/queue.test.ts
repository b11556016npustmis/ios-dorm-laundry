import { describe, expect, it } from 'vitest';
import { QueueBook } from '../src/domain/queue';

describe('QueueBook', () => {
  it('加入排隊有 queueId、順序與人數', () => {
    const q = new QueueBook();
    const a = q.join('W-02', 'user-a', 1000);
    const b = q.join('W-02', 'user-b', 2000);
    expect(a?.queueId).toBeTruthy();
    expect(b?.queueId).not.toBe(a?.queueId);
    expect(q.count('W-02')).toBe(2);
    expect(q.positionOf('W-02', 'user-a')).toBe(1);
    expect(q.positionOf('W-02', 'user-b')).toBe(2);
    expect(q.head('W-02')?.userId).toBe('user-a');
  });

  it('防止重複加入', () => {
    const q = new QueueBook();
    expect(q.join('W-02', 'user-a', 1000)).not.toBeNull();
    expect(q.join('W-02', 'user-a', 2000)).toBeNull();
    expect(q.count('W-02')).toBe(1);
  });

  it('取消排隊後順位遞補，可重新加入', () => {
    const q = new QueueBook();
    q.join('W-02', 'user-a', 1000);
    q.join('W-02', 'user-b', 2000);
    expect(q.cancel('W-02', 'user-a')).toBe(true);
    expect(q.positionOf('W-02', 'user-b')).toBe(1);
    expect(q.cancel('W-02', 'user-a')).toBe(false);
    expect(q.join('W-02', 'user-a', 3000)).not.toBeNull();
    expect(q.positionOf('W-02', 'user-a')).toBe(2);
  });

  it('依序處理：complete 後下一位遞補', () => {
    const q = new QueueBook();
    q.join('W-06', 'user-a', 1000);
    q.join('W-06', 'user-b', 2000);
    q.complete('W-06', 'user-a');
    expect(q.head('W-06')?.userId).toBe('user-b');
    expect(q.count('W-06')).toBe(1);
  });

  it('不同機台排隊互不干擾', () => {
    const q = new QueueBook();
    q.join('W-02', 'user-a', 1000);
    expect(q.join('W-06', 'user-a', 1000)).not.toBeNull();
    expect(q.count('W-02')).toBe(1);
    expect(q.count('W-06')).toBe(1);
  });
});
