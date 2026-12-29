import type { SimulationEngine } from '../services/simulationEngine';
import type { QueueBook } from '../domain/queue';

/**
 * DEMO 預設情境（與原版等價的初始畫面）：
 * 4F: W-01 空閒、W-02 洗滌中（剩 18 分、1 人排隊）、W-03 已洗完未取、W-04 故障
 * 5F: W-05 空閒、W-06 洗滌中（剩 7 分、2 人排隊）、W-07 重度佔用（洗完 12 分）、W-08 空閒
 * 情境以「物理真相」描述，顯示狀態由 StatusEvaluator 從感測取樣推導。
 * 洗滌中的機台排有明確取衣事件（主人洗完後回來取），衣物不會無條件消失；
 * W-07 刻意不排取衣事件，呈現長時間佔用。
 */
export function seedDefaultScenario(engine: SimulationEngine, queue: QueueBook, now: number): void {
  const min = 60_000;
  const byId = (id: string) => engine.allTruths().find((t) => t.machineId === id);
  // 機台配置可能與預設不同：只對存在的機台套用情境，其餘維持空閒
  if (byId('W-02')) {
    engine.setTruth('W-02', {
      kind: 'washing', weightKg: 3.8, doorOpen: false,
      sessionStartedAt: now - 12 * min, sessionEndsAt: now + 18 * min,
      pickupAt: now + 22 * min, ownerId: 'demo-resident-a',
    });
    queue.seed('W-02', 'demo-resident-b', now - 5 * min);
  }
  if (byId('W-03')) {
    engine.setTruth('W-03', {
      kind: 'finished', weightKg: 3.4, doorOpen: false,
      sessionStartedAt: now - 34 * min, sessionEndsAt: now - 4 * min,
      finishedAt: now - 4 * min, pickupAt: now + 9 * min, ownerId: 'demo-resident-c',
    });
  }
  if (byId('W-04')) {
    engine.setTruth('W-04', { kind: 'fault', weightKg: 0, doorOpen: true, faultUntil: now + 25 * min });
  }
  if (byId('W-06')) {
    engine.setTruth('W-06', {
      kind: 'washing', weightKg: 4.2, doorOpen: false,
      sessionStartedAt: now - 23 * min, sessionEndsAt: now + 7 * min,
      pickupAt: now + 11 * min, ownerId: 'demo-resident-d',
    });
    queue.seed('W-06', 'demo-resident-e', now - 8 * min);
    queue.seed('W-06', 'demo-resident-f', now - 3 * min);
  }
  if (byId('W-07')) {
    engine.setTruth('W-07', {
      kind: 'finished', weightKg: 4.6, doorOpen: false,
      sessionStartedAt: now - 42 * min, sessionEndsAt: now - 12 * min,
      finishedAt: now - 12 * min, pickupAt: null, ownerId: 'demo-resident-g',
    });
  }
}

/**
 * 模擬使用事件（熱力圖統計來源）：以固定種子產生過去 7 天的模擬洗衣事件，
 * 熱力圖百分比由事件次數正規化計算，隨模擬中新增的洗衣事件即時變化。
 */
export function seedUsageEvents(now: number, rng: () => number): number[] {
  const events: number[] = [];
  const hourWeight = (h: number) => (h < 6 ? 0.05 : h < 9 ? 0.5 : h < 12 ? 0.35 : h < 17 ? 0.3 : h < 20 ? 0.7 : h < 23 ? 0.95 : 0.45);
  for (let day = 7; day >= 1; day--) {
    for (let h = 0; h < 24; h++) {
      const expected = hourWeight(h) * 6;
      const count = Math.max(0, Math.round(expected + (rng() - 0.5) * 3));
      for (let i = 0; i < count; i++) {
        events.push(now - day * 86_400_000 + h * 3_600_000 + Math.floor(rng() * 3_600_000));
      }
    }
  }
  return events;
}
