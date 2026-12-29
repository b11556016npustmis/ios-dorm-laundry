# Dorm Laundry 2.0 — Phase 1 開發報告

日期：2026-12-29。分支：`feature/dorm-laundry-2.0-phase1`（基於 `main` @ `8fe463a`）。
`main` 與 GitHub Pages 線上版未更動、未合併、未部署。

## 每主要步驟完成情況

1. **備份與分支** ✅ clone 公開倉庫，建立分支；原始 `index.html` 備份至 `backup/legacy-index.html`，SHA-256 與原始檔一致（`01e0797b…80b1d82`）。
2. **功能盤點** ✅ 實際讀碼核對 18 項，結果與原有問題記錄於 `BASELINE.md`。
3. **Vite + TypeScript 架構** ✅ config/domain/data/services/store/ui 分離、原生 DOM、Tailwind 4.3.5 + Lucide 0.469.0 改 npm 鎖版本、移除 inline onclick、動態文字 textContent、TS strict。
4. **DataSource 介面** ✅ DEMO/REPORT/IOT 型別與 capabilities，只實作 DemoProvider，無 Firebase/MQTT 程式碼。
5. **模擬引擎修正** ✅ 統一毫秒 timestamp、模擬時鐘一致、1x/60x/600x 同邏輯、感測與判斷解耦（無循環論證）、遲滯 + 180 秒低電流確認、completedSince 自行記錄（doneAt null 可進佔用）、衣物不自動移除、感測中斷降級。
6. **排隊與互動** ✅ 結構化排隊（queueId/順位/取消/防重複/依序處理）、防重複扣款、故障模擬退款、Sheet timeout 競態修正 + Esc、通知事件鍵去重。
7. **保留原 UI** ✅ iOS 視覺、毛玻璃、動態島、Bottom Sheet、雙視圖、感測卡、電流圖、熱力圖、三方案、速度與重置全保留。
8. **誠實標示** ✅ 移除 ESP32/Firebase 已同步文字；全站 DEMO 模擬模式/模擬感測數據/模擬餘額/模擬使用統計。
9. **熱力圖與通知** ✅ 熱力圖由模擬使用事件統計（7 天種子事件 + 即時新增）；站內通知去重、佇列顯示。
10. **測試與驗收** ✅ 見下。
11. **文件** ✅ README.md、BASELINE.md、CHANGELOG.md、本報告。

## 檔案架構

```
index.html                  Vite 入口（原 UI 骨架，誠實標示）
package.json / package-lock.json / tsconfig.json / vite.config.ts
README.md / BASELINE.md / CHANGELOG.md / PHASE1-REPORT.md
backup/legacy-index.html    原始單檔完整備份
public/assets/
src/
  main.ts                   組裝：Store、渲染、分段控制、時間推進
  config/dormConfig.ts      樓層/機台/方案（資料驅動，預設 4F/5F 各 4 台）
  domain/                   machine / machineStatus / session / queue / notification
  data/                     types / dataSource / demoProvider / demoScenarios
  services/                 simulationEngine / statusEvaluator / clockService / notificationService
  store/appStore.ts
  ui/                       dom / floorPlan / machineList / machineSheet / charts / queueView / notifications
  styles/                   main.css / variables.css / components.css
tests/                      simulation.test.ts / statusEvaluator.test.ts / queue.test.ts
```

## 測試 / Build 實際結果

環境：Node v24.22.1、npm 10.9.4。

- `npm install` ✅ 成功（依賴鎖定：vite 6.4.6、typescript 5.9.3、tailwindcss/@tailwindcss/vite 4.3.5、lucide 0.469.0、vitest 2.1.9）。
- `npm run build` ✅ `tsc --noEmit` 型別檢查通過 + Vite 建置成功：
  `dist/index.html 3.43 kB`、`dist/assets/index-*.css 16.03 kB`、`dist/assets/index-*.js 43.82 kB（gzip 14.10 kB）`。
- `npm run test` ✅ 3 檔 24 項全通過（statusEvaluator 8、queue 5、simulation/clock 11）。
- `npm run preview` + curl 本地檢查 ✅ index / JS / CSS 皆 HTTP 200，HTML 含 DEMO 模擬模式標示。

## 驗收 18 項逐項結果

| # | 項目 | 結果 | 依據 |
|---|---|---|---|
| 1 | 網站可正常啟動 | ✅ | preview HTTP 200 |
| 2 | Vite 正常建置 | ✅ | build 成功 |
| 3 | TypeScript 無未處理型別錯誤 | ✅ | tsc --noEmit 通過（strict） |
| 4 | 平面圖/列表雙視圖 | ✅ | UI 保留，渲染邏輯與原版等價 |
| 5 | 原有機台功能全部保留 | ✅ | 對照 BASELINE 18 項 |
| 6 | Bottom Sheet 開關 | ✅ | 含 timeout 競態修正、Esc |
| 7 | 電流圖顯示 | ✅ | Canvas + 0.5A 閾值，歷史取樣含時間戳 |
| 8 | 三種方案展示 | ✅ | 快速/標準/精緻，標示模擬交易 |
| 9 | 排隊加入/取消/排序 | ✅ | queue 測試 5 項 + provider 測試 |
| 10 | 1x/60x/600x 模擬 | ✅ | clock + 600x 整合測試 |
| 11 | DEMO 重置 | ✅ | 測試覆蓋（餘額/速度/狀態回復） |
| 12 | 模擬時間不錯亂 | ✅ | 統一毫秒、切速不跳躍測試 |
| 13 | 狀態判斷無循環論證 | ✅ | 引擎真相與判斷器解耦；低電流階段測試 |
| 14 | 通知不重複 | ✅ | 事件鍵去重測試 |
| 15 | 熱力圖依模擬事件更新 | ✅ | 事件統計測試（開始洗衣 +1） |
| 16 | DEMO 資料不混入正式資料 | ✅ | 無任何後端寫入；source 欄位標示 DEMO |
| 17 | 無 Firebase/ESP32 已連線虛假提示 | ✅ | 全站改 DEMO 模擬標示（grep 核對，僅註解提及未來方向） |
| 18 | iOS 手機/桌面版面 | ⚠️ 部分 | 保留原響應式版面（max-w-md、安全區）且 preview 資產正常；**未以真實 iOS Safari / 桌面瀏覽器做視覺驗證**（本環境僅 curl 檢查），建議合併前以手機實機開 dev/preview 目視確認 |

## 已知限制

- 僅 DEMO 模擬：無登入、無真實付款、無推播（站內通知）、無資料持久化（重整回復種子情境）。
- 排隊的模擬住宿生在機台釋出後 1 分鐘（模擬時間）前往使用；使用者排在模擬住宿生之後時需等待其完成，屬情境設計。
- 判斷器 completed 需 180 秒低電流確認，洗完顯示會比實際結束晚約 3 分鐘（模擬時間），佔用計時已回推校正；此為避免低電流誤判的刻意取捨，未來接真感測器需依實測曲線校準。
- 未做真實瀏覽器視覺驗證（見驗收 18）。

## 分支與 Commit

- 分支：`feature/dorm-laundry-2.0-phase1`（本地 commit；推送狀態見交付報告）。
- 未合併 main、未更動 GitHub Pages 設定、線上版維持原始單檔。

## 回復原始版

- `git checkout main`（原始單檔版，線上版即此版），或
- `cp backup/legacy-index.html index.html`，或
- `git show 8fe463a:index.html > index.html`。

## 本機啟動

```bash
cd dorm-laundry-2.0
npm install
npm run dev      # 開發模式
npm run build && npm run preview   # 建置後預覽
npm run test     # 測試
```
