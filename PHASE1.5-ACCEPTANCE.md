# Dorm Laundry 2.0 — Phase 1.5 獨立驗收報告

- 驗收日期：2026-12-29（Asia/Taipei）
- 分支：`feature/dorm-laundry-2.0-phase1`（起始 commit `b48f009`；`main` 為 `8fe463a`，未修改、未合併、未推送、未發布 Pages）
- 原則：重新讀取實際程式碼獨立驗收，不依賴 Phase 1 開發報告；結果分 PASS / FAIL / NOT VERIFIED，NOT VERIFIED 不標 PASS。
- 修正後 commit：本報告隨 Phase 1.5 修正 commit 一併提交（commit ID 見 `git log -1` 與交付訊息）。

## 1. 驗收項目與 2. 實際測試方式

| 範圍 | 實際測試方式 |
|---|---|
| 時間與模擬引擎 | 新增 `tests/acceptance-time.test.ts`（5 測試）：速度序列精確推進、快速切速、歸零單次完成、重置通知、背景校正函式 |
| 感測與狀態 | 新增 `tests/acceptance-status.test.ts`（7 測試）：180 秒邊界 179.999/180.000/181 秒、單次低電流、進水階段、短/長中斷、佔用、取衣、故障恢復、引擎完整行程取樣 |
| 排隊及扣款 | 新增 `tests/acceptance-queue-users.test.ts`（4 測試）：三使用者 A/B/C 全流程、重複點擊、故障退款只退一次、餘額不足、住宿生自動接續 |
| 機台配置 | 新增 `tests/acceptance-config-ui.test.ts`：3 樓層（2F/3F/9F）、每層 2/1/3 台、不連續 ID（X-10/X-30/M-7/Q-99/Q-100/Q-205）fixture 注入 Provider 與平面圖/列表 DOM 渲染 |
| 通知 | 新增 `tests/acceptance-notifications.test.ts`（4 測試）＋動態島佇列 DOM 測試 |
| UI 與瀏覽器 | jsdom DOM 測試（Sheet 開關/Esc/焦點/競態、動態島佇列、Canvas DPR mock）；`npm run preview` + curl 檢查資產；CSS/HTML 原始碼檢查安全區與 reduced-motion。**無真實瀏覽器/實機環境**（本機無 Chromium，子代理無法操作即時瀏覽器） |
| 程式碼檢查 | `npm run build` / `npm run test` / `npm run preview` 實際執行；`tsc --noUnusedLocals --noUnusedParameters`；grep innerHTML/onclick/Firebase/ESP32 文字；備份 SHA-256 比對 |

測試總數：51/51 通過（原 24 + 新增驗收 27），8 個測試檔。

## 3. PASS（實際測試通過）

- **時間**：1x→60x→600x→1x simNow 精確推進、切速不跳躍、`remainUntil` 絕對時間不變；多次快速切速與無效速度/負 delta 不倒退；歸零後完成事件只發一次、無負數倒數；重置回復速度/餘額/狀態。
- **背景校正邏輯**：`backgroundGapTickMs` 上限 1 小時模擬時間，單元測試通過（真實瀏覽器 visibility 行為見 NOT VERIFIED）。
- **狀態**：180 秒窗口邊界正確（179.999s finishing、180.000s completed、181s completedSince 不漂移）；單次低電流不完成、電流回升回 washing；浸泡/排水低電流階段不誤判；短中斷維持、長中斷 offline；完成→佔用（>10 分鐘）→取衣→idle；故障→error→恢復 idle；引擎 30 分鐘完整行程每 5 秒取樣全程不誤判完成。
- **排隊/扣款**：A/B/C 依序排隊、B 取消 C 遞補、非隊首不可插隊、A 洗衣扣款 $20、重複點擊不重複扣款、A 完成取衣後 C 接續扣款 $30、排隊清空；故障退款給原使用者且只退一次（重複回報/恢復後再故障皆不重退）；餘額不足不扣款；住宿生依序自動接續。
- **配置**：自訂 3 樓層/不同台數/不連續 ID 下 snapshot、統計、排隊、洗衣、感測/歷史、平面圖/列表渲染皆正常；正式 DEMO 配置（4F/5F 八台）未被 fixture 污染。
- **通知**：完成/佔用/空機各只觸發一次且機台對應正確；重置當下只有 reset 通知、無上一輪舊通知；動態島佇列依序顯示不覆蓋、clear 後舊通知不出現；eventKey 唯一。
- **UI DOM 層**：Sheet 開啟顯示詳細資訊、焦點移入關閉鈕、Esc 關閉、快速開關競態修正；Canvas 以 DPR 設定尺寸並繪製 0.5A 閾值（mock context）。
- **程式碼**：build 成功（JS 44.80 kB / gzip 14.28 kB）；TS strict 通過，`--noUnusedLocals/Parameters` 乾淨；無 innerHTML、無 inline onclick；Firebase/ESP32 僅出現在「不連接/本階段不建立」的註解，無假裝連線文字；DEMO 資料全程標 `source: 'DEMO'`，無其他來源混入路徑；backup/legacy-index.html SHA-256 與 main 原始檔一致（`01e0797b…80b1d82`）；preview index/JS/CSS 皆 HTTP 200。

