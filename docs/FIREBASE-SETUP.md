# Firebase 設定與唯一管理員建立步驟（學校／宿舍管理單位）

Phase 2 程式已完成，但**尚未連接任何真實 Firebase 專案**。以下步驟由專案持有者
（學校／宿舍管理單位）執行；完成前網站會顯示「登入功能尚未設定」，只提供 DEMO 展示，
不會出現假登入或假管理員模式。

## 1. 建立 Firebase 專案與 Web App
1. Firebase Console 建立專案（或使用學校既有專案）。
2. 新增 Web App，取得 Web 設定（apiKey/authDomain/projectId/appId 等）。
3. 複製 `.env.example` 為 `.env` 填入 `VITE_FIREBASE_*`（`.env` 已被 .gitignore 排除）。

## 2. 啟用登入方式
Authentication → Sign-in method：
- 啟用 **Anonymous**（學生免帳密登入）。
- 啟用 **Email/Password**（僅供唯一管理員）。

## 3. 建立唯一管理員帳號
1. Authentication → Users → Add user，由管理單位自行設定管理員電子郵件與密碼
   （密碼只存在 Firebase Authentication，不寫入 Git、Firestore 或前端程式）。
2. 複製該使用者的 UID。
3. 在本機準備服務帳號金鑰（專案設定 → 服務帳戶 → 產生新的私密金鑰），
   金鑰只放本機，**絕不提交 Git**。
4. 執行（在 repo 根目錄，先 `npm --prefix functions install` 取得 Admin SDK，或全域安裝 firebase-admin）：

   ```bash
   GOOGLE_APPLICATION_CREDENTIALS=/path/to/service-account.json \
     node scripts/set-single-admin.mjs <ADMIN_UID>
   ```

   腳本會設定 Custom Claim `{admin:true}`、寫入唯一管理員鎖
   （`systemPrivate/adminLock`）、建立管理員使用者文件與 audit log。
   系統已有管理員時會拒絕建立第二組；更換管理員須先停用舊帳號再加 `--replace`。
5. 管理員重新登入網站，即可使用管理員頁面。

## 4. 部署 Rules 與 Functions
```bash
firebase deploy --only firestore:rules,firestore:indexes,functions
```
（需先 `firebase login` 並以管理單位帳號操作；本 repo 不含任何憑證。）

## 5. 本機驗證（選用）
```bash
firebase emulators:start --only auth,firestore,functions
```

## 安全要點
- 不提供管理員註冊；前端無任何新增管理員功能；學生改前端 role 無法提權
  （角色只認 Custom Claims，Rules 與 Functions 後端再驗證唯一管理員 UID）。
- 學生資料以 UID 隔離；金額異動走 Cloud Function 交易（冪等、防重複扣款）。
- DEMO 餘額/紀錄為模擬資料，與未來真實交易資料分開存放（`source: 'DEMO'`）。
