import type { AuthUser } from './types';
import type { FirebaseWebConfig } from './firebaseConfig';

/**
 * 身分驗證閘道介面：正式實作走 Firebase Authentication，
 * 測試以 fake 實作注入（不宣稱連上真實 Firebase）。
 */
export interface AuthGateway {
  /** 訂閱登入狀態；已登入（含匿名）會立即回報既有身分，UID 穩定不重建 */
  onAuthState(cb: (user: AuthUser | null) => void): () => void;
  signInStudentAnonymous(): Promise<AuthUser>;
  signInAdmin(email: string, password: string): Promise<AuthUser>;
  signOut(): Promise<void>;
}

/** 管理員登入失敗節流（前端層）；Firebase Auth 本身另有伺服器端節流與鎖定。 */
export class LoginRateLimiter {
  private failures: number[] = [];
  constructor(
    private readonly maxFailures = 5,
    private readonly windowMs = 5 * 60_000,
    private readonly lockMs = 5 * 60_000,
  ) {}
  /** 回傳還需等待的毫秒數；0 表示可嘗試 */
  retryAfterMs(now: number): number {
    this.failures = this.failures.filter((t) => now - t < this.windowMs);
    if (this.failures.length < this.maxFailures) return 0;
    const oldest = this.failures[0]!;
    return Math.max(0, oldest + this.lockMs - now);
  }
  recordFailure(now: number): void { this.failures.push(now); }
  recordSuccess(): void { this.failures = []; }
}

export function authErrorMessage(code: string): string {
  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return '管理員帳號或密碼錯誤，請確認後再試。';
    case 'auth/too-many-requests':
      return '登入失敗次數過多，已暫時鎖定，請稍後再試。';
    case 'auth/network-request-failed':
      return '網路連線失敗，請檢查網路後再試。';
    case 'auth/operation-not-allowed':
      return '此登入方式尚未在 Firebase Console 啟用，請聯絡管理單位。';
    case 'auth/user-disabled':
      return '此帳號已被停用，請聯絡宿舍管理單位。';
    default:
      return '登入失敗，請稍後再試或聯絡管理單位。';
  }
}

/** Firebase Authentication 正式實作（動態載入，未設定時不載入 SDK）。 */
export class FirebaseAuthGateway implements AuthGateway {
  private authPromise: Promise<import('firebase/auth').Auth> | null = null;
  constructor(private readonly config: FirebaseWebConfig) {}

  private async auth(): Promise<import('firebase/auth').Auth> {
    if (!this.authPromise) {
      this.authPromise = (async () => {
        const { initializeApp, getApps } = await import('firebase/app');
        const { getAuth, browserLocalPersistence, setPersistence } = await import('firebase/auth');
        const app = getApps()[0] ?? initializeApp(this.config);
        const auth = getAuth(app);
        // 本機持久化：重新整理恢復同一匿名 UID，不每次建立新帳號
        await setPersistence(auth, browserLocalPersistence);
        return auth;
      })();
    }
    return this.authPromise;
  }

  private async toAuthUser(u: import('firebase/auth').User): Promise<AuthUser> {
    const token = await u.getIdTokenResult();
    return { uid: u.uid, isAnonymous: u.isAnonymous, email: u.email, claims: token.claims as Record<string, unknown> };
  }

  onAuthState(cb: (user: AuthUser | null) => void): () => void {
    let unsub = () => {};
    let cancelled = false;
    void this.auth().then(async (auth) => {
      const { onAuthStateChanged } = await import('firebase/auth');
      if (cancelled) return;
      unsub = onAuthStateChanged(auth, (u) => {
        void (u ? this.toAuthUser(u) : Promise.resolve(null)).then(cb);
      });
    });
    return () => { cancelled = true; unsub(); };
  }

  async signInStudentAnonymous(): Promise<AuthUser> {
    const auth = await this.auth();
    if (auth.currentUser?.isAnonymous) return this.toAuthUser(auth.currentUser);
    const { signInAnonymously } = await import('firebase/auth');
    const cred = await signInAnonymously(auth);
    return this.toAuthUser(cred.user);
  }

  async signInAdmin(email: string, password: string): Promise<AuthUser> {
    const auth = await this.auth();
    const { signInWithEmailAndPassword } = await import('firebase/auth');
    // 密碼只傳給 Firebase Authentication 驗證，不存 localStorage、不寫入 Firestore/Git
    const identifier = email.trim() === 'admin' ? 'admin@dorm-laundry.app' : email.trim();
    const cred = await signInWithEmailAndPassword(auth, identifier, password);
    return this.toAuthUser(cred.user);
  }

  async signOut(): Promise<void> {
    const auth = await this.auth();
    const { signOut } = await import('firebase/auth');
    await signOut(auth); // 清除本機工作階段（含管理員）
  }
}
