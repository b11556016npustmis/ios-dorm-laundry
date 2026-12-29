/** 機台靜態設定（config 資料驅動，不寫死在邏輯中） */
export interface MachineConfig {
  id: string;
  floorId: string;
  label: string;
  type: 'washer' | 'dryer';
}

export interface FloorConfig {
  id: string;
  label: string;
}

export interface WashPlan {
  id: string;
  name: string;
  minutes: number;
  price: number;
  icon: string;
}

/** 感測器單次取樣。所有時間一律 Unix timestamp 毫秒。 */
export interface SensorSample {
  at: number;
  currentA: number;
  voltageV: number;
  doorAngleDeg: number;
  weightKg: number;
  /** 感測器自檢故障碼；null 表示無故障訊號 */
  faultCode: string | null;
  /** 取樣是否有效（短暫中斷時為 false，數值不可信） */
  valid: boolean;
}
