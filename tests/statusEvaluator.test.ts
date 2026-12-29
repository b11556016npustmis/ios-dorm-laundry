import { describe, expect, it } from 'vitest';
import type { SensorSample } from '../src/domain/machine';
import { StatusEvaluator } from '../src/services/statusEvaluator';

const base: SensorSample = {
  at: 0, currentA: 0, voltageV: 110, doorAngleDeg: 1, weightKg: 3.5, faultCode: null, valid: true,
};
const sample = (patch: Partial<SensorSample>): SensorSample => ({ ...base, ...patch });
const MIN = 60_000;

describe('StatusEvaluator', () => {
  it('高電流判定洗滌中', () => {
    const ev = new StatusEvaluator();
    expect(ev.evaluate(sample({ currentA: 3.4 }), 0).status).toBe('washing');
  });

  it('低電流階段（浸泡暫停）不誤判完成，維持洗滌類', () => {
    const ev = new StatusEvaluator();
    ev.evaluate(sample({ currentA: 3.4 }), 0);
    // 浸泡暫停 2 分鐘低電流
    expect(ev.evaluate(sample({ currentA: 0.08 }), 1 * MIN).status).toBe('finishing');
    expect(ev.evaluate(sample({ currentA: 0.08 }), 2 * MIN).status).toBe('finishing');
    // 電流回升（沖洗）回到 washing
    expect(ev.evaluate(sample({ currentA: 2.4 }), 3 * MIN).status).toBe('washing');
  });

  it('中電流（進水）維持洗滌類，不判定完成', () => {
    const ev = new StatusEvaluator();
    ev.evaluate(sample({ currentA: 3.4 }), 0);
    expect(ev.evaluate(sample({ currentA: 0.45 }), 1 * MIN).status).toBe('finishing');
  });

  it('低電流持續確認後判定 completed，completedSince 回推低電流起點', () => {
    const ev = new StatusEvaluator();
    ev.evaluate(sample({ currentA: 4.6 }), 0);
    ev.evaluate(sample({ currentA: 0.03 }), 1 * MIN); // 低電流開始
    expect(ev.evaluate(sample({ currentA: 0.03 }), 3 * MIN).status).toBe('finishing');
    const done = ev.evaluate(sample({ currentA: 0.03 }), 4 * MIN + 1);
    expect(done.status).toBe('completed');
    expect(done.completedSince).toBe(1 * MIN);
  });

  it('doneAt 未知（直接偵測到洗完）也能進入 occupied', () => {
    const ev = new StatusEvaluator();
    // 從未看過洗滌，直接是低電流+有衣物+門關
    ev.evaluate(sample({ currentA: 0.03 }), 0);
    const done = ev.evaluate(sample({ currentA: 0.03 }), 4 * MIN);
    expect(done.status).toBe('completed');
    expect(done.completedSince).toBe(0);
    const occupied = ev.evaluate(sample({ currentA: 0.03 }), 11 * MIN);
    expect(occupied.status).toBe('occupied');
  });

  it('空筒開門判定 idle；有衣物開門判定 door_open', () => {
    const ev = new StatusEvaluator();
    expect(ev.evaluate(sample({ weightKg: 0, doorAngleDeg: 35 }), 0).status).toBe('idle');
    expect(ev.evaluate(sample({ weightKg: 3.5, doorAngleDeg: 35 }), MIN).status).toBe('door_open');
  });

  it('故障碼判定 error', () => {
    const ev = new StatusEvaluator();
    expect(ev.evaluate(sample({ faultCode: 'E-DRIVE', voltageV: 0 }), 0).status).toBe('error');
  });

  it('感測短暫中斷維持原狀態，過久降級 offline', () => {
    const ev = new StatusEvaluator();
    ev.evaluate(sample({ currentA: 3.4, at: 0 }), 0);
    expect(ev.evaluate(sample({ valid: false, at: 30_000 }), 30_000).status).toBe('washing');
    expect(ev.evaluate(sample({ valid: false, at: 200_000 }), 200_000).status).toBe('offline');
  });
});
