# 艾奧傑亞炒股模擬 v0.1 試玩版

把 FF14 陸行鳥 DC 的 30 檔物品當成股票來玩的單機炒股遊戲。

## 怎麼玩
- 直接雙擊 `index.html` 就能玩（不用安裝任何東西）。存檔放在瀏覽器裡。
- 起始 1,000,000 金幣，第 7／14／21／30 天收盤要達到 980,000／1,050,000／1,120,000／1,180,000。
- 第 30 天資產超過 1,500,000 解鎖「大富豪」結局。
- 快捷鍵：空白鍵暫停、1／2／4 切換速度、N 跳到下一天。

## 原始碼（給 Claude Code 繼續開發用）
- `source/src/engine/engine.ts`：價格引擎、事件、交易、結算（純邏輯，可在 Node 跑）
- `source/src/ui/`：畫面（main.ts、style.css）
- `source/src/data/stocks.json`：30 檔股票參數（來自 Universalis 實際資料）
- `source/sim/balance.ts`：平衡模擬，`npm run sim`
- 開發：進 `source` 資料夾 → `npm install` → `npm run dev`；打包單檔：`npm run build`（輸出 dist/index.html）

## 平衡模擬結果（200 局）
| 策略 | 過關率 |
|---|---|
| 不動作／買了放著／亂買 | 0% |
| 追漲殺跌／抄底／順勢 | 0–1% |
| 看新聞事件進出 | 61% |
