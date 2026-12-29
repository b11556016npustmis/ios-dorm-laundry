export type Role = 'student' | 'admin';
export type UserStatus = 'active' | 'disabled';

export interface DemoProfile {
  nickname: string;
  /** DEMO 模擬餘額，非真實金錢 */
  demoBalance: number;
  history: DemoHistoryRecord[];
  notifications: DemoNotification[];
  queue: DemoQueueRecord[];
  generatedAt: number;
  source: 'DEMO';
}
export interface DemoHistoryRecord { id: string; machineId: string; planName: string; price: number; at: number; source: 'DEMO' }
export interface DemoNotification { id: string; message: string; at: number; read: boolean; source: 'DEMO' }
export interface DemoQueueRecord { id: string; machineId: string; joinedAt: number; source: 'DEMO' }

export interface UserProfile {
  uid: string;
  displayName: string;
  role: Role;
  status: UserStatus;
  createdAt: number;
  updatedAt: number;
  demoProfile: DemoProfile;
}

export interface AuthUser {
  uid: string;
  isAnonymous: boolean;
  email: string | null;
  /** 來自 ID token Custom Claims（伺服器端授予），前端不可自行寫入 */
  claims: Record<string, unknown>;
}

export type AuthPhase =
  | 'unconfigured'   // Firebase 設定缺失：顯示設定提示，不進假登入
  | 'loading'
  | 'signed-out'
  | 'student'
  | 'admin'
  | 'disabled'
  | 'error';

export interface AuthState {
  phase: AuthPhase;
  user: AuthUser | null;
  profile: UserProfile | null;
  error: string | null;
  missingConfig: string[];
}
