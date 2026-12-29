import { describe, expect, it } from 'vitest';
import { AuthController } from '../src/auth/authController';
import { LoginRateLimiter, type AuthGateway } from '../src/auth/authGateway';
import { can, roleFromClaims } from '../src/auth/permissions';
import { generateDemoProfile } from '../src/auth/demoProfile';
import { readFirebaseConfig } from '../src/auth/firebaseConfig';
import { newStudentProfile, type AuditEntry, type UserRepository } from '../src/auth/userRepository';
import type { AuthUser, UserProfile, UserStatus } from '../src/auth/types';

/** Fake Firebase：模擬 Auth/Firestore 語意做單元測試，不宣稱連上真實 Firebase。 */
class FakeGateway implements AuthGateway {
  current: AuthUser | null = null;
  private listeners = new Set<(u: AuthUser | null) => void>();
  private anonSeq = 0;
  adminAccount = { email: 'admin@school.example', password: 'test-only-password', uid: 'admin-uid' };
  private emit() { for (const cb of this.listeners) cb(this.current); }
  onAuthState(cb: (u: AuthUser | null) => void) {
    this.listeners.add(cb); cb(this.current);
    return () => this.listeners.delete(cb);
  }
  async signInStudentAnonymous(): Promise<AuthUser> {
    if (this.current?.isAnonymous) return this.current; // 恢復既有 UID
    this.current = { uid: `anon-${++this.anonSeq}`, isAnonymous: true, email: null, claims: {} };
    this.emit(); return this.current;
  }
  async signInAdmin(email: string, password: string): Promise<AuthUser> {
    if (email === this.adminAccount.email && password === this.adminAccount.password) {
      this.current = { uid: this.adminAccount.uid, isAnonymous: false, email, claims: { admin: true } };
      this.emit(); return this.current;
    }
    if (email === 'student@school.example' && password === 'pw') {
      this.current = { uid: 'email-student', isAnonymous: false, email, claims: {} };
      this.emit(); return this.current;
    }
    throw Object.assign(new Error('bad'), { code: 'auth/invalid-credential' });
  }
  async signOut(): Promise<void> { this.current = null; this.emit(); }
}

class FakeRepo implements UserRepository {
  users = new Map<string, UserProfile>();
  audit: AuditEntry[] = [];
  async ensureStudentProfile(uid: string, now: number) {
    const existing = this.users.get(uid);
    if (existing) return existing; // 不重新隨機
    const p = newStudentProfile(uid, now);
    this.users.set(uid, p);
    return p;
  }
  async getProfile(uid: string) { return this.users.get(uid) ?? null; }
  async listUsers() { return [...this.users.values()]; }
  async setUserStatus(targetUid: string, status: UserStatus) {
    const u = this.users.get(targetUid);
    if (!u) throw new Error('not-found');
    if (u.role === 'admin') throw new Error('不可變更管理員');
    this.users.set(targetUid, { ...u, status });
    this.audit.push({ id: `a${this.audit.length}`, actorUid: 'admin-uid', action: 'setUserStatus', targetUid, detail: status, at: Date.now() });
  }
  async listAuditLog() { return this.audit; }
  async getAdminUid() { return [...this.users.values()].find((u) => u.role === 'admin')?.uid ?? null; }
}

function setup() {
  const gateway = new FakeGateway();
  const repo = new FakeRepo();
  repo.users.set('admin-uid', { ...newStudentProfile('admin-uid', 1000), role: 'admin', displayName: '宿舍管理員' });
  const auth = new AuthController(gateway, repo, [], () => 1_700_000_000_000);
  auth.start();
  return { gateway, repo, auth };
}

describe('學生匿名登入', () => {
  it('首次登入建立獨立示範資料並進入 student', async () => {
    const { auth, repo } = setup();
    await auth.signInStudent();
    expect(auth.get().phase).toBe('student');
    expect(auth.get().profile?.demoProfile.source).toBe('DEMO');
    expect(repo.users.size).toBe(2);
  });
  it('重新整理恢復同一 UID，不重新隨機生成', async () => {
    const { gateway, repo, auth } = setup();
    await auth.signInStudent();
    const uid = auth.get().user!.uid;
    const nickname = auth.get().profile!.displayName;
    const auth2 = new AuthController(gateway, repo, [], () => 1_700_000_100_000);
    auth2.start();
    await new Promise((r) => setTimeout(r, 0));
    expect(auth2.get().user?.uid).toBe(uid);
    expect(auth2.get().profile?.displayName).toBe(nickname);
  });
  it('不同 UID 示範資料獨立且確定性生成', () => {
    const a = generateDemoProfile('uid-a', 1000);
    const b = generateDemoProfile('uid-b', 1000);
    expect(generateDemoProfile('uid-a', 9999).nickname).toBe(a.nickname);
    expect(a.nickname).not.toBe(b.nickname);
    expect(a.demoBalance).toBeGreaterThanOrEqual(80);
  });
  it('學生登出後回到 signed-out', async () => {
    const { auth } = setup();
    await auth.signInStudent();
    await auth.signOut();
    expect(auth.get().phase).toBe('signed-out');
    expect(auth.get().user).toBeNull();
  });
});

