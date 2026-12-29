// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { DemoProvider } from '../src/data/demoProvider';
import { FLOORS, MACHINES } from '../src/config/dormConfig';
import type { FloorConfig, MachineConfig } from '../src/domain/machine';
import { statusBucket } from '../src/domain/machineStatus';
import { renderFloorPlan } from '../src/ui/floorPlan';
import { renderMachineList } from '../src/ui/machineList';
import { MachineSheet } from '../src/ui/machineSheet';
import { IslandNotifier } from '../src/ui/notifications';
import { drawCurrentChart } from '../src/ui/charts';

const BASE = new Date('2026-12-29T20:00:00+08:00').getTime();

// 驗收用測試配置：3 樓層、每層不同台數、不同且不連續的機台 ID
const TEST_FLOORS: FloorConfig[] = [
  { id: '2F', label: '2F 洗衣間' },
  { id: '3F', label: '3F 洗衣間' },
  { id: '9F', label: '9F 洗衣間' },
];
const TEST_MACHINES: MachineConfig[] = [
  { id: 'X-10', floorId: '2F', label: 'X-10', type: 'washer' },
  { id: 'X-30', floorId: '2F', label: 'X-30', type: 'washer' },
  { id: 'M-7', floorId: '3F', label: 'M-7', type: 'washer' },
  { id: 'Q-99', floorId: '9F', label: 'Q-99', type: 'washer' },
  { id: 'Q-100', floorId: '9F', label: 'Q-100', type: 'washer' },
  { id: 'Q-205', floorId: '9F', label: 'Q-205', type: 'dryer' },
];

describe('Phase 1.5 機台配置驗收（測試 fixture 注入）', () => {
  it('3 樓層/不同台數/不連續 ID：snapshot、統計、排隊、詳細資訊不依賴 4F/5F 八台', async () => {
    const p = new DemoProvider(BASE, { machines: TEST_MACHINES, seedScenario: false });
    const snap = p.getSnapshot();
    expect(snap.machines.map((m) => m.machineId)).toEqual(['X-10', 'X-30', 'M-7', 'Q-99', 'Q-100', 'Q-205']);
    for (const f of TEST_FLOORS) {
      const expected = TEST_MACHINES.filter((m) => m.floorId === f.id).length;
      expect(snap.machines.filter((m) => m.floorId === f.id)).toHaveLength(expected);
    }
    // 統計：全部 idle 大類
    expect(snap.machines.filter((m) => statusBucket(m.status) === 'idle')).toHaveLength(6);
    // 排隊與洗衣在自訂 ID 上運作
    expect((await p.joinQueue('Q-205', 'user-a')).ok).toBe(true);
    expect((await p.getMachine('Q-205'))!.queueCount).toBe(1);
    expect((await p.startWash('M-7', 'quick', 'user-a')).ok).toBe(true);
    const m7 = (await p.getMachine('M-7'))!;
    expect(['washing', 'finishing']).toContain(m7.status);
    expect(m7.floorId).toBe('3F');
    expect(m7.sensors).not.toBeNull();
    expect(m7.history.length).toBeGreaterThan(1);
    // 不存在的機台不應被假造
    expect(await p.getMachine('W-01')).toBeNull();
  });

  it('正式 DEMO 配置未被測試 fixture 污染', () => {
    expect(FLOORS.map((f) => f.id)).toEqual(['4F', '5F']);
    expect(MACHINES).toHaveLength(8);
    const p = new DemoProvider(BASE);
    expect(p.getSnapshot().machines).toHaveLength(8);
  });

  it('平面圖/列表渲染自訂配置（DOM 層驗證，非真實瀏覽器）', async () => {
    const p = new DemoProvider(BASE, { machines: TEST_MACHINES, seedScenario: false });
    const snap = p.getSnapshot();
    const opened: string[] = [];
    const plan = renderFloorPlan(
      snap.machines.filter((m) => m.floorId === '9F'),
      '9F 洗衣間',
      snap.simNow,
      (id) => opened.push(id),
    );
    expect(plan.textContent).toContain('9F 洗衣間平面圖');
    const buttons = plan.querySelectorAll('button.machine');
    expect(buttons).toHaveLength(3);
    (buttons[2] as HTMLButtonElement).click();
    expect(opened).toEqual(['Q-205']);

    const list = renderMachineList(snap.machines.filter((m) => m.floorId === '2F'), snap.simNow, () => {});
    expect(list.querySelectorAll('button')).toHaveLength(2);
    expect(list.textContent).toContain('X-10');
    expect(list.textContent).toContain('X-30');
  });
});

