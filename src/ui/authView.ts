import type { AuthState, UserProfile, UserStatus } from '../auth/types';
import type { AuditEntry } from '../auth/userRepository';
import { el } from './dom';

export interface AuthHandlers {
  signInStudent(): void;
  signInAdmin(email: string, password: string): void;
  signOut(): void;
  openAdmin(): void;
}

let showAdminForm = false;

/** 登入卡片：延續 iOS 毛玻璃風格。未設定 Firebase 時顯示設定提示，不進假登入。 */
export function renderAuth(root: HTMLElement, state: AuthState, h: AuthHandlers): void {
  root.replaceChildren();
  const card = el('section', 'glass card p-4 mb-4');
  card.setAttribute('aria-label', '使用者登入');

  if (state.phase === 'unconfigured') {
    card.append(
      el('h2', 'font-bold text-[15px] mb-1', '登入功能尚未設定'),
      el('p', 'text-[13px] text-[#8E8E93] leading-relaxed',
        'Firebase 專案尚未由學校／宿舍管理單位提供設定，因此學生登入與管理員登入目前無法使用（不會以假登入代替）。下方為 DEMO 模擬展示，機台狀態與餘額皆為模擬資料。'),
      el('p', 'text-[12px] text-[#AEAEB2] mt-2', `缺少環境變數：${state.missingConfig.join('、')}（見 .env.example 與 docs/FIREBASE-SETUP.md）`),
    );
    root.append(card);
    return;
  }

  if (state.phase === 'student' || state.phase === 'admin') {
    const p = state.profile;
    const row = el('div', 'flex items-center justify-between gap-3');
    const left = el('div');
    left.append(
      el('p', 'font-bold text-[15px]', p?.displayName ?? '使用者'),
      el('p', 'text-[12px] text-[#8E8E93]',
        `${state.phase === 'admin' ? '管理員' : '學生'}身分 · DEMO 示範資料 · 模擬餘額 $${p?.demoProfile.demoBalance ?? 0}`),
    );
    const actions = el('div', 'flex gap-2 shrink-0');
    if (state.phase === 'admin') {
      const adminBtn = el('button', 'btn px-3 py-2 bg-[#007AFF] text-white text-[13px] font-bold', '管理員頁面');
      adminBtn.type = 'button';
      adminBtn.addEventListener('click', h.openAdmin);
      actions.append(adminBtn);
    }
    const outBtn = el('button', 'btn px-3 py-2 bg-[rgba(118,118,128,.14)] text-[13px] font-semibold', '登出');
    outBtn.type = 'button';
    outBtn.addEventListener('click', h.signOut);
    actions.append(outBtn);
    row.append(left, actions);
    card.append(row);
    root.append(card);
    return;
  }

  // signed-out / loading / disabled / error
  card.append(el('h2', 'font-bold text-[15px] mb-1', '宿舍洗衣登入'));
  card.append(el('p', 'text-[13px] text-[#8E8E93] mb-3', '學生免帳號密碼，系統自動建立匿名身分與個人示範資料（DEMO 模擬）。'));
  if (state.error) {
    const err = el('p', 'text-[13px] font-semibold text-[#FF3B30] mb-3', state.error);
    err.setAttribute('role', 'alert');
    card.append(err);
  }
  const busy = state.phase === 'loading';
  const studentBtn = el('button', 'btn w-full py-3.5 bg-[#007AFF] text-white font-bold text-[16px]',
    busy ? '登入中…' : '學生登入（免帳密）');
  studentBtn.type = 'button';
  studentBtn.disabled = busy;
  studentBtn.addEventListener('click', h.signInStudent);
  card.append(studentBtn);

  const toggle = el('button', 'btn w-full mt-2 py-2.5 text-[14px] font-semibold text-[#007AFF]',
    showAdminForm ? '收起管理員登入' : '管理員登入');
  toggle.type = 'button';
  toggle.addEventListener('click', () => { showAdminForm = !showAdminForm; renderAuth(root, state, h); });
  card.append(toggle);

  if (showAdminForm) {
    const form = el('form', 'mt-2 flex flex-col gap-2');
    const email = document.createElement('input');
    email.type = 'email'; email.required = true; email.autocomplete = 'username';
    email.placeholder = '管理員帳號（電子郵件）';
    email.className = 'w-full px-3 py-3 rounded-2xl bg-white/70 border border-black/10 text-[15px]';
    const password = document.createElement('input');
    password.type = 'password'; password.required = true; password.autocomplete = 'current-password';
    password.placeholder = '管理員密碼';
    password.className = email.className;
    const submit = el('button', 'btn w-full py-3 bg-[#1C1C1E] text-white font-bold text-[15px]', busy ? '驗證中…' : '管理員登入');
    submit.type = 'submit';
    submit.disabled = busy;
    form.append(email, password, submit);
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      h.signInAdmin(email.value, password.value);
      password.value = ''; // 不保留明文密碼於畫面/儲存
    });
    card.append(form);
  }
  if (state.phase === 'disabled') {
    const outBtn = el('button', 'btn w-full mt-2 py-2.5 bg-[rgba(118,118,128,.14)] text-[14px] font-semibold', '登出');
    outBtn.type = 'button';
    outBtn.addEventListener('click', h.signOut);
    card.append(outBtn);
  }
  root.append(card);
}

