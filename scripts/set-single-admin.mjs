#!/usr/bin/env node
/**
 * 建立/更換「唯一管理員」——只能由學校/宿舍管理單位在本機以 Admin SDK 執行。
 *
 * 前置：先在 Firebase Console > Authentication 建立唯一一組 Email/Password 管理員帳號
 *       （密碼由管理單位自行設定，不寫入 Git/程式碼），取得其 UID。
 * 執行：GOOGLE_APPLICATION_CREDENTIALS=/path/to/service-account.json \
 *       node scripts/set-single-admin.mjs <ADMIN_UID>
 * 更換管理員（已有舊管理員時）：加上 --replace，並先在 Console 停用/刪除舊帳號。
 *
 * 本腳本會：1) 檢查 systemPrivate/adminLock，確保同時只有一個有效管理員 UID；
 *           2) 對該 UID 設定 Custom Claim { admin: true }（舊管理員 claim 一併移除）；
 *           3) 建立/更新 users/{uid} 管理員文件；4) 寫入 audit log。
 * 服務帳號金鑰只放在本機環境變數指向的路徑，絕不提交 Git。
 */
import { initializeApp, applicationDefault } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';

const adminUid = process.argv[2];
const replace = process.argv.includes('--replace');
if (!adminUid) {
  console.error('用法: node scripts/set-single-admin.mjs <ADMIN_UID> [--replace]');
  process.exit(1);
}
initializeApp({ credential: applicationDefault() });
const auth = getAuth();
const db = getFirestore();

const lockRef = db.doc('systemPrivate/adminLock');
const lock = await lockRef.get();
const existing = lock.exists ? lock.data().adminUid : null;
if (existing && existing !== adminUid && !replace) {
  console.error(`系統已有唯一管理員 (${existing})。如需更換，請先停用舊帳號，再加 --replace 執行。`);
  process.exit(1);
}
const user = await auth.getUser(adminUid); // 確認帳號已由管理單位建立
if (existing && existing !== adminUid) {
  await auth.setCustomUserClaims(existing, { admin: false });
  await db.doc(`users/${existing}`).set({ role: 'student', updatedAt: Date.now() }, { merge: true });
}
await auth.setCustomUserClaims(adminUid, { admin: true });
await lockRef.set({ adminUid, updatedAt: Date.now() });
await db.doc(`users/${adminUid}`).set({
  uid: adminUid,
  displayName: user.displayName || '宿舍管理員',
  role: 'admin',
  status: 'active',
  createdAt: Date.now(),
  updatedAt: Date.now(),
  demoProfile: {
    nickname: '宿舍管理員', demoBalance: 0, history: [], notifications: [], queue: [],
    generatedAt: Date.now(), source: 'DEMO',
  },
}, { merge: true });
await db.collection('auditLogs').add({
  actorUid: 'bootstrap-script', action: existing ? 'replaceSingleAdmin' : 'setSingleAdmin',
  targetUid: adminUid, detail: '唯一管理員設定完成', at: Date.now(),
});
console.log(`完成：${adminUid} 已設為系統唯一管理員。請管理員重新登入以取得新 ID token。`);
