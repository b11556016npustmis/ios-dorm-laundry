/** 一次洗衣使用紀錄（DEMO 為模擬交易，非真實付款） */
export interface Session {
  sessionId: string;
  machineId: string;
  userId: string;
  planId: string;
  price: number;
  startedAt: number;
  /** 推估結束的絕對時間（毫秒），倒數以此計算，不做每秒累減 */
  remainUntil: number;
  endedAt: number | null;
  pickedUpAt: number | null;
  state: 'running' | 'completed' | 'picked' | 'cancelled';
}
