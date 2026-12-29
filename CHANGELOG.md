# Changelog

## Phase 2 — 使用者登入、管理員驗證、權限管理（2026-12-29，分支 feature/dorm-laundry-2.0-phase2-auth）

- 學生 Firebase Anonymous Authentication 免帳密登入架構：UID 穩定恢復、每 UID 獨立隨機示範資料（只首次生成）、DEMO 標示。
- 唯一管理員：Email/Password + Custom Claims + `systemPrivate/adminLock` 唯一鎖；無註冊/無第二組；`scripts/set-single-admin.mjs` 由管理單位執行；登入失敗節流、登出清 session、前端改 role 不能提權。
- 權限矩陣（Student/Admin）、停用使用者阻擋、管理員頁面（清單/狀態/角色/停用恢復/audit log）。
- Firestore 資料結構與完整 Security Rules、Cloud Functions（adminSetUserStatus、冪等 chargeDemoBalance）、`.env.example`、`docs/FIREBASE-SETUP.md`。
- Firebase 未設定時顯示設定提示、DEMO 展示仍可檢視，不假登入；尚未連接真實 Firebase 專案（待學校/宿舍管理單位提供）。
- 新增 26 個 Phase 2 測試（fake Firebase 介面 + UI DOM + Rules 靜態檢查），總數 51 → 77。

## Phase 1.5 — 獨立驗收修正（2026-12-29，分支 feature/dorm-laundry-2.0-phase1）

- 新增 5 個驗收測試檔（時間/狀態邊界/三使用者排隊扣款/自訂配置與 UI DOM/通知），測試總數 24 → 51，全數通過；新增 devDependency jsdom 25.0.1（僅測試）。
- DemoProvider 支援 options 注入（machines/plans/userId/startBalance/seedScenario）與多使用者餘額；故障退款給原使用者且只退一次。
- 修正重置舊通知殘留（動態島 clear + seed 回放抑制通知）、電流歷史初始只有 1 筆、進水階段誤判 unknown、故障後 completedSince 未清、長中斷後低電流窗口沿用舊起點。
- 背景恢復校正抽為 `backgroundGapTickMs` 並加測試；移除未使用程式碼（advanceSim/forget/QueueBook.clear）。
- 驗收報告見 `PHASE1.5-ACCEPTANCE.md`（含 NOT VERIFIED：真實 iPhone Safari/桌面瀏覽器未驗證）。

## Phase 1 — DEMO 等價重構（2026-12-29，分支 feature/dorm-laundry-2.0-phase1）

### 備份與基線
- 建立分支 `feature/dorm-laundry-2.0-phase1`，`main` 與 GitHub Pages 線上版未更動。
- 原始 `index.html`（288 行，commit `8fe463a`）完整備份至 `backup/legacy-index.html`（SHA-256 一致）。
- 新增 `BASELINE.md`：18 項功能盤點、原始資料模型、已知錯誤與技術債、回復方式。

### 架構
- 單檔拆分為 Vite + TypeScript 模組：config / domain / data / services / store / ui 分離，原生 DOM，無 React/Vue。
- Tailwind CSS 與 Lucide 由 CDN 改為 npm 套件並鎖定版本（tailwindcss 4.3.5、lucide 0.469.0、vite 6.4.6、typescript 5.9.3、vitest 2.1.9）；Lucide 只打包用到的圖示。
- 移除全部 inline `onclick`；動態文字一律 `textContent`，不拼 `innerHTML`。
- TypeScript strict（含 noUncheckedIndexedAccess、exactOptionalPropertyTypes）。
- 機台/樓層/方案改為 `src/config/dormConfig.ts` 資料驅動（預設仍 4F/5F 各 4 台等價呈現）。

### 資料來源介面
- 新增統一 `DataSource` 介面與 `MachineState` 模型（DEMO / REPORT / IOT 型別、source / updatedAt / confidence、capabilities）。
- Phase 1 只實作 `DemoProvider`；未建立任何 Firebase / MQTT 程式碼。

### 模擬引擎修正
- 時間統一 Unix timestamp 毫秒，模擬時鐘與顯示一致；1x/60x/600x 同邏輯，切換速度不跳躍；倒數以絕對時間 remainUntil 計算。
- 感測產生與狀態判斷解耦：引擎維護物理真相產生取樣，判斷器只讀取樣；電流依行程階段變化（進水/洗滌/浸泡/沖洗/排水/脫水），判斷器以遲滯 + 180 秒低電流確認窗口避免誤判完成。
- 判斷器自行記錄 completedSince，doneAt 未知也能進入重度佔用；感測短暫中斷維持原狀態，過久降級 offline。
- 衣物不自動移除：僅明確取衣事件（情境排程/使用者取衣）釋放機台。

### 排隊與互動修正
- 排隊改結構化資料：queueId、machineId、userId、加入時間、順位、取消、防重複、機台釋出依序處理（模擬住宿生明確前往事件）。
- 防重複扣款（進行中/已有 session 直接回傳）；故障中斷我的 session 模擬退款。
- Sheet 關閉 timeout 競態修正（重開清除舊 timeout），支援 Esc 與焦點移入。
- 通知以事件鍵去重，同一事件不重複觸發；動態島通知佇列依序顯示。

### UI 與誠實標示
- 保留原 iOS 視覺、毛玻璃、動態島、Bottom Sheet、平面圖/列表雙視圖、感測卡、電流圖（0.5A 閾值）、熱力圖、三方案、速度控制與重置。
- 移除「ESP32 → Firebase 已同步」等不實文字，全站標示 DEMO 模擬模式/模擬感測數據/模擬餘額/模擬使用統計。
- 熱力圖改由模擬使用事件統計（過去 7 天種子事件 + 模擬中新增），非寫死百分比。

### 測試
- 新增 Vitest 測試 24 項：statusEvaluator（8）、queue（5）、simulation/clock（11），全數通過。
- `npm run build` 通過（tsc 型別檢查 + Vite 建置）。
