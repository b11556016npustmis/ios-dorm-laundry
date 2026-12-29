# Dorm Laundry — 重構前基線紀錄（BASELINE）

記錄日期：2026-12-29。盤點方式：實際讀取倉庫原始碼逐項核對（非僅依舊報告）。

## 版本與備份

- 原始倉庫：https://github.com/b11556016npustmis/ios-dorm-laundry
- 原始版本：`main` @ `8fe463a`（fix: correct occupied duration seed），前兩版 `1362875`（feat: align with mindmap and IPO specs）、`e664b41`（Create index.html）。
- 原始結構：只有一個檔案 `index.html`（288 行、24,733 bytes），HTML/CSS/JS 全在同一檔；無 README、測試、CI、package.json。
- 完整備份：本分支 `backup/legacy-index.html`，與原始 `index.html` SHA-256 相同：
  `01e0797b2b3fafe70dde3222700dca8c58c182d58f23d9a3fa25aa03980b1d82`
- 回復方式（任一即可）：
  1. `git checkout main` 回到原始單檔版（main 未更動，GitHub Pages 線上版即此版）。
  2. `cp backup/legacy-index.html index.html` 在任何分支還原原始單檔。
  3. `git show 8fe463a:index.html > index.html` 從原始 commit 取回。

## 原始功能清單（18 項盤點）

| # | 功能 | 存在 | 運作情況與備註 |
|---|---|---|---|
| 1 | 4F／5F 機台顯示 | ✅ | 樓層分段控制切換，4F: W-01~W-04、5F: W-05~W-08，寫死在 `seed()` |
| 2 | 平面圖與列表雙視圖 | ✅ | `paintStage()` 兩種渲染，磁磚地板平面圖 + 列表 |
| 3 | 五種機台狀態 | ✅ | idle/running/done/occupied/broken，META 顏色與標籤 |
| 4 | 機台詳細 Bottom Sheet | ✅ | 點機台開啟，含滾筒、狀態、排隊人數、動作按鈕 |
| 5 | 感測資訊卡 | ✅ | 電流/電壓/門蓋角度/衣物重量四卡，5 秒更新（模擬值） |
| 6 | 電流變化圖及 0.5A 閾值 | ✅ | Canvas 折線圖、虛線閾值、DPR 縮放；history 上限 30 筆、seed 時瞬間灌入 |
| 7 | 三種洗衣方案 | ✅ | 快速洗 15 分 $20／標準洗 30 分 $30／精緻洗 45 分 $40 |
| 8 | 餘額與扣款展示 | ⚠️ | 餘額 $120 寫死、前端扣款、重整歸零；無儲值/紀錄/退款（原有問題） |
| 9 | 排隊功能 | ⚠️ | 只有 `queue++` 計數器；無身分/順序/取消，可重複點（原有問題） |
| 10 | 機台佔用提醒 | ✅ | 佔用逾 10 分鐘動態島通知一次；但 doneAt 為 null 時永不進入佔用（原有問題） |
| 11 | 洗衣完成提醒 | ✅ | 倒數歸零通知「洗好了」 |
| 12 | 空機通知 | ⚠️ | `watchIdle` 全域旗標，任一台空閒即通知，與排的那台無關（原有問題） |
| 13 | 使用熱力圖 | ⚠️ | 24 小時百分比寫死，開始洗衣當下時段 +4、永不衰減（原有問題） |
| 14 | DEMO 速度 1x/60x/600x | ⚠️ | 可切換，但 simNow 毫秒/秒混用，顯示時鐘幾乎不隨加速前進（原有問題） |
| 15 | DEMO 重置 | ✅ | 重新 seed，餘額與狀態回復 |
| 16 | 動態島、毛玻璃、iOS 風格 | ✅ | 系統色、backdrop-blur、彈簧曲線、安全區、reduced-motion |
| 17 | Sheet 開關動畫 | ⚠️ | 有滑入動畫；關閉 timeout 未清除，快速重開會被舊 timeout 關掉（原有問題） |
| 18 | 其他互動 | ✅ | 回報/取消故障（25 分自動修復）、取衣完成、排隊者自動接手、visibilitychange 校正、render 簽章節流、aria 標籤 |

## 原始畫面與主要互動

- 手機寬度（max-w-md）置中：動態島通知（頂部浮動膠囊）→ 日期 + 「宿舍洗衣間」大標題 + 餘額卡 → 同步狀態列（寫「模擬 ESP32 → Firebase 已同步」，但實際無網路請求，屬原有不實標示）→ 五狀態總覽 → 樓層/視圖分段控制 → 平面圖或列表 → 熱力圖 → DEMO 速度與重置 → 頁尾說明。
- 點機台開 Bottom Sheet：選方案開始洗衣／預約排隊／取衣完成／回報故障；感測卡與電流圖即時更新。

## 已知錯誤與技術債（原有，非重構造成）

1. `simNow` 以 `Date.now()`（毫秒）初始化卻以秒累加，時間模型混用單位。
2. `sense()` 依狀態生成感測值、`evaluateStatus()` 再推回同一狀態，循環論證；單一 0.5A 閾值會誤判低電流階段。
3. `doneAt` 為 null 時永遠停在 done，不會變 occupied；`weight === 0` 浮點精確比較。
4. 洗完且有人排隊時 10 分鐘後衣物自動消失、排隊者自動開始（不合理）。
5. 排隊只是計數器；`watchIdle` 全域單一旗標；`m.queue >= 0` 恆真條件。
6. 餘額/扣款/`mine` 全為前端假資料；故障時清掉 mine 不退款；任何人可回報/取消故障。
7. 同步列宣稱 ESP32→Firebase 已同步但無實際串接；熱力圖為寫死假百分比。
8. inline `onclick` + 字串拼接 innerHTML（未來使用者輸入即 XSS 入口）；Tailwind Play CDN、Lucide `@latest` 未鎖版、無 SRI/fallback，CDN 失敗時 script 中斷。
9. 樓層/機台/方案/價格寫死；無烘衣機；桌面永遠手機寬度；Sheet 無 focus trap/Esc；分段控制 tablist 無鍵盤操作。
10. 每秒重建 summary 與重畫 Canvas；列表電流值在一分鐘內不更新（簽章只含分鐘數）。

## 原始資料模型

```js
machine = { id, floor, status, remain /*秒*/, queue /*計數*/, mine, plan,
            current, voltage, doorAngle, weight, doneAt, fix, lastUpdate,
            history: number[30], notifiedOccupied, releaseIn }
全域：machines[], balance=120, floor='4F', view='plan', speed=1,
      openId, selPlan='std', simNow, sensorAcc, watchIdle, usage[24]（寫死百分比）
PLANS = 快速洗 15/$20、標準洗 30/$30、精緻洗 45/$40
META  = 五狀態的標籤/顏色/圖示
```
