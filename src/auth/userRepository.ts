import type { UserProfile, UserStatus } from './types';
import { generateDemoProfile } from './demoProfile';
import type { FirebaseWebConfig } from './firebaseConfig';

export interface AuditEntry {
  id: string; actorUid: string; action: string; targetUid: string | null;
  detail: string; at: number;
}

/**
 * 使用者資料存取介面。正式實作走 Firestore + Cloud Functions；
 * 測試以 fake 實作注入。所有權一律以 UID 為準，並由 Security Rules 後端強制。
 */
export interface UserRepository {
  /** 首次登入建立學生文件（隨機示範資料只生成一次）；已存在則原樣回傳 */
  ensureStudentProfile(uid: string, now: number): Promise<UserProfile>;
  getProfile(uid: string): Promise<UserProfile | null>;
  /** 管理員：列出使用者（Rules 僅允許 admin claim） */
  listUsers(): Promise<UserProfile[]>;
  /** 管理員：停用/恢復。經 Cloud Function 執行並寫 audit log，前端不可直接改他人文件 */
  setUserStatus(targetUid: string, status: UserStatus): Promise<void>;
  listAuditLog(): Promise<AuditEntry[]>;
  /** 唯一管理員 UID（system/config，僅管理單位可寫）；無設定回傳 null */
  getAdminUid(): Promise<string | null>;
}

export function newStudentProfile(uid: string, now: number): UserProfile {
  const demoProfile = generateDemoProfile(uid, now);
  return {
    uid,
    displayName: demoProfile.nickname,
    role: 'student',
    status: 'active',
    createdAt: now,
    updatedAt: now,
    demoProfile,
  };
}

export class FirestoreUserRepository implements UserRepository {
  constructor(private readonly config: FirebaseWebConfig) {}

  private async db() {
    const { initializeApp, getApps } = await import('firebase/app');
    const { getFirestore } = await import('firebase/firestore');
    const app = getApps()[0] ?? initializeApp(this.config);
    return getFirestore(app);
  }

  async ensureStudentProfile(uid: string, now: number): Promise<UserProfile> {
    const db = await this.db();
    const { doc, runTransaction } = await import('firebase/firestore');
    const ref = doc(db, 'users', uid);
    return runTransaction(db, async (tx) => {
      const snap = await tx.get(ref);
      if (snap.exists()) return snap.data() as UserProfile; // 不重新隨機生成
      const profile = newStudentProfile(uid, now);
      tx.set(ref, profile);
      return profile;
    });
  }

  async getProfile(uid: string): Promise<UserProfile | null> {
    const db = await this.db();
    const { doc, getDoc } = await import('firebase/firestore');
    const snap = await getDoc(doc(db, 'users', uid));
    return snap.exists() ? (snap.data() as UserProfile) : null;
  }

  async getAdminUid(): Promise<string | null> {
    const db = await this.db();
    const { doc, getDoc } = await import('firebase/firestore');
    const snap = await getDoc(doc(db, 'system', 'config'));
    const v = snap.exists() ? (snap.data() as { adminUid?: unknown }).adminUid : null;
    return typeof v === 'string' && v ? v : null;
  }

  async listUsers(): Promise<UserProfile[]> {
    const db = await this.db();
    const { collection, getDocs, query, orderBy, limit } = await import('firebase/firestore');
    const snap = await getDocs(query(collection(db, 'users'), orderBy('createdAt', 'desc'), limit(200)));
    return snap.docs.map((d) => d.data() as UserProfile);
  }

  async setUserStatus(targetUid: string, status: UserStatus): Promise<void> {
    const { initializeApp, getApps } = await import('firebase/app');
    const { getFunctions, httpsCallable } = await import('firebase/functions');
    const app = getApps()[0] ?? initializeApp(this.config);
    const fn = httpsCallable(getFunctions(app), 'adminSetUserStatus');
    await fn({ targetUid, status }); // 後端驗證 admin claim + 唯一管理員 + audit log
  }

  async listAuditLog(): Promise<AuditEntry[]> {
    const db = await this.db();
    const { collection, getDocs, query, orderBy, limit } = await import('firebase/firestore');
    const snap = await getDocs(query(collection(db, 'auditLogs'), orderBy('at', 'desc'), limit(100)));
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<AuditEntry, 'id'>) }));
  }
}
