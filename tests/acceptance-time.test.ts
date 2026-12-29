import { describe, expect, it } from 'vitest';
import { DemoProvider } from '../src/data/demoProvider';
import { backgroundGapTickMs } from '../src/services/clockService';

const MIN = 60_000;
const BASE = new Date('2026-12-29T20:00:00+08:00').getTime();

describe('Phase 1.5 時間與模擬引擎驗收', () => {
  it('1x → 60x → 600x → 1x：simNow 精確推進、remainUntil 不變', async () => {
    const p = new DemoProvider(BASE);
    await p.startWash('W-01', 'std'); // 30 分，remainUntil = BASE+30min
    const remainUntil = (await p.getMachine('W-01'))!.remainUntil;
    expect(remainUntil).toBe(BASE + 30 * MIN);

    p.setSpeed(1);
    p.tick(1000);
    expect(p.getSnapshot().simNow).toBe(BASE + 1000);
    p.setSpeed(60);
    expect(p.getSnapshot().simNow).toBe(BASE + 1000); // 切速本身不跳躍
    p.tick(1000);
    expect(p.getSnapshot().simNow).toBe(BASE + 1000 + MIN);
    p.setSpeed(600);
    p.tick(1000);
    expect(p.getSnapshot().simNow).toBe(BASE + 1000 + MIN + 10 * MIN);
    p.setSpeed(1);
    p.tick(5000);
    expect(p.getSnapshot().simNow).toBe(BASE + 1000 + MIN + 10 * MIN + 5000);
    // 洗衣中多次切速，結束絕對時間始終不變
    expect((await p.getMachine('W-01'))!.remainUntil).toBe(remainUntil);
  });

  it('多次快速切換速度（含無效速度）不造成跳躍或負數', async () => {
    const p = new DemoProvider(BASE);
    await p.startWash('W-01', 'quick');
    let expected = BASE;
    for (const speed of [60, 600, 1, 600, 60, 1, 1, 600] as const) {
      p.setSpeed(speed);
      p.tick(100);
      expected += 100 * speed;
      expect(p.getSnapshot().simNow).toBe(expected);
    }
    p.setSpeed(2); // 無效速度應被忽略
    p.setSpeed(-600);
    expect(p.getSnapshot().speed).toBe(600);
    p.tick(-5000); // 負 delta 不倒退
    expect(p.getSnapshot().simNow).toBe(expected);
    const m = (await p.getMachine('W-01'))!;
    expect(m.remainUntil! - p.getSnapshot().simNow).toBeGreaterThan(0);
  });

  it('剩餘時間歸零：完成事件只觸發一次、倒數不為負、狀態不回跳', async () => {
    const p = new DemoProvider(BASE);
    const finished: string[] = [];
    p.notifications.onNotify((n) => {
      if (n.eventKey.startsWith('finished:W-01')) finished.push(n.eventKey);
    });
    await p.startWash('W-01', 'quick'); // 15 分
    p.setSpeed(600);
    p.tick(1500); // 恰好 15 分鐘模擬時間
    let m = (await p.getMachine('W-01'))!;
    expect(['finishing', 'completed']).toContain(m.status);
    p.tick(1000); // 再 10 分鐘，跨過 180 秒確認窗口
    m = (await p.getMachine('W-01'))!;
    expect(m.status).toBe('completed');
    expect(m.remainUntil).toBeUndefined();
    for (let i = 0; i < 10; i++) p.tick(1000); // 持續推進不重複完成
    expect(finished).toHaveLength(1);
    expect((await p.getMachine('W-01'))!.status).toBe('occupied');
  });

  it('DEMO 重置：速度/餘額/狀態回復，且不冒出上一輪通知', async () => {
    const p = new DemoProvider(BASE);
    await p.startWash('W-01', 'fine');
    p.setSpeed(600);
    p.tick(3000);
    const afterReset: string[] = [];
    p.notifications.onNotify((n) => afterReset.push(n.eventKey));
    p.reset();
    // 重置當下只應有 reset 通知（seed 回放不得冒出 occupied 等舊事件）
    expect(afterReset).toHaveLength(1);
    expect(afterReset[0]).toMatch(/^reset:/);
    const snap = p.getSnapshot();
    expect(snap.balance).toBe(120);
    expect(snap.speed).toBe(1);
    expect(snap.machines.find((m) => m.machineId === 'W-01')?.status).toBe('idle');
    expect(snap.machines.find((m) => m.machineId === 'W-07')?.status).toBe('occupied');
  });

  it('背景/恢復校正：backgroundGapTickMs 上限 1 小時模擬時間', () => {
    expect(backgroundGapTickMs(10 * MIN, 1)).toBe(10 * MIN);
    expect(backgroundGapTickMs(10 * MIN, 60)).toBe(60_000); // 60 秒真實 = 1 小時模擬
    expect(backgroundGapTickMs(10 * MIN, 600)).toBe(6_000);
    expect(backgroundGapTickMs(-1000, 60)).toBe(0);
    // 以校正值 tick 後 simNow 恰推進上限，不爆量
    const p = new DemoProvider(BASE);
    p.setSpeed(600);
    p.tick(backgroundGapTickMs(10 * MIN, 600));
    expect(p.getSnapshot().simNow).toBe(BASE + 60 * MIN);
  });
});
