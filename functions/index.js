// Dorm Laundry 2.0 Phase 2 後端（Cloud Functions + Admin SDK）
// 部署者：學校/宿舍管理單位。憑證由 Firebase 執行環境提供，絕不寫入 Git。
const { onCall, HttpsError } = require('firebase-functions/v2/https');
const { initializeApp } = require('firebase-admin/app');
const { getAuth } = require('firebase-admin/auth');
const { getFirestore, FieldValue } = require('firebase-admin/firestore');

initializeApp();
const db = getFirestore();

async function audit(actorUid, action, targetUid, detail) {
  await db.collection('auditLogs').add({ actorUid, action, targetUid: targetUid ?? null, detail, at: Date.now() });
}

/** 驗證呼叫者是唯一管理員：admin claim + systemPrivate/adminLock 記錄的 UID 必須一致 */
async function requireSingleAdmin(request) {
  const uid = request.auth?.uid;
  if (!uid || request.auth.token.admin !== true) {
    throw new HttpsError('permission-denied', '僅限管理員操作。');
  }
  const lock = await db.doc('systemPrivate/adminLock').get();
  if (!lock.exists || lock.data().adminUid !== uid) {
    throw new HttpsError('permission-denied', '此帳號不是系統唯一管理員。');
  }
  return uid;
}

/** 管理員停用/恢復使用者（寫 audit log；不可停用管理員本人） */
exports.adminSetUserStatus = onCall(async (request) => {
  const actorUid = await requireSingleAdmin(request);
  const { targetUid, status } = request.data ?? {};
  if (typeof targetUid !== 'string' || !['active', 'disabled'].includes(status)) {
    throw new HttpsError('invalid-argument', '參數錯誤。');
  }
  if (targetUid === actorUid) throw new HttpsError('failed-precondition', '不可停用管理員本人。');
  const ref = db.doc(`users/${targetUid}`);
  const snap = await ref.get();
  if (!snap.exists) throw new HttpsError('not-found', '使用者不存在。');
  if (snap.data().role === 'admin') throw new HttpsError('failed-precondition', '不可透過一般介面變更管理員。');
  await ref.update({ status, updatedAt: Date.now() });
  await getAuth().updateUser(targetUid, { disabled: status === 'disabled' });
  await audit(actorUid, 'setUserStatus', targetUid, `status -> ${status}`);
  return { ok: true };
});

/**
 * DEMO 模擬扣款（冪等）：同一 idempotencyKey 重送只扣一次。
 * 金額為示範資料，非真實金錢；正式金流不在 Phase 2 範圍。
 */
exports.chargeDemoBalance = onCall(async (request) => {
  const uid = request.auth?.uid;
  if (!uid) throw new HttpsError('unauthenticated', '請先登入。');
  const { amount, idempotencyKey, machineId } = request.data ?? {};
  if (!Number.isInteger(amount) || amount <= 0 || typeof idempotencyKey !== 'string' || !idempotencyKey) {
    throw new HttpsError('invalid-argument', '參數錯誤。');
  }
  const userRef = db.doc(`users/${uid}`);
  const txRef = db.doc(`users/${uid}/transactions/${idempotencyKey}`);
  return db.runTransaction(async (tx) => {
    const [userSnap, txSnap] = await Promise.all([tx.get(userRef), tx.get(txRef)]);
    if (!userSnap.exists) throw new HttpsError('not-found', '使用者資料不存在。');
    const user = userSnap.data();
    if (user.status !== 'active') throw new HttpsError('permission-denied', '帳號已停用。');
    if (txSnap.exists) return { ok: true, duplicated: true, balance: user.demoProfile.demoBalance };
    const balance = user.demoProfile.demoBalance;
    if (balance < amount) throw new HttpsError('failed-precondition', '模擬餘額不足。');
    const next = balance - amount;
    tx.update(userRef, { 'demoProfile.demoBalance': next, updatedAt: Date.now() });
    tx.set(txRef, {
      type: 'demo-charge', amount: -amount, machineId: machineId ?? null,
      source: 'DEMO', createdAt: FieldValue.serverTimestamp(),
    });
    return { ok: true, duplicated: false, balance: next };
  });
});