describe('Phase 1.5 UI DOM 驗收（jsdom，非真實瀏覽器/實機）', () => {
  function sheetFixture() {
    document.body.innerHTML =
      '<div id="sheetWrap" class="hidden"><div id="sheet" class="translate-y-full"><div id="sheetBody"></div></div></div>';
    const actions = {
      startWash: vi.fn(), joinQueue: vi.fn(), cancelQueue: vi.fn(),
      takeClothes: vi.fn(), reportFault: vi.fn(), restoreMachine: vi.fn(), refreshIcons: vi.fn(),
    };
    const sheet = new MachineSheet(
      document.getElementById('sheetWrap')!,
      document.getElementById('sheet')!,
      document.getElementById('sheetBody')!,
      actions,
    );
    return { sheet, actions };
  }

  it('Bottom Sheet 開啟顯示機台詳細、焦點移入關閉鈕、Esc 關閉', () => {
    const { sheet } = sheetFixture();
    const p = new DemoProvider(BASE);
    sheet.open('W-01', p.getSnapshot());
    expect(sheet.isOpen).toBe(true);
    expect(document.getElementById('sheetWrap')!.classList.contains('hidden')).toBe(false);
    expect(document.getElementById('sheetBody')!.textContent).toContain('W-01');
    expect(document.getElementById('sheetBody')!.textContent).toContain('模擬感測數據（DEMO）');
    expect(document.activeElement?.getAttribute('aria-label')).toBe('關閉');
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(sheet.isOpen).toBe(false);
  });

  it('Sheet 快速關閉再開啟不被舊 timeout 關掉（競態修正）', () => {
    vi.useFakeTimers();
    try {
      const { sheet } = sheetFixture();
      const p = new DemoProvider(BASE);
      sheet.open('W-01', p.getSnapshot());
      sheet.close();
      vi.advanceTimersByTime(100);
      sheet.open('W-05', p.getSnapshot());
      vi.advanceTimersByTime(1000);
      expect(sheet.isOpen).toBe(true);
      expect(document.getElementById('sheetWrap')!.classList.contains('hidden')).toBe(false);
      expect(document.getElementById('sheetBody')!.textContent).toContain('W-05');
    } finally {
      vi.useRealTimers();
    }
  });

  it('動態島佇列依序顯示不覆蓋；clear() 清除舊通知', () => {
    vi.useFakeTimers();
    try {
      document.body.innerHTML = '<div id="island"></div>';
      const island = new IslandNotifier(document.getElementById('island')!, () => '3 台空閒可用（模擬）');
      island.showIdle();
      expect(document.getElementById('island')!.textContent).toContain('空閒可用');
      const mk = (key: string, msg: string) => ({ eventKey: key, icon: 'bell-ring', message: msg, color: '#FF9500', at: 0 });
      island.push(mk('a', '第一則'));
      island.push(mk('b', '第二則'));
      island.push(mk('c', '第三則'));
      expect(document.getElementById('island')!.textContent).toContain('第一則');
      vi.advanceTimersByTime(4200);
      expect(document.getElementById('island')!.textContent).toContain('第二則');
      island.clear(); // 重置：舊佇列（第三則）不得再出現
      expect(document.getElementById('island')!.textContent).toContain('空閒可用');
      vi.advanceTimersByTime(10000);
      expect(document.getElementById('island')!.textContent).not.toContain('第三則');
    } finally {
      vi.useRealTimers();
    }
  });

  it('電流圖以 DPR 設定 canvas 尺寸（mock context，DOM 層驗證）', () => {
    const canvas = document.createElement('canvas');
    Object.defineProperty(canvas, 'clientWidth', { value: 300 });
    const ctx = {
      scale: vi.fn(), clearRect: vi.fn(), beginPath: vi.fn(), moveTo: vi.fn(), lineTo: vi.fn(),
      stroke: vi.fn(), fill: vi.fn(), fillText: vi.fn(), setLineDash: vi.fn(), closePath: vi.fn(),
      strokeStyle: '', fillStyle: '', lineWidth: 0, lineJoin: '', font: '',
    };
    canvas.getContext = (() => ctx) as unknown as typeof canvas.getContext;
    const history = Array.from({ length: 10 }, (_, i) => ({
      at: i * 5000, currentA: i % 3, voltageV: 110, doorAngleDeg: 1, weightKg: 3, faultCode: null, valid: true,
    }));
    drawCurrentChart(canvas, history);
    const dpr = window.devicePixelRatio || 1;
    expect(canvas.width).toBe(300 * dpr);
    expect(canvas.height).toBe(90 * dpr);
    expect(ctx.scale).toHaveBeenCalledWith(dpr, dpr);
    expect(ctx.fillText).toHaveBeenCalledWith('0.5A 閾值', expect.any(Number), expect.any(Number));
  });
});
