// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { renderAdmin, renderAuth } from '../src/ui/authView';
import type { AuthState } from '../src/auth/types';
import { newStudentProfile } from '../src/auth/userRepository';

const handlers = { signInStudent() {}, signInAdmin() {}, signOut() {}, openAdmin() {} };
const base: AuthState = { phase: 'signed-out', user: null, profile: null, error: null, missingConfig: [] };

describe('登入 UI', () => {
  it('未設定 Firebase 顯示設定提示與 DEMO 標示', () => {
    const root = document.createElement('div');
    renderAuth(root, { ...base, phase: 'unconfigured', missingConfig: ['VITE_FIREBASE_API_KEY'] }, handlers);
    expect(root.textContent).toContain('登入功能尚未設定');
    expect(root.textContent).toContain('DEMO');
    expect(root.querySelector('input[type="password"]')).toBeNull();
  });
  it('登入畫面有學生按鈕與管理員入口', () => {
    const root = document.createElement('div');
    renderAuth(root, base, handlers);
    expect(root.textContent).toContain('學生登入（免帳密）');
    expect(root.textContent).toContain('管理員登入');
  });
  it('學生介面顯示暱稱/身分/DEMO/登出', () => {
    const root = document.createElement('div');
    const profile = newStudentProfile('uid-1', 1000);
    renderAuth(root, { ...base, phase: 'student', profile }, handlers);
    expect(root.textContent).toContain(profile.displayName);
    expect(root.textContent).toContain('學生身分');
    expect(root.textContent).toContain('登出');
  });
  it('學生存取管理員頁面被拒絕', () => {
    const root = document.createElement('div');
    renderAdmin(root, { ...base, phase: 'student' }, [], [], () => {}, () => {});
    expect(root.textContent).toContain('權限不足');
  });
  it('管理員頁面顯示總數/清單/停用按鈕/audit', () => {
    const root = document.createElement('div');
    const users = [newStudentProfile('uid-1', 1000)];
    renderAdmin(root, { ...base, phase: 'admin' }, users,
      [{ id: 'a1', actorUid: 'admin', action: 'setUserStatus', targetUid: 'uid-1', detail: 'disabled', at: 1000 }],
      () => {}, () => {});
    expect(root.textContent).toContain('使用者總數 1');
    expect(root.textContent).toContain('停用');
    expect(root.textContent).toContain('setUserStatus');
  });
});

describe('Firestore Security Rules 靜態檢查（未以 emulator 驗證）', () => {
  const rules = readFileSync('firestore.rules', 'utf8');
  it('角色只認 Custom Claims', () => {
    expect(rules).toContain('request.auth.token.admin == true');
  });
  it('學生不可改 role/status', () => {
    expect(rules).toContain('request.resource.data.role == resource.data.role');
    expect(rules).toContain('request.resource.data.status == resource.data.status');
  });
  it('建立文件只能 student/active 且 uid 一致', () => {
    expect(rules).toContain("request.resource.data.role == 'student'");
    expect(rules).toContain('request.resource.data.uid == uid');
  });
  it('transactions/history/queue 前端不可寫（後端操作）', () => {
    expect((rules.match(/allow write: if false/g) ?? []).length).toBeGreaterThanOrEqual(5);
  });
  it('預設拒絕其餘路徑', () => {
    expect(rules).toContain('match /{document=**}');
  });
});