## 4. FAIL（驗收初期實際發現，修正後已通過）

以下為獨立驗收重讀程式碼與測試時發現的問題，皆已最小修正並補測試，修正後重跑 build/test/preview 全通過：

1. **配置不可注入**：DemoProvider 寫死 MACHINES/PLANS/單一使用者，無法以測試配置驗證、也無法做三使用者驗收。→ 新增 `DemoProviderOptions`（machines/plans/userId/startBalance/seedScenario），方法支援 userId 參數與每使用者餘額。
2. **重置舊通知殘留**：動態島佇列未清除，重置後上一輪排隊通知仍會播出；seed 回放期間 occupied 通知被寫入去重集合（啟動時看不到、重置時冒出）。→ `IslandNotifier.clear()` 並於重置時呼叫；seed 回放抑制通知。
3. **電流歷史只有 1 筆**：seed 回放 `recordHistory` 只在最後一步為 true，圖表初始幾乎無資料。→ 回放全程記錄（上限 60 筆）。
4. **進水階段誤判 unknown**：剛啟動中電流（0.45A）落入 unknown/error 大類，Sheet 顯示空白維修列。→ 有衣物+門關+中電流判定 finishing。
5. **故障後 completedSince 未清、長中斷後低電流窗口沿用舊起點**：可能恢復後立即誤判完成。→ 故障時清除；長中斷降級時重置低電流窗口。
6. **未使用程式碼**：`ClockService.advanceSim`、`NotificationService.forget`、`QueueBook.clear` 無任何呼叫。→ 移除。

修正後無未解決 FAIL。

## 5. NOT VERIFIED（環境不足，不標 PASS）

- **iPhone Safari 實機**：版面、安全區（`env(safe-area-inset-bottom)` 僅程式碼確認）、觸控、Sheet 動畫——未驗證。
- **桌面 Chrome/Safari 真實瀏覽器**：寬螢幕版面、圖表實際渲染解析度、reduced-motion 實際效果——未驗證（僅 jsdom DOM 測試 + preview 資產 200 + CSS 原始碼檢查）。
- **真實瀏覽器背景/恢復**：visibilitychange 實際行為未驗證；校正邏輯已抽成 `backgroundGapTickMs` 並單元測試。
- **手機直向真實版面**：響應式 class 與原版一致，但未以真實裝置/瀏覽器目視確認。

## 6. 發現的程式碼問題（非 FAIL，記錄備查）

- 隊首為主要使用者且被通知後若不開始，機台維持空閒、後位者被擋（設計取捨，無逾時讓位機制，Phase 2 排隊設計時應處理）。
- 故障中斷「已完成未取」session 仍全額退款（DEMO 規則，正式金流前需定義）。
- 通知 eventKey 部分以時間戳組成（fault/restored/cancel），同毫秒重複操作可能被去重吞掉；機率極低，Phase 2 建議改用 session/queue ID。
- `main.ts` 樓層選單仍直接讀正式 config `FLOORS`（正式版面正確；自訂配置驗收在 Provider/UI 渲染層完成，未做整站 config 注入）。

## 7. 已修正內容

- `src/data/demoProvider.ts`：options 注入、多使用者餘額/排隊/取衣、退款給原使用者且只退一次、seed 回放抑制通知與全程記錄歷史。
- `src/services/statusEvaluator.ts`：進水階段 finishing、故障清 completedSince、長中斷重置低電流窗口、移除冗餘三元式。
- `src/services/clockService.ts`：新增 `backgroundGapTickMs`（main.ts 改用之）、移除未使用 `advanceSim`。
- `src/ui/notifications.ts`：新增 `clear()`；`src/main.ts` 重置時清除動態島。
- `src/ui/machineSheet.ts`：方案清單可注入、預設方案不存在時回退第一個。
- `src/domain/queue.ts`、`src/services/notificationService.ts`：移除未使用方法。
- 新增 5 個驗收測試檔（27 測試）；新增 devDependency `jsdom@25.0.1`（鎖定版本，僅測試用）。

## 8. 修正後 commit ID

見交付訊息與 `git log -1`（本報告隨該 commit 提交，無法在自身內容寫入自身雜湊）。分支仍為 `feature/dorm-laundry-2.0-phase1`，未推送、未合併 main、未發布。

## 9. 是否建議進入 Phase 2

**有條件建議。** Phase 1 核心邏輯（時間、狀態判斷、排隊/扣款、通知、配置資料驅動）已通過獨立驗收且有 51 個自動化測試守護，可作為 Phase 2（Firebase + REPORT）基礎。進入 Phase 2 前建議先完成兩件小事：

1. 真實 iPhone Safari + 桌面瀏覽器目視驗證（補齊第 5 節 NOT VERIFIED）。
2. 將分支推送 GitHub 備份（目前僅本地 commit；先前連接器回 403，需倉庫寫入授權），避免單機遺失。