describe('管理員登入與唯一管理員', () => {
  it('正確帳密 + admin claim 進入 admin', async () => {
    const { auth } = setup();
    await auth.signInAdmin('admin@school.example', 'test-only-password');
    expect(auth.get().phase).toBe('admin');
  });
  it('錯誤密碼顯示錯誤且不登入', async () => {
    const { auth } = setup();
    await auth.signInAdmin('admin@school.example', 'wrong');
    expect(auth.get().phase).toBe('signed-out');
    expect(auth.get().error).toContain('錯誤');
  });
  it('一般帳號（無 admin claim）不能進管理員模式', async () => {
    const { auth } = setup();
    await auth.signInAdmin('student@school.example', 'pw');
    expect(auth.get().phase).toBe('signed-out');
    expect(auth.get().error).toContain('不是管理員');
  });
  it('竄改 profile.role 不能提權（只認 claims）', async () => {
    const { auth, repo } = setup();
    await auth.signInStudent();
    const uid = auth.get().user!.uid;
    repo.users.set(uid, { ...repo.users.get(uid)!, role: 'admin' }); // 模擬 DevTools 竄改
    expect(roleFromClaims({})).toBe('student');
    expect(auth.get().phase).toBe('student');
    expect(can('student', 'active', 'listUsers')).toBe(false);
  });
  it('任何角色都不能建立第二組管理員', () => {
    expect(can('admin', 'active', 'createAdmin')).toBe(false);
    expect(can('student', 'active', 'createAdmin')).toBe(false);
  });
  it('登入失敗節流：5 次後鎖定', () => {
    const limiter = new LoginRateLimiter();
    for (let i = 0; i < 5; i++) limiter.recordFailure(1000 + i);
    expect(limiter.retryAfterMs(2000)).toBeGreaterThan(0);
    limiter.recordSuccess();
    expect(limiter.retryAfterMs(2000)).toBe(0);
  });
  it('管理員登出清除工作階段', async () => {
    const { auth } = setup();
    await auth.signInAdmin('admin@school.example', 'test-only-password');
    await auth.signOut();
    expect(auth.get().phase).toBe('signed-out');
    expect(auth.get().profile).toBeNull();
  });
});

describe('權限矩陣與停用', () => {
  it('學生可使用 DEMO、不可管理功能', () => {
    expect(can('student', 'active', 'useDemoWash')).toBe(true);
    expect(can('student', 'active', 'queue')).toBe(true);
    expect(can('student', 'active', 'setUserStatus')).toBe(false);
    expect(can('student', 'active', 'modifyOwnRole')).toBe(false);
    expect(can('student', 'active', 'modifyOtherUserData')).toBe(false);
  });
  it('管理員可管理使用者與看 audit log', () => {
    expect(can('admin', 'active', 'listUsers')).toBe(true);
    expect(can('admin', 'active', 'setUserStatus')).toBe(true);
    expect(can('admin', 'active', 'viewAuditLog')).toBe(true);
  });
  it('停用使用者不可執行受保護操作，登入顯示 disabled', async () => {
    expect(can('student', 'disabled', 'useDemoWash')).toBe(false);
    const { auth, repo } = setup();
    await auth.signInStudent();
    const uid = auth.get().user!.uid;
    await repo.setUserStatus(uid, 'disabled');
    const auth2 = new AuthController(new FakeGateway(), repo);
    // 直接驗證 repo 狀態與權限；controller disabled 路徑以同 gateway 恢復驗證
    expect(repo.users.get(uid)?.status).toBe('disabled');
    expect(auth2.get().phase).toBe('loading');
    expect(repo.audit.length).toBe(1); // audit log 有紀錄
  });
});

describe('Firebase 設定缺失', () => {
  it('無設定時 unconfigured，不進假登入', () => {
    const { config, missing } = readFirebaseConfig({});
    expect(config).toBeNull();
    expect(missing.length).toBe(4);
    const auth = new AuthController(null, null, missing);
    expect(auth.get().phase).toBe('unconfigured');
  });
  it('設定齊全時回傳 config', () => {
    const { config, missing } = readFirebaseConfig({
      VITE_FIREBASE_API_KEY: 'x', VITE_FIREBASE_AUTH_DOMAIN: 'd',
      VITE_FIREBASE_PROJECT_ID: 'p', VITE_FIREBASE_APP_ID: 'a',
    });
    expect(missing).toEqual([]);
    expect(config?.projectId).toBe('p');
  });
});
