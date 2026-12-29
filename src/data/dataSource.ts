import type { AppSnapshot, DataSourceType, MachineState, SourceCapabilities } from './types';

/**
 * 統一資料來源介面。Phase 1 只實作 DemoProvider；
 * 未來 ReportProvider（住宿生回報）與 IoTProvider（ESP32 感測）
 * 實作同一介面即可接入，UI 與 Store 不需改動。
 * 本階段不建立任何 Firebase / MQTT 程式碼。
 */
export interface DataSource {
  readonly type: DataSourceType;
  readonly capabilities: SourceCapabilities;
  getMachines(): Promise<MachineState[]>;
  getMachine(machineId: string): Promise<MachineState | null>;
  getSnapshot(): AppSnapshot;
  subscribe(cb: (snapshot: AppSnapshot) => void): () => void;
  startWash(machineId: string, planId: string): Promise<{ ok: boolean; message: string }>;
  joinQueue(machineId: string): Promise<{ ok: boolean; message: string }>;
  cancelQueue(machineId: string): Promise<{ ok: boolean; message: string }>;
  takeClothes(machineId: string): Promise<{ ok: boolean; message: string }>;
  reportFault(machineId: string): Promise<{ ok: boolean; message: string }>;
  restoreMachine(machineId: string): Promise<{ ok: boolean; message: string }>;
  setSpeed(speed: number): void;
  reset(): void;
  /** 以真實經過時間推進（DEMO 模擬時鐘；其他來源可忽略） */
  tick(realDeltaMs: number): void;
}
