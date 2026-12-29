import { describe, expect, it } from 'vitest';
import { DemoProvider } from '../src/data/demoProvider';
import type { AppNotification } from '../src/domain/notification';

const BASE = new Date('2026-12-29T20:00:00+08:00').getTime();

function collect(p: DemoProvider): AppNotification[] {
  const list: AppNotification[] = [];
  p.notifications.onNotify((n) => list.push(n));
  return list;
}

describe('Phase 1.5 通知驗收', () => {
  it('洗衣完成通知只觸發一次且對應正確機台', async () => {
    const p = new DemoProvider(BASE, { seedScenario: false });
    const notes = collect(p);
    await p.startWash('W-05', 'quick');
    p.setSpeed(600);
    for (let i = 0; i < 10; i++) p.tick(1000); // 100 分鐘模擬
    const finished = notes.filter((n) => n.eventKey.startsWith('finished:'));
    expect(finished).toHaveLength(1);
    expect(finished[0]!.eventKey).toContain('W-05');
    expect(finished[0]!.message).toContain('W-05');
  });

  it('佔用提醒只觸發一次（預設情境 W-07）', () => {
    const p = new DemoProvider(BASE);
    const notes = collect(p);
    p.setSpeed(60);
    for (let i = 0; i < 60; i++) p.tick(1000); // 60 分鐘模擬
    const occupied = notes.filter((n) => n.eventKey.startsWith('occupied:W-07'));
    expect(occupied).toHaveLength(1);
  });

  it('空機通知對應正確機台且只通知隊首一次', async () => {
    const p = new DemoProvider(BASE, { seedScenario: false });
    const notes = collect(p);
    await p.startWash('W-03', 'quick', 'resident-x');
    await p.joinQueue('W-03'); // 主要使用者排隊
    p.setSpeed(600);
    p.tick(2000); // 洗完 + 確認窗口
    await p.takeClothes('W-03', 'resident-x');
    const idleNotes = notes.filter((n) => n.eventKey.startsWith('idle-for-me:'));
    expect(idleNotes).toHaveLength(1);
    expect(idleNotes[0]!.message).toContain('W-03');
    for (let i = 0; i < 5; i++) p.tick(1000);
    expect(notes.filter((n) => n.eventKey.startsWith('idle-for-me:'))).toHaveLength(1);
  });

  it('重置後不出現上一輪舊通知；事件鍵全域唯一', async () => {
    const p = new DemoProvider(BASE, { seedScenario: false });
    await p.startWash('W-01', 'quick');
    p.setSpeed(600);
    p.tick(3000); // 完成 + 佔用通知已發
    const afterReset: AppNotification[] = [];
    p.notifications.onNotify((n) => afterReset.push(n));
    p.reset();
    expect(afterReset.map((n) => n.eventKey)).toEqual([expect.stringMatching(/^reset:/)]);
    p.setSpeed(600);
    for (let i = 0; i < 5; i++) p.tick(1000);
    const keys = afterReset.map((n) => n.eventKey);
    expect(new Set(keys).size).toBe(keys.length); // 唯一識別、無重複
    expect(keys.some((k) => k.startsWith('finished:W-01'))).toBe(false);
  });
});
