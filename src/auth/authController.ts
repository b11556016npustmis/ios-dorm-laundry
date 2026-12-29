import type { AuthState, UserProfile } from './types';
import { roleFromClaims } from './permissions';
import { LoginRateLimiter, authErrorMessage, type AuthGateway } from './authGateway';
import type { UserRepository } from './userRepository';

/**
 * 登入狀態機。身分與資料來源分離：本控制器只管身分/權限，
 * 洗衣 DEMO 資料仍由 DemoProvider 提供。
 * 角色只信任 Custom Claims；profile.role 竄改不能提權。
 */
export class AuthController {
  private state: AuthState;
  private listeners = new Set<(s: AuthState) => void>();
  private limiter = new LoginRateLimiter();
  private unsub: (() => void) | null = null;

  constructor(
    private readonly gateway: AuthGateway | null, // null = Firebase 未設定
    private readonly repo: UserRepository | null,
    missingConfig: string[] = [],
    private readonly now: () => number = () => Date.now(),
  ) {
    this.state = gateway
      ? { phase: 'loading', user: null, profile: null, error: null, missingConfig: [] }
      : { phase: 'unconfigured', user: null, profile: null, error: null, missingConfig };
  }

  get(): AuthState { return this.state; }
  subscribe(cb: (s: AuthState) => void): () => void {
    this.listeners.add(cb);
    cb(this.state);
    return () => this.listeners.delete(cb);
  }
  private set(patch: Partial<AuthState>): void {
    this.state = { ...this.state, ...patch };
    for (const cb of this.listeners) cb(this.state);
  }

  /** 啟動：恢復既有登入（含匿名 UID），不自動建立新帳號 */
  start(): void {
    if (!this.gateway || !this.repo) return;
    this.unsub = this.gateway.onAuthState((user) => void this.handleAuthUser(user));
  }
  stop(): void { this.unsub?.(); this.unsub = null; }

  private async handleAuthUser(user: AuthState['user']): Promise<void> {
    if (!user || !this.repo) {
      this.set({ phase: 'signed-out', user: null, profile: null });
      return;
    }
    try {
      const role = roleFromClaims(user.claims) === 'admin' || (await this.repo.getAdminUid()) === user.uid ? 'admin' : 'student';
      let profile: UserProfile | null;
      if (role === 'admin') {
        profile = await this.repo.getProfile(user.uid);
        if (!profile) {
          // 管理員文件應由後端建立；缺失時視為設定未完成，不自行建立 admin 文件
          this.set({ phase: 'error', user, profile: null, error: '管理員資料尚未由管理單位建立，請依文件完成後端設定。' });
          return;
        }
      } else {
        profile = await this.repo.ensureStudentProfile(user.uid, this.now());
      }
      if (profile.status === 'disabled') {
        this.set({ phase: 'disabled', user, profile, error: '此帳號已被停用，請聯絡宿舍管理單位。' });
        return;
      }
      // 以 claims 角色為準覆寫顯示用 role，防 profile 竄改
      profile = { ...profile, role };
      this.set({ phase: role === 'admin' ? 'admin' : 'student', user, profile, error: null });
    } catch {
      this.set({ phase: 'error', user, profile: null, error: '讀取使用者資料失敗，請稍後再試。' });
    }
  }

  async signInStudent(): Promise<void> {
    if (!this.gateway) return;
    this.set({ phase: 'loading', error: null });
    try {
      const user = await this.gateway.signInStudentAnonymous();
      await this.handleAuthUser(user);
    } catch (e) {
      this.set({ phase: 'signed-out', error: authErrorMessage(errorCode(e)) });
    }
  }

  async signInAdmin(email: string, password: string): Promise<void> {
    if (!this.gateway) return;
    const wait = this.limiter.retryAfterMs(this.now());
    if (wait > 0) {
      this.set({ phase: 'signed-out', error: `登入失敗次數過多，請 ${Math.ceil(wait / 1000)} 秒後再試。` });
      return;
    }
    this.set({ phase: 'loading', error: null });
    try {
      const user = await this.gateway.signInAdmin(email, password);
      if (roleFromClaims(user.claims) !== 'admin' && (await this.repo?.getAdminUid()) !== user.uid) {
        // 帳密正確但無 admin claim：不是管理員，立即登出，不給管理員介面
        this.limiter.recordFailure(this.now());
        await this.gateway.signOut();
        this.set({ phase: 'signed-out', user: null, profile: null, error: '此帳號不是管理員帳號。' });
        return;
      }
      this.limiter.recordSuccess();
      await this.handleAuthUser(user);
    } catch (e) {
      this.limiter.recordFailure(this.now());
      this.set({ phase: 'signed-out', user: null, profile: null, error: authErrorMessage(errorCode(e)) });
    }
  }

  async signOut(): Promise<void> {
    if (!this.gateway) return;
    await this.gateway.signOut(); // 清除工作階段
    this.set({ phase: 'signed-out', user: null, profile: null, error: null });
  }
}

function errorCode(e: unknown): string {
  return typeof e === 'object' && e !== null && 'code' in e ? String((e as { code: unknown }).code) : '';
}
