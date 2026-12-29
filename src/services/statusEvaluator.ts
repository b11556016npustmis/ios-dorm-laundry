import type { SensorSample } from '../domain/machine';
import type { MachineStatus } from '../domain/machineStatus';
import { OCCUPIED_AFTER_MS } from '../config/dormConfig';

/**
 * 狀態判斷器：只讀感測取樣與自身歷史，不讀模擬引擎的「真相」，
 * 因此不存在「先設狀態再生成證明該狀態的感測值」的循環論證。
 * 未來 REPORT / IOT 來源共用同一套判斷邏輯。
 *
 * 遲滯與時間窗口：
 * - 電流 > HIGH_A 判定洗滌中；洗滌中電流落在 LOW_A~HIGH_A 視為低電流階段（finishing/暫停），不誤判完成。
 * - 電流 < LOW_A 必須「持續」LOW_CONFIRM_MS 且門關閉、筒內有衣物，才判定 completed。
 * - completed 起始時間由判斷器自行記錄（completedSince），即使外部 doneAt 為 null 也能進入 occupied。
 * - 取樣中斷（valid=false 或過期）短時間維持原狀態，超過 STALE_MS 降級 offline/unknown。
 */
export const HIGH_A = 0.8;
export const LOW_A = 0.15;
export const LOW_CONFIRM_MS = 180_000;
export const STALE_MS = 90_000;
export const EMPTY_WEIGHT_KG = 0.3;
export const DOOR_OPEN_DEG = 15;

export interface Evaluation {
  status: MachineStatus;
  /** 判斷器推定的洗完時間（毫秒）；非 completed/occupied 時為 null */
  completedSince: number | null;
  confidence: number;
}

export class StatusEvaluator {
  private status: MachineStatus = 'unknown';
  private lowSince: number | null = null;
  private completedSince: number | null = null;
  private lastValidAt: number | null = null;

  reset(): void {
    this.status = 'unknown';
    this.lowSince = null;
    this.completedSince = null;
    this.lastValidAt = null;
  }

  evaluate(sample: SensorSample, now: number): Evaluation {
    if (!sample.valid) {
      // 感測短暫中斷：維持原狀態，過久降級
      if (this.lastValidAt !== null && now - this.lastValidAt > STALE_MS) {
        this.lowSince = null; // 長中斷後低電流確認窗口重新起算，不沿用中斷前的起點
        this.status = this.status === 'unknown' ? 'unknown' : 'offline';
        return { status: this.status, completedSince: this.completedSince, confidence: 0.3 };
      }
      return { status: this.status, completedSince: this.completedSince, confidence: 0.6 };
    }
    this.lastValidAt = sample.at;

    if (sample.faultCode !== null) {
      this.status = 'error';
      this.lowSince = null;
      this.completedSince = null;
      return { status: 'error', completedSince: null, confidence: 0.95 };
    }

    const hasClothes = sample.weightKg > EMPTY_WEIGHT_KG;
    const doorOpen = sample.doorAngleDeg >= DOOR_OPEN_DEG;
    const wasWashing = this.status === 'washing' || this.status === 'finishing';

    if (sample.currentA > HIGH_A) {
      this.status = 'washing';
      this.lowSince = null;
      this.completedSince = null;
      return { status: 'washing', completedSince: null, confidence: 0.95 };
    }

    if (sample.currentA >= LOW_A) {
      // 低電流階段（進水/浸泡/暫停/脫水前）：曾在洗滌就維持洗滌類狀態
      this.lowSince = null;
      if (wasWashing) {
        this.status = 'finishing';
        return { status: 'finishing', completedSince: null, confidence: 0.8 };
      }
      // 未曾看過高電流但馬達已有中電流（例如進水階段）：視為洗滌類，
      // 避免剛啟動就被歸入 unknown/error 大類
      if (hasClothes && !doorOpen) {
        this.status = 'finishing';
        return { status: this.status, completedSince: null, confidence: 0.6 };
      }
      this.status = 'idle';
      return { status: this.status, completedSince: null, confidence: 0.5 };
    }

    // 電流 < LOW_A
    if (!hasClothes) {
      this.lowSince = null;
      this.completedSince = null;
      this.status = 'idle';
      return { status: 'idle', completedSince: null, confidence: 0.9 };
    }
    if (doorOpen) {
      // 有衣物、門開著、沒電流：取衣中或剛放入，尚未/不再佔用
      this.lowSince = null;
      this.completedSince = null;
      this.status = 'door_open';
      return { status: 'door_open', completedSince: null, confidence: 0.85 };
    }

    // 有衣物、門關閉、低電流：需持續確認才判定洗完
    if (this.completedSince !== null) {
      const occupied = now - this.completedSince > OCCUPIED_AFTER_MS;
      this.status = occupied ? 'occupied' : 'completed';
      return { status: this.status, completedSince: this.completedSince, confidence: 0.9 };
    }
    if (this.lowSince === null) this.lowSince = now;
    if (now - this.lowSince >= LOW_CONFIRM_MS) {
      // 洗完時間回推到低電流開始，避免佔用計時被確認窗口吃掉
      this.completedSince = this.lowSince;
      this.lowSince = null;
      const occupied = now - this.completedSince > OCCUPIED_AFTER_MS;
      this.status = occupied ? 'occupied' : 'completed';
      return { status: this.status, completedSince: this.completedSince, confidence: 0.9 };
    }
    // 確認窗口內：維持洗滌類（低電流階段）或未知，不提前宣判完成
    this.status = wasWashing ? 'finishing' : 'unknown';
    return { status: this.status, completedSince: null, confidence: 0.6 };
  }
}
