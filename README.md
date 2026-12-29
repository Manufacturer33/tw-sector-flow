# 台股細產業資金流向追蹤平台 (`tw-sector-flow`)

雙軌追蹤台股**官方產業價值鏈細分節點（`ic.tpex.org.tw`）**與**27 個實戰熱門題材族群**之每日／5 日／20 日資金流向、成交比重消長、漲跌廣度與四象限順時針輪動，並跨專案即時連動[《格局》財務六大指標](https://manufacturer33.github.io/tw-six-indicators/)與**★ 雙軸甜蜜點**。

## 核心功能

- **雙軌分類＋自訂族群**：
  - 官方軌道：自動擷取櫃買中心產業價值鏈平台 47 條產業鏈、496 個細分節點（自動去除重複 DOM 區塊與歧義命名）。
  - 題材軌道：`config/themes.yaml` 維護 27 個台股實戰族群（CoWoS、CPO、AI 伺服器、水冷散熱、BBU、CCL、無塵室廠務、重電、機器人、貨櫃／散裝／航空等）。
  - 瀏覽器自訂：支援新增／編輯／刪除個人追蹤族群並匯出／匯入 JSON。
- **去重分母與即時重算**：市場成交分母永遠對全市場唯一上市櫃普通股去重加總，絕不重複累加題材重疊股；支援一鍵切換 **排除台積電（2330）**、**排除金融股**、**`1D / 5D / 20D`** 與《格局》**`2026E / 2027E`** 雙年度估價基準。
- **四大互動視圖**：
  1. **市場資金熱力圖（Squarified Treemap）**：支援大類分組／扁平模式、加權漲跌幅／吸金倍數著色與 `★ 雙軸甜蜜點` 疊加徽章。
  2. **細產業資金輪動排行榜**：內建「爆量吸金起漲」、「★ 風口 × 格局甜蜜點」、「強勢齊漲（廣度 ≥ 70%）」、「冷門低基期好股」、「資金退潮警示」快篩、近 20 日比重走勢迷你圖與 UTF-8 BOM CSV 匯出。
  3. **四象限輪動與 60 日歷史軌跡**：順時針輪動氣泡圖（含 10 日移動尾巴）＋ 最多 5 個族群之比重／累積報酬雙模式折線圖。
  4. **成分股明細抽屜與個股反查**：輸入 4 碼股號或股名立即反查所屬全部細產業／題材，點擊族群開啟 60 日雙軸圖與成分股《格局》五色現價位置膠囊。

## 快速啟動

```bash
pip install -r requirements.txt
python3 src/taxonomy.py --refresh   # 選擇性：重新爬取 ic.tpex.org.tw
python3 src/fetcher.py              # 抓取近 60 交易日日線與《格局》快照
python3 src/analyzer.py             # 計算資金流向、四象限與 JSON 輸出
python3 tools/build_site.py         # 建置 ./site 靜態站台
python3 -m unittest discover -s tests -v

# 啟動本地 FastAPI 伺服器（預設 http://localhost:8090）
python3 src/server.py
```

## 自動更新排程

- GitHub Actions 每週一至週五 **16:35** 及 **20:05（台灣時間）**自動抓取盤後資料、更新 `data/sector_flow.json` 並部署至 GitHub Pages。
- 線上站台：`https://manufacturer33.github.io/tw-sector-flow/`

## 資料來源與聲明

- TWSE 證交所 OpenAPI（`STOCK_DAY_ALL`）、TPEx 櫃買中心產業價值鏈平台（`ic.tpex.org.tw`）與 MIS、FinMind `TaiwanStockInfo`、Yahoo Finance 日線及《格局》財務六大指標公開資料。
- 本平台為量化研究與資訊視覺化工具，不構成任何投資建議。
