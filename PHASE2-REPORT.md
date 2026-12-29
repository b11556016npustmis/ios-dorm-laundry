# Dorm Laundry 2.0 — Phase 2 完成報告

分支 `feature/dorm-laundry-2.0-phase2-auth`（以本地 main `3ecf9b0` 為基礎）。
未合併 main、未發布/修改 GitHub Pages、未刪任何分支、Phase 1 備份保留。
**尚未連接真實 Firebase 專案**（無專案資訊，未捏造 ID/API Key/管理員帳密）；
未設定 `.env` 時網站顯示「登入功能尚未設定」，DEMO 展示仍可檢視，不假登入。

## 1. 新增及修改的檔案
新增：`src/auth/{types,permissions,demoProfile,firebaseConfig,authGateway,userRepository,authController}.ts`、
`src/ui/authView.ts`、`src/vite-env.d.ts`、`tests/auth-phase2.test.ts`、`tests/auth-ui-rules.test.ts`、
`firestore.rules`、`firestore.indexes.json`、`firebase.json`、`functions/{package.json,index.js}`、
`scripts/set-single-admin.mjs`、`docs/FIREBASE-SETUP.md`、`.env.example`、`PHASE2-REPORT.md`。
修改：`index.html`（登入/管理員區塊）、`src/main.ts`（Auth 接線）、`package.json`/`package-lock.json`
（firebase 12.6.0 鎖定、版本 2.0.0-phase2）、`.gitignore`（.env/金鑰排除）、`README.md`、`CHANGELOG.md`。

## 2. 學生登入流程
登入卡「學生登入（免帳密）」→ Firebase Anonymous Authentication → UID →
Firestore 交易建立 `users/{uid}`（已存在則原樣讀取）→ 進入首頁。
本機持久化恢復同一匿名 UID，重新整理不建立新帳號、不重新隨機。
示範資料（暱稱/模擬餘額 80–200/歷史/通知/空排隊）以 UID 種子只首次生成，標示 DEMO。

## 3. 管理員建立方式
管理單位在 Firebase Console 建立唯一 Email/Password 帳號（密碼自行設定），
再以服務帳號執行 `node scripts/set-single-admin.mjs <ADMIN_UID>` 設定 Custom Claim、
唯一管理員鎖、管理員文件與 audit log。詳見 `docs/FIREBASE-SETUP.md`。不提供註冊。

## 4. 唯一管理員限制
前端無新增管理員功能；`createAdmin` 對所有角色禁止；後端 Functions 驗證
admin claim 且 UID 必須等於 `systemPrivate/adminLock`；腳本已有管理員時拒絕第二組，
更換須 `--replace` 並先停用舊帳號、舊 claim 一併移除。角色只認 Custom Claims，
竄改 profile.role/前端狀態不能提權；無 claim 的帳號登入管理員入口會被立即登出。

## 5. Firestore 資料結構
`users/{uid}`（uid/displayName/role/status/createdAt/updatedAt/demoProfile）、
子集合 `transactions`/`notifications`/`history`/`queue`、`system/{docId}`（無秘密）、
`systemPrivate/adminLock`（前端不可存取）、`auditLogs/{id}`。

## 6. Security Rules
見 `firestore.rules`：未登入不可讀私人資料；本人或管理員可讀；僅管理員可 list；
建立只能自己的 student/active 文件；本人更新不可改 uid/role/status/createdAt；
transactions/history/queue 前端不可寫（後端交易、冪等、防重複扣款）；
systemPrivate 前端完全不可存取；其餘路徑預設拒絕。

## 7. 測試項目與通過率
`npm run test`：**77/77 通過**（Phase 1 原 51 + Phase 2 新增 26）。
Phase 2 以 fake Firebase 介面測試：首次匿名登入、UID 恢復、不同 UID 資料獨立、
登出、管理員正確/錯誤帳密、無 claim 拒絕、竄改 role 不提權、不可建第二管理員、
失敗節流、權限矩陣、停用阻擋、設定缺失 unconfigured、登入/管理員 UI、Rules 靜態檢查。
Phase 1 回歸（平面圖/列表/樓層/狀態/開始完成/排隊取消/餘額/感測/電流圖/通知/熱力圖/速度/重置）51 項全通過。
未宣稱連上真實 Firebase。

## 8. Build 結果
`npm run build` 成功（tsc strict 通過；主 bundle 62.26 kB/gzip 20.09 kB，
Firebase SDK 動態載入分塊，未設定時不載入）。

## 9–11. 分支、Commit 與推送結果
分支 `feature/dorm-laundry-2.0-phase2-auth`。Commit 與推送結果見最終回報
（推送會連帶包含本地 main 領先 origin 的 Phase 1 三個 commit，未發布 Pages）。

## 12. 尚未完成的 Firebase 設定
建立專案、啟用 Anonymous + Email/Password、填 `.env`、建立唯一管理員並執行腳本、
部署 Rules/Indexes/Functions。步驟見 `docs/FIREBASE-SETUP.md`。

## 13. 尚未驗證的安全項目
真實 Firebase Auth/Firestore/Functions 連線、Firestore Rules 以 emulator 實際驗證
（目前為靜態檢查 + 邏輯測試）、管理員真實帳密登入、停用後 token 撤銷時效、
iPhone Safari 實機登入流程。完成第 12 項後須逐項驗證，不可視為已通過。

## 14. 成品預覽
單檔預覽 `~/workspace/your_files/dorm-laundry-2.0-phase2-preview.html`
（未設定 Firebase，開啟顯示設定提示 + DEMO 展示）。