/** 管理員頁面：僅 admin phase 渲染；學生呼叫此函式也只會看到拒絕訊息。 */
export function renderAdmin(
  root: HTMLElement,
  state: AuthState,
  users: UserProfile[],
  audit: AuditEntry[],
  onToggleStatus: (uid: string, status: UserStatus) => void,
  onClose: () => void,
): void {
  root.replaceChildren();
  const card = el('section', 'glass card p-4 mb-4');
  card.setAttribute('aria-label', '管理員頁面');
  const head = el('div', 'flex items-center justify-between mb-2');
  head.append(el('h2', 'font-bold text-[17px]', '管理員頁面'));
  const closeBtn = el('button', 'btn px-3 py-1.5 bg-[rgba(118,118,128,.14)] text-[13px] font-semibold', '關閉');
  closeBtn.type = 'button';
  closeBtn.addEventListener('click', onClose);
  head.append(closeBtn);
  card.append(head);

  if (state.phase !== 'admin') {
    card.append(el('p', 'text-[14px] font-semibold text-[#FF3B30]', '權限不足：此頁面僅限管理員。'));
    root.append(card);
    return;
  }
  card.append(el('p', 'text-[13px] text-[#8E8E93] mb-3',
    `使用者總數 ${users.length} · 學生 ${users.filter((u) => u.role === 'student').length} · 管理員 ${users.filter((u) => u.role === 'admin').length}（全系統唯一）`));

  const list = el('div', 'flex flex-col divide-y divide-black/5');
  for (const u of users) {
    const row = el('div', 'flex items-center justify-between gap-3 py-2.5');
    const left = el('div', 'min-w-0');
    left.append(
      el('p', 'font-bold text-[14px] truncate', u.displayName),
      el('p', 'text-[12px] text-[#8E8E93]', `${u.role === 'admin' ? '管理員' : '學生'} · ${u.status === 'active' ? '啟用中' : '已停用'} · DEMO 餘額 $${u.demoProfile.demoBalance}`),
    );
    row.append(left);
    if (u.role !== 'admin') {
      const btn = el('button', 'btn px-3 py-1.5 text-[13px] font-semibold shrink-0 ' +
        (u.status === 'active' ? 'bg-[rgba(255,59,48,.12)] text-[#FF3B30]' : 'bg-[rgba(52,199,89,.14)] text-[#248A3D]'),
        u.status === 'active' ? '停用' : '恢復');
      btn.type = 'button';
      btn.addEventListener('click', () => onToggleStatus(u.uid, u.status === 'active' ? 'disabled' : 'active'));
      row.append(btn);
    }
    list.append(row);
  }
  card.append(list);

  card.append(el('h3', 'font-bold text-[15px] mt-4 mb-2', '管理員操作紀錄'));
  if (audit.length === 0) card.append(el('p', 'text-[13px] text-[#8E8E93]', '尚無操作紀錄。'));
  for (const a of audit) {
    card.append(el('p', 'text-[12px] text-[#3A3A3C] py-1',
      `${new Date(a.at).toLocaleString('zh-TW', { hour12: false })} · ${a.action} · ${a.detail}`));
  }
  root.append(card);
}
