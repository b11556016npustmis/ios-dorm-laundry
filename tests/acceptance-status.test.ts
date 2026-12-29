import { describe, expect, it } from 'vitest';
import type { SensorSample } from '../src/domain/machine';
import { LOW_CONFIRM_MS, StatusEvaluator } from '../src/services/statusEvaluator';
import { SimulationEngine } from '../src/services/simulationEngine';

const MIN = 60_000;
const base: SensorSample = {
  at: 0, currentA: 0, voltageV: 110, doorAngleDeg: 1, weightKg: 3.5, faultCode: null, valid: true,
};
const sample = (patch: Partial<SensorSample>): SensorSample => ({ ...base, ...patch });

describe('Phase 1.5 感測與狀態驗收', () => {
  it('180 秒確認窗口邊界：179.999s 未完成、180.000s 完成、181s 不重複轉換', () => {
    const ev = new StatusEvaluator();
    ev.evaluate(sample({ currentA: 4.6, at: 0 }), 0);
    const lowStart = 10 * MIN;
    expect(ev.evaluate(sample({ currentA: 0.03, at: lowStart }), lowStart).status).toBe('finishing');
    expect(
      ev.evaluate(sample({ currentA: 0.03, at: lowStart + LOW_CONFIRM_MS - 1 }), lowStart + LOW_CONFIRM_MS - 1).status,
    ).toBe('finishing');
    const at180 = ev.evaluate(
      sample({ currentA: 0.03, at: lowStart + LOW_CONFIRM_MS }),
      lowStart + LOW_CONFIRM_MS,
    );
    expect(at180.status).toBe('completed');
    expect(at180.completedSince).toBe(lowStart);
    const at181 = ev.evaluate(
      sample({ currentA: 0.03, at: lowStart + 181_000 }),
      lowStart + 181_000,
    );
    expect(at181.status).toBe('completed');
    expect(at181.completedSince).toBe(lowStart); // completedSince 不漂移、不重複觸發
  });

  it('單次低電流不判定完成；電流回升回到 washing', () => {
    const ev = new StatusEvaluator();
    ev.evaluate(sample({ currentA: 3.4, at: 0 }), 0);
    expect(ev.evaluate(sample({ currentA: 0.02, at: MIN }), MIN).status).toBe('finishing');
    expect(ev.evaluate(sample({ currentA: 3.4, at: MIN + 5000 }), MIN + 5000).status).toBe('washing');
    // 再次低電流需重新累計完整窗口
    ev.evaluate(sample({ currentA: 0.02, at: 2 * MIN }), 2 * MIN);
    expect(ev.evaluate(sample({ currentA: 0.02, at: 2 * MIN + 179_000 }), 2 * MIN + 179_000).status).toBe('finishing');
    expect(ev.evaluate(sample({ currentA: 0.02, at: 2 * MIN + 180_000 }), 2 * MIN + 180_000).status).toBe('completed');
  });

  it('洗衣初期中電流（進水）判定洗滌類，不落入 unknown', () => {
    const ev = new StatusEvaluator();
    expect(ev.evaluate(sample({ currentA: 0.45, at: 0 }), 0).status).toBe('finishing');
    expect(ev.evaluate(sample({ currentA: 3.4, at: MIN }), MIN).status).toBe('washing');
  });

  it('感測短暫中斷維持狀態；長中斷降級 offline 且低電流窗口重置', () => {
    const ev = new StatusEvaluator();
    ev.evaluate(sample({ currentA: 3.4, at: 0 }), 0);
    ev.evaluate(sample({ currentA: 0.03, at: MIN }), MIN); // 低電流開始
    // 短暫中斷 30 秒：維持 finishing，窗口保留
    expect(ev.evaluate(sample({ valid: false, at: MIN + 30_000 }), MIN + 30_000).status).toBe('finishing');
    expect(ev.evaluate(sample({ currentA: 0.03, at: MIN + 180_000 }), MIN + 180_000).status).toBe('completed');

    const ev2 = new StatusEvaluator();
    ev2.evaluate(sample({ currentA: 3.4, at: 0 }), 0);
    ev2.evaluate(sample({ currentA: 0.03, at: MIN }), MIN);
    // 中斷超過 STALE_MS（90 秒）→ offline
    expect(ev2.evaluate(sample({ valid: false, at: MIN + 200_000 }), MIN + 200_000).status).toBe('offline');
    // 恢復後低電流窗口重新起算，不沿用中斷前起點直接完成
    expect(ev2.evaluate(sample({ currentA: 0.03, at: MIN + 210_000 }), MIN + 210_000).status).not.toBe('completed');
    expect(ev2.evaluate(sample({ currentA: 0.03, at: MIN + 210_000 + 180_000 }), MIN + 390_000).status).toBe('completed');
  });

  it('完成 → 長時間未取 → occupied；明確取衣（開門+空筒）→ idle', () => {
    const ev = new StatusEvaluator();
    ev.evaluate(sample({ currentA: 0.03, at: 0 }), 0);
    expect(ev.evaluate(sample({ currentA: 0.03, at: 180_000 }), 180_000).status).toBe('completed');
    // completedSince=0，佔用門檻 >10 分鐘
    expect(ev.evaluate(sample({ currentA: 0.03, at: 600_000 }), 600_000).status).toBe('completed');
    expect(ev.evaluate(sample({ currentA: 0.03, at: 600_001 }), 600_001).status).toBe('occupied');
    // 取衣中：門開、仍有衣物
    expect(ev.evaluate(sample({ currentA: 0, doorAngleDeg: 35, at: 660_000 }), 660_000).status).toBe('door_open');
    // 取完：空筒
    const idle = ev.evaluate(sample({ currentA: 0, weightKg: 0, doorAngleDeg: 35, at: 665_000 }), 665_000);
    expect(idle.status).toBe('idle');
    expect(idle.completedSince).toBeNull();
  });

  it('故障與恢復：faultCode → error（清 completedSince），恢復空筒 → idle', () => {
    const ev = new StatusEvaluator();
    ev.evaluate(sample({ currentA: 0.03, at: 0 }), 0);
    ev.evaluate(sample({ currentA: 0.03, at: 180_000 }), 180_000);
    const err = ev.evaluate(sample({ faultCode: 'E-DRIVE', voltageV: 0, at: 240_000 }), 240_000);
    expect(err.status).toBe('error');
    expect(err.completedSince).toBeNull();
    expect(ev.evaluate(sample({ currentA: 0, weightKg: 0, doorAngleDeg: 35, at: 300_000 }), 300_000).status).toBe('idle');
  });

  it('模擬引擎行程電流：進水低→洗滌高→浸泡低→脫水高，判斷器全程不誤判完成', () => {
    const engine = new SimulationEngine([{ id: 'T-1', floorId: '1F', label: 'T-1', type: 'washer' }], 7);
    const ev = new StatusEvaluator();
    const start = 1_000_000_000;
    engine.startWashing('T-1', start, 30, 'user-a', null);
    const statuses = new Set<string>();
    // 每 5 秒取樣完整 30 分鐘行程（跳過偶發 invalid 取樣對狀態的影響檢查）
    for (let t = start; t < start + 30 * MIN; t += 5000) {
      engine.advanceTo(t);
      const s = engine.sample('T-1', t);
      const r = ev.evaluate(s, t);
      statuses.add(r.status);
      expect(r.status).not.toBe('completed');
      expect(r.status).not.toBe('occupied');
    }
    expect(statuses.has('washing')).toBe(true);
    // 行程結束後持續低電流，180 秒後才 completed
    engine.advanceTo(start + 30 * MIN);
    let final = '';
    for (let t = start + 30 * MIN; t <= start + 34 * MIN; t += 5000) {
      const s = engine.sample('T-1', t);
      final = ev.evaluate(s, t).status;
    }
    expect(final).toBe('completed');
  });
});
