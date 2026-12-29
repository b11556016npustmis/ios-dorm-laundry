import type { FloorConfig, MachineConfig, WashPlan } from '../domain/machine';

/**
 * 宿舍配置（資料驅動）：樓層、機台、方案皆在此定義，
 * 邏輯程式不寫死 4F/5F 或台數。預設值與原版等價（4F/5F 各 4 台），
 * 之後依實際宿舍配置改這裡即可。
 */
export const FLOORS: FloorConfig[] = [
  { id: '4F', label: '4F 洗衣間' },
  { id: '5F', label: '5F 洗衣間' },
];

export const MACHINES: MachineConfig[] = [
  { id: 'W-01', floorId: '4F', label: 'W-01', type: 'washer' },
  { id: 'W-02', floorId: '4F', label: 'W-02', type: 'washer' },
  { id: 'W-03', floorId: '4F', label: 'W-03', type: 'washer' },
  { id: 'W-04', floorId: '4F', label: 'W-04', type: 'washer' },
  { id: 'W-05', floorId: '5F', label: 'W-05', type: 'washer' },
  { id: 'W-06', floorId: '5F', label: 'W-06', type: 'washer' },
  { id: 'W-07', floorId: '5F', label: 'W-07', type: 'washer' },
  { id: 'W-08', floorId: '5F', label: 'W-08', type: 'washer' },
];

export const PLANS: WashPlan[] = [
  { id: 'quick', name: '快速洗', minutes: 15, price: 20, icon: 'zap' },
  { id: 'std', name: '標準洗', minutes: 30, price: 30, icon: 'shirt' },
  { id: 'fine', name: '精緻洗', minutes: 45, price: 40, icon: 'sparkles' },
];

export const DEMO_USER_ID = 'demo-user';
export const DEMO_START_BALANCE = 120;
/** 洗完逾此時間未取 → 重度佔用（毫秒） */
export const OCCUPIED_AFTER_MS = 10 * 60_000;
