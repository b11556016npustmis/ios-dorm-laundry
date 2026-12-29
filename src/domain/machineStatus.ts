/**
 * 統一機台狀態。UI 五大類（空閒/洗滌中/已洗完未取/重度佔用/故障）為主要呈現，
 * finishing / door_open / offline / unknown 為判斷器可產生的細分狀態，
 * 在總覽中歸入對應大類（見 statusBucket）。
 */
export type MachineStatus =
  | 'idle'
  | 'washing'
  | 'finishing'
  | 'completed'
  | 'occupied'
  | 'door_open'
  | 'error'
  | 'offline'
  | 'unknown';

export type StatusBucket = 'idle' | 'washing' | 'completed' | 'occupied' | 'error';

export function statusBucket(status: MachineStatus): StatusBucket {
  switch (status) {
    case 'idle':
    case 'door_open':
      return 'idle';
    case 'washing':
    case 'finishing':
      return 'washing';
    case 'completed':
      return 'completed';
    case 'occupied':
      return 'occupied';
    case 'error':
    case 'offline':
    case 'unknown':
      return 'error';
  }
}

export interface StatusMeta {
  label: string;
  color: string;
  bg: string;
  icon: string;
}

export const STATUS_META: Record<MachineStatus, StatusMeta> = {
  idle: { label: '空閒可用', color: '#34C759', bg: 'rgba(52,199,89,.14)', icon: 'circle-check' },
  washing: { label: '洗滌中', color: '#007AFF', bg: 'rgba(0,122,255,.12)', icon: 'loader-circle' },
  finishing: { label: '洗滌中', color: '#007AFF', bg: 'rgba(0,122,255,.12)', icon: 'loader-circle' },
  completed: { label: '已洗完未取', color: '#FF9500', bg: 'rgba(255,149,0,.15)', icon: 'bell-ring' },
  occupied: { label: '重度佔用', color: '#FF3B30', bg: 'rgba(255,59,48,.13)', icon: 'alarm-clock' },
  door_open: { label: '門開啟', color: '#34C759', bg: 'rgba(52,199,89,.14)', icon: 'door-open' },
  error: { label: '故障維修', color: '#8E8E93', bg: 'rgba(142,142,147,.16)', icon: 'wrench' },
  offline: { label: '裝置離線', color: '#8E8E93', bg: 'rgba(142,142,147,.16)', icon: 'wifi-off' },
  unknown: { label: '狀態未知', color: '#8E8E93', bg: 'rgba(142,142,147,.16)', icon: 'circle-help' },
};

export const BUCKET_ORDER: StatusBucket[] = ['idle', 'washing', 'completed', 'occupied', 'error'];
export const BUCKET_META: Record<StatusBucket, StatusMeta> = {
  idle: STATUS_META.idle,
  washing: STATUS_META.washing,
  completed: STATUS_META.completed,
  occupied: STATUS_META.occupied,
  error: STATUS_META.error,
};
