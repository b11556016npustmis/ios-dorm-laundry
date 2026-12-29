import { describe, expect, it } from 'vitest';
import { DemoProvider } from '../src/data/demoProvider';
import { ClockService, formatDuration } from '../src/services/clockService';

const MIN = 60_000;
const BASE = new Date('2026-12-29T20:00:00+08:00').getTime();

describe('ClockService 時間系統', () => {
  it('統一毫秒：1x/60x/600x 同一套計算', () => {
    const c = new ClockService(BASE);
    c.advance(1000);
    expect(c.now()).toBe(BASE + 1000);
    c.setSpeed(60);
    c.advance(1000);
    expect(c.now()).toBe(BASE + 1000 + 60_000);
    c.setSpeed(600);
    c.advance(1000);
    expect(c.now()).toBe(BASE + 1000 + 60_000 + 600_000);
  });

  it('切換速度不造成時間跳躍', () => {
    const c = new ClockService(BASE);
    c.advance(5000);
    const before = c.now();
    c.setSpeed(600);
    expect(c.now()).toBe(before);
    c.setSpeed(1);
    expect(c.now()).toBe(before);
  });

  it('formatDuration', () => {
    expect(formatDuration(18 * MIN)).toBe('18:00');
    expect(formatDuration(90_000)).toBe('1:30');
    expect(formatDuration(75 * MIN)).toBe('1:15:00');
    expect(formatDuration(-5)).toBe('0:00');
  });
});

describe('DemoProvider 模擬引擎', () => {
  it('初始情境與原版等價：五狀態齊全、W-07 重度佔用', () => {
    const p = new DemoProvider(BASE);
    const snap = p.getSnapshot();
    const byId = new Map(snap.machines.map((m) => [m.machineId, m]));
    expect(snap.source).toBe('DEMO');
    expect(byId.get('W-01')?.status).toBe('idle');
    expect(['washing', 'finishing']).toContain(byId.get('W-02')?.status);
    expect(byId.get('W-03')?.status).toBe('completed');
    expect(byId.get('W-04')?.status).toBe('error');
    expect(byId.get('W-07')?.status).toBe('occupied');
    expect(byId.get('W-02')?.queueCount).toBe(1);
    expect(byId.get('W-06')?.queueCount).toBe(2);
    expect(snap.balance).toBe(120);
  });

  it('600x 推進：倒數以絕對時間計算、洗完後不自動移除衣物', async () => {
    const p = new DemoProvider(BASE);
    const start = await p.startWash('W-01', 'quick'); // 15 分
    expect(start.ok).toBe(true);
    p.setSpeed(600);
    p.tick(1000); // 模擬 10 分鐘
    let m = (await p.getMachine('W-01'))!;
    expect(['washing', 'finishing']).toContain(m.status);
    expect(m.remainUntil).toBe(BASE + 15 * MIN);
    p.tick(1000); // 再 10 分鐘，洗完
    m = (await p.getMachine('W-01'))!;
    expect(m.status).toBe('completed');
    p.tick(2000); // 再 20 分鐘未取 → 重度佔用，衣物仍在
    m = (await p.getMachine('W-01'))!;
    expect(m.status).toBe('occupied');
    expect(m.mine).toBe(true);
    // 明確取衣事件後才釋放
    const take = await p.takeClothes('W-01');
    expect(take.ok).toBe(true);
    m = (await p.getMachine('W-01'))!;
    expect(m.status).toBe('idle');
  });

  it('防重複扣款：重複 startWash 只扣一次', async () => {
    const p = new DemoProvider(BASE);
    await p.startWash('W-01', 'std');
    const again = await p.startWash('W-01', 'std');
    expect(again.ok).toBe(true);
    expect(p.getSnapshot().balance).toBe(120 - 30);
  });

  it('排隊：防重複、可取消、順位正確', async () => {
    const p = new DemoProvider(BASE);
    const join = await p.joinQueue('W-06'); // 已有 2 人
    expect(join.ok).toBe(true);
    expect((await p.getMachine('W-06'))?.myQueuePosition).toBe(3);
    const dup = await p.joinQueue('W-06');
    expect(dup.ok).toBe(false);
    const cancel = await p.cancelQueue('W-06');
    expect(cancel.ok).toBe(true);
    expect((await p.getMachine('W-06'))?.myQueuePosition).toBeNull();
  });

  it('通知不重複觸發：佔用提醒只發一次', () => {
    const p = new DemoProvider(BASE);
    const messages: string[] = [];
    p.notifications.onNotify((n) => messages.push(n.message));
    p.setSpeed(60);
    for (let i = 0; i < 30; i++) p.tick(1000); // 模擬 30 分鐘
    const occupiedNotices = messages.filter((m) => m.includes('W-07') && m.includes('超過 10 分鐘'));
    expect(occupiedNotices.length).toBeLessThanOrEqual(1);
  });

  it('熱力圖由模擬事件統計，開始洗衣會增加當下時段次數', async () => {
    const p = new DemoProvider(BASE);
    const hour = new Date(BASE).getHours();
    const before = p.getSnapshot().usage[hour]?.sessions ?? 0;
    await p.startWash('W-01', 'quick');
    const after = p.getSnapshot().usage[hour]?.sessions ?? 0;
    expect(after).toBe(before + 1);
    expect(p.getSnapshot().usage).toHaveLength(24);
  });

  it('重置回復初始狀態與餘額', async () => {
    const p = new DemoProvider(BASE);
    await p.startWash('W-01', 'fine');
    expect(p.getSnapshot().balance).toBe(80);
    p.reset();
    const snap = p.getSnapshot();
    expect(snap.balance).toBe(120);
    expect(snap.speed).toBe(1);
    expect(snap.machines.find((m) => m.machineId === 'W-07')?.status).toBe('occupied');
  });

  it('故障回報中斷我的 session 時模擬退款', async () => {
    const p = new DemoProvider(BASE);
    await p.startWash('W-01', 'std');
    expect(p.getSnapshot().balance).toBe(90);
    await p.reportFault('W-01');
    expect(p.getSnapshot().balance).toBe(120);
    expect((await p.getMachine('W-01'))?.status).toBe('error');
    await p.restoreMachine('W-01');
    expect((await p.getMachine('W-01'))?.status).toBe('idle');
  });
});
