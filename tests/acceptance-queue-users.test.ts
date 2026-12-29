import { describe, expect, it } from 'vitest';
import { DemoProvider } from '../src/data/demoProvider';

const MIN = 60_000;
const BASE = new Date('2026-12-29T20:00:00+08:00').getTime();
const A = 'user-a';
const B = 'user-b';
const C = 'user-c';

describe('Phase 1.5 排隊及扣款驗收（三個 DEMO 使用者）', () => {
  it('A/B/C 依序排隊 → B 取消 → A 洗衣 → A 完成取衣 → C 接續', async () => {
    const p = new DemoProvider(BASE, { seedScenario: false, userId: A });
    // W-01 空閒時三人依序加入排隊（登記順序）
    expect((await p.joinQueue('W-01', A)).ok).toBe(true);
    p.tick(1000);
    expect((await p.joinQueue('W-01', B)).ok).toBe(true);
    p.tick(1000);
    expect((await p.joinQueue('W-01', C)).ok).toBe(true);
    expect((await p.getMachine('W-01'))!.queueCount).toBe(3);
    expect((await p.getMachine('W-01'))!.myQueuePosition).toBe(1);

    // 重複加入被拒
    expect((await p.joinQueue('W-01', B)).ok).toBe(false);
    expect((await p.getMachine('W-01'))!.queueCount).toBe(3);

    // B 取消，C 遞補為第 2 位
    expect((await p.cancelQueue('W-01', B)).ok).toBe(true);
    expect((await p.getMachine('W-01'))!.queueCount).toBe(2);

    // 非隊首（C）不能插隊開始
    expect((await p.startWash('W-01', 'quick', C)).ok).toBe(false);
    expect(p.balanceOf(C)).toBe(120);

    // A 開始洗衣（隊首），扣款 $20，排隊移除
    expect((await p.startWash('W-01', 'quick', A)).ok).toBe(true);
    expect(p.balanceOf(A)).toBe(100);
    expect((await p.getMachine('W-01'))!.queueCount).toBe(1); // 只剩 C

    // 重複點擊開始：不重複扣款
    expect((await p.startWash('W-01', 'quick', A)).ok).toBe(true);
    expect(p.balanceOf(A)).toBe(100);
    // 他人也不能在運轉中開始
    expect((await p.startWash('W-01', 'quick', C)).ok).toBe(false);
    expect(p.balanceOf(C)).toBe(120);

    // A 洗完（15 分 + 180 秒確認）並取衣
    p.setSpeed(600);
    p.tick(2000); // 20 分鐘模擬
    expect((await p.getMachine('W-01'))!.status).toBe('completed');
    expect((await p.takeClothes('W-01', A)).ok).toBe(true);
    expect((await p.getMachine('W-01'))!.status).toBe('idle');

    // C 接續取得使用資格（隊首），扣款正確、排隊清空
    expect((await p.startWash('W-01', 'std', C)).ok).toBe(true);
    expect(p.balanceOf(C)).toBe(90);
    expect((await p.getMachine('W-01'))!.queueCount).toBe(0);
    expect(['washing', 'finishing']).toContain((await p.getMachine('W-01'))!.status);
    // B 全程未扣款
    expect(p.balanceOf(B)).toBe(120);
  });

  it('洗衣中故障 → 退款給原使用者且只退一次；重複觸發不重複退款', async () => {
    const p = new DemoProvider(BASE, { seedScenario: false, userId: A });
    await p.startWash('W-02', 'std', B); // B 洗衣，扣 $30
    expect(p.balanceOf(B)).toBe(90);
    p.setSpeed(60);
    p.tick(1000); // 洗 1 分鐘後故障
    expect((await p.reportFault('W-02')).ok).toBe(true);
    expect(p.balanceOf(B)).toBe(120); // 全額模擬退款給 B
    expect(p.balanceOf(A)).toBe(120);
    expect((await p.getMachine('W-02'))!.status).toBe('error');

    // 重複回報故障：被拒、不重複退款
    expect((await p.reportFault('W-02')).ok).toBe(false);
    expect(p.balanceOf(B)).toBe(120);

    // 恢復後再次回報故障：無進行中 session，不退款
    expect((await p.restoreMachine('W-02')).ok).toBe(true);
    expect((await p.reportFault('W-02')).ok).toBe(true);
    expect(p.balanceOf(B)).toBe(120);
    expect((await p.restoreMachine('W-02')).ok).toBe(true);
    expect((await p.getMachine('W-02'))!.status).toBe('idle');
  });

  it('餘額不足不可開始且不扣款', async () => {
    const p = new DemoProvider(BASE, { seedScenario: false, userId: A, startBalance: 25 });
    expect((await p.startWash('W-01', 'std', A)).ok).toBe(false); // $30 > $25
    expect(p.balanceOf(A)).toBe(25);
    expect((await p.startWash('W-01', 'quick', A)).ok).toBe(true); // $20
    expect(p.balanceOf(A)).toBe(5);
  });

  it('模擬住宿生排隊：機台釋出後依序自動接續（明確事件）', async () => {
    const p = new DemoProvider(BASE); // 預設情境 W-06 剩 7 分、2 人排隊、主人 +11 分取衣
    expect((await p.getMachine('W-06'))!.queueCount).toBe(2);
    p.setSpeed(600);
    p.tick(1500); // 15 分鐘：洗完、取衣、隊首住宿生 1 分鐘後接續
    const m = (await p.getMachine('W-06'))!;
    expect(['washing', 'finishing']).toContain(m.status);
    expect(m.queueCount).toBe(1); // 隊首已開始，剩 1 人
    void MIN;
  });
});
