import type { MachineConfig, SensorSample } from '../domain/machine';

/**
 * DEMO 模擬引擎：維護「物理真相」（筒內有無衣物、行程進度、門開關、故障），
 * 並由真相 + 雜訊產生獨立感測取樣。狀態判斷完全交給 StatusEvaluator，
 * 引擎不預先設定要被判斷出的狀態，避免循環論證。
 *
 * 衣物不會無條件自動消失：只有明確的取衣事件（情境排程 pickupAt
 * 或使用者按下取衣）才會把 finished 變成 empty。
 */
export type TruthKind = 'empty' | 'washing' | 'finished' | 'fault';

export interface MachineTruth {
  machineId: string;
  kind: TruthKind;
  weightKg: number;
  doorOpen: boolean;
  sessionStartedAt: number | null;
  sessionEndsAt: number | null;
  finishedAt: number | null;
  /** 情境排程的明確取衣事件時間；null 表示不會自動取衣 */
  pickupAt: number | null;
  faultUntil: number | null;
  ownerId: string | null;
}

export interface EngineEvent {
  type: 'session-finished' | 'picked-up' | 'repaired';
  machineId: string;
  at: number;
  ownerId: string | null;
}

/** 可重現的 seeded RNG（展示結果一致） */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class SimulationEngine {
  private truths = new Map<string, MachineTruth>();
  private rng: () => number;

  constructor(
    private configs: MachineConfig[],
    seed = 20261229,
  ) {
    this.rng = mulberry32(seed);
    for (const c of configs) {
      this.truths.set(c.id, {
        machineId: c.id,
        kind: 'empty',
        weightKg: 0,
        doorOpen: true,
        sessionStartedAt: null,
        sessionEndsAt: null,
        finishedAt: null,
        pickupAt: null,
        faultUntil: null,
        ownerId: null,
      });
    }
  }

  truth(machineId: string): MachineTruth {
    const t = this.truths.get(machineId);
    if (!t) throw new Error(`unknown machine ${machineId}`);
    return t;
  }

  allTruths(): MachineTruth[] {
    return this.configs.map((c) => this.truth(c.id));
  }

  setTruth(machineId: string, patch: Partial<MachineTruth>): void {
    Object.assign(this.truth(machineId), patch);
  }

  startWashing(machineId: string, now: number, minutes: number, ownerId: string, pickupAfterMin: number | null): void {
    const endsAt = now + minutes * 60_000;
    this.setTruth(machineId, {
      kind: 'washing',
      weightKg: +(2.5 + this.rng() * 3).toFixed(1),
      doorOpen: false,
      sessionStartedAt: now,
      sessionEndsAt: endsAt,
      finishedAt: null,
      pickupAt: pickupAfterMin === null ? null : endsAt + pickupAfterMin * 60_000,
      faultUntil: null,
      ownerId,
    });
  }

  /** 明確取衣事件：finished → empty（門開啟） */
  pickUp(machineId: string): boolean {
    const t = this.truth(machineId);
    if (t.kind !== 'finished') return false;
    this.setTruth(machineId, {
      kind: 'empty',
      weightKg: 0,
      doorOpen: true,
      finishedAt: null,
      pickupAt: null,
      ownerId: null,
      sessionStartedAt: null,
      sessionEndsAt: null,
    });
    return true;
  }

  reportFault(machineId: string, now: number, repairMinutes = 25): void {
    this.setTruth(machineId, {
      kind: 'fault',
      weightKg: 0,
      doorOpen: true,
      faultUntil: now + repairMinutes * 60_000,
      pickupAt: null,
    });
  }

  restore(machineId: string): void {
    this.setTruth(machineId, {
      kind: 'empty',
      weightKg: 0,
      doorOpen: true,
      faultUntil: null,
      finishedAt: null,
      ownerId: null,
      sessionStartedAt: null,
      sessionEndsAt: null,
    });
  }

  /** 推進真相到 now，回傳期間發生的明確事件（洗完/情境取衣/修復完成） */
  advanceTo(now: number): EngineEvent[] {
    const events: EngineEvent[] = [];
    for (const t of this.truths.values()) {
      if (t.kind === 'washing' && t.sessionEndsAt !== null && now >= t.sessionEndsAt) {
        t.kind = 'finished';
        t.finishedAt = t.sessionEndsAt;
        events.push({ type: 'session-finished', machineId: t.machineId, at: t.sessionEndsAt, ownerId: t.ownerId });
      }
      if (t.kind === 'finished' && t.pickupAt !== null && now >= t.pickupAt) {
        const at = t.pickupAt;
        const ownerId = t.ownerId;
        this.pickUp(t.machineId);
        events.push({ type: 'picked-up', machineId: t.machineId, at, ownerId });
      }
      if (t.kind === 'fault' && t.faultUntil !== null && now >= t.faultUntil) {
        const at = t.faultUntil;
        this.restore(t.machineId);
        events.push({ type: 'repaired', machineId: t.machineId, at, ownerId: null });
      }
    }
    return events;
  }

  /**
   * 由物理真相產生感測取樣（含雜訊與偶發短暫中斷）。
   * 洗滌電流依行程階段變化：進水低電流 → 洗滌高電流 → 浸泡暫停（低）→
   * 沖洗 → 排水暫停（低）→ 脫水高電流，考驗判斷器的遲滯設計。
   */
  sample(machineId: string, now: number): SensorSample {
    const t = this.truth(machineId);
    const noise = (amp: number) => (this.rng() - 0.5) * 2 * amp;
    // 偶發感測中斷（約 1%），判斷器應維持原狀態而非亂跳
    if (this.rng() < 0.01) {
      return { at: now, currentA: 0, voltageV: 0, doorAngleDeg: 0, weightKg: 0, faultCode: null, valid: false };
    }
    // 時間軸感知：回放歷史取樣時，依 session 時間呈現當時階段
    // （尚未開始 = 空筒；洗完之前 = 洗滌行程），而非目前真相。
    let kind = t.kind;
    if (t.sessionStartedAt !== null && now < t.sessionStartedAt) kind = 'empty';
    else if (kind === 'finished' && t.finishedAt !== null && now < t.finishedAt) kind = 'washing';
    switch (kind) {
      case 'empty':
        return { at: now, currentA: 0, voltageV: 110 + noise(1), doorAngleDeg: 35 + noise(5), weightKg: 0, faultCode: null, valid: true };
      case 'fault':
        return { at: now, currentA: 0, voltageV: 0, doorAngleDeg: 30 + noise(5), weightKg: 0, faultCode: 'E-DRIVE', valid: true };
      case 'finished':
        return { at: now, currentA: Math.max(0, 0.03 + noise(0.03)), voltageV: 110 + noise(1), doorAngleDeg: Math.max(0, 1 + noise(1)), weightKg: t.weightKg, faultCode: null, valid: true };
      case 'washing': {
        const start = t.sessionStartedAt ?? now;
        const end = t.sessionEndsAt ?? now;
        const frac = Math.min(1, Math.max(0, (now - start) / Math.max(1, end - start)));
        let base: number;
        if (frac < 0.08) base = 0.45; // 進水
        else if (frac < 0.55) base = 3.4; // 洗滌
        else if (frac < 0.6) base = 0.08; // 浸泡暫停（低電流階段）
        else if (frac < 0.8) base = 2.4; // 沖洗
        else if (frac < 0.85) base = 0.1; // 排水暫停
        else base = 4.6; // 脫水
        return {
          at: now,
          currentA: Math.max(0, +(base + noise(base * 0.25)).toFixed(2)),
          voltageV: 110 + noise(2),
          doorAngleDeg: Math.max(0, 1 + noise(1)),
          weightKg: t.weightKg,
          faultCode: null,
          valid: true,
        };
      }
    }
  }
}
