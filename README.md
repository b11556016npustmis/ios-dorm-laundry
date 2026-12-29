# Dorm Laundry 2.0 — 智慧宿舍洗衣管理平台

Phase 1：DEMO 等價重構。Phase 2：學生匿名登入、唯一管理員與權限管理（分支 feature/dorm-laundry-2.0-phase2-auth）。將原本單一 `index.html` 的宿舍洗衣機即時監控網站，
在完整保留 iOS 風格 UI 與既有功能的前提下，重構成 Vite + TypeScript 模組化架構。

> **機台資料仍只有 DEMO 模擬模式。** 機台狀態、感測數據、餘額與使用統計皆為模擬資料；
> 沒有 ESP32 實體裝置，餘額為模擬交易、非真實付款。Phase 2 已完成 Firebase Auth/Firestore
> 登入與權限程式架構，但**尚未連接真實 Firebase 專案**：未設定 `.env` 時網站顯示
> 「登入功能尚未設定」，不會假登入。設定步驟見 `docs/FIREBASE-SETUP.md`。

## 使用技術

- Vite 6 + TypeScript 5（strict）
- 原生 DOM（不使用 React / Vue）
- Tailwind CSS 4（npm 套件，build 時編譯）
- Lucide Icons（npm 套件，鎖定版本，只打包用到的圖示）
- Vitest 單元測試

## 安裝與啟動

```bash
npm install     # 安裝依賴
npm run dev     # 開發模式（Vite dev server）
npm run build   # 型別檢查 + 正式建置（輸出 dist/）
npm run preview # 預覽建置結果
npm run test    # 執行單元測試
```

## DEMO 模式說明

- 預設情境與原版等價：4F/5F 各 4 台（W-01~W-08），含空閒、洗滌中、已洗完未取、
  重度佔用、故障五種狀態；機台配置在 `src/config/dormConfig.ts` 以資料定義，
  邏輯不寫死樓層與台數，之後依實際宿舍配置調整該檔即可。
- 模擬引擎（`src/services/simulationEngine.ts`）維護物理真相並產生獨立感測取樣；
  狀態判斷器（`src/services/statusEvaluator.ts`）只讀取樣、以遲滯與時間窗口推導狀態，
  不存在循環論證，低電流階段（進水/浸泡/排水）不會誤判洗完。
- 時間全域統一 Unix timestamp 毫秒；1x / 60x / 600x 共用同一套模擬時鐘，
  倒數以絕對時間（remainUntil）計算。
- 衣物不會自動消失：只有明確取衣事件（情境排程或使用者按下取衣）才釋放機台。
- 排隊為結構化資料（queueId / 順位 / 取消 / 防重複 / 依序處理）；
  通知以事件鍵去重；熱力圖由模擬使用事件統計。
- 全站明確標示「DEMO 模擬模式」，不宣稱任何真實裝置連線或付款能力。

## 架構

```
src/
  config/dormConfig.ts     樓層/機台/方案配置（資料驅動）
  domain/                  型別與純邏輯（機台、狀態、session、排隊、通知）
  data/                    DataSource 介面、DemoProvider、DEMO 情境
  services/                模擬引擎、狀態判斷器、時鐘、通知服務
  store/appStore.ts        統一 Store（UI 只從這裡讀資料）
  ui/                      平面圖、列表、Bottom Sheet、圖表、排隊、動態島
  styles/                  iOS 設計 token 與元件樣式
tests/                     simulation / statusEvaluator / queue 測試
backup/legacy-index.html   重構前原始單檔完整備份
BASELINE.md                重構前功能盤點與已知問題
```

## 未來擴充方向（尚未實作）

- **REPORT**：住宿生人工回報狀態（純軟體真實模式），實作同一 `DataSource` 介面。
- **IOT**：ESP32 感測器經 MQTT 上報，狀態判斷共用 `StatusEvaluator`。
- **Firebase**：未來由學校／宿舍管理單位持有專案；Phase 1 不含任何 Firebase 程式碼。

## 回復原始版

原始單檔版保存在 `backup/legacy-index.html`，且 `main` 分支未更動：
`git checkout main` 或 `cp backup/legacy-index.html index.html` 即可回復。
詳見 `BASELINE.md`。

## Phase 2 登入與權限

- 學生：Firebase Anonymous Authentication 免帳密登入，UID 穩定恢復；
  每位學生首次登入自動產生獨立隨機示範資料（暱稱/模擬餘額/紀錄/通知），只生成一次。
- 管理員：全系統唯一一組 Email/Password 帳號，由學校/宿舍管理單位在 Firebase Console
  建立並以 `scripts/set-single-admin.mjs` 設定 Custom Claim 與唯一管理員鎖；
  不提供註冊、不提供新增第二組管理員，前端竄改 role 無法提權。
- 權限：Student/Admin 矩陣見 `src/auth/permissions.ts`；Firestore Security Rules
  （`firestore.rules`）以 UID 隔離私人資料；金額與停用操作走 Cloud Functions
  （`functions/`，冪等扣款 + audit log）。
- 環境變數範本 `.env.example`；真實 `.env` 與服務帳號金鑰不提交 Git。
