import type { SensorSample } from '../domain/machine';
import type { MachineStatus } from '../domain/machineStatus';

export type DataSourceType = 'DEMO' | 'REPORT' | 'IOT';

/** 統一機台狀態模型：UI 只依賴此型別，不依賴任何 Provider 內部實作。 */
export interface MachineState {
  machineId: string;
  floorId: string;
  label: string;
  status: MachineStatus;
  source: DataSourceType;
  /** 最後更新時間（Unix timestamp 毫秒） */
  updatedAt: number;
  /** 判斷信心 0–1；null 表示來源不提供 */
  confidence: number | null;
  sessionId?: string;
  /** 推估洗完的絕對時間（毫秒） */
  remainUntil?: number;
  /** 洗完未取的起始時間（毫秒），供佔用計時 */
  completedSince?: number;
  /** 故障預估恢復時間（毫秒） */
  fixUntil?: number;
  queueCount: number;
  /** 目前使用者在該機台排隊的順位（1-based）；未排隊為 null */
  myQueuePosition: number | null;
  mine: boolean;
  sensors: SensorSample | null;
  history: SensorSample[];
}

export interface SourceCapabilities {
  startWash: boolean;
  queue: boolean;
  reportFault: boolean;
  sensors: boolean;
  speedControl: boolean;
  reset: boolean;
}

export interface UsageHour {
  hour: number;
  /** 該時段模擬/實際開始洗衣次數 */
  sessions: number;
  /** 相對使用率 0–100（由事件統計正規化，非寫死） */
  percent: number;
}

export interface AppSnapshot {
  source: DataSourceType;
  capabilities: SourceCapabilities;
  machines: MachineState[];
  /** DEMO 為模擬餘額 */
  balance: number;
  simNow: number;
  speed: number;
  usage: UsageHour[];
}
