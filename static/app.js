/* 台股細產業資金流向追蹤平台 — Frontend Engine (Vanilla JS, zero dependencies) */
(function () {
  "use strict";

  const CUSTOM_KEY = "tw_sector_flow_custom_themes_v1";
  const COMPARE_COLORS = ["#c81e2b", "#1d4ed8", "#0d7a4e", "#d97706", "#7c3aed"];
  const QUAD_META = {
    SURGE_START: { label: "吸金起漲", icon: "🚀", cls: "q-SURGE_START", color: "#c81e2b" },
    CROWDED_HOT: { label: "擁擠過熱", icon: "🔥", cls: "q-CROWDED_HOT", color: "#c2410c" },
    OUTFLOW_FADE: { label: "資金退潮", icon: "🍂", cls: "q-OUTFLOW_FADE", color: "#047857" },
    COLD_BASE: { label: "冷門築底", icon: "💎", cls: "q-COLD_BASE", color: "#475569" },
  };
  const ZONE_SHORT = {
    EXTREME_LOW: "遠低於L",
    BELOW_L: "低於L",
    L_TO_MID: "L～中線",
    MID_TO_H: "中線～H",
    RERATING_OR_HOT: "超過H",
    NA: "不適用",
  };
  const GLOSSARY_ITEMS = [
    {
      title: "🎯 強勢漲幅（去權值）vs 💰 大資金流向",
      body: "如果只看成交金額或比重增量，台積電、鴻海等大型權值股會永遠占據榜單，容易忽略真正集體噴出的中小型題材股。v3 預設切換至「強勢漲幅（去權值）」視角，改用等權平均漲幅、漲停／強漲股密度與個股自身量比排名；需要追蹤百億大資金去向時可一鍵切回「大資金流向」。",
    },
    {
      title: "近 3 日預設週期與多週期門檻",
      body: "單日漲跌容易受隔日沖或消息面干擾；預設「近 3 日」能過濾一日行情、抓到連續點火的族群波段。強漲／飆漲門檻依週期縮放：1D（+5%／+9.5%）、3D（+8%／+15% 或含漲停且漲 ≥9.5%）、5D（+10%／+20%）、20D（+18%／+35%）。",
    },
    {
      title: "防殭屍股門檻（保留一字漲停鎖死股）",
      body: "等權計算若不設門檻，容易被日均幾百萬的冷門股單筆急拉失真。平台預設採用「max(區間日均成交額, 近20日均成交額) ≥ 3,000 萬」，既能濾除殭屍股，又不會誤刪因一字漲停鎖死導致當日成交量萎縮的強勢飆股。",
    },
    {
      title: "強勢股密度分數（surge_score）",
      body: "公式＝等權平均漲幅 + 25 × (飆漲或漲停家數 ÷ 有效家數) + 12 × (強漲家數 ÷ 有效家數)。能有效區分「全族群多檔齊噴漲停」與「少數權值股小漲帶動」的差異。",
    },
    {
      title: "個股自身量比（vs 20MA）",
      body: "公式＝個股當期日均成交額 ÷ 個股近 20 日均成交額，衡量這檔股票相較自己平常是否突然爆量。族群的「中位自身量比」則反映是否由多數成員同步放量突圍。",
    },
    {
      title: "5 日等權熱度格與連 N 日延續性",
      body: "由左至右為近 5 個交易日（D-4 → 今日），改依等權當日漲跌幅著色（避免強勢大漲日因比重低於均線而被誤標綠色）：深紅＝等權大漲（≥+2% 或 ≥+1% 且比重 ≥1.05x）、淺紅＝溫和上漲（≥+0.3%）、灰＝整理、淺綠＝下跌整理（≤-0.3%）、深綠＝重挫或放量殺盤（≤-2% 或 ≤-1% 且比重 ≥1.1x）。",
    },
    {
      title: "🏆 由下而上：Top 50 強勢飆股反推共同族群",
      body: "直接從全市場符合成交門檻、漲幅最強的 50 檔股票反推密集重疊的題材與官方細產業（降低跨界巨獸權重），不受單一權值股絕對成交額干擾，第一時間發現市場正在炒作的新主流。",
    },
    {
      title: "全市場去重分母原則（防膨脹失真）",
      body: "官方細產業與熱門題材之間會有重疊成分股。本平台計算「成交金額比重（%）」時，分母永遠採用全市場唯一上市櫃普通股的總成交值加總（可選擇排除台積電 2330 或金融股），絕不拿各細產業金額相加當分母。",
    },
    {
      title: "吸金倍數（比重 vs 20MA）與 Δ%p",
      body: "比重倍數＝當期細產業成交比重 ÷ 近 20 交易日平均比重（大於 1.25x 代表大資金明顯集中）。比重增減（Δ%p）比較基準期：1D 比前 5 日均佔比、3D／5D 比 20 日均佔比、20D 比前一個 20 日區間（t-40～t-20）。",
    },
    {
      title: "順時針四象限資金輪動圖",
      body: "橫軸為「3日平滑比重在近 60 日自身分布的百分位（中線 55%）」，衡量擁擠度；縱軸為結合 5 日吸金倍數、加權報酬與廣度的綜合動能分數。典型輪動方向為順時針：冷門築底（左下）→ 吸金起漲（左上）→ 擁擠過熱（右上）→ 資金退潮（右下）。",
    },
    {
      title: "《格局》五色現價位置膠囊",
      body: "以每日最新收盤價即時對照《格局》財務六大指標雙年度估價目標 L / M / H：橘黃「遠低於L（<-20%，小心低基期失真）」、淺藍「低於L（-20%～0%）」、翠綠「L～中線（核心修復區）」、灰藍「中線～H（穩健趨勢區）」、粉紅「超過H（高預期／熱區）」。",
    },
    {
      title: "★ 風口 ×《格局》雙軸甜蜜點共振",
      body: "當個股同時符合：財務六大指標「值得投資（均分 ≥ 3.0、無 C、無大幅退步）」、估價把握度 HIGH、dist_L ≥ -20% 且現價 ≤ 中線 M，即標記為「★ 雙軸甜蜜點」。搭配本平台找出等權齊漲且內含多檔 ★ 甜蜜點的族群，兼顧動能與基本面安全邊際。",
    },
    {
      title: "純度防綁架與排除台積電／金融股",
      body: "官方價值鏈中，部分跨界巨獸（例如 2308 台達電橫跨 67 個節點）可能拉高幾十個細產業的成交量。開啟「純度防綁架」會過濾跨 ≥15 節點且成交超過純同業中位數 4 倍的巨獸，並將單股成交貢獻上限設為 30%。「排除台積電」與「排除金融股」則會在瀏覽器即時重算所有指標。",
    },
    {
      title: "格局年度（2026E / 2027E）跨年視角",
      body: "每年 3/11（1～2 月合併營收公布後）《格局》自動切換至新年度。在 12 月～3 月的跨年財報期，市場常提前定價下年度獲利，本平台預設自動高亮建議年度，亦可一鍵手動對照兩個年度的甜蜜點差異。",
    },
    {
      title: "官方細產業 vs 熱門題材雙軌分類",
      body: "官方軌道取自櫃買中心「產業價值鏈資訊平台（ic.tpex.org.tw）」47 條產業鏈之細分節點；題材軌道則整理台股實戰高辨識度族群（如 CoWoS、CPO、BBU、水冷散熱、無塵室廠務等）。您也可透過「＋ 自訂」建立個人追蹤清單（儲存於本機瀏覽器）。",
    },
  ];

  const EXTRA_ZONES_HTML =
    `<span>切換五色位置：</span>` +
    `<span class="zone-pill zone-EXTREME_LOW" data-term="zone_EXTREME_LOW">遠低於L</span>` +
    `<span class="zone-pill zone-BELOW_L" data-term="zone_BELOW_L">低於L</span>` +
    `<span class="zone-pill zone-L_TO_MID" data-term="zone_L_TO_MID">L～中線</span>` +
    `<span class="zone-pill zone-MID_TO_H" data-term="zone_MID_TO_H">中線～H</span>` +
    `<span class="zone-pill zone-RERATING_OR_HOT" data-term="zone_RERATING_OR_HOT">超過H</span>`;

  const EXTRA_QUADS_HTML =
    `<span>順時針順序：</span>` +
    `<span class="q-badge q-COLD_BASE" data-term="quad_COLD_BASE">💎 冷門築底</span>` +
    `<span>→</span>` +
    `<span class="q-badge q-SURGE_START" data-term="quad_SURGE_START">🚀 吸金起漲</span>` +
    `<span>→</span>` +
    `<span class="q-badge q-CROWDED_HOT" data-term="quad_CROWDED_HOT">🔥 擁擠過熱</span>` +
    `<span>→</span>` +
    `<span class="q-badge q-OUTFLOW_FADE" data-term="quad_OUTFLOW_FADE">🍂 資金退潮</span>`;

  const EXTRA_GEJU_BADGES_HTML =
    `<span>對照：</span>` +
    `<span class="badge inv-badge" data-term="geju_inv">投 值得投資</span>` +
    `<span class="badge ss-badge" data-term="geju_sweet">★ 雙軸甜蜜點</span>` +
    `<span class="term-inline" data-term="geju_score" style="font-weight:600;">格局總分</span>`;

  const TERM_DEFS = {
    // 《格局》評級與五色位置
    geju_inv: {
      cat: "《格局》基本面評級",
      title: "投｜《格局》值得投資",
      body: `<p>代表個股已通過黃國華《格局》財務六大指標的<strong>體質篩選三道門檻</strong>：</p><ul><li>六大指標均分 <strong>≥ 3.0</strong>（滿分 4.0）</li><li>六項指標中<strong>無 C 級</strong>（無嚴重財務瑕疵）</li><li>近季整體評分<strong>無大幅退步</strong></li></ul><p>與 <strong>★ 雙軸甜蜜點</strong> 的差別：<code>投</code> 代表「好公司體質達標」，但現價可能已高於中線 M、跌破 L 下緣超過 -20%、或估價把握度非 HIGH；<code>★</code> 則同時滿足「好公司＋好價格」。</p>`,
      extraHtml: EXTRA_GEJU_BADGES_HTML,
    },
    geju_sweet: {
      cat: "《格局》雙軸共振",
      title: "★｜風口 ×《格局》雙軸甜蜜點",
      body: `<p>同時滿足以下<strong>四道條件</strong>才會亮起金色 <code>★</code> 標記：</p><ul><li>通過《格局》<strong>值得投資</strong>（均分 ≥ 3.0、無 C、無大幅退步）</li><li>當期年度預估 EPS 把握度為 <strong>HIGH</strong></li><li>現價距目標下緣 <strong>dist_L ≥ -20%</strong>（排除低基期失真）</li><li>最新收盤價 <strong>≤ 中線 M</strong>（仍具基本面修復／安全邊際）</li></ul>`,
      extraHtml: EXTRA_GEJU_BADGES_HTML,
    },
    geju_sweet_resonance: {
      cat: "《格局》雙軸共振",
      title: "★ 強勢 × 格局甜蜜點共振族群",
      body: `<p>統計目前軌道下，同時具備<strong>短線強勢／資金增溫</strong>與<strong>至少 1 檔 ★ 雙軸甜蜜點成分股</strong>的細產業數量，方便一次鎖定「市場正在買＋基本面仍便宜」的交集族群。</p><p>點擊上方 KPI 卡片會直接跳轉至排行榜並套用 <code>★ 強勢 × 格局甜蜜點</code> 快篩。</p>`,
      extraHtml: EXTRA_GEJU_BADGES_HTML,
    },
    geju_score: {
      cat: "《格局》財務六大指標",
      title: "《格局》財務六大指標總分（0–4）",
      body: `<p>依據《格局》針對六項財務指標給分後取平均（滿分 4.0）：<code>AA / A = 4 分</code>、<code>BB = 3 分</code>、<code>B = 2 分</code>、<code>C = 0 分</code>。</p><p>族群列表中的「均 X.XX」為該族群內已計分成分股之平均總分；個股均分 ≥ 3.0 且無 C、無大幅退步，即評為「值得投資（投）」。</p>`,
      extraHtml: EXTRA_GEJU_BADGES_HTML,
    },
    geju_lmh: {
      cat: "《格局》雙年度估價",
      title: "L ～ M ～ H 目標價區間",
      body: `<p>《格局》依個股預估 EPS 與三段本益比區間推算之目標價：</p><ul><li><strong>L（低緣／保守）</strong>：保守評價參考價</li><li><strong>M（中線／合理）</strong>：合理修復目標，亦為 ★ 甜蜜點價格上限</li><li><strong>H（高緣／樂觀）</strong>：高預期成長目標</li></ul><p>可透過上方「格局年度」切換 <code>2026E / 2027E</code> 檢視不同年度區間。</p>`,
      extraHtml: EXTRA_ZONES_HTML,
    },
    geju_zone_overview: {
      cat: "《格局》五色現價位置",
      title: "《格局》五色現價位置判讀",
      body: `<p>以每日最新收盤價即時對照當期年度目標價 <strong>L / M / H</strong>，快速辨識股價位階（點選下方色塊可直接看各區間說明）：</p><ul><li><strong>橘黃 遠低於L</strong>：低於 L 逾 20%（留意基本面失真或逆風）</li><li><strong>淺藍 低於L</strong>：-20% ～ 0% 區間</li><li><strong>翠綠 L～中線</strong>：核心修復區（甜蜜點常落在此區）</li><li><strong>灰藍 中線～H</strong>：穩健趨勢區</li><li><strong>粉紅 超過H</strong>：高預期／熱門過熱區</li></ul>`,
      extraHtml: EXTRA_ZONES_HTML,
    },
    zone_EXTREME_LOW: {
      cat: "《格局》五色現價位置",
      title: "橘黃｜遠低於 L（dist_L < -20%）",
      body: `<p>收盤價低於估價下緣 L 超過 <strong>20%</strong>。</p><p>看似非常便宜，但實務上往往反映市場預期獲利下修、景氣反轉或預估尚未更新，因此系統<strong>不會</strong>標記為 ★ 雙軸甜蜜點，建議先前往《格局》確認基本面與法人修正。</p>`,
      extraHtml: EXTRA_ZONES_HTML,
    },
    zone_BELOW_L: {
      cat: "《格局》五色現價位置",
      title: "淺藍｜低於 L（-20% ≤ dist_L < 0%）",
      body: `<p>收盤價低於估價下緣 L，但跌幅仍在 <strong>20% 以內</strong>。</p><p>若同時符合「值得投資」且估價把握度為 HIGH，會標記為 <strong>★ 雙軸甜蜜點</strong>，屬於評價偏低、具修復空間的觀察區。</p>`,
      extraHtml: EXTRA_ZONES_HTML,
    },
    zone_L_TO_MID: {
      cat: "《格局》五色現價位置",
      title: "翠綠｜L ～ 中線 M（核心修復區）",
      body: `<p>收盤價介於目標下緣 <strong>L</strong> 與中線 <strong>M</strong> 之間。</p><p>屬於《格局》最健康的<strong>核心修復區</strong>：股價已獲得基本面初步認同，但仍未超過合理中線 M。搭配轉強動能時最具風險報酬比。</p>`,
      extraHtml: EXTRA_ZONES_HTML,
    },
    zone_MID_TO_H: {
      cat: "《格局》五色現價位置",
      title: "灰藍｜中線 M ～ H（穩健趨勢區）",
      body: `<p>收盤價介於合理中線 <strong>M</strong> 與高緣 <strong>H</strong> 之間。</p><p>表示股價已反映大部分基本面價值，屬於順勢成長區；因已超過 M，不再符合 ★ 甜蜜點（仍可能保留 <code>投</code> 資格）。</p>`,
      extraHtml: EXTRA_ZONES_HTML,
    },
    zone_RERATING_OR_HOT: {
      cat: "《格局》五色現價位置",
      title: "粉紅｜超過 H（高預期／熱區）",
      body: `<p>收盤價已高於估價區間上緣 <strong>H</strong>。</p><p>市場正給予高度成長溢價或題材想像（re-rating），短線爆發力強但評價安全邊際較低，追高需留意籌碼與動能延續性。</p>`,
      extraHtml: EXTRA_ZONES_HTML,
    },
    zone_NA: {
      cat: "《格局》五色現價位置",
      title: "灰｜不適用（NA）",
      body: `<p>此檔個股目前缺乏有效的正數預估 EPS 或 L/M/H 目標區間（例如虧損、剛掛牌、或尚未有《格局》覆蓋資料），因此不計算五色現價位置。</p>`,
      extraHtml: EXTRA_ZONES_HTML,
    },

    // 四象限順時針輪動
    quad_overview: {
      cat: "四象限資金輪動",
      title: "順時針四象限資金輪動圖",
      body: `<p>以兩條中線將族群分為四個週期象限（典型路徑為<strong>順時針</strong>）：</p><ul><li><strong>橫軸（擁擠度）</strong>：3 日平滑成交比重在近 60 日自身分布的百分位（中線 <strong>55%</strong>）</li><li><strong>縱軸（短期動能）</strong>：結合 5 日比重倍數、加權報酬與上漲廣度的綜合分數（中線 <strong>0</strong>）</li></ul><p>點選下方任一象限標籤可查看詳細定義。</p>`,
      extraHtml: EXTRA_QUADS_HTML,
    },
    quad_SURGE_START: {
      cat: "四象限資金輪動",
      title: "🚀 吸金起漲（左上象限）",
      body: `<p><strong>低擁擠水位（&lt; 55%）× 短期動能轉正（&gt; 0）</strong></p><p>族群過去一段時間成交比重相對偏低、尚未擁擠，但近 5 日已開始出現吸金與上漲廣度改善。屬於波段輪動中最具潛力的「早期發動區」。</p>`,
      extraHtml: EXTRA_QUADS_HTML,
    },
    quad_CROWDED_HOT: {
      cat: "四象限資金輪動",
      title: "🔥 擁擠過熱（右上象限）",
      body: `<p><strong>高擁擠水位（≥ 55%）× 短期動能強勁（&gt; 0）</strong></p><p>族群正處於全市場矚目的主升段、資金高度集中。漲勢雖強，但需留意成交比重是否衝到近 60 日極端值，以及後續是否轉入「資金退潮」。</p>`,
      extraHtml: EXTRA_QUADS_HTML,
    },
    quad_OUTFLOW_FADE: {
      cat: "四象限資金輪動",
      title: "🍂 資金退潮（右下象限）",
      body: `<p><strong>高擁擠水位（≥ 55%）× 短期動能翻負（≤ 0）</strong></p><p>代表前期熱門、成交比重仍在相對高檔，但近 5 日的吸金力道與股價廣度已經轉弱。屬於資金撤出、高檔整理或修正風險較高的區域，宜提高警覺。</p>`,
      extraHtml: EXTRA_QUADS_HTML,
    },
    quad_COLD_BASE: {
      cat: "四象限資金輪動",
      title: "💎 冷門築底（左下象限）",
      body: `<p><strong>低擁擠水位（&lt; 55%）× 短期動能偏弱（≤ 0）</strong></p><p>族群處於市場關注度低、籌碼相對沉澱的整理階段。若同時含有多檔 <code>★ 雙軸甜蜜點</code> 個股，適合納入「低基期潛力觀察清單」等待點火訊號。</p>`,
      extraHtml: EXTRA_QUADS_HTML,
    },
    quad_axis_x: {
      cat: "四象限資金輪動",
      title: "橫軸｜資金擁擠水位（0%–100%）",
      body: `<p>衡量該族群的 <strong>3 日平滑成交比重</strong>，在自己過去 <strong>60 個交易日</strong>中位於第幾百分位。中線設在 <strong>55%</strong>：左側代表相對冷門低水位，右側代表相對擁擠高水位。</p>`,
      extraHtml: EXTRA_QUADS_HTML,
    },
    quad_axis_y: {
      cat: "四象限資金輪動",
      title: "縱軸｜短期吸金 × 動能綜合分數（-100～+100）",
      body: `<p>以 <code>tanh</code> 壓縮於 -100～+100 之間，權重結合 <strong>60%</strong> 5 日比重倍數（vs 20MA）與 <strong>40%</strong> 價量動能（加權漲幅＋上漲廣度）。大於 0 代表動能偏強，小於 0 代表轉弱。</p>`,
      extraHtml: EXTRA_QUADS_HTML,
    },

    // 5 日熱度格、延續階段與漲停標籤
    heat_5d: {
      cat: "延續性與熱度",
      title: "近 5 日等權熱度格（D-4 → 今日）",
      body: `<p>由左至右依序代表近 5 個交易日，改依<strong>等權當日漲跌幅</strong>著色（避免大漲日因比重低於均線被誤標綠色）：</p><ul><li><strong>深紅</strong>：等權 ≥ +2.0%，或 ≥ +1.0% 且比重倍數 ≥ 1.05x</li><li><strong>淺紅</strong>：等權 ≥ +0.3%</li><li><strong>灰</strong>：等權介於 -0.3% ～ +0.3% 整理</li><li><strong>淺綠</strong>：等權 ≤ -0.3%</li><li><strong>深綠</strong>：等權 ≤ -2.0%，或 ≤ -1.0% 且比重倍數 ≥ 1.10x</li></ul>`,
      extraHtml: `<span class="heat-strip" aria-hidden="true"><span class="heat-sq h-2"></span><span class="heat-sq h-1"></span><span class="heat-sq h-0"></span><span class="heat-sq h-n1"></span><span class="heat-sq h-n2"></span></span><span>深紅大漲 → 灰整理 → 深綠重挫</span>`,
    },
    stage_day1: {
      cat: "延續性與熱度",
      title: "⚡ Day1｜首日剛轉強",
      body: `<p>代表前一個交易日並未達上漲標準，但<strong>今日（最新收盤日）第一天轉強</strong>（等權日報酬 ≥ +0.3%）。適合用於發掘剛開始輪動發動的題材。</p>`,
    },
    stage_streak_hot: {
      cat: "延續性與熱度",
      title: "連 2～4 日｜連續走強延續",
      body: `<p>該族群已連續 <strong>2～4 個交易日</strong>維持等權上漲（每日 ≥ +0.3%），顯示買盤具備延續性而非一日行情。</p>`,
    },
    stage_streak_crowd: {
      cat: "延續性與熱度",
      title: "連 5 日以上強｜高熱連續強勢",
      body: `<p>族群已連續 <strong>5 個交易日以上</strong>保持等權上漲，氣勢極強，但短線乖離與擁擠度也可能同步墊高，追價需留意隔日獲利了結賣壓。</p>`,
    },
    stage_streak_weak: {
      cat: "延續性與熱度",
      title: "弱 N 日｜連續轉弱整理",
      body: `<p>族群已連續 <strong>3 個交易日以上</strong>等權下跌（每日 ≤ -0.3%），代表買氣持續退潮、尚待止跌訊號。</p>`,
    },
    stage_dump: {
      cat: "警示標籤",
      title: "💥 爆量殺盤",
      body: `<p>在<strong>強勢漲幅</strong>視角下代表：等權重挫 ≤ -2.0% 且中位自身量比 ≥ 1.15x；在<strong>大資金流向</strong>視角下代表：加權下跌 ≤ -0.3% 且比重／量能明顯放大（疑似法人或主力倒貨）。</p>`,
    },
    stage_weak_fall: {
      cat: "警示標籤",
      title: "📉 弱勢走跌",
      body: `<p>目前週期下族群等權報酬明顯偏弱（負值），列入右側警示欄協助快速避開正在修正的族群。</p>`,
    },
    stage_flow_fade: {
      cat: "警示標籤",
      title: "❄️ 縮量退潮",
      body: `<p>在「大資金流向」視角下，族群成交比重相對近 20 日均値偏低，顯示市場大資金正暫時撤出或關注度下降。</p>`,
    },
    lu_today: {
      cat: "漲停標記",
      title: "漲停（當日 1D ≥ +9.5%）",
      body: `<p>最新收盤日單日漲幅達 <strong>+9.5% 以上</strong>（近似台股 10% 漲停板）。系統會自動將個股保留在觀察池中（即使一字鎖死導致當日成交量萎縮，只要近 20 日均量達標就不會被誤刪）。</p>`,
    },
    lu_window: {
      cat: "漲停標記",
      title: "曾停 / N停（週期內曾漲停）",
      body: `<p>在目前選取的多日週期（<code>近 3 日 / 5 日 / 20 日</code>）內，該檔股票曾出現單日 ≥ +9.5% 的漲停紀錄（<code>N停</code> 代表週期內累計 N 天漲停）。</p>`,
    },

    // 量化指標定義
    ew_ret: {
      cat: "量化指標",
      title: "等權平均漲跌幅（去權值偏誤）",
      body: `<p>對族群內所有符合「個股門檻」的有效成分股給予<strong>相同權重</strong>計算平均報酬率。</p><p>相較成交額加權，能避免單一大型權值股霸佔整個族群的漲跌表現，更貼近「當天到底哪些中小型股在漲」的體感。</p>`,
    },
    weighted_ret: {
      cat: "量化指標",
      title: "成交值加權漲跌幅",
      body: `<p>各成分股報酬率以「期間成交金額」加權平均，反映<strong>大資金主戰場</strong>的真實損益。</p><p>若加權大漲但等權持平甚至下跌，表示只有少數權值龍頭撐盤（拉積盤／獨拉）；兩者齊揚且廣度高代表族群結構健康。</p>`,
    },
    ew_vs_weighted: {
      cat: "量化指標",
      title: "等權 vs 加權漲跌幅",
      body: `<p><strong>上行粗體（等權）</strong>：每檔符合門檻的股票權重相等，衡量整體中小型股是否一起漲。</p><p><strong>下行小字（加權）</strong>：以成交金額加權，衡量百億大資金所在龍頭股的表現。</p>`,
    },
    surge_score: {
      cat: "量化指標",
      title: "強勢分（surge_score）",
      body: `<p>專為「抓集體噴出族群」設計的綜合排名分數：</p><p><code>等權漲幅 + 25 × (飆漲/漲停比率) + 12 × (強漲比率)</code></p><p>週期強漲／飆漲門檻：<strong>1D</strong> 5%／9.5%、<strong>3D</strong> 8%／15%（含漲停且 ≥9.5%）、<strong>5D</strong> 10%／20%、<strong>20D</strong> 18%／35%。</p>`,
    },
    surge_density: {
      cat: "量化指標",
      title: "強勢股密度（surge_score）",
      body: `<p>衡量族群內「多檔股票集體噴出」的密集程度：<code>等權漲幅 + 25 × (飆漲/漲停家數 ÷ 有效家數) + 12 × (強漲家數 ÷ 有效家數)</code>。</p><p>卡片上的「飆 X・強 Y」分別代表達到飆漲／漲停門檻與強漲門檻的有效成分股家數。</p>`,
    },
    breadth: {
      cat: "量化指標",
      title: "上漲廣度（%）",
      body: `<p>公式＝<code>區間上漲家數 ÷ 符合個股門檻之有效家數</code>。</p><p>廣度 ≥ <strong>70%</strong> 代表族群普遍齊漲，延續性較單股獨飆佳；括號內顯示 <code>上漲家數 / 有效家數</code>（排行榜為 <code>漲 / 跌</code>）。</p>`,
    },
    warn_breadth: {
      cat: "量化指標",
      title: "下跌廣度與中位量比",
      body: `<p>針對弱勢警示欄顯示：族群有效成分股中有多少檔在區間內下跌（<code>下跌 X/Y 檔</code>），搭配中位自身量比判讀是「無量陰跌（量比 &lt; 1x）」還是「放量下殺（量比 ≥ 1.15x）」。</p>`,
    },
    stock_rvol: {
      cat: "量化指標",
      title: "個股自身量比（vs 20MA）",
      body: `<p>公式＝<code>個股當期日均成交額 ÷ 個股近 20 日均成交額</code>。</p><p>衡量這檔股票「相較自己平常」是否突然爆量，例如 <code>2.0x</code> 代表成交額放大為平常兩倍。不受大盤或權值股總額影響。</p>`,
    },
    median_rvol: {
      cat: "量化指標",
      title: "中位自身量比（vs 20MA）",
      body: `<p>取族群內所有有效成分股「自身量比」的<strong>中位數</strong>。</p><p>用中位數而非平均數，可避免單一妖股爆量 10 倍拉高整個族群數據；≥ <strong>1.15x～1.20x</strong> 通常代表半數以上成員同步放量突圍。</p>`,
    },
    purity_sync: {
      cat: "純度與結構",
      title: "✅ 族群齊動",
      body: `<p>代表該族群同時達成 <strong>上漲廣度 ≥ 70%</strong> 且 <strong>中位自身量比 ≥ 1.05x</strong>，屬於健康的多檔共振上攻結構。</p>`,
    },
    purity_single_warn: {
      cat: "純度與結構",
      title: "⚠️ 單股佔比過高警示",
      body: `<p>在「大資金流向」視角下，單一成分股佔整個族群的成交金額已達 <strong>55% 以上</strong>（且家數 ≥ 3）。提醒您該族群的資金變化可能主要受單一權值股左右，建議開啟上方「純度防綁架」或切換至「強勢漲幅」視角交叉確認。</p>`,
    },
    top1_share: {
      cat: "純度與結構",
      title: "首股佔比（%）",
      body: `<p>族群內成交金額最高的那一檔股票，佔整個族群總成交金額的百分比。佔比越高代表權值集中度越高，越小則越分散。</p>`,
    },
    share_delta: {
      cat: "資金流向指標",
      title: "比重增減（Δ%p 百分點）",
      body: `<p>衡量細產業成交比重相較基準期的<strong>絕對百分點變化</strong>（<code>%p</code>）：</p><ul><li><strong>1D</strong>：vs 前 5 個交易日均佔比</li><li><strong>3D / 5D</strong>：vs 近 20 日均佔比</li><li><strong>20D</strong>：vs 前一段 20 日（t-40～t-20）均佔比</li></ul>`,
    },
    share_and_delta: {
      cat: "資金流向指標",
      title: "成交值(億) / 比重 / Δ%p",
      body: `<p><strong>成交值</strong>為區間內成分股成交金額加總（億元）。<strong>比重（%）</strong>的分母永遠是全市場唯一普通股加總（絕不重複計算）。<strong>Δ%p</strong> 則代表相較基準期的佔比增減。</p>`,
    },
    share_ratio: {
      cat: "資金流向指標",
      title: "吸金倍數（比重 vs 20MA）",
      body: `<p>公式＝<code>當期細產業成交比重 ÷ 近 20 日平均比重</code>。</p><p>大盤爆量時所有類股成交金額都會放大；改看「比重倍數」才能判斷資金是否真正從其他族群移轉集中到此處（≥ <strong>1.25x</strong> 代表明顯吸金）。</p>`,
    },
    col_ret_w: {
      cat: "表格欄位",
      title: "區間漲跌幅（隨週期切換）",
      body: `<p>顯示該檔股票在目前所選週期（<code>當日 1D / 近 3 日 / 5 日 / 20 日</code>）內的收盤報酬率，並附帶當日或週期內 <code>漲停</code>／<code>曾停</code> 標記。</p>`,
    },
    col_avg_turn: {
      cat: "表格欄位",
      title: "日均成交額（億）",
      body: `<p>個股在目前所選週期內的<strong>平均每日成交金額（億元）</strong>。在「大資金新增（+Δ億）」模式下，下方小字會額外顯示相對基準期的新增成交額。</p>`,
    },
    drawer_turn_share: {
      cat: "抽屜欄位",
      title: "日均成交(億) / 佔族群比",
      body: `<p>上行為該檔成分股在當前週期的<strong>每日平均成交額（億元）</strong>；下行為該檔佔整個細產業成交金額的百分比，可快速識別哪些股票是族群內的大資金主軸。</p>`,
    },

    // 分類標籤與全域控制
    kind_theme: {
      cat: "分類軌道",
      title: "熱門題材（實戰高辨識度族群）",
      body: `<p>人工整理的 <strong>27 個台股實戰主流題材</strong>（例如 AI 散熱／水冷、ABF 載板、CoWoS、CPO 矽光子、BBU、人形機器人、半導體廠務等），貼近盤面實際聯動邏輯。</p>`,
    },
    kind_official: {
      cat: "分類軌道",
      title: "官方細產業（ic.tpex.org.tw）",
      body: `<p>直接爬取自櫃買中心「產業價值鏈資訊平台」47 條官方產業鏈的 <strong>431 個有效細分節點</strong>。分類最細且涵蓋完整，但部分跨界巨獸（如 2308）會同時出現在多個節點。</p>`,
    },
    kind_custom: {
      cat: "分類軌道",
      title: "自訂族群（本機儲存）",
      body: `<p>您透過右上角「＋ 自訂」建立的個人追蹤清單，儲存於目前瀏覽器的 <code>localStorage</code>，支援匯出／匯入 JSON 備份，並與官方／題材使用完全相同的量化引擎即時計算。</p>`,
    },
    ctrl_lens: {
      cat: "全域控制",
      title: "主視角切換（去權值 vs 大資金）",
      body: `<ul><li><strong>🎯 強勢漲幅 (去權值)</strong>：預設視角。以等權漲幅、強勢股密度與個股自身量比排名，抓真正集體噴出的中小型題材股。</li><li><strong>💰 大資金流向</strong>：以市場比重增量（+Δ%p）、吸金倍數與成交值加權報酬排名，追蹤百億大錢主攻方向。</li></ul>`,
    },
    ctrl_track: {
      cat: "全域控制",
      title: "分類軌道切換",
      body: `<p>可自由切換 <strong>熱門題材</strong>（27 檔高辨識度族群）、<strong>官方細產業</strong>（431 個 ic.tpex 細分節點）、<strong>全部合併</strong> 或 <strong>自訂</strong> 清單。所有計算分母皆為全市場去重普通股。</p>`,
    },
    ctrl_horizon: {
      cat: "全域控制",
      title: "統計週期（1D / 3D / 5D / 20D）",
      body: `<p>預設採用 <strong>近 3 日</strong>，可有效過濾隔日沖單日雜訊、鎖定連續點火的波段族群；亦可切換至 <strong>當日 1D</strong> 看盤後即時飆漲潮，或 <strong>5 日 / 20 日</strong> 掌握波段輪動。</p>`,
    },
    ctrl_min_turn: {
      cat: "全域控制",
      title: "個股門檻（防殭屍股・保留一字漲停）",
      body: `<p>條件為 <code>max(區間日均成交額, 近20日均成交額) ≥ 門檻</code>（預設 <strong>3,000 萬</strong>）。</p><p>如此可過濾掉日均幾百萬、容易被單筆拉抬失真的殭屍股，同時<strong>保留 20 日均量達標但因一字漲停鎖死而當日量縮的強勢飆股</strong>。</p>`,
    },
    ctrl_val_horizon: {
      cat: "全域控制",
      title: "《格局》估價年度（2026E / 2027E）",
      body: `<p>每年 <strong>3/11</strong>（1～2 月合併營收公布後）《格局》會切換至新年度。在 12 月～3 月的跨年期間，市場常提前定價下年度獲利，本平台會自動高亮建議年度，也可手動比對雙年度的 ★ 甜蜜點差異。</p>`,
    },
    ctrl_ex2330: {
      cat: "全域控制",
      title: "排除台積電（2330）",
      body: `<p>台積電單檔經常占全市場成交金額 10%～20% 以上，會大幅壓縮其他族群的比重波動。勾選後瀏覽器會即時以 <strong>Ex-2330 分母</strong>重算全站數據、熱力圖與排行榜。</p>`,
    },
    ctrl_exfin: {
      cat: "全域控制",
      title: "排除金融股",
      body: `<p>勾選後會自全市場成交分母與所有細產業計算中移除金融保險類股，讓您更純粹地觀察電子、傳產族群之間的強弱與資金輪動。</p>`,
    },
    ctrl_pure: {
      cat: "全域控制",
      title: "純度防綁架模式",
      body: `<p>在官方價值鏈中，部分跨界巨獸（如 <code>2308 台達電</code> 橫跨 67 個節點）會拉高數十個細產業的金額。</p><p>開啟後會自動：① 排除跨 ≥ 15 個官方節點且日均成交超過純同業中位數 4 倍的巨獸；② 將單一成分股在族群內的成交權重上限設為 <strong>30%</strong>（不改動全市場分母）。</p>`,
    },
    kpi_thermometer: {
      cat: "總覽指標",
      title: "全市場強勢股溫度計",
      body: `<p>統計目前符合「個股門檻」的全市場普通股中，在所選週期內<strong>上漲家數／總有效家數</strong>比例，以及達飆漲／漲停門檻的家數，搭配全市場日均量 vs 20MA 量比，一秒掌握盤面多空溫度。</p>`,
    },
    kpi_surge_top: {
      cat: "總覽指標",
      title: "🎯 集體飆漲 Top 3",
      body: `<p>依 <strong>強勢股密度分數（surge_score）</strong> 排序的前三大族群（括號內顯示等權平均漲跌幅），點擊即可直接展開成分股抽屜。</p>`,
    },
    kpi_rvol_top: {
      cat: "總覽指標",
      title: "⚡ 自體爆量突圍 Top 3",
      body: `<p>在等權上漲且上漲廣度 ≥ 50% 的族群中，選出<strong>中位個股自身量比（vs 20MA）</strong>最高的前三名，抓中小型股集體放量突圍。</p>`,
    },
    kpi_mkt_denom: {
      cat: "總覽指標",
      title: "全市場去重分母成交值",
      body: `<p>將全市場唯一上市櫃普通股的成交金額加總（不因重疊題材重複計入），並顯示相較近 20 日均值的量能倍數。</p>`,
    },
    kpi_flow_delta: {
      cat: "總覽指標",
      title: "🔥 主力增量王 Top 3",
      body: `<p>價漲且市場成交比重增量（<strong>+Δ%p</strong>）最大的三個族群，反映百億級大資金最主要的新增配置方向。</p>`,
    },
    kpi_flow_ratio: {
      cat: "總覽指標",
      title: "🚀 低基期點火王 Top 3",
      body: `<p>價漲且上漲廣度 ≥ 50% 的族群中，成交比重相較近 20 日均值（<strong>比重倍數</strong>）放大最多者。</p>`,
    },
  };

  const state = {
    raw: null,
    activeTab: "radar",
    lens: "price", // price | flow
    track: "theme", // theme | official | all | custom
    horizon: 3, // 1 | 3 | 5 | 20
    valHorizon: "next", // curr | next
    ex2330: false,
    exFin: false,
    pureMode: false,
    minStockTurnYi: 0.3,
    search: "",
    tmArea: "momentum", // momentum | delta | share
    tmGroup: "grouped", // grouped | flat
    tmColor: "ew_ret", // ew_ret | med_rvol | ret
    buMode: "ret", // ret | rvol | sweet | delta
    lbPreset: "all",
    lbParent: "",
    lbSortKey: "ew_ret_pct",
    lbSortDir: "desc",
    quadFilter: "all",
    quadSweetOnly: false,
    compareIds: [],
    trendMetric: "ew_cumret", // ew_cumret | cumret | share
    trendDays: 60,
    drawerSectorId: null,
    drawerFilter: "all",
    drawerSortKey: "rw",
    drawerSortDir: "desc",
    customThemes: [],
    computedSectors: [],
    mktTurnM: [],
    mktVolRatio20: 1,
    reverseMatchStock: null,
  };

  function el(id) { return document.getElementById(id); }

  function escHtml(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function fmtPct(v, digits = 2, showPlus = true) {
    if (v === null || v === undefined || Number.isNaN(v)) return "—";
    const sign = showPlus && v > 0 ? "+" : "";
    return `${sign}${Number(v).toFixed(digits)}%`;
  }

  function fmtYi(v) {
    if (v === null || v === undefined || Number.isNaN(v)) return "—";
    return v >= 100 ? Math.round(v).toLocaleString("zh-TW") : Number(v).toFixed(v >= 10 ? 1 : 2);
  }

  function retClass(v) {
    if (v > 0.01) return "text-up";
    if (v < -0.01) return "text-down";
    return "text-flat";
  }

  function loadCustomThemes() {
    try {
      const raw = localStorage.getItem(CUSTOM_KEY);
      if (raw) {
        const arr = JSON.parse(raw);
        if (Array.isArray(arr)) return arr;
      }
    } catch (_) {}
    return [];
  }

  function saveCustomThemes() {
    try {
      localStorage.setItem(CUSTOM_KEY, JSON.stringify(state.customThemes));
    } catch (_) {}
  }

  function getStockHorizonEval(stk) {
    if (!stk || !stk.g) return null;
    return state.valHorizon === "next" ? stk.g.nh : stk.g.ch;
  }

  function percentileRank(val, arr) {
    if (!arr.length) return 50;
    let less = 0, eq = 0;
    for (let i = 0; i < arr.length; i++) {
      if (arr[i] < val) less++;
      else if (arr[i] === val) eq++;
    }
    return Math.round(((less + 0.5 * eq) / arr.length) * 1000) / 10;
  }

  function classifyQuad(x, y, midX) {
    if (x < midX && y > 0) return "SURGE_START";
    if (x >= midX && y > 0) return "CROWDED_HOT";
    if (x >= midX && y <= 0) return "OUTFLOW_FADE";
    return "COLD_BASE";
  }

  function calcMedian(arr) {
    if (!arr.length) return 1;
    const s = [...arr].sort((a, b) => a - b);
    const mid = Math.floor(s.length / 2);
    return s.length % 2 === 1 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
  }

  function surgeThresholds(w) {
    if (w === 1) return [5.0, 9.5];
    if (w === 3) return [8.0, 15.0];
    if (w === 5) return [10.0, 20.0];
    return [18.0, 35.0];
  }

  function horizonLabel(w) {
    if (w === 1) return "當日";
    if (w === 3) return "近3日";
    if (w === 5) return "近5日";
    return "近20日";
  }

  function computeWindowFromSeries(sIds, stocks, sTurnM, mktTurnM, w, tEnd, capMap = null, minStkYi = 0.3) {
    const startIdx = Math.max(0, tEnd - w + 1);
    const baseIdx = Math.max(0, tEnd - w);
    const days = tEnd - startIdx + 1;

    let sumTurn = 0, sumMkt = 0;
    for (let i = startIdx; i <= tEnd; i++) {
      sumTurn += sTurnM[i] || 0;
      sumMkt += mktTurnM[i] || 0;
    }
    const turnYi = sumTurn / 100;
    const avgTurnYi = days > 0 ? turnYi / days : 0;
    const sharePct = sumMkt > 0 ? (sumTurn / sumMkt) * 100 : 0;

    let pStart, pEnd;
    if (w === 1) { pStart = Math.max(0, tEnd - 5); pEnd = tEnd; }
    else if (w === 3 || w === 5) { pStart = Math.max(0, tEnd - 19); pEnd = tEnd + 1; }
    else { pStart = Math.max(0, tEnd - 39); pEnd = Math.max(pStart + 1, tEnd - 19); }
    let pTurn = 0, pMkt = 0;
    for (let i = pStart; i < pEnd; i++) {
      pTurn += sTurnM[i] || 0;
      pMkt += mktTurnM[i] || 0;
    }
    const baseShare = pMkt > 0 ? (pTurn / pMkt) * 100 : sharePct;
    const shareDeltaPp = sharePct - baseShare;

    const s20Start = Math.max(0, tEnd - 19);
    const days20 = Math.max(1, tEnd - s20Start + 1);
    let s20Turn = 0, s20Mkt = 0;
    for (let i = s20Start; i <= tEnd; i++) {
      s20Turn += sTurnM[i] || 0;
      s20Mkt += mktTurnM[i] || 0;
    }
    const share20d = s20Mkt > 0 ? (s20Turn / s20Mkt) * 100 : sharePct;
    const avgTurn20dM = s20Turn / days20;
    const avgTurnWM = sumTurn / Math.max(1, days);
    const shareRatio20d = share20d > 0.0001 ? sharePct / share20d : 1;
    const turnRvol20d = avgTurn20dM > 0.01 ? avgTurnWM / avgTurn20dM : 1;

    const [strongTh, explosiveTh] = surgeThresholds(w);
    let up = 0, flat = 0, down = 0, strongUp = 0, explosiveCnt = 0;
    let wNum = 0, wDen = 0, allRetSum = 0;
    let maxTw = -1, top1Id = "";
    const stRvols = [];
    const evalPerf = [];

    for (let k = 0; k < sIds.length; k++) {
      const sid = sIds[k];
      const st = stocks[sid];
      const cs = st.c;
      const ts = capMap ? capMap[sid] : st.t;
      const cEnd = cs[tEnd];
      const cBase = cs[baseIdx];
      let tW = 0, t20 = 0;
      for (let i = startIdx; i <= tEnd; i++) tW += ts[i] || 0;
      for (let i = s20Start; i <= tEnd; i++) t20 += ts[i] || 0;
      const avgWYi = (tW / Math.max(1, days)) / 100;
      const avg20Yi = (t20 / days20) / 100;
      if (tW > maxTw) { maxTw = tW; top1Id = sid; }

      let ret = 0;
      if (cEnd != null && cBase != null && cBase > 0 && tEnd > baseIdx) {
        ret = (cEnd / cBase - 1) * 100;
      } else if (w === 1 && tEnd === 0) {
        ret = 0;
      } else if (cEnd != null) {
        for (let i = baseIdx; i <= tEnd; i++) {
          if (cs[i] != null && cs[i] > 0) {
            ret = (cEnd / cs[i] - 1) * 100;
            break;
          }
        }
      }
      wNum += ret * Math.max(tW, 0);
      wDen += Math.max(tW, 0);
      allRetSum += ret;

      // Limit-up-safe liquidity floor: retain liquid stocks locked on low volume
      if (Math.max(avgWYi, avg20Yi) < minStkYi) continue;

      const stRvol = avg20Yi > 0.005 ? Math.round((avgWYi / avg20Yi) * 100) / 100 : 1.0;
      stRvols.push(stRvol);

      let r1 = 0;
      if (tEnd >= 1 && cs[tEnd] != null && cs[tEnd - 1] != null && cs[tEnd - 1] > 0) {
        r1 = (cs[tEnd] / cs[tEnd - 1] - 1) * 100;
      }
      let luDays = 0;
      for (let i = startIdx; i <= tEnd; i++) {
        if (i >= 1 && cs[i] != null && cs[i - 1] != null && cs[i - 1] > 0) {
          if ((cs[i] / cs[i - 1] - 1) * 100 >= 9.5) luDays++;
        }
      }

      if (ret > 0.01) up++;
      else if (ret < -0.01) down++;
      else flat++;
      if (ret >= strongTh) strongUp++;
      if (ret >= explosiveTh || (w === 3 && luDays >= 1 && ret >= 9.5)) explosiveCnt++;

      evalPerf.push({
        id: sid,
        r: Math.round(ret * 100) / 100,
        r1: Math.round(r1 * 100) / 100,
        rv: stRvol,
        t: Math.round(avgWYi * 100) / 100,
        lu: luDays,
      });
    }

    const nAll = sIds.length;
    const nAct = evalPerf.length;
    const wRet = wDen > 0 ? wNum / wDen : (nAll > 0 ? allRetSum / nAll : 0);
    const top1SharePct = sumTurn > 0 && maxTw > 0 ? Math.round((maxTw / sumTurn) * 1000) / 10 : 0;

    let ewRet = 0, breadth = 0, medianRvol = 0, surgeScore = 0;
    if (nAct > 0) {
      ewRet = evalPerf.reduce((acc, p) => acc + p.r, 0) / nAct;
      breadth = (up / nAct) * 100;
      medianRvol = Math.round(calcMedian(stRvols) * 100) / 100;
      surgeScore = Math.round((ewRet + 25 * (explosiveCnt / nAct) + 12 * (strongUp / nAct)) * 100) / 100;
    }

    const leaders = [...evalPerf]
      .sort((a, b) => (b.r - a.r) || (b.rv - a.rv) || (b.t - a.t))
      .slice(0, 4);
    const flowLeaders = [...evalPerf]
      .sort((a, b) => ((b.r > 0 ? 1 : 0) - (a.r > 0 ? 1 : 0)) || (b.t - a.t) || (b.r - a.r))
      .slice(0, 4);
    const laggards = [...evalPerf]
      .sort((a, b) => (a.r - b.r) || (b.rv - a.rv))
      .slice(0, 3);

    return {
      active_count: nAct,
      turn_yi: Math.round(turnYi * 100) / 100,
      avg_turn_yi: Math.round(avgTurnYi * 100) / 100,
      share_pct: Math.round(sharePct * 1000) / 1000,
      share_delta_pp: Math.round(shareDeltaPp * 1000) / 1000,
      share_ratio_20d: Math.round(shareRatio20d * 1000) / 1000,
      turn_rvol_20d: Math.round(turnRvol20d * 1000) / 1000,
      median_rvol: medianRvol,
      top1_id: top1Id,
      top1_share_pct: top1SharePct,
      weighted_ret_pct: Math.round(wRet * 100) / 100,
      ew_ret_pct: Math.round(ewRet * 100) / 100,
      surge_score: surgeScore,
      breadth_pct: Math.round(breadth * 10) / 10,
      up_count: up,
      flat_count: flat,
      down_count: down,
      strong_up_count: strongUp,
      limit_up_count: explosiveCnt,
      leaders,
      flow_leaders: flowLeaders,
      laggards,
    };
  }

  function recomputeSectorDynamic(secDef, stocks, mktTurnM, nDays, midX) {
    const minStkYi = state.minStockTurnYi;
    let activeIds = secDef.stock_ids.filter((sid) => {
      const st = stocks[sid];
      if (!st) return false;
      if (state.ex2330 && sid === "2330") return false;
      if (state.exFin && st.fin === 1) return false;
      return true;
    });
    if (activeIds.length < (secDef.kind === "custom" ? 1 : 2)) return null;

    // Anti-hijack Mode: filter out cross-chain mega conglomerates (oc >= 15) dominating pure-play peers
    const t20Start = Math.max(0, nDays - 20);
    const d20Len = Math.max(1, nDays - t20Start);
    if (state.pureMode && secDef.kind === "official" && activeIds.length >= 4) {
      const pureAvgs = [];
      for (const sid of activeIds) {
        const st = stocks[sid];
        if ((st.oc || 0) < 15) {
          let s20 = 0;
          for (let i = t20Start; i < nDays; i++) s20 += st.t[i] || 0;
          pureAvgs.push(s20 / d20Len);
        }
      }
      if (pureAvgs.length >= 3) {
        const peerMed = Math.max(0.05, calcMedian(pureAvgs));
        const filtered = activeIds.filter((sid) => {
          const st = stocks[sid];
          if ((st.oc || 0) < 15) return true;
          let s20 = 0;
          for (let i = t20Start; i < nDays; i++) s20 += st.t[i] || 0;
          return (s20 / d20Len) <= peerMed * 4.0;
        });
        if (filtered.length >= 2) activeIds = filtered;
      }
    }

    // Optional 30% single-stock daily turnover cap inside the sector (without altering mktTurnM denominator)
    let capMap = null;
    if (state.pureMode && activeIds.length >= 4) {
      capMap = {};
      for (const sid of activeIds) capMap[sid] = new Array(nDays).fill(0);
      for (let t = 0; t < nDays; t++) {
        let rawSum = 0;
        for (let k = 0; k < activeIds.length; k++) rawSum += stocks[activeIds[k]].t[t] || 0;
        for (let k = 0; k < activeIds.length; k++) {
          const sid = activeIds[k];
          const rv = stocks[sid].t[t] || 0;
          const others = rawSum - rv;
          capMap[sid][t] = others > 0 ? Math.min(rv, (0.30 / 0.70) * others) : rv;
        }
      }
    }

    const sTurnM = new Array(nDays).fill(0);
    const sShare = new Array(nDays).fill(0);
    for (let t = 0; t < nDays; t++) {
      let tot = 0;
      for (let k = 0; k < activeIds.length; k++) {
        const sid = activeIds[k];
        tot += capMap ? capMap[sid][t] : (stocks[sid].t[t] || 0);
      }
      sTurnM[t] = tot;
      sShare[t] = mktTurnM[t] > 0 ? (tot / mktTurnM[t]) * 100 : 0;
    }

    // Daily turnover-weighted & equal-weight return series (liquid >= minStkYi fallback all)
    const tLast = nDays - 1;
    const liquidIds = activeIds.filter((sid) => {
      const ts = capMap ? capMap[sid] : stocks[sid].t;
      let s20 = 0;
      for (let i = t20Start; i < nDays; i++) s20 += ts[i] || 0;
      return (s20 / d20Len) / 100 >= minStkYi;
    });
    const ewPoolSet = new Set(liquidIds.length ? liquidIds : activeIds);

    const sWretDaily = new Array(nDays).fill(0);
    const sEwretDaily = new Array(nDays).fill(0);
    for (let t = 1; t < nDays; t++) {
      let num = 0, den = 0, ewAllS = 0, ewAllC = 0, ewPoolS = 0, ewPoolC = 0;
      for (let k = 0; k < activeIds.length; k++) {
        const sid = activeIds[k];
        const st = stocks[sid];
        const c0 = st.c[t - 1], c1 = st.c[t];
        const tw = capMap ? capMap[sid][t] : (st.t[t] || 0);
        if (c0 != null && c1 != null && c0 > 0) {
          const r = (c1 / c0 - 1) * 100;
          ewAllS += r; ewAllC++;
          if (ewPoolSet.has(sid)) { ewPoolS += r; ewPoolC++; }
          if (tw > 0) { num += r * tw; den += tw; }
        }
      }
      sWretDaily[t] = den > 0 ? num / den : (ewAllC > 0 ? ewAllS / ewAllC : 0);
      sEwretDaily[t] = ewPoolC > 0 ? ewPoolS / ewPoolC : (ewAllC > 0 ? ewAllS / ewAllC : 0);
    }

    const m1 = computeWindowFromSeries(activeIds, stocks, sTurnM, mktTurnM, 1, tLast, capMap, minStkYi);
    const m3 = computeWindowFromSeries(activeIds, stocks, sTurnM, mktTurnM, 3, tLast, capMap, minStkYi);
    const m5 = computeWindowFromSeries(activeIds, stocks, sTurnM, mktTurnM, 5, tLast, capMap, minStkYi);
    const m20 = computeWindowFromSeries(activeIds, stocks, sTurnM, mktTurnM, 20, tLast, capMap, minStkYi);

    const ma3 = new Array(nDays);
    for (let t = 0; t < nDays; t++) {
      const lo = Math.max(0, t - 2);
      let s = 0;
      for (let i = lo; i <= t; i++) s += sShare[i];
      ma3[t] = s / (t - lo + 1);
    }
    const trail = [];
    for (let t = Math.max(0, nDays - 10); t < nDays; t++) {
      const slice = t >= 15 ? ma3.slice(0, t + 1) : ma3;
      const qx = percentileRank(ma3[t], slice);
      const tm5 = computeWindowFromSeries(activeIds, stocks, sTurnM, mktTurnM, 5, t, capMap, minStkYi);
      const sTerm = (tm5.share_ratio_20d - 1) / 0.45;
      const pTerm = 0.5 * (tm5.weighted_ret_pct / 6.0) + 0.5 * ((tm5.breadth_pct - 50) / 25.0);
      const qy = Math.round(100 * Math.tanh(0.60 * sTerm + 0.40 * pTerm) * 10) / 10;
      trail.push([qx, qy]);
    }
    const lastPt = trail[trail.length - 1] || [50, 0];
    const quadX = lastPt[0], quadY = lastPt[1];

    // 5-day equal-weight daily heat strip & consecutive streaks (never marks rising days green)
    const hState = new Array(nDays).fill(0);
    for (let t = 0; t < nDays; t++) {
      const lo = Math.max(0, t - 19);
      let segSum = 0;
      for (let i = lo; i <= t; i++) segSum += sShare[i];
      const shMa20 = segSum / (t - lo + 1);
      const ratioD = shMa20 > 0.0001 ? sShare[t] / shMa20 : 1;
      const ewD = sEwretDaily[t];
      if (ewD >= 2.0 || (ewD >= 1.0 && ratioD >= 1.05)) hState[t] = 2;
      else if (ewD >= 0.3) hState[t] = 1;
      else if (ewD <= -2.0 || (ewD <= -1.0 && ratioD >= 1.10)) hState[t] = -2;
      else if (ewD <= -0.3) hState[t] = -1;
      else hState[t] = 0;
    }
    const heat5d = hState.slice(Math.max(0, nDays - 5));
    let inflowStreak = 0;
    if (hState.length && hState[tLast] >= 1) {
      for (let t = tLast; t >= 0 && hState[t] >= 1; t--) inflowStreak++;
    }
    let outflowStreak = 0;
    if (hState.length && hState[tLast] <= -1) {
      for (let t = tLast; t >= 0 && hState[t] <= -1; t--) outflowStreak++;
    }

    let scSum = 0, scCnt = 0, invCnt = 0;
    const ssCurr = [], ssNext = [];
    for (let k = 0; k < activeIds.length; k++) {
      const sid = activeIds[k];
      const g = stocks[sid].g;
      if (!g) continue;
      if (g.sc != null) { scSum += g.sc; scCnt++; }
      if (g.inv) invCnt++;
      if (g.ch && g.ch.ss) ssCurr.push(sid);
      if (g.nh && g.nh.ss) ssNext.push(sid);
    }

    return {
      id: secDef.id,
      name: secDef.name,
      kind: secDef.kind,
      parent_code: secDef.parent_code || "",
      parent_name: secDef.parent_name || (secDef.kind === "custom" ? "自訂族群" : ""),
      description: secDef.description || "",
      stock_ids: activeIds,
      count: activeIds.length,
      m1, m3, m5, m20,
      quad_x: quadX,
      quad_y: quadY,
      quadrant: classifyQuad(quadX, quadY, midX),
      quad_trail: trail,
      heat_5d: heat5d,
      inflow_streak: inflowStreak,
      outflow_streak: outflowStreak,
      share_pctile_60d: percentileRank(sShare[tLast], sShare),
      share_series: sShare.map((x) => Math.round(x * 1000) / 1000),
      turn_yi_series: sTurnM.map((x) => Math.round(x) / 100),
      daily_ret_series: sWretDaily.map((x) => Math.round(x * 1000) / 1000),
      ew_daily_ret_series: sEwretDaily.map((x) => Math.round(x * 1000) / 1000),
      geju_avg_score: scCnt ? Math.round((scSum / scCnt) * 100) / 100 : null,
      geju_scored_count: scCnt,
      investable_count: invCnt,
      sweet_spot_curr_count: ssCurr.length,
      sweet_spot_next_count: ssNext.length,
      sweet_spot_curr_ids: ssCurr,
      sweet_spot_next_ids: ssNext,
    };
  }

  function rebuildComputed() {
    if (!state.raw) return;
    const { meta, sectors, stocks } = state.raw;
    const nDays = meta.dates.length;
    const midX = meta.quad_mid_x || 55;

    let mktTurn;
    if (state.ex2330 && state.exFin) mktTurn = meta.mkt_turn_exboth_m;
    else if (state.ex2330) mktTurn = meta.mkt_turn_ex2330_m;
    else if (state.exFin) mktTurn = meta.mkt_turn_exfin_m;
    else mktTurn = meta.mkt_turn_m;
    state.mktTurnM = mktTurn;

    const w = state.horizon;
    const curSum = mktTurn.slice(Math.max(0, nDays - w)).reduce((a, b) => a + b, 0) / w;
    const ma20Sum = mktTurn.slice(Math.max(0, nDays - 20)).reduce((a, b) => a + b, 0) / Math.min(20, nDays);
    state.mktVolRatio20 = ma20Sum > 0 ? curSum / ma20Sum : 1;

    const customDefs = state.customThemes.map((ct) => ({
      id: ct.id,
      name: ct.name,
      kind: "custom",
      parent_code: "自訂",
      parent_name: "自訂族群",
      description: ct.desc || "使用者自訂題材族群",
      stock_ids: ct.codes,
    }));

    const defMin = meta.default_min_stk_turn_yi != null ? meta.default_min_stk_turn_yi : 0.3;
    const useFastPrecomputed = !state.ex2330 && !state.exFin && !state.pureMode && Math.abs(state.minStockTurnYi - defMin) < 1e-6;
    const out = [];
    for (const s of sectors) {
      if (useFastPrecomputed) {
        out.push(s);
      } else {
        const rec = recomputeSectorDynamic(s, stocks, mktTurn, nDays, midX);
        if (rec) out.push(rec);
      }
    }
    for (const ct of customDefs) {
      const rec = recomputeSectorDynamic(ct, stocks, mktTurn, nDays, midX);
      if (rec) out.push(rec);
    }
    state.computedSectors = out;
  }

  function getActiveM(s) {
    if (state.horizon === 3) return s.m3 || s.m5;
    if (state.horizon === 5) return s.m5;
    if (state.horizon === 20) return s.m20;
    return s.m1;
  }

  function getSweetCount(s) {
    return state.valHorizon === "next" ? s.sweet_spot_next_count : s.sweet_spot_curr_count;
  }

  function getSweetIds(s) {
    return state.valHorizon === "next" ? s.sweet_spot_next_ids : s.sweet_spot_curr_ids;
  }

  function findStockReverseMatch(q) {
    if (!q || !state.raw) return null;
    const ql = q.toLowerCase();
    const stocks = state.raw.stocks;
    if (/^\d{4}$/.test(q) && stocks[q]) return { id: q, name: stocks[q].n };
    // Exact name match first
    for (const [sid, st] of Object.entries(stocks)) {
      if (st.n.toLowerCase() === ql) return { id: sid, name: st.n };
    }
    // Partial 4-digit or name match if >=2 chars
    if (q.length >= 2) {
      for (const [sid, st] of Object.entries(stocks)) {
        if (sid === q || st.n.toLowerCase().includes(ql)) {
          // Only trigger reverse banner if no sector name directly matches or it's digits
          if (/^\d+$/.test(q) || !state.computedSectors.some((sec) => sec.name.toLowerCase().includes(ql))) {
            return { id: sid, name: st.n };
          }
        }
      }
    }
    return null;
  }

  function getTrackSectors(ignoreSearch = false) {
    let list = state.computedSectors.filter((s) => {
      if (state.track === "all") return true;
      return s.kind === state.track;
    });
    list = list.filter((s) => {
      const m = getActiveM(s);
      const act = m.active_count != null ? m.active_count : s.count;
      return act >= (s.kind === "custom" ? 1 : 2);
    });
    if (!ignoreSearch && state.search.trim()) {
      const q = state.search.trim().toLowerCase();
      const rev = state.reverseMatchStock;
      list = list.filter((s) => {
        if (s.name.toLowerCase().includes(q) || (s.parent_name || "").toLowerCase().includes(q)) return true;
        if (rev && s.stock_ids.includes(rev.id)) return true;
        return false;
      });
    }
    return list;
  }

  function renderHeaderAndKpis() {
    const m = state.raw.meta;
    el("btn-vh-curr").textContent = `${m.curr_est_year}E`;
    el("btn-vh-next").textContent = `${m.next_est_year}E`;
    el("drawer-vh-lbl").textContent = state.valHorizon === "next" ? `${m.next_est_year}E` : `${m.curr_est_year}E`;
    const recNote = m.recommended_horizon === "next" ? "12–3月跨年建議下年" : "當年度";
    el("header-meta").innerHTML = `
      <span class="meta-pill tabular">收盤日 ${escHtml(m.latest_date)}</span>
      <span class="meta-pill tabular">格局 ${escHtml(m.geju_ym)} / ${escHtml(m.geju_yq)}（${recNote}）</span>
      <span class="meta-pill tabular">${m.stock_count.toLocaleString("zh-TW")} 檔・${m.official_count} 細產業＋${m.theme_count} 題材</span>
    `;

    // Reverse lookup banner
    const rev = state.reverseMatchStock;
    const rb = el("reverse-banner");
    if (rev) {
      const belonging = state.computedSectors.filter((s) => s.stock_ids.includes(rev.id));
      const stk = state.raw.stocks[rev.id];
      const latestC = stk.c[stk.c.length - 1];
      const g = stk.g;
      const hEv = getStockHorizonEval(stk);
      const ssTag = hEv && hEv.ss ? `<span class="badge ss-badge" data-term="geju_sweet" data-term-note="${escHtml(`${rev.id} ${rev.name}｜現價 ${latestC != null ? latestC.toFixed(2) : "—"}，目標 M = ${hEv.m != null ? Math.round(hEv.m) : "—"}`)}">★ 雙軸甜蜜點</span>` : "";
      rb.classList.remove("hidden");
      rb.innerHTML = `
        <div class="reverse-head">
          <span>個股反查：<strong>${escHtml(rev.id)} ${escHtml(rev.name)}</strong>（收盤 ${latestC != null ? latestC.toFixed(2) : "—"}・${g && g.sc != null ? `格局均分 ${g.sc.toFixed(2)}` : "未計分"}）${ssTag} — 所屬 ${belonging.length} 個細產業／題材：</span>
          <a class="geju-link" href="https://manufacturer33.github.io/tw-six-indicators/" target="_blank" rel="noopener">↗ 前往《格局》健診</a>
        </div>
        <div class="reverse-tags">
          ${belonging.length
            ? belonging.map((b) => `<button class="rev-tag ${b.kind === "theme" ? "theme" : ""}" data-open-sec="${escHtml(b.id)}">${b.kind === "theme" ? "題材" : (b.kind === "custom" ? "自訂" : "官方")}｜${escHtml(b.name)}</button>`).join("")
            : `<span class="text-muted">目前無所屬細產業（可能被排除台積電／金融股過濾）</span>`}
        </div>
      `;
      rb.querySelectorAll("[data-open-sec]").forEach((btn) => {
        btn.onclick = () => openDrawer(btn.dataset.openSec);
      });
    } else {
      rb.classList.add("hidden");
    }

    // KPI Strip
    const nDays = m.dates.length;
    const w = state.horizon;
    const pLbl = horizonLabel(w);
    const avgTurnYi = state.mktTurnM.slice(Math.max(0, nDays - w)).reduce((a, b) => a + b, 0) / w / 100;
    const scopeLabel = [
      state.ex2330 ? "Ex-2330" : "",
      state.exFin ? "Ex-金融" : "",
      state.pureMode ? "純度防綁架" : "",
    ].filter(Boolean).join(" / ") || "全市場普通股";
    const list = getTrackSectors(true);

    if (state.lens === "price") {
      // Liquid stock market temperature thermometer (matches active minStockTurnYi)
      const tEnd = nDays - 1;
      const startIdx = Math.max(0, tEnd - w + 1);
      const baseIdx = Math.max(0, tEnd - w);
      const days = tEnd - startIdx + 1;
      const s20Start = Math.max(0, tEnd - 19);
      const days20 = Math.max(1, tEnd - s20Start + 1);
      const [, explosiveTh] = surgeThresholds(w);
      let mktAct = 0, mktUp = 0, mktExp = 0, mktLuToday = 0;
      for (const [sid, st] of Object.entries(state.raw.stocks)) {
        if (state.ex2330 && sid === "2330") continue;
        if (state.exFin && st.fin === 1) continue;
        const cs = st.c, ts = st.t;
        const cEnd = cs[tEnd], cBase = cs[baseIdx];
        if (cEnd == null || cBase == null || cBase <= 0) continue;
        let tW = 0, t20 = 0;
        for (let i = startIdx; i <= tEnd; i++) tW += ts[i] || 0;
        for (let i = s20Start; i <= tEnd; i++) t20 += ts[i] || 0;
        const avgWYi = (tW / Math.max(1, days)) / 100;
        const avg20Yi = (t20 / days20) / 100;
        if (Math.max(avgWYi, avg20Yi) < state.minStockTurnYi) continue;
        const ret = (cEnd / cBase - 1) * 100;
        let r1 = 0;
        if (tEnd >= 1 && cs[tEnd - 1] != null && cs[tEnd - 1] > 0) r1 = (cEnd / cs[tEnd - 1] - 1) * 100;
        let luDays = 0;
        for (let i = startIdx; i <= tEnd; i++) {
          if (i >= 1 && cs[i] != null && cs[i - 1] != null && cs[i - 1] > 0 && (cs[i] / cs[i - 1] - 1) * 100 >= 9.5) luDays++;
        }
        mktAct++;
        if (ret > 0.01) mktUp++;
        if (ret >= explosiveTh || (w === 3 && luDays >= 1 && ret >= 9.5)) mktExp++;
        if (r1 >= 9.5) mktLuToday++;
      }
      const mktBreadth = mktAct > 0 ? Math.round((mktUp / mktAct) * 100) : 0;
      const surgeTop = [...list]
        .filter((s) => getActiveM(s).ew_ret_pct > 0)
        .sort((a, b) => (getActiveM(b).surge_score || 0) - (getActiveM(a).surge_score || 0))
        .slice(0, 3);
      const rvolTop = [...list]
        .filter((s) => getActiveM(s).ew_ret_pct > 0 && getActiveM(s).breadth_pct >= 50)
        .sort((a, b) => (getActiveM(b).median_rvol || 0) - (getActiveM(a).median_rvol || 0))
        .slice(0, 3);
      const resonance = list.filter((s) => getSweetCount(s) > 0 && getActiveM(s).ew_ret_pct > 0 && getActiveM(s).breadth_pct >= 50);

      el("kpi-strip").innerHTML = `
        <div class="kpi-card">
          <div class="kpi-title"><span>全市場強勢股溫度計（${pLbl}）<span class="term-q" data-term="kpi_thermometer" role="button" tabindex="0" aria-label="溫度計說明">?</span></span><span class="tabular">${scopeLabel}</span></div>
          <div class="kpi-val tabular">${mktUp} <span style="font-size:13px;font-weight:600;color:var(--text-muted);">/ ${mktAct} 檔上漲（${mktBreadth}%）</span></div>
          <div class="kpi-sub tabular">${w === 1 ? `漲停 <strong class="text-up">${mktLuToday}</strong> 檔` : `飆漲/含漲停 <strong class="text-up">${mktExp}</strong> 檔（今日漲停 ${mktLuToday}）`}・日均量 <strong class="${state.mktVolRatio20 >= 1 ? "text-up" : "text-down"}">${state.mktVolRatio20.toFixed(2)}x</strong></div>
        </div>
        <div class="kpi-card">
          <div class="kpi-title"><span>🎯 ${pLbl}集體飆漲 Top 3<span class="term-q" data-term="kpi_surge_top" role="button" tabindex="0" aria-label="集體飆漲說明">?</span></span><span class="tabular">等權漲幅 / 密度</span></div>
          <div class="chip-row">
            ${surgeTop.map((s) => {
              const sm = getActiveM(s);
              return `<button class="mini-chip inflow tabular" data-open-sec="${escHtml(s.id)}">${escHtml(s.name)} ${fmtPct(sm.ew_ret_pct, 1)}</button>`;
            }).join("") || `<span class="text-muted">無顯著飆漲族群</span>`}
          </div>
          <div class="kpi-sub">依 <span class="term-inline" data-term="surge_score">surge_score</span>（等權漲幅＋漲停／強漲密度）</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-title"><span>⚡ ${pLbl}自體爆量突圍 Top 3<span class="term-q" data-term="kpi_rvol_top" role="button" tabindex="0" aria-label="自體爆量突圍說明">?</span></span><span class="tabular">中位自身量比</span></div>
          <div class="chip-row">
            ${rvolTop.map((s) => `<button class="mini-chip inflow tabular" data-open-sec="${escHtml(s.id)}">${escHtml(s.name)} ${(getActiveM(s).median_rvol || 0).toFixed(2)}x</button>`).join("") || `<span class="text-muted">無符合族群</span>`}
          </div>
          <div class="kpi-sub">等權上漲・廣度 &ge; 50%・個股自體放量齊揚</div>
        </div>
        <div class="kpi-card clickable" id="kpi-sweet-card">
          <div class="kpi-title"><span>★ 強勢 × 格局甜蜜點共振<span class="term-q" data-term="geju_sweet_resonance" role="button" tabindex="0" aria-label="甜蜜點共振說明">?</span></span><span class="tabular">${state.valHorizon === "next" ? m.next_est_year : m.curr_est_year}E</span></div>
          <div class="kpi-val tabular" style="color:var(--gold);">${resonance.length} <span style="font-size:13px;font-weight:600;color:var(--text-muted);">個族群</span></div>
          <div class="kpi-sub">等權上漲・廣度 &ge; 50%・含 ★ 甜蜜點（點此篩選）</div>
        </div>
      `;
    } else {
      const mainTop = [...list]
        .filter((s) => getActiveM(s).weighted_ret_pct > 0 && getActiveM(s).share_delta_pp > 0)
        .sort((a, b) => getActiveM(b).share_delta_pp - getActiveM(a).share_delta_pp)
        .slice(0, 3);
      const igniteTop = [...list]
        .filter((s) => getActiveM(s).weighted_ret_pct > 0 && getActiveM(s).breadth_pct >= 50)
        .sort((a, b) => getActiveM(b).share_ratio_20d - getActiveM(a).share_ratio_20d)
        .slice(0, 3);
      const resonance = list.filter((s) => getSweetCount(s) > 0 && (getActiveM(s).share_ratio_20d >= 1.1 || getActiveM(s).share_delta_pp > 0.1) && getActiveM(s).weighted_ret_pct >= 0);

      el("kpi-strip").innerHTML = `
        <div class="kpi-card">
          <div class="kpi-title"><span>${w === 1 ? "當日" : `${w}日均`}成交值（${scopeLabel}）<span class="term-q" data-term="kpi_mkt_denom" role="button" tabindex="0" aria-label="去重分母說明">?</span></span><span class="tabular">去重分母</span></div>
          <div class="kpi-val tabular">${Math.round(avgTurnYi).toLocaleString("zh-TW")} <span style="font-size:13px;font-weight:600;color:var(--text-muted);">億元</span></div>
          <div class="kpi-sub tabular">較 20MA 量比 <strong class="${state.mktVolRatio20 >= 1 ? "text-up" : "text-down"}">${state.mktVolRatio20.toFixed(2)}x</strong></div>
        </div>
        <div class="kpi-card">
          <div class="kpi-title"><span>🔥 主力增量王 Top 3<span class="term-q" data-term="kpi_flow_delta" role="button" tabindex="0" aria-label="主力增量王說明">?</span></span><span class="tabular">佔比增量 +Δ%p</span></div>
          <div class="chip-row">
            ${mainTop.map((s) => `<button class="mini-chip inflow tabular" data-open-sec="${escHtml(s.id)}">${escHtml(s.name)} +${getActiveM(s).share_delta_pp.toFixed(2)}%p</button>`).join("") || `<span class="text-muted">無顯著增量族群</span>`}
          </div>
          <div class="kpi-sub">價漲且大資金新增比重最大</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-title"><span>🚀 低基期點火王 Top 3<span class="term-q" data-term="kpi_flow_ratio" role="button" tabindex="0" aria-label="低基期點火王說明">?</span></span><span class="tabular">比重 vs 20MA</span></div>
          <div class="chip-row">
            ${igniteTop.map((s) => `<button class="mini-chip inflow tabular" data-open-sec="${escHtml(s.id)}">${escHtml(s.name)} ${getActiveM(s).share_ratio_20d.toFixed(2)}x</button>`).join("") || `<span class="text-muted">無符合族群</span>`}
          </div>
          <div class="kpi-sub">價漲・廣度 &ge; 50%・爆量倍數最高</div>
        </div>
        <div class="kpi-card clickable" id="kpi-sweet-card">
          <div class="kpi-title"><span>★ 風口 × 格局甜蜜點共振<span class="term-q" data-term="geju_sweet_resonance" role="button" tabindex="0" aria-label="甜蜜點共振說明">?</span></span><span class="tabular">${state.valHorizon === "next" ? m.next_est_year : m.curr_est_year}E</span></div>
          <div class="kpi-val tabular" style="color:var(--gold);">${resonance.length} <span style="font-size:13px;font-weight:600;color:var(--text-muted);">個族群</span></div>
          <div class="kpi-sub">流入或增溫・正向漲跌・含 ★ 甜蜜點（點此篩選）</div>
        </div>
      `;
    }

    el("kpi-strip").querySelectorAll("[data-open-sec]").forEach((b) => {
      b.onclick = () => openDrawer(b.dataset.openSec);
    });
    const sk = el("kpi-sweet-card");
    if (sk) {
      sk.onclick = () => {
        state.lbPreset = "sweet";
        switchTab("leaderboard");
      };
    }
  }

  /* ================= v3 HEAT STRIP, STAGE & RADAR BOARD ================= */
  const HEAT_LABEL = {
    "2": "強勢大漲",
    "1": "溫和上漲",
    "0": "整理持平",
    "-1": "下跌整理",
    "-2": "重挫/殺盤",
  };

  function heatStripHtml(s) {
    const arr = s.heat_5d || [0, 0, 0, 0, 0];
    const dayLabels = ["D-4", "D-3", "D-2", "D-1", "今日"];
    const summaryParts = [];
    const squares = arr.map((v, i) => {
      const cls = v === 2 ? "h-2" : v === 1 ? "h-1" : v === -2 ? "h-n2" : v === -1 ? "h-n1" : "h-0";
      const dl = dayLabels[dayLabels.length - arr.length + i] || `D-${arr.length - 1 - i}`;
      const lbl = HEAT_LABEL[String(v)] || "整理";
      summaryParts.push(`${dl}:${lbl}`);
      return `<span class="heat-sq ${cls}" title="${dl}：${lbl}"></span>`;
    }).join("");
    const heatNote = `${s.name}｜${summaryParts.join("・")}`;
    let streakTxt = "";
    if (s.inflow_streak === 1) streakTxt = `<span class="stage-pill st-day1" data-term="stage_day1" data-term-note="${escHtml(`${s.name}｜今日首日等權轉強`)}">⚡Day1</span>`;
    else if (s.inflow_streak >= 5) streakTxt = `<span class="stage-pill st-crowd" data-term="stage_streak_crowd" data-term-note="${escHtml(`${s.name}｜已連續 ${s.inflow_streak} 個交易日等權上漲`)}">連${s.inflow_streak}日強</span>`;
    else if (s.inflow_streak >= 2) streakTxt = `<span class="stage-pill st-hot" data-term="stage_streak_hot" data-term-note="${escHtml(`${s.name}｜已連續 ${s.inflow_streak} 個交易日等權上漲`)}">連${s.inflow_streak}日</span>`;
    else if (s.outflow_streak >= 3) streakTxt = `<span class="stage-pill st-fade" data-term="stage_streak_weak" data-term-note="${escHtml(`${s.name}｜已連續 ${s.outflow_streak} 個交易日等權下跌`)}">弱${s.outflow_streak}日</span>`;
    return `<span class="heat-wrap"><span class="heat-strip" data-term="heat_5d" data-term-note="${escHtml(heatNote)}" aria-label="近5日等權熱度">${squares}</span>${streakTxt}</span>`;
  }

  function purityBadgeHtml(s, m, stocks, isWarn = false) {
    if (isWarn && state.lens === "price") {
      const actCnt = m.active_count != null ? m.active_count : s.count;
      return `<span class="purity-pill purity-mid tabular" data-term="warn_breadth" data-term-note="${escHtml(`${s.name}｜下跌 ${m.down_count}/${actCnt} 檔・中位量比 ${m.median_rvol != null ? m.median_rvol.toFixed(2) : "—"}x`)}">下跌 ${m.down_count}/${actCnt} 檔・量比 ${m.median_rvol != null ? m.median_rvol.toFixed(2) : "—"}x</span>`;
    }
    if (state.lens === "price") {
      const exp = m.limit_up_count || 0;
      const str = m.strong_up_count || 0;
      if (exp > 0) {
        const lbl = state.horizon === 1 ? `${exp} 檔漲停` : `${exp} 檔飆漲/漲停`;
        return `<span class="density-pill tabular" data-term="surge_density" data-term-note="${escHtml(`${s.name}｜強勢分 ${(m.surge_score || 0).toFixed(1)}（飆 ${exp}・強 ${str}・有效 ${m.active_count != null ? m.active_count : s.count} 檔）`)}" title="點擊查看強勢股密度說明">🔥 ${lbl}${str > exp ? `・強漲 ${str}` : ""}</span>`;
      }
      if (str > 0) {
        return `<span class="density-pill tabular" data-term="surge_density" data-term-note="${escHtml(`${s.name}｜強勢分 ${(m.surge_score || 0).toFixed(1)}（強漲 ${str} 檔）`)}">🚀 強漲 ${str} 檔</span>`;
      }
      if (m.breadth_pct >= 70 && m.median_rvol >= 1.05) {
        return `<span class="purity-pill purity-good" data-term="purity_sync" data-term-note="${escHtml(`${s.name}｜廣度 ${Math.round(m.breadth_pct)}%・中位量比 ${m.median_rvol.toFixed(2)}x`)}">✅ 族群齊動（${m.median_rvol.toFixed(2)}x）</span>`;
      }
      return `<span class="purity-pill purity-mid tabular" data-term="median_rvol" data-term-note="${escHtml(`${s.name}｜中位自身量比 ${m.median_rvol != null ? m.median_rvol.toFixed(2) : "—"}x`)}">中位量比 ${m.median_rvol != null ? m.median_rvol.toFixed(2) : "—"}x</span>`;
    }
    if (m.top1_share_pct >= 55 && s.count >= 3) {
      const t1 = stocks[m.top1_id];
      const nm = t1 ? t1.n : m.top1_id;
      return `<span class="purity-pill purity-warn" data-term="purity_single_warn" data-term-note="${escHtml(`${s.name}｜${nm} 單股佔族群成交額 ${m.top1_share_pct.toFixed(0)}%`)}" title="點擊查看單股佔比過高說明">⚠️ 單股佔 ${m.top1_share_pct.toFixed(0)}%（${escHtml(nm)}）</span>`;
    }
    if (m.breadth_pct >= 70 && m.median_rvol >= 1.05) {
      return `<span class="purity-pill purity-good" data-term="purity_sync" data-term-note="${escHtml(`${s.name}｜廣度 ${Math.round(m.breadth_pct)}%・中位量比 ${m.median_rvol.toFixed(2)}x`)}">✅ 族群齊動（中位 ${m.median_rvol.toFixed(2)}x）</span>`;
    }
    return `<span class="purity-pill purity-mid tabular" data-term="median_rvol" data-term-note="${escHtml(`${s.name}｜中位自身量比 ${m.median_rvol != null ? m.median_rvol.toFixed(2) : "—"}x`)}">中位量比 ${m.median_rvol != null ? m.median_rvol.toFixed(2) : "—"}x</span>`;
  }

  function luBadgeHtml(ld, showMulti = true, notePrefix = "") {
    if (ld.r1 >= 9.5) {
      const nt = notePrefix ? `${notePrefix}｜當日漲幅 +${ld.r1.toFixed(2)}%` : `當日漲幅 +${ld.r1.toFixed(2)}%`;
      return `<span class="lu-tag" data-term="lu_today" data-term-note="${escHtml(nt)}">漲停</span>`;
    }
    if (showMulti && state.horizon > 1 && ld.lu > 0) {
      const nt = notePrefix ? `${notePrefix}｜${horizonLabel(state.horizon)}累計漲停 ${ld.lu} 天` : `${horizonLabel(state.horizon)}累計漲停 ${ld.lu} 天`;
      return `<span class="lu-tag" data-term="lu_window" data-term-note="${escHtml(nt)}">${ld.lu >= 2 ? `${ld.lu}停` : "曾停"}</span>`;
    }
    return "";
  }

  function renderRadarCard(s, idx, opts = {}) {
    const m = getActiveM(s);
    const stocks = state.raw.stocks;
    const ssCnt = getSweetCount(s);
    const ssSet = new Set(getSweetIds(s));
    const isWarn = Boolean(opts.warnType);
    const isPrice = state.lens === "price";
    const pickStocks = isWarn
      ? (m.laggards || [])
      : (isPrice ? (m.leaders || []) : (m.flow_leaders || m.leaders || [])).slice(0, 4);
    const warnBadge = opts.warnType === "dump"
      ? `<span class="stage-pill st-dump" data-term="stage_dump" data-term-note="${escHtml(`${s.name}｜等權 ${fmtPct(m.ew_ret_pct, 2)}・量比 ${(m.median_rvol || 0).toFixed(2)}x`)}">💥 爆量殺盤</span>`
      : opts.warnType === "fade"
        ? `<span class="stage-pill st-fade" data-term="${isPrice ? "stage_weak_fall" : "stage_flow_fade"}" data-term-note="${escHtml(`${s.name}｜等權 ${fmtPct(m.ew_ret_pct, 2)}・比重倍數 ${m.share_ratio_20d.toFixed(2)}x`)}">${isPrice ? "📉 弱勢走跌" : "❄️ 縮量退潮"}</span>`
        : "";
    const kindCls = s.kind === "theme" ? "theme" : (s.kind === "custom" ? "custom" : "");
    const kindTxt = s.kind === "theme" ? "題材" : (s.kind === "custom" ? "自訂" : "官方");

    const pills = pickStocks.map((ld) => {
      const st = stocks[ld.id];
      const nm = st ? st.n : ld.id;
      const isSs = ssSet.has(ld.id);
      const ssNote = `${ld.id} ${nm}｜符合《格局》${state.valHorizon === "next" ? state.raw.meta.next_est_year : state.raw.meta.curr_est_year}E ★ 雙軸甜蜜點`;
      if (isPrice) {
        const rv = ld.rv != null ? ld.rv : 1.0;
        const todayPart = state.horizon > 1 && ld.r1 != null
          ? `<span class="text-light">今${ld.r1 > 0 ? "+" : ""}${ld.r1.toFixed(1)}%</span>`
          : "";
        return `<button type="button" class="stk-pill tabular" data-lookup-stock="${escHtml(ld.id)}" title="點擊反查 ${escHtml(ld.id)} ${escHtml(nm)} 所屬全部族群（日均成交 ${ld.t.toFixed(1)}億）">
          <span><strong>${escHtml(nm)}</strong></span>
          <span class="${retClass(ld.r)}">${fmtPct(ld.r, 1)}</span>
          ${luBadgeHtml(ld, true, `${ld.id} ${nm}`)}
          ${todayPart}
          <span class="${rv >= 1.5 ? "text-up" : "text-muted"}">${rv.toFixed(1)}x</span>
          ${isSs ? `<span class="sp-ss" data-term="geju_sweet" data-term-note="${escHtml(ssNote)}">★</span>` : ""}
        </button>`;
      }
      return `<button type="button" class="stk-pill tabular" data-lookup-stock="${escHtml(ld.id)}" title="點擊反查 ${escHtml(ld.id)} ${escHtml(nm)} 所屬全部族群">
        <span><strong>${escHtml(nm)}</strong></span>
        <span class="${retClass(ld.r)}">${fmtPct(ld.r, 1)}</span>
        <span class="text-light">${ld.t >= 10 ? Math.round(ld.t) : ld.t.toFixed(1)}億</span>
        ${isSs ? `<span class="sp-ss" data-term="geju_sweet" data-term-note="${escHtml(ssNote)}">★</span>` : ""}
      </button>`;
    }).join("");

    const actCnt = m.active_count != null ? m.active_count : s.count;
    const metricsHtml = isPrice
      ? `<span><span class="term-inline" data-term="ew_ret">等權</span> <strong class="${retClass(m.ew_ret_pct)}">${fmtPct(m.ew_ret_pct, 2)}</strong></span>
         <span><span class="term-inline" data-term="surge_score">強勢分</span> <strong>${(m.surge_score || 0).toFixed(1)}</strong></span>
         <span><span class="term-inline" data-term="breadth">廣度</span> <strong>${Math.round(m.breadth_pct)}%</strong>（${m.up_count}/${actCnt}）</span>
         <span><span class="term-inline" data-term="median_rvol">量比</span> <strong class="${(m.median_rvol || 0) >= 1.2 ? "text-up" : ""}">${(m.median_rvol || 0).toFixed(2)}x</strong></span>`
      : `<span>成交 <strong>${fmtYi(m.turn_yi)}億</strong>（${m.share_pct.toFixed(2)}% / <strong class="${m.share_delta_pp >= 0 ? "text-up" : "text-down"} term-inline" data-term="share_delta">${m.share_delta_pp > 0 ? "+" : ""}${m.share_delta_pp.toFixed(2)}%p</strong>）</span>
         <span><span class="term-inline" data-term="share_ratio">倍數</span> <strong class="${m.share_ratio_20d >= 1.1 ? "text-up" : (m.share_ratio_20d <= 0.9 ? "text-down" : "text-flat")}">${m.share_ratio_20d.toFixed(2)}x</strong></span>
         <span><span class="term-inline" data-term="weighted_ret">加權</span> <strong class="${retClass(m.weighted_ret_pct)}">${fmtPct(m.weighted_ret_pct, 2)}</strong></span>
         <span><span class="term-inline" data-term="breadth">廣度</span> <strong>${Math.round(m.breadth_pct)}%</strong></span>`;

    return `<div class="radar-card" data-sec-id="${escHtml(s.id)}">
      <div class="rc-top">
        <div class="rc-name-row">
          <span class="rc-rank">${idx + 1}</span>
          <span class="rc-name">${escHtml(s.name)}</span>
          <span class="kind-badge ${kindCls}" data-term="kind_${escHtml(s.kind)}">${kindTxt}</span>
          ${warnBadge}
        </div>
        <div class="rc-badges">
          ${ssCnt > 0 ? `<span class="badge ss-badge tabular" data-term="geju_sweet" data-term-note="${escHtml(`${s.name}｜內含 ${ssCnt} 檔 ★ 雙軸甜蜜點成分股`)}">★${ssCnt}</span>` : ""}
        </div>
      </div>
      <div class="rc-metrics tabular">${metricsHtml}</div>
      <div class="rc-meta-row">
        ${purityBadgeHtml(s, m, stocks, isWarn)}
        ${heatStripHtml(s)}
      </div>
      <div class="stk-pills">${pills}</div>
    </div>`;
  }

  function renderRadarView() {
    const pLbl = horizonLabel(state.horizon);
    const isPrice = state.lens === "price";
    if (isPrice) {
      el("radar-col-1-title").textContent = `🎯 ${pLbl}集體飆漲＆漲停潮 Top 5`;
      el("radar-col-1-desc").textContent = "等權平均漲幅＋漲停／強漲股密度排序，消除大型權值股金額偏誤";
      el("radar-col-2-title").textContent = `⚡ ${pLbl}自體爆量突圍 Top 5`;
      el("radar-col-2-desc").textContent = "中位個股自身量比 vs 20MA 放大且同步上漲，抓中小型股齊揚";
      el("radar-col-3-title").textContent = `📉 ${pLbl}弱勢領跌＆轉弱警示 Top 5`;
      el("radar-col-3-desc").textContent = "等權跌幅最重或爆量下殺族群，快速避開修正風險";
    } else {
      el("radar-col-1-title").textContent = `🔥 ${pLbl}主力大錢主戰場 Top 5`;
      el("radar-col-1-desc").textContent = "按市場比重增量（+Δ%p）且價漲排序，鎖定百億資金主攻方向";
      el("radar-col-2-title").textContent = `🚀 ${pLbl}低基期點火急先鋒 Top 5`;
      el("radar-col-2-desc").textContent = "按吸金倍數（比重 vs 20MA）× 廣度排序，抓資金剛湧入族群";
      el("radar-col-3-title").textContent = `⚠️ ${pLbl}爆量殺盤＆縮量退潮 Top 5`;
      el("radar-col-3-desc").textContent = "拆解爆量下跌疑似出貨與縮量失血退潮族群";
    }

    const list = getTrackSectors();
    const bindCards = (container) => {
      container.querySelectorAll(".radar-card").forEach((card) => {
        card.onclick = () => openDrawer(card.dataset.secId);
      });
      container.querySelectorAll("[data-lookup-stock]").forEach((btn) => {
        btn.onclick = (e) => {
          e.stopPropagation();
          const code = btn.dataset.lookupStock;
          state.search = code;
          el("global-search").value = code;
          renderAll();
          window.scrollTo({ top: 0, behavior: "smooth" });
        };
      });
    };

    if (!list.length) {
      const empty = `<div class="empty-box" style="padding:26px 12px;">目前篩選下無符合族群（可調降個股門檻）</div>`;
      el("radar-col-main-body").innerHTML = empty;
      el("radar-col-ignite-body").innerHTML = empty;
      el("radar-col-warn-body").innerHTML = empty;
      renderBottomUpSection();
      return;
    }

    let col1 = [], col2 = [], col3 = [];
    if (isPrice) {
      // Col 1: Equal-weight surge & limit-up density Top 5
      col1 = list.filter((s) => getActiveM(s).ew_ret_pct > 0)
        .sort((a, b) => ((getActiveM(b).surge_score || 0) - (getActiveM(a).surge_score || 0)) || (getActiveM(b).ew_ret_pct - getActiveM(a).ew_ret_pct))
        .slice(0, 5);
      const col1Set = new Set(col1.map((x) => x.id));

      // Col 2: Self-RVOL breakout Top 5 (prefer distinct themes first)
      const rvolAll = list.filter((s) => {
        const m = getActiveM(s);
        return m.ew_ret_pct > 0.5 && m.breadth_pct >= 50 && (m.median_rvol || 0) >= 1.05;
      }).sort((a, b) => ((getActiveM(b).median_rvol || 0) - (getActiveM(a).median_rvol || 0)) || (getActiveM(b).ew_ret_pct - getActiveM(a).ew_ret_pct));
      const rvolDistinct = rvolAll.filter((s) => !col1Set.has(s.id));
      col2 = (rvolDistinct.length >= 3 ? rvolDistinct : rvolAll).slice(0, 5);

      // Col 3: Weakest equal-weight laggards Top 5
      col3 = list.filter((s) => getActiveM(s).ew_ret_pct < -0.1)
        .sort((a, b) => getActiveM(a).ew_ret_pct - getActiveM(b).ew_ret_pct)
        .slice(0, 5)
        .map((s) => {
          const m = getActiveM(s);
          return { s, warnType: (m.ew_ret_pct <= -2.0 && (m.median_rvol || 0) >= 1.15) ? "dump" : "fade" };
        });
    } else {
      col1 = list.filter((s) => {
        const m = getActiveM(s);
        return m.weighted_ret_pct > 0 && m.share_delta_pp > 0;
      }).sort((a, b) => getActiveM(b).share_delta_pp - getActiveM(a).share_delta_pp);
      if (col1.length < 5) {
        const have = new Set(col1.map((x) => x.id));
        const fallback = list.filter((s) => !have.has(s.id) && getActiveM(s).weighted_ret_pct > 0)
          .sort((a, b) => getActiveM(b).turn_yi - getActiveM(a).turn_yi);
        col1 = col1.concat(fallback);
      }
      col1 = col1.slice(0, 5);
      const col1MegaTop = new Set(col1.slice(0, 2).filter((s) => getActiveM(s).share_pct >= 7.0).map((s) => s.id));

      col2 = list.filter((s) => {
        if (col1MegaTop.has(s.id)) return false;
        const m = getActiveM(s);
        return m.weighted_ret_pct > 0 && m.breadth_pct >= 50 && m.share_ratio_20d >= 1.10;
      }).sort((a, b) => {
        const ma = getActiveM(a), mb = getActiveM(b);
        const sa = ma.share_ratio_20d * (0.7 + 0.3 * (ma.breadth_pct / 100));
        const sb = mb.share_ratio_20d * (0.7 + 0.3 * (mb.breadth_pct / 100));
        return sb - sa;
      }).slice(0, 5);

      const dumpList = list.filter((s) => {
        const m = getActiveM(s);
        return m.weighted_ret_pct <= -0.3 && (m.share_ratio_20d >= 1.12 || m.turn_rvol_20d >= 1.15);
      }).sort((a, b) => getActiveM(b).turn_yi - getActiveM(a).turn_yi).slice(0, 3);
      const dumpSet = new Set(dumpList.map((s) => s.id));
      const fadeList = list.filter((s) => !dumpSet.has(s.id))
        .sort((a, b) => getActiveM(a).share_ratio_20d - getActiveM(b).share_ratio_20d)
        .slice(0, Math.max(0, 5 - dumpList.length));
      col3 = dumpList.map((s) => ({ s, warnType: "dump" })).concat(fadeList.map((s) => ({ s, warnType: "fade" })));
    }

    el("radar-col-main-body").innerHTML = col1.length
      ? col1.map((s, i) => renderRadarCard(s, i)).join("")
      : `<div class="empty-box" style="padding:26px 12px;">目前無符合之強勢族群</div>`;
    el("radar-col-ignite-body").innerHTML = col2.length
      ? col2.map((s, i) => renderRadarCard(s, i)).join("")
      : `<div class="empty-box" style="padding:26px 12px;">目前無符合之爆量點火族群</div>`;
    el("radar-col-warn-body").innerHTML = col3.length
      ? col3.map((it, i) => renderRadarCard(it.s, i, { warnType: it.warnType })).join("")
      : `<div class="empty-box" style="padding:26px 12px;">目前無顯著弱勢或殺盤族群</div>`;

    bindCards(el("radar-col-main-body"));
    bindCards(el("radar-col-ignite-body"));
    bindCards(el("radar-col-warn-body"));
    renderBottomUpSection();
  }

  function renderBottomUpSection() {
    const stocks = state.raw.stocks;
    const dates = state.raw.meta.dates;
    const nDays = dates.length;
    const tEnd = nDays - 1;
    const w = state.horizon;
    const pLbl = horizonLabel(w);
    const startIdx = Math.max(0, tEnd - w + 1);
    const baseIdx = Math.max(0, tEnd - w);
    const days = tEnd - startIdx + 1;
    const s20Start = Math.max(0, tEnd - 19);
    const days20 = Math.max(1, tEnd - s20Start + 1);

    let pStart, pEnd;
    if (w === 1) { pStart = Math.max(0, tEnd - 5); pEnd = tEnd; }
    else if (w === 3 || w === 5) { pStart = Math.max(0, tEnd - 19); pEnd = tEnd + 1; }
    else { pStart = Math.max(0, tEnd - 39); pEnd = Math.max(pStart + 1, tEnd - 19); }
    const pDays = Math.max(1, pEnd - pStart);

    // Update dynamic Bottom-Up headings
    el("bu-th-w").innerHTML = `${escHtml(pLbl)}漲跌 <span class="term-q" data-term="col_ret_w" role="button" tabindex="0" aria-label="週期漲跌說明">?</span>`;
    const buModeTitle = state.buMode === "ret"
      ? `🏆 全市場強勢飆股 Top 50 → 自動歸納目前在炒什麼族群`
      : state.buMode === "rvol"
        ? `⚡ 全市場自體爆量強勢股 Top 50 → 自動歸納發動族群`
        : state.buMode === "sweet"
          ? `★ 強勢 × 格局好股 Top 50 → 自動歸納共振族群`
          : `💰 全市場大資金新增 (+Δ億) Top 50 → 自動歸納吸金族群`;
    el("bu-title").innerHTML = `${buModeTitle} <span class="kind-badge" id="bu-count-badge"></span>`;
    el("bu-desc").textContent = state.buMode === "delta"
      ? "切換至大資金視角：依期間新增日均成交額（+Δ億）且價漲之 Top 50 股票反推大錢集中族群。"
      : `直接從符合個股門檻（max(區間日均, 20日均) ≥ ${state.minStockTurnYi >= 1 ? `${state.minStockTurnYi}億` : `${Math.round(state.minStockTurnYi * 10000).toLocaleString("zh-TW")}萬`}）的強勢 50 檔股票反推密集重疊題材／細產業，不受權值股絕對成交金額干擾。`;

    const rows = [];
    for (const [sid, st] of Object.entries(stocks)) {
      if (state.ex2330 && sid === "2330") continue;
      if (state.exFin && st.fin === 1) continue;
      const cs = st.c, ts = st.t;
      const cEnd = cs[tEnd], cBase = cs[baseIdx];
      if (cEnd == null || cBase == null || cBase <= 0) continue;
      const retW = (cEnd / cBase - 1) * 100;
      if (retW <= 0) continue;

      let sumW = 0, sumP = 0, sum20 = 0;
      for (let i = startIdx; i <= tEnd; i++) sumW += ts[i] || 0;
      for (let i = pStart; i < pEnd; i++) sumP += ts[i] || 0;
      for (let i = s20Start; i <= tEnd; i++) sum20 += ts[i] || 0;

      const avgTurnYi = (sumW / days) / 100;
      const baseTurnYi = (sumP / pDays) / 100;
      const avg20Yi = (sum20 / days20) / 100;
      const deltaYi = avgTurnYi - baseTurnYi;
      const rvol = avg20Yi > 0.005 ? avgTurnYi / avg20Yi : 1;

      // Limit-up-safe liquidity floor matching global selector
      if (Math.max(avgTurnYi, avg20Yi) < state.minStockTurnYi) continue;
      if (state.buMode === "rvol" && retW < (w === 1 ? 2.0 : 3.5)) continue;

      let ret1 = 0;
      if (tEnd >= 1 && cs[tEnd - 1] != null && cs[tEnd - 1] > 0) ret1 = (cEnd / cs[tEnd - 1] - 1) * 100;
      let luDays = 0;
      for (let i = startIdx; i <= tEnd; i++) {
        if (i >= 1 && cs[i] != null && cs[i - 1] != null && cs[i - 1] > 0 && (cs[i] / cs[i - 1] - 1) * 100 >= 9.5) luDays++;
      }

      const g = st.g;
      const hEv = getStockHorizonEval(st);
      const isSweet = Boolean(hEv && hEv.ss);
      const isInv = Boolean(g && g.inv);
      if (state.buMode === "sweet" && !isSweet && !isInv) continue;

      rows.push({
        id: sid, name: st.n, close: cEnd, retW, ret1, luDays, avgTurnYi, deltaYi, rvol,
        score: g && g.sc != null ? g.sc : null,
        inv: isInv, ss: isSweet,
        zone: hEv ? hEv.z : "NA",
        dist_l: hEv ? hEv.dl : null,
        l: hEv ? hEv.l : null,
        m: hEv ? hEv.m : null,
        h: hEv ? hEv.h : null,
        oc: st.oc || 0,
      });
    }

    if (state.buMode === "rvol") rows.sort((a, b) => (b.rvol - a.rvol) || (b.retW - a.retW));
    else if (state.buMode === "delta") rows.sort((a, b) => (b.deltaYi - a.deltaYi) || (b.retW - a.retW));
    else if (state.buMode === "sweet") rows.sort((a, b) => ((b.ss ? 1 : 0) - (a.ss ? 1 : 0)) || (b.retW - a.retW));
    else rows.sort((a, b) => (b.retW - a.retW) || (b.rvol - a.rvol));

    const top50 = rows.slice(0, 50);
    const top50Set = new Set(top50.map((r) => r.id));
    el("bu-count-badge").textContent = `${top50.length} 檔`;

    // Build reverse stock -> sector index for quick display & cluster inference
    const allSecs = state.computedSectors;
    const stockToSecs = new Map();
    const clusters = [];
    for (const s of allSecs) {
      const hits = [];
      let effHits = 0;
      for (const sid of s.stock_ids) {
        if (top50Set.has(sid)) {
          hits.push(sid);
          const isMega = s.kind === "official" && ((stocks[sid] && stocks[sid].oc) || 0) >= 15;
          effHits += isMega ? 0.35 : 1.0;
        }
        if (!stockToSecs.has(sid)) stockToSecs.set(sid, []);
        stockToSecs.get(sid).push(s);
      }
      if (hits.length >= 2) {
        const density = hits.length / Math.max(1, s.count);
        const score = effHits * Math.sqrt(density);
        clusters.push({ sec: s, hits, density, score });
      }
    }
    clusters.sort((a, b) => b.score - a.score);
    const topClusters = clusters.slice(0, 8);

    el("bu-clusters").innerHTML = topClusters.length
      ? topClusters.map((cl) => {
        const nmStr = cl.hits.slice(0, 4).map((id) => (stocks[id] ? stocks[id].n : id)).join("、");
        const kLbl = cl.sec.kind === "theme" ? "題材" : (cl.sec.kind === "custom" ? "自訂" : "官方");
        return `<button type="button" class="bu-cluster-card" data-open-sec="${escHtml(cl.sec.id)}">
          <div class="bu-cc-head">
            <span class="bu-cc-name">${escHtml(cl.sec.name)}</span>
            <span class="bu-cc-hits tabular">${kLbl}・命中 ${cl.hits.length} 檔 (${Math.round(cl.density * 100)}%)</span>
          </div>
          <div class="bu-cc-stks">${escHtml(nmStr)}${cl.hits.length > 4 ? "…" : ""}</div>
        </button>`;
      }).join("")
      : `<div class="text-muted" style="font-size:12px;">目前 Top 50 強勢股無明顯重疊族群（至少需 2 檔命中）。</div>`;

    el("bu-clusters").querySelectorAll("[data-open-sec]").forEach((btn) => {
      btn.onclick = () => openDrawer(btn.dataset.openSec);
    });

    const tb = el("bu-tbody");
    if (!top50.length) {
      tb.innerHTML = `<tr><td colspan="9" class="empty-box">目前條件下無符合強勢個股</td></tr>`;
      return;
    }
    tb.innerHTML = top50.map((r, i) => {
      const zShort = ZONE_SHORT[r.zone] || "不適用";
      const zTxt = r.dist_l != null && (r.zone === "EXTREME_LOW" || r.zone === "BELOW_L" || r.zone === "L_TO_MID")
        ? `${zShort} ${r.dist_l > 0 ? "+" : ""}${r.dist_l.toFixed(1)}%`
        : zShort;
      const secs = (stockToSecs.get(r.id) || [])
        .sort((a, b) => (b.kind === "theme" ? 1 : 0) - (a.kind === "theme" ? 1 : 0))
        .slice(0, 3);
      const secHtml = secs.map((sc) => `<button type="button" class="bu-sec-chip ${sc.kind === "theme" ? "theme" : ""}" data-open-sec="${escHtml(sc.id)}">${escHtml(sc.name)}</button>`).join("");
      const luTag = r.ret1 >= 9.5
        ? ` <span class="lu-tag" data-term="lu_today" data-term-note="${escHtml(`${r.id} ${r.name}｜當日漲幅 +${r.ret1.toFixed(2)}%`)}">漲停</span>`
        : (w > 1 && r.luDays > 0 ? ` <span class="lu-tag" data-term="lu_window" data-term-note="${escHtml(`${r.id} ${r.name}｜${pLbl}累計漲停 ${r.luDays} 天`)}">${r.luDays >= 2 ? `${r.luDays}停` : "曾停"}</span>` : "");
      const deltaSub = state.buMode === "delta"
        ? `<div style="font-size:10.5px;" class="${r.deltaYi >= 0 ? "text-up" : "text-down"}">${r.deltaYi > 0 ? "+" : ""}${r.deltaYi.toFixed(1)} 億</div>`
        : "";
      const zNote = r.l != null
        ? `${r.id} ${r.name}｜收盤 ${r.close.toFixed(2)}，目標區間 L / M / H = ${Math.round(r.l)} / ${Math.round(r.m)} / ${Math.round(r.h)}`
        : `${r.id} ${r.name}｜目前無有效 L/M/H 目標區間`;
      const gNote = r.score != null
        ? `${r.id} ${r.name}｜格局均分 ${r.score.toFixed(2)}，目前位置：${zShort}`
        : `${r.id} ${r.name}｜尚未有《格局》計分資料`;
      return `<tr>
        <td class="center tabular text-muted">${i + 1}</td>
        <td class="left">
          <strong class="tabular">${escHtml(r.id)}</strong> ${escHtml(r.name)}
          ${r.ss ? `<span class="badge ss-badge" style="margin-left:3px;" data-term="geju_sweet" data-term-note="${escHtml(gNote)}">★</span>` : ""}
          ${(!r.ss && r.inv) ? `<span class="badge inv-badge" style="margin-left:3px;" data-term="geju_inv" data-term-note="${escHtml(gNote)}">投</span>` : ""}
        </td>
        <td class="tabular">${r.close.toFixed(2)}</td>
        <td class="tabular ${retClass(r.retW)}"><strong>${fmtPct(r.retW, 2)}</strong>${luTag}</td>
        <td class="tabular ${retClass(r.ret1)}">${fmtPct(r.ret1, 2)}</td>
        <td class="tabular ${r.rvol >= 1.5 ? "text-up" : ""}"><strong>${r.rvol.toFixed(2)}x</strong></td>
        <td class="tabular"><strong>${fmtYi(r.avgTurnYi)}</strong>${deltaSub}</td>
        <td class="center tabular">
          ${r.score != null ? `<strong>${r.score.toFixed(2)}</strong>` : "—"}
          <div style="margin-top:2px;"><span class="zone-pill zone-${escHtml(r.zone)}" data-term="zone_${escHtml(r.zone)}" data-term-note="${escHtml(zNote)}">${escHtml(zTxt)}</span></div>
        </td>
        <td class="left"><div class="bu-sec-chips">${secHtml || `<span class="text-light">—</span>`}</div></td>
      </tr>`;
    }).join("");

    tb.querySelectorAll("[data-open-sec]").forEach((btn) => {
      btn.onclick = () => openDrawer(btn.dataset.openSec);
    });
  }

  /* ================= SQUARIFIED TREEMAP ================= */
  function squarify(items, x, y, w, h) {
    const rects = [];
    const totalVal = items.reduce((s, it) => s + it._area, 0);
    if (totalVal <= 0 || w <= 2 || h <= 2 || !items.length) return rects;

    const scaled = items
      .filter((it) => it._area > 0)
      .map((it) => ({ item: it, area: (it._area / totalVal) * w * h }))
      .sort((a, b) => b.area - a.area);

    function worst(row, side) {
      if (!row.length || side <= 0) return Infinity;
      let sum = 0, mx = 0, mn = Infinity;
      for (const r of row) {
        sum += r.area;
        if (r.area > mx) mx = r.area;
        if (r.area < mn) mn = r.area;
      }
      const s2 = side * side;
      return Math.max((s2 * mx) / (sum * sum), (sum * sum) / (s2 * mn));
    }

    function layoutRow(row, rx, ry, rw, rh) {
      const sum = row.reduce((s, r) => s + r.area, 0);
      if (rw >= rh) {
        const colW = rh > 0 ? sum / rh : 0;
        let cy = ry;
        for (const r of row) {
          const ch = colW > 0 ? r.area / colW : 0;
          rects.push({ item: r.item, x: rx, y: cy, w: colW, h: ch });
          cy += ch;
        }
        return { x: rx + colW, y: ry, w: Math.max(0, rw - colW), h: rh };
      } else {
        const rowH = rw > 0 ? sum / rw : 0;
        let cx = rx;
        for (const r of row) {
          const cw = rowH > 0 ? r.area / rowH : 0;
          rects.push({ item: r.item, x: cx, y: ry, w: cw, h: rowH });
          cx += cw;
        }
        return { x: rx, y: ry + rowH, w: rw, h: Math.max(0, rh - rowH) };
      }
    }

    let cx = x, cy = y, cw = w, ch = h;
    let row = [];
    for (let i = 0; i < scaled.length; i++) {
      const nxt = scaled[i];
      const side = Math.min(cw, ch);
      if (!row.length || worst(row.concat([nxt]), side) <= worst(row, side)) {
        row.push(nxt);
      } else {
        const b = layoutRow(row, cx, cy, cw, ch);
        cx = b.x; cy = b.y; cw = b.w; ch = b.h;
        row = [nxt];
      }
    }
    if (row.length) layoutRow(row, cx, cy, cw, ch);
    return rects;
  }

  function colorForTile(s) {
    const m = getActiveM(s);
    const w = state.horizon;
    if (state.tmColor === "ew_ret" || state.tmColor === "ret") {
      const val = state.tmColor === "ew_ret" ? m.ew_ret_pct : m.weighted_ret_pct;
      const cap = state.tmColor === "ew_ret"
        ? (w === 1 ? 6 : w === 3 ? 10 : w === 5 ? 12 : 20)
        : (w === 1 ? 5 : w === 3 ? 8 : w === 5 ? 10 : 18);
      const t = Math.max(-1, Math.min(1, val / cap));
      if (Math.abs(t) < 0.04) return { bg: "#e2e8f0", fg: "#1e293b" };
      if (t > 0) {
        const r = Math.round(249 - 68 * t);
        const g = Math.round(224 - 190 * t);
        const b = Math.round(227 - 185 * t);
        return { bg: `rgb(${r},${g},${b})`, fg: t > 0.42 ? "#fff" : "#5c1118" };
      } else {
        const k = -t;
        const r = Math.round(220 - 208 * k);
        const g = Math.round(242 - 135 * k);
        const b = Math.round(233 - 155 * k);
        return { bg: `rgb(${r},${g},${b})`, fg: k > 0.42 ? "#fff" : "#0b452d" };
      }
    } else {
      // med_rvol (self-RVOL vs 20MA)
      const ratio = m.median_rvol || 1.0;
      const t = Math.max(-1, Math.min(1, (ratio - 1.0) / 0.6));
      if (Math.abs(t) < 0.06) return { bg: "#e2e8f0", fg: "#1e293b" };
      if (t > 0) {
        const r = Math.round(252 - 70 * t);
        const g = Math.round(226 - 186 * t);
        const b = Math.round(218 - 176 * t);
        return { bg: `rgb(${r},${g},${b})`, fg: t > 0.42 ? "#fff" : "#5c1118" };
      } else {
        const k = -t;
        const r = Math.round(223 - 205 * k);
        const g = Math.round(242 - 132 * k);
        const b = Math.round(235 - 152 * k);
        return { bg: `rgb(${r},${g},${b})`, fg: k > 0.42 ? "#fff" : "#0b452d" };
      }
    }
  }

  function renderTreemap() {
    const wrap = el("treemap-container");
    let list = getTrackSectors();
    const areaMode = state.tmArea;
    if (areaMode === "momentum") {
      list = list.filter((s) => getActiveM(s).ew_ret_pct > 0);
      el("tm-desc").textContent = "區塊面積＝等權強勢漲幅熱度（去權值偏誤，強漲股越多面積越大）；較大方塊內直接顯示按漲幅排序的領漲飆股。";
    } else if (areaMode === "delta") {
      list = list.filter((s) => getActiveM(s).share_delta_pp > 0.01 && getActiveM(s).weighted_ret_pct > 0);
      el("tm-desc").textContent = "區塊面積＝當期新增吸金比重（+Δ%p > 0 且價漲）；放大真正新湧入大資金的強勢族群，較大區塊內顯示領頭股。";
    } else {
      el("tm-desc").textContent = "區塊面積＝細產業佔全市場去重成交金額比重（%）；較大區塊內直接顯示領頭股，點擊展開成分股與《格局》甜蜜點明細。";
    }
    el("tm-count-badge").textContent = `${list.length} 個族群`;
    if (!list.length) {
      wrap.innerHTML = `<div class="empty-box">目前篩選條件下無符合的細產業${areaMode !== "share" ? "（可切回「面積：總成交比重」檢視全部族群）" : (state.track === "custom" ? "（請點擊右上「＋ 自訂」建立個人族群）" : "")}</div>`;
      el("tm-legend").innerHTML = "";
      return;
    }

    const W = wrap.clientWidth || 1200;
    const H = wrap.clientHeight || 580;

    const areaOf = (s) => {
      const m = getActiveM(s);
      if (areaMode === "momentum") {
        const act = Math.max(1, m.active_count || s.count);
        return Math.max(0.05, m.ew_ret_pct * (1 + (m.strong_up_count || 0) / act));
      }
      if (areaMode === "delta") return Math.max(m.share_delta_pp, 0.01);
      return Math.max(m.share_pct, 0.01);
    };

    // Limit extreme flat official treemap to top 120 by area metric for legibility when viewing >150 nodes
    let displayList = [...list].sort((a, b) => areaOf(b) - areaOf(a));
    let truncatedNote = "";
    if (displayList.length > 120) {
      const areaLbl = areaMode === "momentum" ? "強勢漲幅熱度" : areaMode === "delta" ? "新增吸金" : "成交比重";
      truncatedNote = `（為維持清晰度，顯示${areaLbl}前 120 大／共 ${displayList.length} 個；完整清單請切換至「強勢輪動排行」）`;
      displayList = displayList.slice(0, 120);
    }

    let html = "";
    if (state.tmGroup === "grouped") {
      const grpMap = new Map();
      for (const s of displayList) {
        const gName = s.parent_name || "其他";
        if (!grpMap.has(gName)) grpMap.set(gName, []);
        grpMap.get(gName).push(Object.assign({ _area: areaOf(s) }, s));
      }
      const groups = [];
      for (const [gName, items] of grpMap.entries()) {
        groups.push({ name: gName, items, _area: items.reduce((a, b) => a + b._area, 0) });
      }
      const gRects = squarify(groups, 0, 0, W, H);
      for (const gr of gRects) {
        if (gr.w < 16 || gr.h < 22) continue;
        html += `<div class="tm-group" style="left:${gr.x.toFixed(1)}px;top:${gr.y.toFixed(1)}px;width:${gr.w.toFixed(1)}px;height:${gr.h.toFixed(1)}px;">`;
        const showLabel = gr.w > 48 && gr.h > 36;
        if (showLabel) {
          html += `<div class="tm-group-label">${escHtml(gr.item.name)}</div>`;
        }
        const padTop = showLabel ? 18 : 0;
        const inner = squarify(gr.item.items, 0, padTop, gr.w, Math.max(0, gr.h - padTop));
        html += renderTilesHtml(inner);
        html += `</div>`;
      }
    } else {
      const flat = displayList.map((s) => Object.assign({ _area: areaOf(s) }, s));
      html = renderTilesHtml(squarify(flat, 0, 0, W, H));
    }
    wrap.innerHTML = html;

    wrap.querySelectorAll(".tm-tile").forEach((tile) => {
      const sid = tile.dataset.secId;
      const sec = state.computedSectors.find((x) => x.id === sid);
      if (!sec) return;
      tile.addEventListener("mouseenter", (e) => showSectorTooltip(e, sec));
      tile.addEventListener("mousemove", moveTooltip);
      tile.addEventListener("mouseleave", hideTooltip);
      tile.addEventListener("click", () => openDrawer(sid));
    });

    if (state.tmColor === "ew_ret" || state.tmColor === "ret") {
      const w = state.horizon;
      const cap = state.tmColor === "ew_ret"
        ? (w === 1 ? 6 : w === 3 ? 10 : w === 5 ? 12 : 20)
        : (w === 1 ? 5 : w === 3 ? 8 : w === 5 ? 10 : 18);
      el("tm-legend").innerHTML = `
        <span>${state.tmColor === "ew_ret" ? "等權漲跌幅" : "加權漲跌幅"}：</span>
        <span>-${cap}%</span>
        <span class="legend-bar" style="background:linear-gradient(90deg,rgb(12,107,78),#e2e8f0,rgb(181,34,42));"></span>
        <span>+${cap}%</span>
        <span style="margin-left:10px;"><span class="badge ss-badge" data-term="geju_sweet">★N</span> 含 N 檔雙軸甜蜜點</span>
        <span class="text-light">${truncatedNote}</span>
      `;
    } else {
      el("tm-legend").innerHTML = `
        <span>中位自身量比（vs 20MA）：</span>
        <span>0.40x</span>
        <span class="legend-bar" style="background:linear-gradient(90deg,rgb(18,110,83),#e2e8f0,rgb(182,40,42));"></span>
        <span>1.60x+</span>
        <span style="margin-left:10px;"><span class="badge ss-badge" data-term="geju_sweet">★N</span> 含 N 檔雙軸甜蜜點</span>
        <span class="text-light">${truncatedNote}</span>
      `;
    }
  }

  function renderTilesHtml(rects) {
    let html = "";
    const stocks = state.raw.stocks;
    const areaMode = state.tmArea;
    for (const r of rects) {
      if (r.w < 6 || r.h < 6) continue;
      const s = r.item;
      const m = getActiveM(s);
      const col = colorForTile(s);
      const ssCnt = getSweetCount(s);
      const ssSet = new Set(getSweetIds(s));
      const showText = r.w >= 46 && r.h >= 30;
      const showVal = r.w >= 44 && r.h >= 42;
      const showMeta = r.w >= 104 && r.h >= 74;
      const pickLeaders = (areaMode === "share" && state.lens === "flow") ? (m.flow_leaders || m.leaders || []) : (m.leaders || []);
      const showLeaders = r.w >= 115 && r.h >= 88 && pickLeaders.length > 0;
      const showSs = ssCnt > 0 && r.w >= 76 && r.h >= 56;
      const fSize = r.w >= 130 && r.h >= 85 ? 13 : (r.w >= 82 && r.h >= 54 ? 11.5 : 10);
      const mainVal = state.tmColor === "ew_ret"
        ? fmtPct(m.ew_ret_pct, 2)
        : (state.tmColor === "ret" ? fmtPct(m.weighted_ret_pct, 2) : `${(m.median_rvol || 0).toFixed(2)}x`);
      const metaLine = areaMode === "momentum"
        ? `強漲 ${m.strong_up_count || 0}・廣度 ${Math.round(m.breadth_pct)}%`
        : (areaMode === "delta"
          ? `增量 +${m.share_delta_pp.toFixed(2)}%p・等權 ${fmtPct(m.ew_ret_pct, 1)}`
          : `比重 ${m.share_pct.toFixed(2)}%・廣度 ${Math.round(m.breadth_pct)}%`);
      const padTopStyle = showSs ? "padding-top:16px;" : "";
      let leadersLine = "";
      if (showLeaders) {
        const takeN = (r.w >= 190 && r.h >= 115) ? 3 : 2;
        const txt = pickLeaders.slice(0, takeN).map((ld) => {
          const st = stocks[ld.id];
          const nm = st ? st.n : ld.id;
          const luMark = ld.r1 >= 9.5 ? "漲停" : "";
          return `${escHtml(nm)} ${ld.r > 0 ? "+" : ""}${ld.r.toFixed(1)}%${luMark}${ssSet.has(ld.id) ? "★" : ""}`;
        }).join(" · ");
        leadersLine = `<div class="tm-leaders tabular">${txt}</div>`;
      }
      html += `
        <div class="tm-tile" data-sec-id="${escHtml(s.id)}"
             style="left:${r.x.toFixed(1)}px;top:${r.y.toFixed(1)}px;width:${r.w.toFixed(1)}px;height:${r.h.toFixed(1)}px;background:${col.bg};color:${col.fg};${padTopStyle}">
          ${showSs ? `<span class="tm-ss" data-term="geju_sweet" data-term-note="${escHtml(`${s.name}｜內含 ${ssCnt} 檔 ★ 雙軸甜蜜點成分股`)}">★${ssCnt}</span>` : ""}
          ${showText ? `<div class="tm-name" style="font-size:${fSize}px;">${escHtml(s.name)}</div>` : ""}
          ${showVal ? `<div class="tm-val tabular" style="font-size:${Math.max(10, fSize - 0.5)}px;">${mainVal}</div>` : ""}
          ${showMeta ? `<div class="tm-meta tabular">${metaLine}</div>` : ""}
          ${leadersLine}
        </div>`;
    }
    return html;
  }

  /* ================= LEADERBOARD ================= */
  function sparklineSvg(arr, w = 86, h = 24) {
    const tail = arr.slice(-20);
    if (tail.length < 2) return "";
    const mn = Math.min(...tail);
    const mx = Math.max(...tail);
    const span = mx - mn || 1;
    const pts = tail.map((v, i) => {
      const px = (i / (tail.length - 1)) * (w - 4) + 2;
      const py = h - 3 - ((v - mn) / span) * (h - 6);
      return `${px.toFixed(1)},${py.toFixed(1)}`;
    }).join(" ");
    const rising = tail[tail.length - 1] >= tail[Math.max(0, tail.length - 5)];
    const color = rising ? "#c81e2b" : "#0d7a4e";
    const lastX = w - 2;
    const lastY = h - 3 - ((tail[tail.length - 1] - mn) / span) * (h - 6);
    return `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" aria-hidden="true">
      <polyline points="${pts}" fill="none" stroke="${color}" stroke-width="1.6" stroke-linejoin="round" />
      <circle cx="${lastX.toFixed(1)}" cy="${lastY.toFixed(1)}" r="2.2" fill="${color}" />
    </svg>`;
  }

  function ewCum20Series(s) {
    const src = s.ew_daily_ret_series || s.daily_ret_series || [];
    const start = Math.max(0, src.length - 20);
    const out = [0];
    let nav = 100;
    for (let i = start + 1; i < src.length; i++) {
      nav *= 1 + (src[i] || 0) / 100;
      out.push(nav - 100);
    }
    return out;
  }

  function applyLbPreset(list) {
    const w = state.horizon;
    switch (state.lbPreset) {
      case "surge_pack": {
        const minEw = w === 1 ? 2.0 : w === 3 ? 3.5 : w === 5 ? 5.0 : 8.0;
        return list.filter((s) => {
          const m = getActiveM(s);
          return m.ew_ret_pct >= minEw && ((m.limit_up_count || 0) >= 1 || m.breadth_pct >= 70);
        });
      }
      case "self_rvol":
        return list.filter((s) => {
          const m = getActiveM(s);
          return m.ew_ret_pct > 0.5 && m.breadth_pct >= 55 && (m.median_rvol || 0) >= 1.15;
        });
      case "day1":
        return list.filter((s) => {
          const m = getActiveM(s);
          return s.inflow_streak === 1 && m.ew_ret_pct >= 1.0 && m.breadth_pct >= 50;
        });
      case "sweet":
        return list.filter((s) => getSweetCount(s) > 0 && getActiveM(s).ew_ret_pct > 0 && getActiveM(s).breadth_pct >= 50);
      case "cold_gem":
        return list.filter((s) => s.quadrant === "COLD_BASE" && getSweetCount(s) > 0);
      case "weak": {
        const maxEw = w === 1 ? -1.0 : -2.0;
        return list.filter((s) => {
          const m = getActiveM(s);
          return m.ew_ret_pct <= maxEw || (m.breadth_pct <= 30 && m.ew_ret_pct < 0);
        });
      }
      default:
        return list;
    }
  }

  function getLeaderboardRows() {
    let list = getTrackSectors();
    // Populate parent dropdown options
    const parents = [...new Set(list.map((s) => s.parent_name).filter(Boolean))].sort();
    const selP = el("sel-parent-filter");
    const curP = state.lbParent;
    selP.innerHTML = `<option value="">全部上層分類（${parents.length}）</option>` +
      parents.map((p) => `<option value="${escHtml(p)}" ${p === curP ? "selected" : ""}>${escHtml(p)}</option>`).join("");
    if (curP && parents.includes(curP)) {
      list = list.filter((s) => s.parent_name === curP);
    }
    list = applyLbPreset(list);

    const k = state.lbSortKey;
    const dir = state.lbSortDir === "asc" ? 1 : -1;
    list.sort((a, b) => {
      let va, vb;
      const ma = getActiveM(a), mb = getActiveM(b);
      if (k === "name") return a.name.localeCompare(b.name, "zh-Hant") * dir;
      if (k === "sweet_count") { va = getSweetCount(a); vb = getSweetCount(b); }
      else if (k === "ew_ret_pct") { va = ma.ew_ret_pct; vb = mb.ew_ret_pct; }
      else if (k === "surge_score") { va = ma.surge_score || 0; vb = mb.surge_score || 0; }
      else if (k === "turn_yi") { va = ma.turn_yi; vb = mb.turn_yi; }
      else if (k === "share_pct") { va = ma.share_pct; vb = mb.share_pct; }
      else if (k === "share_delta_pp") { va = ma.share_delta_pp; vb = mb.share_delta_pp; }
      else if (k === "share_ratio_20d") { va = ma.share_ratio_20d; vb = mb.share_ratio_20d; }
      else if (k === "inflow_streak") { va = a.inflow_streak || 0; vb = b.inflow_streak || 0; }
      else if (k === "median_rvol") { va = ma.median_rvol || 0; vb = mb.median_rvol || 0; }
      else if (k === "weighted_ret_pct") { va = ma.weighted_ret_pct; vb = mb.weighted_ret_pct; }
      else if (k === "breadth_pct") { va = ma.breadth_pct; vb = mb.breadth_pct; }
      else { va = ma.ew_ret_pct; vb = mb.ew_ret_pct; }
      return (va - vb) * dir;
    });
    return list;
  }

  function renderLeaderboard() {
    const rows = getLeaderboardRows();
    el("lb-count-badge").textContent = `${rows.length} 個族群`;
    el("lb-table").querySelectorAll("thead th").forEach((th) => {
      th.classList.toggle("sorted", th.dataset.sort === state.lbSortKey);
    });
    const tb = el("lb-tbody");
    if (!rows.length) {
      tb.innerHTML = `<tr><td colspan="11" class="empty-box">目前篩選條件下無符合族群</td></tr>`;
      return;
    }

    const stocks = state.raw.stocks;
    const isPrice = state.lens === "price";
    tb.innerHTML = rows.map((s, idx) => {
      const m = getActiveM(s);
      const qm = QUAD_META[s.quadrant] || QUAD_META.COLD_BASE;
      const ssCnt = getSweetCount(s);
      const actCnt = Math.max(1, m.active_count != null ? m.active_count : s.count);
      const upPct = (m.up_count / actCnt) * 100;
      const flPct = (m.flat_count / actCnt) * 100;
      const dnPct = (m.down_count / actCnt) * 100;
      const pickLeaders = isPrice ? (m.leaders || []) : (m.flow_leaders || m.leaders || []);
      const leadersHtml = pickLeaders.slice(0, 3).map((ld) => {
        const st = stocks[ld.id];
        const nm = st ? st.n : ld.id;
        return `<div><span class="text-muted tabular">${escHtml(ld.id)}</span> <strong>${escHtml(nm)}</strong> <span class="tabular ${retClass(ld.r)}">${fmtPct(ld.r, 1)}</span> ${luBadgeHtml(ld, false, `${ld.id} ${nm}`)}</div>`;
      }).join("");
      const kindCls = s.kind === "theme" ? "theme" : (s.kind === "custom" ? "custom" : "");
      const kindTxt = s.kind === "theme" ? "題材" : (s.kind === "custom" ? "自訂" : "官方");
      const top1Obj = stocks[m.top1_id];
      const top1Nm = top1Obj ? top1Obj.n : m.top1_id;
      const purityNote = (m.top1_share_pct >= 55 && s.count >= 3)
        ? `<div class="purity-pill purity-warn" style="margin-top:2px;" data-term="purity_single_warn" data-term-note="${escHtml(`${s.name}｜${top1Nm} 佔族群成交額 ${m.top1_share_pct.toFixed(0)}%`)}">⚠️ ${escHtml(top1Nm)} ${m.top1_share_pct.toFixed(0)}%</div>`
        : `<div class="text-muted tabular" style="font-size:10.5px;margin-top:2px;"><span class="term-inline" data-term="top1_share" data-term-note="${escHtml(`${s.name}｜成交最高為 ${top1Nm}，佔族群 ${m.top1_share_pct != null ? m.top1_share_pct.toFixed(0) : "—"}%`)}">首股 ${m.top1_share_pct != null ? m.top1_share_pct.toFixed(0) : "—"}%</span></div>`;
      const cntTxt = (m.active_count != null && m.active_count !== s.count) ? `${m.active_count}/${s.count}家` : `${s.count}家`;
      const sparkArr = isPrice ? ewCum20Series(s) : s.share_series;
      const sparkTitle = isPrice ? "近20日等權累積報酬" : "近20日成交比重";
      const qNote = `${s.name}｜擁擠水位 ${s.quad_x.toFixed(1)}% × 短期動能 ${s.quad_y > 0 ? "+" : ""}${s.quad_y.toFixed(1)}`;
      const invNote = `${s.name}｜${s.count} 檔成分股中有 ${s.investable_count} 檔通過《格局》值得投資三道門檻`;
      const scNote = `${s.name}｜已計分成分股平均《格局》總分 ${s.geju_avg_score != null ? s.geju_avg_score.toFixed(2) : "—"}`;

      return `<tr data-sec-id="${escHtml(s.id)}">
        <td class="center tabular text-muted">${idx + 1}</td>
        <td class="left">
          <div class="sec-cell-name">${escHtml(s.name)}</div>
          <div class="sec-cell-sub">
            <span class="kind-badge ${kindCls}" data-term="kind_${escHtml(s.kind)}">${kindTxt}</span>
            <span>${escHtml(s.parent_name)}（${cntTxt}）</span>
            <span class="q-badge ${qm.cls}" data-term="quad_${escHtml(s.quadrant)}" data-term-note="${escHtml(qNote)}">${qm.icon} ${qm.label}</span>
          </div>
        </td>
        <td class="tabular">
          <strong class="${retClass(m.ew_ret_pct)}">${fmtPct(m.ew_ret_pct, 2)}</strong>
          <div style="font-size:11px;" class="${retClass(m.weighted_ret_pct)}">加權 ${fmtPct(m.weighted_ret_pct, 2)}</div>
        </td>
        <td class="center tabular">
          <span class="density-pill" data-term="surge_density" data-term-note="${escHtml(`${s.name}｜強勢分 ${(m.surge_score || 0).toFixed(1)}（飆 ${m.limit_up_count || 0}・強 ${m.strong_up_count || 0}）`)}">${(m.surge_score || 0).toFixed(1)}</span>
          <div class="text-muted" style="font-size:10.5px;margin-top:2px;">飆${m.limit_up_count || 0}・強${m.strong_up_count || 0}</div>
        </td>
        <td class="center">
          <div class="breadth-wrap">
            <div class="breadth-bar">
              <div class="b-up" style="width:${upPct.toFixed(1)}%"></div>
              <div class="b-flat" style="width:${flPct.toFixed(1)}%"></div>
              <div class="b-down" style="width:${dnPct.toFixed(1)}%"></div>
            </div>
            <span class="tabular" style="font-size:11px;color:var(--text-muted);">${Math.round(m.breadth_pct)}%（${m.up_count}/${m.down_count}）</span>
          </div>
        </td>
        <td class="center tabular">
          <strong class="${(m.median_rvol || 1) >= 1.2 ? "text-up" : ""}">${m.median_rvol != null ? m.median_rvol.toFixed(2) : "—"}x</strong>
          ${purityNote}
        </td>
        <td class="center">${heatStripHtml(s)}</td>
        <td class="tabular">
          <strong>${fmtYi(m.turn_yi)}</strong> 億
          <div class="text-muted" style="font-size:11px;">佔 ${m.share_pct.toFixed(2)}% / <span class="${m.share_delta_pp > 0 ? "text-up" : (m.share_delta_pp < 0 ? "text-down" : "text-flat")}">${m.share_delta_pp > 0 ? "+" : ""}${m.share_delta_pp.toFixed(2)}%p</span></div>
        </td>
        <td class="center">
          ${ssCnt > 0 ? `<span class="badge ss-badge tabular" data-term="geju_sweet" data-term-note="${escHtml(`${s.name}｜內含 ${ssCnt} 檔 ★ 雙軸甜蜜點成分股`)}">★ ${ssCnt}</span>` : `<span class="text-light">—</span>`}
          <div class="text-muted tabular" style="font-size:10.5px;margin-top:2px;"><span class="term-inline" data-term="geju_inv" data-term-note="${escHtml(invNote)}">投 ${s.investable_count}</span>｜<span class="term-inline" data-term="geju_score" data-term-note="${escHtml(scNote)}">均 ${s.geju_avg_score != null ? s.geju_avg_score.toFixed(2) : "—"}</span></div>
        </td>
        <td class="left"><div class="leader-list">${leadersHtml}</div></td>
        <td class="center" title="${sparkTitle}">${sparklineSvg(sparkArr)}</td>
      </tr>`;
    }).join("");

    tb.querySelectorAll("tr[data-sec-id]").forEach((tr) => {
      tr.onclick = () => openDrawer(tr.dataset.secId);
    });
  }

  function exportLeaderboardCsv() {
    const rows = getLeaderboardRows();
    const w = state.horizon;
    const hdr = ["排名", "分類軌道", "上層分類", "細產業名稱", "總家數", "有效家數", "象限", "等權漲跌(%)", "加權漲跌(%)", "強勢股密度", "飆漲/漲停家數", "強漲家數", "上漲廣度(%)", "漲家數", "跌家數", "中位自身量比", "連漲日數", "連弱日數", `${w}D成交值(億)`, "成交比重(%)", "比重增減(%p)", "吸金倍數(vs20MA)", "首股佔比(%)", "雙軸甜蜜點數", "值得投資數", "格局均分"];
    const lines = [hdr.join(",")];
    rows.forEach((s, idx) => {
      const m = getActiveM(s);
      const qm = QUAD_META[s.quadrant] || QUAD_META.COLD_BASE;
      const vals = [
        idx + 1, s.kind, s.parent_name, s.name, s.count, m.active_count != null ? m.active_count : s.count, qm.label,
        m.ew_ret_pct, m.weighted_ret_pct, m.surge_score != null ? m.surge_score : "", m.limit_up_count || 0, m.strong_up_count || 0,
        m.breadth_pct, m.up_count, m.down_count, m.median_rvol != null ? m.median_rvol : "",
        s.inflow_streak || 0, s.outflow_streak || 0, m.turn_yi, m.share_pct, m.share_delta_pp, m.share_ratio_20d,
        m.top1_share_pct != null ? m.top1_share_pct : "",
        getSweetCount(s), s.investable_count, s.geju_avg_score != null ? s.geju_avg_score : "",
      ].map((v) => `"${String(v).replace(/"/g, '""')}"`);
      lines.push(vals.join(","));
    });
    const blob = new Blob(["\uFEFF" + lines.join("\n")], { type: "text/csv;charset=utf-8;" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `tw_sector_flow_${state.track}_${w}d_${state.raw.meta.latest_date}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  /* ================= QUADRANT & TREND CHARTS ================= */
  function ensureDefaultCompare() {
    const valid = state.compareIds.filter((id) => state.computedSectors.some((s) => s.id === id));
    if (valid.length) {
      state.compareIds = valid;
      return;
    }
    const list = getTrackSectors(true);
    state.compareIds = [...list]
      .sort((a, b) => b.m5.share_ratio_20d - a.m5.share_ratio_20d)
      .slice(0, 3)
      .map((s) => s.id);
  }

  function toggleCompare(secId) {
    const idx = state.compareIds.indexOf(secId);
    if (idx >= 0) {
      state.compareIds.splice(idx, 1);
    } else {
      if (state.compareIds.length >= 5) state.compareIds.shift();
      state.compareIds.push(secId);
    }
    renderQuadrantView();
  }

  function renderQuadrantView() {
    ensureDefaultCompare();
    const box = el("quad-chart-box");
    const midX = state.raw.meta.quad_mid_x || 55;
    let list = getTrackSectors();
    if (state.quadFilter !== "all") list = list.filter((s) => s.quadrant === state.quadFilter);
    if (state.quadSweetOnly) list = list.filter((s) => getSweetCount(s) > 0);
    // Keep chart readable for 496 official nodes: top 90 by share + selected compareIds
    const cmpSet = new Set(state.compareIds);
    if (list.length > 90) {
      const sorted = [...list].sort((a, b) => b.m5.share_pct - a.m5.share_pct);
      const keep = new Set(sorted.slice(0, 90).map((x) => x.id));
      state.compareIds.forEach((id) => keep.add(id));
      list = list.filter((s) => keep.has(s.id));
    }

    const W = 1040, H = 500;
    const padL = 58, padR = 26, padT = 30, padB = 46;
    const pw = W - padL - padR, ph = H - padT - padB;
    const sx = (x) => padL + (Math.max(0, Math.min(100, x)) / 100) * pw;
    const sy = (y) => padT + ((100 - Math.max(-100, Math.min(100, y))) / 200) * ph;

    const mx = sx(midX), my = sy(0);
    let svg = `<svg viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg">`;
    // Quadrant backgrounds
    svg += `<rect x="${padL}" y="${padT}" width="${mx - padL}" height="${my - padT}" fill="#fef2f2" opacity="0.55"/>`;
    svg += `<rect x="${mx}" y="${padT}" width="${W - padR - mx}" height="${my - padT}" fill="#fff7ed" opacity="0.65"/>`;
    svg += `<rect x="${mx}" y="${my}" width="${W - padR - mx}" height="${H - padB - my}" fill="#ecfdf5" opacity="0.55"/>`;
    svg += `<rect x="${padL}" y="${my}" width="${mx - padL}" height="${H - padB - my}" fill="#f1f5f9" opacity="0.65"/>`;

    // Grid & axes
    for (const gx of [0, 25, 50, 75, 100]) {
      const px = sx(gx);
      svg += `<line x1="${px}" y1="${padT}" x2="${px}" y2="${H - padB}" stroke="#cbd5e1" stroke-width="0.7" stroke-dasharray="3,4"/>`;
      svg += `<text x="${px}" y="${H - padB + 16}" text-anchor="middle" font-size="11" fill="#64748b">${gx}%</text>`;
    }
    for (const gy of [-100, -50, 0, 50, 100]) {
      const py = sy(gy);
      svg += `<line x1="${padL}" y1="${py}" x2="${W - padR}" y2="${py}" stroke="#cbd5e1" stroke-width="0.7" stroke-dasharray="3,4"/>`;
      svg += `<text x="${padL - 8}" y="${py + 4}" text-anchor="end" font-size="11" fill="#64748b">${gy > 0 ? "+" : ""}${gy}</text>`;
    }
    svg += `<line x1="${mx}" y1="${padT}" x2="${mx}" y2="${H - padB}" stroke="#475569" stroke-width="1.3" stroke-dasharray="5,4"/>`;
    svg += `<line x1="${padL}" y1="${my}" x2="${W - padR}" y2="${my}" stroke="#475569" stroke-width="1.3" stroke-dasharray="5,4"/>`;

    // Quadrant labels
    svg += `<text x="${padL + 10}" y="${padT + 20}" font-size="13" font-weight="700" fill="#b91c1c" data-term="quad_SURGE_START" style="cursor:pointer;">🚀 吸金起漲（低水位 × 轉強流入）</text>`;
    svg += `<text x="${W - padR - 10}" y="${padT + 20}" text-anchor="end" font-size="13" font-weight="700" fill="#c2410c" data-term="quad_CROWDED_HOT" style="cursor:pointer;">🔥 擁擠過熱（高水位 × 強勢吸金）</text>`;
    svg += `<text x="${W - padR - 10}" y="${H - padB - 10}" text-anchor="end" font-size="13" font-weight="700" fill="#047857" data-term="quad_OUTFLOW_FADE" style="cursor:pointer;">🍂 資金退潮（高水位 × 動能轉弱）</text>`;
    svg += `<text x="${padL + 10}" y="${H - padB - 10}" font-size="13" font-weight="700" fill="#475569" data-term="quad_COLD_BASE" style="cursor:pointer;">💎 冷門築底（低水位 × 尚未發動）</text>`;

    // Axis titles
    svg += `<text x="${padL + pw / 2}" y="${H - 10}" text-anchor="middle" font-size="12" font-weight="600" fill="#334155" data-term="quad_axis_x" style="cursor:pointer;">資金擁擠水位（3日平滑比重近 60 日百分位，中線 ${midX}%） →</text>`;
    svg += `<text x="16" y="${padT + ph / 2}" text-anchor="middle" font-size="12" font-weight="600" fill="#334155" data-term="quad_axis_y" style="cursor:pointer;" transform="rotate(-90 16 ${padT + ph / 2})">短期吸金 × 動能綜合分數 →</text>`;

    // Trails for compared sectors
    state.compareIds.forEach((cid, ci) => {
      const sec = state.computedSectors.find((x) => x.id === cid);
      if (!sec || !sec.quad_trail || sec.quad_trail.length < 2) return;
      const col = COMPARE_COLORS[ci % COMPARE_COLORS.length];
      const pts = sec.quad_trail.map((p) => `${sx(p[0]).toFixed(1)},${sy(p[1]).toFixed(1)}`).join(" ");
      svg += `<polyline points="${pts}" fill="none" stroke="${col}" stroke-width="2.4" opacity="0.85" stroke-linecap="round" stroke-linejoin="round"/>`;
      sec.quad_trail.slice(0, -1).forEach((p, idx) => {
        svg += `<circle cx="${sx(p[0]).toFixed(1)}" cy="${sy(p[1]).toFixed(1)}" r="${2 + idx * 0.22}" fill="${col}" opacity="${(0.25 + idx * 0.06).toFixed(2)}"/>`;
      });
    });

    // Bubbles (prioritize selected compare sectors for label placement)
    const maxShare = Math.max(...list.map((s) => s.m5.share_pct), 0.5);
    const ordered = [...list].sort((a, b) => (cmpSet.has(b.id) ? 1 : 0) - (cmpSet.has(a.id) ? 1 : 0) || (b.m5.share_pct - a.m5.share_pct));
    const placedLabels = [];
    const circleParts = [];
    const labelParts = [];
    ordered.forEach((s) => {
      const cx = sx(s.quad_x), cy = sy(s.quad_y);
      const r = Math.max(5.5, Math.min(22, 5 + Math.sqrt(s.m5.share_pct / maxShare) * 17));
      const isCmp = cmpSet.has(s.id);
      const cmpIdx = state.compareIds.indexOf(s.id);
      const qm = QUAD_META[s.quadrant] || QUAD_META.COLD_BASE;
      const fillCol = isCmp ? COMPARE_COLORS[cmpIdx % COMPARE_COLORS.length] : qm.color;
      const hasSs = getSweetCount(s) > 0;
      const strokeCol = hasSs ? "#d97706" : "#fff";
      const strokeW = hasSs ? 2.6 : 1.3;
      const fillOp = isCmp ? 0.92 : 0.62;
      circleParts.push(`<g class="q-bubble" data-sec-id="${escHtml(s.id)}" style="cursor:pointer;">
        <circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${r.toFixed(1)}" fill="${fillCol}" fill-opacity="${fillOp}" stroke="${strokeCol}" stroke-width="${strokeW}"/>
      </g>`);
      if (isCmp || r >= 11.5) {
        const lx = cx;
        const ly = cy - r - 4;
        const collides = placedLabels.some((p) => Math.abs(lx - p.x) < 64 && Math.abs(ly - p.y) < 15);
        if (isCmp || !collides) {
          if (!collides) placedLabels.push({ x: lx, y: ly });
          labelParts.push(`<text x="${lx.toFixed(1)}" y="${ly.toFixed(1)}" text-anchor="middle" font-size="${isCmp ? 11.5 : 10}" font-weight="${isCmp ? 800 : 600}" fill="#0f172a" style="pointer-events:none;">${escHtml(s.name)}</text>`);
        }
      }
    });
    svg += circleParts.join("") + labelParts.join("");

    svg += `</svg>`;
    box.innerHTML = svg;

    box.querySelectorAll(".q-bubble").forEach((g) => {
      const sid = g.dataset.secId;
      const sec = state.computedSectors.find((x) => x.id === sid);
      if (!sec) return;
      g.addEventListener("mouseenter", (e) => showSectorTooltip(e, sec, true));
      g.addEventListener("mousemove", moveTooltip);
      g.addEventListener("mouseleave", hideTooltip);
      g.addEventListener("click", () => toggleCompare(sid));
    });

    renderCompareTray();
    renderTrendChart();
  }

  function renderCompareTray() {
    const tray = el("compare-tray");
    if (!state.compareIds.length) {
      tray.innerHTML = `<span class="text-muted" style="font-size:12px;">點擊上方四象限氣泡加入比較（最多 5 個族群）。</span>`;
      return;
    }
    tray.innerHTML = `<span class="ctrl-label">已選軌跡（${state.compareIds.length}/5）：</span>` +
      state.compareIds.map((id, i) => {
        const s = state.computedSectors.find((x) => x.id === id);
        if (!s) return "";
        const col = COMPARE_COLORS[i % COMPARE_COLORS.length];
        return `<span class="tray-chip">
          <span class="tray-dot" style="background:${col};"></span>
          <span style="cursor:pointer;" data-open-sec="${escHtml(id)}">${escHtml(s.name)}</span>
          <button class="tray-x" data-rm="${escHtml(id)}" title="移除">×</button>
        </span>`;
      }).join("");
    tray.querySelectorAll("[data-rm]").forEach((b) => {
      b.onclick = () => toggleCompare(b.dataset.rm);
    });
    tray.querySelectorAll("[data-open-sec]").forEach((sp) => {
      sp.onclick = () => openDrawer(sp.dataset.openSec);
    });
  }

  function renderTrendChart() {
    const box = el("trend-chart-box");
    const ids = state.compareIds.filter((id) => state.computedSectors.some((s) => s.id === id));
    if (!ids.length) {
      box.innerHTML = `<div class="empty-box">請於上方四象限點選至少 1 個族群以繪製歷史走勢</div>`;
      return;
    }
    const dates = state.raw.meta.dates;
    const totalLen = dates.length;
    const nDays = Math.min(state.trendDays, totalLen);
    const startIdx = totalLen - nDays;
    const sliceDates = dates.slice(startIdx);

    const seriesList = ids.map((id, i) => {
      const s = state.computedSectors.find((x) => x.id === id);
      const col = COMPARE_COLORS[i % COMPARE_COLORS.length];
      let vals;
      if (state.trendMetric === "share") {
        vals = s.share_series.slice(startIdx);
      } else {
        const retSrc = state.trendMetric === "ew_cumret"
          ? (s.ew_daily_ret_series || s.daily_ret_series)
          : s.daily_ret_series;
        vals = [0];
        let nav = 100;
        for (let k = startIdx + 1; k < totalLen; k++) {
          nav *= 1 + (retSrc[k] || 0) / 100;
          vals.push(Math.round((nav - 100) * 100) / 100);
        }
      }
      return { sec: s, col, vals };
    });

    let allVals = [];
    seriesList.forEach((sr) => allVals.push(...sr.vals));
    let mn = Math.min(...allVals), mx = Math.max(...allVals);
    if (state.trendMetric === "share") mn = Math.max(0, mn * 0.9);
    if (mx - mn < 0.01) { mx += 1; mn -= 1; }
    else { const pad = (mx - mn) * 0.08; mx += pad; mn -= pad; }

    const W = 1040, H = 310;
    const padL = 56, padR = 26, padT = 22, padB = 34;
    const pw = W - padL - padR, ph = H - padT - padB;
    const sx = (i) => padL + (i / Math.max(1, nDays - 1)) * pw;
    const sy = (v) => padT + ((mx - v) / (mx - mn)) * ph;

    let svg = `<svg viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg" id="trend-svg">`;
    for (let g = 0; g <= 4; g++) {
      const val = mn + ((mx - mn) * g) / 4;
      const py = sy(val);
      svg += `<line x1="${padL}" y1="${py.toFixed(1)}" x2="${W - padR}" y2="${py.toFixed(1)}" stroke="#e2e8f0" stroke-width="1"/>`;
      svg += `<text x="${padL - 8}" y="${(py + 4).toFixed(1)}" text-anchor="end" font-size="11" fill="#64748b">${val.toFixed(state.trendMetric === "share" ? 2 : 1)}%</text>`;
    }
    if ((state.trendMetric === "cumret" || state.trendMetric === "ew_cumret") && mn < 0 && mx > 0) {
      svg += `<line x1="${padL}" y1="${sy(0).toFixed(1)}" x2="${W - padR}" y2="${sy(0).toFixed(1)}" stroke="#475569" stroke-width="1" stroke-dasharray="4,3"/>`;
    }
    const tickStep = Math.max(1, Math.floor((nDays - 1) / 6));
    for (let i = 0; i < nDays; i += tickStep) {
      svg += `<text x="${sx(i).toFixed(1)}" y="${H - 12}" text-anchor="middle" font-size="10.5" fill="#64748b">${sliceDates[i].slice(5)}</text>`;
    }
    seriesList.forEach((sr) => {
      const pts = sr.vals.map((v, i) => `${sx(i).toFixed(1)},${sy(v).toFixed(1)}`).join(" ");
      svg += `<polyline points="${pts}" fill="none" stroke="${sr.col}" stroke-width="2.2" stroke-linejoin="round"/>`;
      const lastV = sr.vals[sr.vals.length - 1];
      svg += `<circle cx="${sx(nDays - 1).toFixed(1)}" cy="${sy(lastV).toFixed(1)}" r="3.5" fill="${sr.col}"/>`;
    });
    svg += `<line id="trend-cross" x1="0" y1="${padT}" x2="0" y2="${H - padB}" stroke="#334155" stroke-width="1" stroke-dasharray="3,3" visibility="hidden"/>`;
    svg += `<rect id="trend-hit" x="${padL}" y="${padT}" width="${pw}" height="${ph}" fill="transparent" style="cursor:crosshair;"/>`;
    svg += `</svg>`;
    box.innerHTML = svg;

    const hit = box.querySelector("#trend-hit");
    const cross = box.querySelector("#trend-cross");
    hit.addEventListener("mousemove", (e) => {
      const svgEl = box.querySelector("#trend-svg");
      const rect = svgEl.getBoundingClientRect();
      const relX = ((e.clientX - rect.left) / rect.width) * W;
      const idx = Math.max(0, Math.min(nDays - 1, Math.round(((relX - padL) / pw) * (nDays - 1))));
      cross.setAttribute("x1", sx(idx));
      cross.setAttribute("x2", sx(idx));
      cross.setAttribute("visibility", "visible");
      const tip = el("floating-tip");
      tip.innerHTML = `<div class="tip-title">${escHtml(sliceDates[idx])}</div>` +
        seriesList.map((sr) => `<div class="tip-row"><span class="tip-k" style="color:${sr.col};">● ${escHtml(sr.sec.name)}</span><span class="tip-v">${sr.vals[idx].toFixed(2)}%</span></div>`).join("");
      tip.classList.remove("hidden");
      moveTooltip(e);
    });
    hit.addEventListener("mouseleave", () => {
      cross.setAttribute("visibility", "hidden");
      hideTooltip();
    });
  }

  /* ================= DRAWER (CONSTITUENT DRILL-DOWN) ================= */
  function openDrawer(secId) {
    const sec = state.computedSectors.find((s) => s.id === secId);
    if (!sec) return;
    state.drawerSectorId = secId;
    el("drawer-backdrop").classList.remove("hidden");
    renderDrawer(sec);
  }

  function closeDrawer() {
    closeTermPopover();
    state.drawerSectorId = null;
    el("drawer-backdrop").classList.add("hidden");
  }

  function renderDrawerComboChart(sec) {
    const box = el("drawer-chart-box");
    const dates = state.raw.meta.dates;
    const nDays = dates.length;
    const shares = sec.share_series;
    const retSrc = state.lens === "price"
      ? (sec.ew_daily_ret_series || sec.daily_ret_series)
      : sec.daily_ret_series;
    const navs = [0];
    let nav = 100;
    for (let i = 1; i < nDays; i++) {
      nav *= 1 + (retSrc[i] || 0) / 100;
      navs.push((nav - 100));
    }
    const maxSh = Math.max(...shares, 0.1) * 1.15;
    let mnR = Math.min(...navs), mxR = Math.max(...navs);
    if (mxR - mnR < 1) { mxR += 1; mnR -= 1; } else { const p = (mxR - mnR) * 0.12; mxR += p; mnR -= p; }

    const W = 880, H = 200;
    const padL = 48, padR = 48, padT = 16, padB = 26;
    const pw = W - padL - padR, ph = H - padT - padB;
    const bw = pw / nDays;
    const sx = (i) => padL + i * bw + bw / 2;
    const sySh = (v) => padT + ph - (v / maxSh) * ph;
    const syR = (v) => padT + ((mxR - v) / (mxR - mnR)) * ph;

    let svg = `<svg viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg">`;
    for (let i = 0; i < nDays; i++) {
      const y = sySh(shares[i]);
      const h = Math.max(0, padT + ph - y);
      svg += `<rect x="${(padL + i * bw + 1).toFixed(1)}" y="${y.toFixed(1)}" width="${Math.max(1.5, bw - 2).toFixed(1)}" height="${h.toFixed(1)}" fill="#cbd5e1" opacity="0.85"/>`;
    }
    const pts = navs.map((v, i) => `${sx(i).toFixed(1)},${syR(v).toFixed(1)}`).join(" ");
    svg += `<polyline points="${pts}" fill="none" stroke="#c81e2b" stroke-width="2.1" stroke-linejoin="round"/>`;
    svg += `<text x="${padL - 6}" y="${padT + 9}" text-anchor="end" font-size="10" fill="#64748b">${maxSh.toFixed(2)}%</text>`;
    svg += `<text x="${padL - 6}" y="${padT + ph}" text-anchor="end" font-size="10" fill="#64748b">0%</text>`;
    svg += `<text x="${W - padR + 6}" y="${padT + 9}" font-size="10" fill="#c81e2b">${mxR > 0 ? "+" : ""}${mxR.toFixed(1)}%</text>`;
    svg += `<text x="${W - padR + 6}" y="${padT + ph}" font-size="10" fill="#c81e2b">${mnR > 0 ? "+" : ""}${mnR.toFixed(1)}%</text>`;
    const step = Math.max(1, Math.floor((nDays - 1) / 5));
    for (let i = 0; i < nDays; i += step) {
      svg += `<text x="${sx(i).toFixed(1)}" y="${H - 8}" text-anchor="middle" font-size="10" fill="#64748b">${dates[i].slice(5)}</text>`;
    }
    svg += `</svg>`;
    box.innerHTML = svg;
  }

  function renderDrawer(sec) {
    const m = getActiveM(sec);
    const qm = QUAD_META[sec.quadrant] || QUAD_META.COLD_BASE;
    const ssCnt = getSweetCount(sec);
    const w = state.horizon;
    const pLbl = horizonLabel(w);
    const actCnt = m.active_count != null ? m.active_count : sec.count;
    const qNote = `${sec.name}｜擁擠水位 ${sec.quad_x.toFixed(1)}% × 短期動能 ${sec.quad_y > 0 ? "+" : ""}${sec.quad_y.toFixed(1)}`;
    el("drawer-title").innerHTML = `${escHtml(sec.name)} <span class="q-badge ${qm.cls}" data-term="quad_${escHtml(sec.quadrant)}" data-term-note="${escHtml(qNote)}" style="vertical-align:middle;margin-left:6px;">${qm.icon} ${qm.label}</span>`;
    el("drawer-desc").textContent = `${sec.parent_name}・共 ${sec.count} 檔（有效 ${actCnt} 檔）｜${sec.description || ""}`;
    el("drawer-kpis").innerHTML = `
      <div class="d-kpi"><div class="d-kpi-k" data-term="ew_vs_weighted">${pLbl}等權 / 加權</div><div class="d-kpi-v tabular ${retClass(m.ew_ret_pct)}">${fmtPct(m.ew_ret_pct, 2)} <span style="font-size:11px;color:var(--text-muted);">${fmtPct(m.weighted_ret_pct, 1)}</span></div></div>
      <div class="d-kpi"><div class="d-kpi-k" data-term="surge_density">強勢密度 / 廣度</div><div class="d-kpi-v tabular">${(m.surge_score || 0).toFixed(1)} <span style="font-size:11px;color:var(--text-muted);">${Math.round(m.breadth_pct)}%</span></div></div>
      <div class="d-kpi"><div class="d-kpi-k" data-term="median_rvol">中位自身量比</div><div class="d-kpi-v tabular ${(m.median_rvol || 0) >= 1.1 ? "text-up" : "text-down"}">${(m.median_rvol || 0).toFixed(2)}x</div></div>
      <div class="d-kpi"><div class="d-kpi-k" data-term="share_and_delta">${w}D 成交 / 比重</div><div class="d-kpi-v tabular">${fmtYi(m.turn_yi)}億 <span style="font-size:11px;color:var(--text-muted);">${m.share_pct.toFixed(2)}%</span></div></div>
      <div class="d-kpi"><div class="d-kpi-k" data-term="geju_sweet">★ 雙軸甜蜜點</div><div class="d-kpi-v tabular" style="color:var(--gold);">${ssCnt} 檔</div></div>
      <div class="d-kpi"><div class="d-kpi-k" data-term="geju_inv">格局均分 / 投</div><div class="d-kpi-v tabular">${sec.geju_avg_score != null ? sec.geju_avg_score.toFixed(2) : "—"} <span style="font-size:11px;color:var(--text-muted);">(${sec.investable_count})</span></div></div>
    `;
    renderDrawerComboChart(sec);

    const stocks = state.raw.stocks;
    const nDays = state.raw.meta.dates.length;
    const tLast = nDays - 1;
    const avgSecTurnYi = Math.max(0.01, m.avg_turn_yi != null ? m.avg_turn_yi : m.turn_yi / Math.max(1, w));
    const startIdx = Math.max(0, tLast - w + 1);
    const days = tLast - startIdx + 1;
    const s20Start = Math.max(0, tLast - 19);
    const days20 = Math.max(1, tLast - s20Start + 1);

    let rows = sec.stock_ids.map((sid) => {
      const st = stocks[sid];
      const cs = st.c, ts = st.t;
      const close = cs[tLast];
      const retOf = (daysBack) => {
        const b = Math.max(0, tLast - daysBack);
        return close != null && cs[b] != null && cs[b] > 0 ? (close / cs[b] - 1) * 100 : null;
      };
      let tW = 0, t20 = 0;
      for (let i = startIdx; i <= tLast; i++) tW += ts[i] || 0;
      for (let i = s20Start; i <= tLast; i++) t20 += ts[i] || 0;
      const avgTurnYi = (tW / Math.max(1, days)) / 100;
      const avg20Yi = (t20 / days20) / 100;
      const rvol = avg20Yi > 0.005 ? avgTurnYi / avg20Yi : 0;
      const r1 = retOf(1);
      const r3 = retOf(3);
      const r5 = retOf(5);
      const r20 = retOf(20);
      let luDays = 0;
      for (let i = startIdx; i <= tLast; i++) {
        if (i >= 1 && cs[i] != null && cs[i - 1] != null && cs[i - 1] > 0 && (cs[i] / cs[i - 1] - 1) * 100 >= 9.5) luDays++;
      }
      const g = st.g;
      const hEv = getStockHorizonEval(st);
      return {
        id: sid,
        name: st.n,
        market: st.m,
        close,
        r1,
        r3,
        r5,
        r20,
        rw: w === 1 ? r1 : w === 3 ? r3 : w === 5 ? r5 : r20,
        luDays,
        turn_yi: avgTurnYi,
        share_in_sec: (avgTurnYi / avgSecTurnYi) * 100,
        rvol,
        score: g && g.sc != null ? g.sc : null,
        inv: g ? g.inv : false,
        zone: hEv ? hEv.z : "NA",
        dist_l: hEv ? hEv.dl : null,
        ss: hEv ? hEv.ss : false,
        l: hEv ? hEv.l : null,
        m: hEv ? hEv.m : null,
        h: hEv ? hEv.h : null,
      };
    });

    if (state.drawerFilter === "sweet") rows = rows.filter((r) => r.ss);
    else if (state.drawerFilter === "inv") rows = rows.filter((r) => r.inv);

    const dk = state.drawerSortKey;
    const effDk = dk === "rw" ? (w === 1 ? "r1" : w === 3 ? "r3" : w === 5 ? "r5" : "r20") : dk;
    const ddir = state.drawerSortDir === "asc" ? 1 : -1;
    rows.sort((a, b) => {
      if (effDk === "id") return a.id.localeCompare(b.id) * ddir;
      const va = a[effDk] == null ? -999999 : a[effDk];
      const vb = b[effDk] == null ? -999999 : b[effDk];
      return (va - vb) * ddir;
    });

    el("drawer-stock-count").textContent = `顯示 ${rows.length} / ${sec.count} 檔`;
    el("drawer-table").querySelectorAll("thead th").forEach((th) => {
      th.classList.toggle("sorted", th.dataset.dsort === effDk);
    });
    el("drawer-tbody").innerHTML = rows.length ? rows.map((r) => {
      const zShort = ZONE_SHORT[r.zone] || "不適用";
      const zTxt = r.dist_l != null && (r.zone === "EXTREME_LOW" || r.zone === "BELOW_L" || r.zone === "L_TO_MID")
        ? `${zShort} ${r.dist_l > 0 ? "+" : ""}${r.dist_l.toFixed(1)}%`
        : zShort;
      const rangeTxt = r.l != null ? `${Math.round(r.l)} / ${Math.round(r.m)} / ${Math.round(r.h)}` : "—";
      const luTag = (r.r1 != null && r.r1 >= 9.5)
        ? ` <span class="lu-tag" data-term="lu_today" data-term-note="${escHtml(`${r.id} ${r.name}｜當日漲幅 +${r.r1.toFixed(2)}%`)}">漲停</span>`
        : (w > 1 && r.luDays > 0 ? ` <span class="lu-tag" data-term="lu_window" data-term-note="${escHtml(`${r.id} ${r.name}｜${pLbl}累計漲停 ${r.luDays} 天`)}">${r.luDays >= 2 ? `${r.luDays}停` : "曾停"}</span>` : "");
      const zNote = r.l != null
        ? `${r.id} ${r.name}｜收盤 ${r.close != null ? r.close.toFixed(2) : "—"}，目標區間 L / M / H = ${Math.round(r.l)} / ${Math.round(r.m)} / ${Math.round(r.h)}`
        : `${r.id} ${r.name}｜目前無有效 L/M/H 目標區間`;
      const gNote = r.score != null
        ? `${r.id} ${r.name}｜格局均分 ${r.score.toFixed(2)}，目前位置：${zShort}`
        : `${r.id} ${r.name}｜尚未有《格局》計分資料`;
      return `<tr>
        <td class="left">
          <strong class="tabular">${escHtml(r.id)}</strong> ${escHtml(r.name)}${luTag}
          ${r.ss ? `<span class="badge ss-badge" style="margin-left:3px;" data-term="geju_sweet" data-term-note="${escHtml(gNote)}">★</span>` : ""}
          ${(!r.ss && r.inv) ? `<span class="badge inv-badge" style="margin-left:3px;" data-term="geju_inv" data-term-note="${escHtml(gNote)}">投</span>` : ""}
        </td>
        <td class="tabular">${r.close != null ? r.close.toFixed(2) : "—"}</td>
        <td class="tabular ${r.r1 != null ? retClass(r.r1) : ""}">${r.r1 != null ? fmtPct(r.r1, 2) : "—"}</td>
        <td class="tabular ${r.r3 != null ? retClass(r.r3) : ""}"><strong>${r.r3 != null ? fmtPct(r.r3, 2) : "—"}</strong></td>
        <td class="tabular ${r.r5 != null ? retClass(r.r5) : ""}">${r.r5 != null ? fmtPct(r.r5, 2) : "—"}</td>
        <td class="tabular ${r.r20 != null ? retClass(r.r20) : ""}">${r.r20 != null ? fmtPct(r.r20, 2) : "—"}</td>
        <td class="tabular"><strong>${fmtYi(r.turn_yi)}</strong><div class="text-muted" style="font-size:10.5px;">佔 ${r.share_in_sec.toFixed(1)}%</div></td>
        <td class="tabular ${r.rvol >= 1.5 ? "text-up" : ""}"><strong>${r.rvol.toFixed(2)}x</strong></td>
        <td class="center tabular">${r.score != null ? `<strong>${r.score.toFixed(2)}</strong>` : "—"}</td>
        <td class="center"><span class="zone-pill zone-${escHtml(r.zone)}" data-term="zone_${escHtml(r.zone)}" data-term-note="${escHtml(zNote)}">${escHtml(zTxt)}</span></td>
        <td class="center tabular text-muted" style="font-size:11.5px;">${rangeTxt}</td>
        <td class="center"><a class="geju-link" href="https://manufacturer33.github.io/tw-six-indicators/" target="_blank" rel="noopener">↗ 健診</a></td>
      </tr>`;
    }).join("") : `<tr><td colspan="12" class="empty-box">目前篩選條件下無符合成分股</td></tr>`;

    el("drawer-add-compare").onclick = () => {
      if (!state.compareIds.includes(sec.id)) toggleCompare(sec.id);
      closeDrawer();
      switchTab("quadrant");
    };
  }

  /* ================= GLOSSARY ================= */
  function renderGlossary() {
    const q = (el("glossary-search").value || "").trim().toLowerCase();
    const items = q
      ? GLOSSARY_ITEMS.filter((g) => g.title.toLowerCase().includes(q) || g.body.toLowerCase().includes(q))
      : GLOSSARY_ITEMS;
    el("glossary-grid").innerHTML = items.map((g) => `
      <div class="gl-card">
        <h4>${escHtml(g.title)}</h4>
        <p>${escHtml(g.body)}</p>
      </div>
    `).join("") + (!q ? `
      <div class="gl-card">
        <h4>五色現價位置與常見標籤圖例（可點擊預覽）</h4>
        <div style="display:flex;flex-wrap:wrap;gap:6px;margin-top:8px;">
          <span class="zone-pill zone-EXTREME_LOW" data-term="zone_EXTREME_LOW">遠低於L -25.0%</span>
          <span class="zone-pill zone-BELOW_L" data-term="zone_BELOW_L">低於L -8.0%</span>
          <span class="zone-pill zone-L_TO_MID" data-term="zone_L_TO_MID">L～中線 +6.2%</span>
          <span class="zone-pill zone-MID_TO_H" data-term="zone_MID_TO_H">中線～H</span>
          <span class="zone-pill zone-RERATING_OR_HOT" data-term="zone_RERATING_OR_HOT">超過H</span>
          <span class="badge ss-badge" data-term="geju_sweet">★ 雙軸甜蜜點</span>
          <span class="badge inv-badge" data-term="geju_inv">投 值得投資</span>
          <span class="q-badge q-SURGE_START" data-term="quad_SURGE_START">🚀 吸金起漲</span>
          <span class="q-badge q-CROWDED_HOT" data-term="quad_CROWDED_HOT">🔥 擁擠過熱</span>
          <span class="q-badge q-OUTFLOW_FADE" data-term="quad_OUTFLOW_FADE">🍂 資金退潮</span>
          <span class="q-badge q-COLD_BASE" data-term="quad_COLD_BASE">💎 冷門築底</span>
        </div>
      </div>` : "");
  }

  /* ================= CLICK-TO-EXPLAIN TERM POPOVER ================= */
  const termPopState = { anchorEl: null, key: null, winScrollY: 0, drawerScrollY: 0 };

  function closeTermPopover() {
    const pop = el("term-popover");
    if (pop) pop.classList.add("hidden");
    if (termPopState.anchorEl) {
      termPopState.anchorEl.classList.remove("term-active");
    }
    termPopState.anchorEl = null;
    termPopState.key = null;
  }

  function openTermPopover(anchorEl, key, noteText = "") {
    const def = TERM_DEFS[key];
    const pop = el("term-popover");
    if (!def || !pop || !anchorEl) return;

    hideTooltip();
    if (termPopState.anchorEl && termPopState.anchorEl !== anchorEl) {
      termPopState.anchorEl.classList.remove("term-active");
    }
    termPopState.anchorEl = anchorEl;
    termPopState.key = key;
    anchorEl.classList.add("term-active");

    const ctxHtml = noteText ? `<div class="tp-ctx tabular">${escHtml(noteText)}</div>` : "";
    const extraHtml = def.extraHtml ? `<div class="tp-extra">${def.extraHtml}</div>` : "";
    pop.innerHTML = `
      <div class="tp-head">
        <div>
          <span class="tp-cat">${escHtml(def.cat || "名詞解釋")}</span>
          <h4 class="tp-title">${escHtml(def.title)}</h4>
        </div>
        <button type="button" class="tp-close" aria-label="關閉名詞解釋">×</button>
      </div>
      ${ctxHtml}
      <div class="tp-body">${def.body}</div>
      ${extraHtml}
      <div class="tp-foot">
        <span>Esc 或點空白處關閉</span>
        <button type="button" class="tp-all-link" data-goto-glossary="1">查看完整名詞速查 →</button>
      </div>
    `;
    pop.classList.remove("hidden");

    const rect = anchorEl.getBoundingClientRect();
    const popW = pop.offsetWidth || 340;
    const popH = pop.offsetHeight || 180;
    let left = rect.left;
    if (left + popW > window.innerWidth - 10) left = window.innerWidth - popW - 10;
    if (left < 10) left = 10;
    let top = rect.bottom + 8;
    if (top + popH > window.innerHeight - 10) {
      const aboveTop = rect.top - popH - 8;
      top = aboveTop >= 10 ? aboveTop : Math.max(10, window.innerHeight - popH - 10);
    }
    pop.style.left = `${Math.round(left)}px`;
    pop.style.top = `${Math.round(top)}px`;

    termPopState.winScrollY = window.scrollY;
    const db = document.querySelector(".drawer-body");
    termPopState.drawerScrollY = db ? db.scrollTop : 0;
  }

  /* ================= TOOLTIP ================= */
  function showSectorTooltip(e, s, isQuad = false) {
    const pop = el("term-popover");
    if (pop && !pop.classList.contains("hidden")) return;
    const m = isQuad ? s.m5 : getActiveM(s);
    const qm = QUAD_META[s.quadrant] || QUAD_META.COLD_BASE;
    const actCnt = m.active_count != null ? m.active_count : s.count;
    const tip = el("floating-tip");
    tip.innerHTML = `
      <div class="tip-title">${escHtml(s.name)}</div>
      <div class="tip-row"><span class="tip-k">分類 / 象限</span><span class="tip-v">${escHtml(s.parent_name)}・${qm.icon}${qm.label}</span></div>
      <div class="tip-row"><span class="tip-k">${isQuad ? "5D " : `${state.horizon}D `}等權 / 加權</span><span class="tip-v">${fmtPct(m.ew_ret_pct, 2)} / ${fmtPct(m.weighted_ret_pct, 2)}</span></div>
      <div class="tip-row"><span class="tip-k">強勢密度 / 飆漲</span><span class="tip-v">${(m.surge_score || 0).toFixed(1)}（飆 ${m.limit_up_count || 0}・強 ${m.strong_up_count || 0}）</span></div>
      <div class="tip-row"><span class="tip-k">中位自身量比</span><span class="tip-v">${(m.median_rvol || 0).toFixed(2)}x</span></div>
      <div class="tip-row"><span class="tip-k">上漲廣度</span><span class="tip-v">${Math.round(m.breadth_pct)}%（${m.up_count}漲/${m.down_count}跌・有效 ${actCnt}）</span></div>
      <div class="tip-row"><span class="tip-k">成交值 / 比重</span><span class="tip-v">${fmtYi(m.turn_yi)} 億 (${m.share_pct.toFixed(2)}% / ${m.share_ratio_20d.toFixed(2)}x)</span></div>
      <div class="tip-row"><span class="tip-k">★ 格局甜蜜點</span><span class="tip-v">${getSweetCount(s)} 檔（均分 ${s.geju_avg_score != null ? s.geju_avg_score.toFixed(2) : "—"}）</span></div>
      <div style="font-size:10.5px;color:#94a3b8;margin-top:4px;">${isQuad ? "點擊氣泡加入／移除下方軌跡比較" : "點擊區塊展開成分股明細"}</div>
    `;
    tip.classList.remove("hidden");
    moveTooltip(e);
  }

  function moveTooltip(e) {
    const pop = el("term-popover");
    if (pop && !pop.classList.contains("hidden")) return;
    const tip = el("floating-tip");
    const pad = 14;
    let x = e.clientX + pad, y = e.clientY + pad;
    const tw = tip.offsetWidth || 260, th = tip.offsetHeight || 140;
    if (x + tw > window.innerWidth - 10) x = e.clientX - tw - pad;
    if (y + th > window.innerHeight - 10) y = e.clientY - th - pad;
    tip.style.left = `${Math.max(8, x)}px`;
    tip.style.top = `${Math.max(8, y)}px`;
  }

  function hideTooltip() {
    el("floating-tip").classList.add("hidden");
  }

  /* ================= CUSTOM THEME MODAL ================= */
  function openCustomModal() {
    el("custom-modal-backdrop").classList.remove("hidden");
    renderCustomList();
  }

  function renderCustomList() {
    const box = el("cm-list");
    if (!state.customThemes.length) {
      box.innerHTML = `<div class="text-muted" style="font-size:12.5px;">尚未建立自訂族群。</div>`;
      return;
    }
    box.innerHTML = state.customThemes.map((ct) => `
      <div class="custom-item">
        <div>
          <strong>${escHtml(ct.name)}</strong> <span class="kind-badge custom">${ct.codes.length} 檔</span>
          <div class="text-muted tabular" style="font-size:11.5px;">${escHtml(ct.codes.slice(0, 12).join(", "))}${ct.codes.length > 12 ? " …" : ""}</div>
        </div>
        <div style="display:flex;gap:6px;">
          <button class="btn" data-edit="${escHtml(ct.id)}">編輯</button>
          <button class="btn btn-danger" data-del="${escHtml(ct.id)}">刪除</button>
        </div>
      </div>
    `).join("");
    box.querySelectorAll("[data-edit]").forEach((b) => {
      b.onclick = () => {
        const ct = state.customThemes.find((x) => x.id === b.dataset.edit);
        if (!ct) return;
        el("cm-id").value = ct.id;
        el("cm-name").value = ct.name;
        el("cm-desc").value = ct.desc || "";
        el("cm-codes").value = ct.codes.join(", ");
      };
    });
    box.querySelectorAll("[data-del]").forEach((b) => {
      b.onclick = () => {
        state.customThemes = state.customThemes.filter((x) => x.id !== b.dataset.del);
        saveCustomThemes();
        rebuildComputed();
        renderCustomList();
        renderAll();
      };
    });
  }

  /* ================= RENDER COORDINATOR & EVENTS ================= */
  function switchTab(tab) {
    closeTermPopover();
    state.activeTab = tab;
    document.querySelectorAll(".nav-tab").forEach((b) => b.classList.toggle("active", b.dataset.tab === tab));
    ["radar", "treemap", "leaderboard", "quadrant", "glossary"].forEach((t) => {
      el(`view-${t}`).classList.toggle("hidden", t !== tab);
    });
    renderAll();
  }

  function renderAll() {
    if (!state.raw) return;
    state.reverseMatchStock = findStockReverseMatch(state.search.trim());
    el("btn-clear-search").classList.toggle("hidden", !state.search);
    document.querySelectorAll("#lens-seg .seg-btn").forEach((b) => b.classList.toggle("active", b.dataset.lens === state.lens));
    document.querySelectorAll("#track-seg .seg-btn").forEach((b) => b.classList.toggle("active", b.dataset.track === state.track));
    document.querySelectorAll("#horizon-seg .seg-btn").forEach((b) => b.classList.toggle("active", Number(b.dataset.horizon) === state.horizon));
    document.querySelectorAll("#val-horizon-seg .seg-btn").forEach((b) => b.classList.toggle("active", b.dataset.vh === state.valHorizon));
    document.querySelectorAll("#preset-bar .preset-btn").forEach((b) => b.classList.toggle("active", b.dataset.preset === state.lbPreset));
    document.querySelectorAll("#tm-area-seg .seg-btn").forEach((b) => b.classList.toggle("active", b.dataset.tma === state.tmArea));
    document.querySelectorAll("#tm-color-seg .seg-btn").forEach((b) => b.classList.toggle("active", b.dataset.tmc === state.tmColor));
    document.querySelectorAll("#bu-mode-seg .seg-btn").forEach((b) => b.classList.toggle("active", b.dataset.bum === state.buMode));
    document.querySelectorAll("#trend-metric-seg .seg-btn").forEach((b) => b.classList.toggle("active", b.dataset.tm === state.trendMetric));
    if (el("sel-min-stk-turn")) el("sel-min-stk-turn").value = String(state.minStockTurnYi);
    el("lbl-ex2330").classList.toggle("checked", state.ex2330);
    el("lbl-exfin").classList.toggle("checked", state.exFin);
    el("lbl-pure").classList.toggle("checked", state.pureMode);
    el("lbl-quad-sweet").classList.toggle("checked", state.quadSweetOnly);

    renderHeaderAndKpis();
    if (state.activeTab === "radar") renderRadarView();
    else if (state.activeTab === "treemap") renderTreemap();
    else if (state.activeTab === "leaderboard") renderLeaderboard();
    else if (state.activeTab === "quadrant") renderQuadrantView();
    else if (state.activeTab === "glossary") renderGlossary();

    if (state.drawerSectorId) {
      const sec = state.computedSectors.find((s) => s.id === state.drawerSectorId);
      if (sec) renderDrawer(sec);
    }
  }

  function bindEvents() {
    document.querySelectorAll(".nav-tab").forEach((b) => {
      b.onclick = () => switchTab(b.dataset.tab);
    });
    document.querySelectorAll("#lens-seg .seg-btn").forEach((b) => {
      b.onclick = () => {
        const nextLens = b.dataset.lens;
        if (nextLens === state.lens) return;
        state.lens = nextLens;
        if (nextLens === "price") {
          state.tmArea = "momentum";
          state.tmColor = "ew_ret";
          state.buMode = "ret";
          state.lbSortKey = "ew_ret_pct";
          state.lbSortDir = "desc";
          state.trendMetric = "ew_cumret";
          state.drawerSortKey = "rw";
          state.drawerSortDir = "desc";
        } else {
          state.tmArea = "delta";
          state.tmColor = "ret";
          state.buMode = "delta";
          state.lbSortKey = "share_delta_pp";
          state.lbSortDir = "desc";
          state.trendMetric = "share";
          state.drawerSortKey = "turn_yi";
          state.drawerSortDir = "desc";
        }
        renderAll();
      };
    });
    document.querySelectorAll("#track-seg .seg-btn").forEach((b) => {
      b.onclick = () => {
        state.track = b.dataset.track;
        state.lbParent = "";
        state.compareIds = [];
        renderAll();
      };
    });
    document.querySelectorAll("#horizon-seg .seg-btn").forEach((b) => {
      b.onclick = () => { state.horizon = Number(b.dataset.horizon); rebuildComputed(); renderAll(); };
    });
    document.querySelectorAll("#val-horizon-seg .seg-btn").forEach((b) => {
      b.onclick = () => { state.valHorizon = b.dataset.vh; renderAll(); };
    });
    el("chk-ex2330").onchange = (e) => { state.ex2330 = e.target.checked; rebuildComputed(); renderAll(); };
    el("chk-exfin").onchange = (e) => { state.exFin = e.target.checked; rebuildComputed(); renderAll(); };
    el("chk-pure").onchange = (e) => { state.pureMode = e.target.checked; rebuildComputed(); renderAll(); };
    el("sel-min-stk-turn").onchange = (e) => { state.minStockTurnYi = Number(e.target.value); rebuildComputed(); renderAll(); };

    let searchTimer = null;
    el("global-search").oninput = (e) => {
      state.search = e.target.value;
      clearTimeout(searchTimer);
      searchTimer = setTimeout(() => renderAll(), 120);
    };
    el("btn-clear-search").onclick = () => {
      state.search = "";
      el("global-search").value = "";
      renderAll();
    };

    document.querySelectorAll("#bu-mode-seg .seg-btn").forEach((b) => {
      b.onclick = () => {
        state.buMode = b.dataset.bum;
        document.querySelectorAll("#bu-mode-seg .seg-btn").forEach((x) => x.classList.toggle("active", x === b));
        renderBottomUpSection();
      };
    });
    document.querySelectorAll("#tm-area-seg .seg-btn").forEach((b) => {
      b.onclick = () => {
        state.tmArea = b.dataset.tma;
        document.querySelectorAll("#tm-area-seg .seg-btn").forEach((x) => x.classList.toggle("active", x === b));
        renderTreemap();
      };
    });
    document.querySelectorAll("#tm-group-seg .seg-btn").forEach((b) => {
      b.onclick = () => {
        state.tmGroup = b.dataset.tmg;
        document.querySelectorAll("#tm-group-seg .seg-btn").forEach((x) => x.classList.toggle("active", x === b));
        renderTreemap();
      };
    });
    document.querySelectorAll("#tm-color-seg .seg-btn").forEach((b) => {
      b.onclick = () => {
        state.tmColor = b.dataset.tmc;
        document.querySelectorAll("#tm-color-seg .seg-btn").forEach((x) => x.classList.toggle("active", x === b));
        renderTreemap();
      };
    });

    el("sel-parent-filter").onchange = (e) => { state.lbParent = e.target.value; renderLeaderboard(); };
    document.querySelectorAll("#preset-bar .preset-btn").forEach((b) => {
      b.onclick = () => { state.lbPreset = b.dataset.preset; renderAll(); };
    });
    el("btn-export-csv").onclick = exportLeaderboardCsv;
    el("lb-table").querySelectorAll("thead th[data-sort]").forEach((th) => {
      th.onclick = () => {
        const k = th.dataset.sort;
        if (k === "rank") return;
        if (state.lbSortKey === k) state.lbSortDir = state.lbSortDir === "desc" ? "asc" : "desc";
        else { state.lbSortKey = k; state.lbSortDir = k === "name" ? "asc" : "desc"; }
        renderLeaderboard();
      };
    });

    document.querySelectorAll("#quad-filter-bar .preset-btn").forEach((b) => {
      b.onclick = () => {
        state.quadFilter = b.dataset.qf;
        document.querySelectorAll("#quad-filter-bar .preset-btn").forEach((x) => x.classList.toggle("active", x === b));
        renderQuadrantView();
      };
    });
    el("chk-quad-sweet").onchange = (e) => { state.quadSweetOnly = e.target.checked; renderAll(); };
    el("btn-quad-top3").onclick = () => {
      state.compareIds = [];
      ensureDefaultCompare();
      renderQuadrantView();
    };
    el("btn-quad-clear").onclick = () => { state.compareIds = []; renderQuadrantView(); };
    document.querySelectorAll("#trend-metric-seg .seg-btn").forEach((b) => {
      b.onclick = () => {
        state.trendMetric = b.dataset.tm;
        document.querySelectorAll("#trend-metric-seg .seg-btn").forEach((x) => x.classList.toggle("active", x === b));
        renderTrendChart();
      };
    });
    document.querySelectorAll("#trend-days-seg .seg-btn").forEach((b) => {
      b.onclick = () => {
        state.trendDays = Number(b.dataset.td);
        document.querySelectorAll("#trend-days-seg .seg-btn").forEach((x) => x.classList.toggle("active", x === b));
        renderTrendChart();
      };
    });

    el("glossary-search").oninput = renderGlossary;

    // Drawer events
    el("drawer-close").onclick = closeDrawer;
    el("drawer-backdrop").onclick = (e) => { if (e.target === el("drawer-backdrop")) closeDrawer(); };
    document.querySelectorAll("#drawer-filter-bar .preset-btn").forEach((b) => {
      b.onclick = () => {
        state.drawerFilter = b.dataset.df;
        document.querySelectorAll("#drawer-filter-bar .preset-btn").forEach((x) => x.classList.toggle("active", x === b));
        const sec = state.computedSectors.find((s) => s.id === state.drawerSectorId);
        if (sec) renderDrawer(sec);
      };
    });
    el("drawer-table").querySelectorAll("thead th[data-dsort]").forEach((th) => {
      th.onclick = () => {
        const k = th.dataset.dsort;
        const w = state.horizon;
        const effCur = state.drawerSortKey === "rw" ? (w === 1 ? "r1" : w === 3 ? "r3" : w === 5 ? "r5" : "r20") : state.drawerSortKey;
        if (effCur === k) state.drawerSortDir = state.drawerSortDir === "desc" ? "asc" : "desc";
        else { state.drawerSortKey = k; state.drawerSortDir = k === "id" ? "asc" : "desc"; }
        const sec = state.computedSectors.find((s) => s.id === state.drawerSectorId);
        if (sec) renderDrawer(sec);
      };
    });

    // Custom Theme Modal events
    el("btn-manage-custom").onclick = openCustomModal;
    el("custom-modal-close").onclick = () => el("custom-modal-backdrop").classList.add("hidden");
    el("custom-modal-backdrop").onclick = (e) => { if (e.target === el("custom-modal-backdrop")) el("custom-modal-backdrop").classList.add("hidden"); };
    el("cm-reset").onclick = () => {
      el("cm-id").value = ""; el("cm-name").value = ""; el("cm-desc").value = ""; el("cm-codes").value = ""; el("cm-msg").textContent = "";
    };
    el("cm-save").onclick = () => {
      const name = el("cm-name").value.trim();
      const desc = el("cm-desc").value.trim();
      const codes = [...new Set((el("cm-codes").value.match(/[1-9]\d{3}/g) || []))];
      const valid = codes.filter((c) => state.raw && state.raw.stocks[c]);
      if (!name) { el("cm-msg").textContent = "請輸入族群名稱"; return; }
      if (!valid.length) { el("cm-msg").textContent = "找不到有效的台股 4 碼代號"; return; }
      const editId = el("cm-id").value.trim();
      if (editId) {
        const idx = state.customThemes.findIndex((x) => x.id === editId);
        if (idx >= 0) state.customThemes[idx] = { id: editId, name, desc, codes: valid };
      } else {
        state.customThemes.push({ id: `custom_${Date.now()}`, name, desc, codes: valid });
      }
      saveCustomThemes();
      rebuildComputed();
      state.track = "custom";
      renderCustomList();
      renderAll();
      el("cm-msg").textContent = `已儲存「${name}」（有效成分股 ${valid.length} 檔）`;
      el("cm-id").value = ""; el("cm-name").value = ""; el("cm-desc").value = ""; el("cm-codes").value = "";
    };
    el("cm-export").onclick = () => {
      const blob = new Blob([JSON.stringify(state.customThemes, null, 2)], { type: "application/json" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = "tw_sector_flow_custom_themes.json";
      a.click();
      URL.revokeObjectURL(a.href);
    };
    el("cm-import").onchange = (e) => {
      const f = e.target.files[0];
      if (!f) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const arr = JSON.parse(String(reader.result));
          if (!Array.isArray(arr)) throw new Error("格式錯誤");
          state.customThemes = arr.filter((x) => x && x.name && Array.isArray(x.codes)).map((x) => ({
            id: x.id || `custom_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            name: String(x.name),
            desc: String(x.desc || ""),
            codes: [...new Set(x.codes.map(String).filter((c) => /^[1-9]\d{3}$/.test(c)))],
          }));
          saveCustomThemes();
          rebuildComputed();
          renderCustomList();
          renderAll();
          el("cm-msg").textContent = `已匯入 ${state.customThemes.length} 個自訂族群`;
        } catch (err) {
          el("cm-msg").textContent = `匯入失敗：${err.message}`;
        }
      };
      reader.readAsText(f);
    };

    // Capture-phase delegation for instant click-to-explain term popovers
    document.addEventListener("click", (e) => {
      const pop = el("term-popover");
      const target = e.target && e.target.closest ? e.target : (e.target && e.target.parentElement ? e.target.parentElement : null);
      if (!target) return;

      if (target.closest("[data-goto-glossary]")) {
        e.preventDefault();
        e.stopPropagation();
        closeTermPopover();
        closeDrawer();
        switchTab("glossary");
        return;
      }
      if (target.closest(".tp-close")) {
        e.preventDefault();
        e.stopPropagation();
        closeTermPopover();
        return;
      }
      const termEl = target.closest("[data-term]");
      if (termEl) {
        e.preventDefault();
        e.stopPropagation();
        const key = termEl.dataset.term;
        if (pop && pop.contains(termEl)) {
          if (termPopState.anchorEl) openTermPopover(termPopState.anchorEl, key, "");
        } else if (pop && !pop.classList.contains("hidden") && termPopState.anchorEl === termEl && termPopState.key === key) {
          closeTermPopover();
        } else {
          openTermPopover(termEl, key, termEl.dataset.termNote || "");
        }
        return;
      }
      if (pop && !pop.classList.contains("hidden") && !pop.contains(target)) {
        closeTermPopover();
      }
    }, true);

    window.addEventListener("resize", () => {
      closeTermPopover();
      if (state.activeTab === "treemap" && state.raw) renderTreemap();
    });
    window.addEventListener("scroll", () => {
      const pop = el("term-popover");
      if (pop && !pop.classList.contains("hidden") && Math.abs(window.scrollY - termPopState.winScrollY) > 30) {
        closeTermPopover();
      }
    }, { passive: true });
    const drawerBodyEl = document.querySelector(".drawer-body");
    if (drawerBodyEl) {
      drawerBodyEl.addEventListener("scroll", () => {
        const pop = el("term-popover");
        if (pop && !pop.classList.contains("hidden") && Math.abs(drawerBodyEl.scrollTop - termPopState.drawerScrollY) > 30) {
          closeTermPopover();
        }
      }, { passive: true });
    }
    document.addEventListener("keydown", (e) => {
      if ((e.key === "Enter" || e.key === " ") && e.target && e.target.classList && e.target.classList.contains("term-q")) {
        e.preventDefault();
        e.stopPropagation();
        openTermPopover(e.target, e.target.dataset.term, e.target.dataset.termNote || "");
        return;
      }
      if (e.key === "Escape") {
        const pop = el("term-popover");
        if (pop && !pop.classList.contains("hidden")) closeTermPopover();
        else if (!el("custom-modal-backdrop").classList.contains("hidden")) el("custom-modal-backdrop").classList.add("hidden");
        else if (!el("drawer-backdrop").classList.contains("hidden")) closeDrawer();
      }
    });
  }

  async function init() {
    state.customThemes = loadCustomThemes();
    bindEvents();
    try {
      const res = await fetch("/api/data");
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      state.raw = data;
      state.valHorizon = data.meta.recommended_horizon || "curr";
      state.minStockTurnYi = data.meta.default_min_stk_turn_yi != null ? data.meta.default_min_stk_turn_yi : 0.3;
      if (el("sel-min-stk-turn")) el("sel-min-stk-turn").value = String(state.minStockTurnYi);
      rebuildComputed();
      renderAll();
    } catch (err) {
      const msg = `<div class="empty-box">資料載入失敗：${escHtml(err.message)}</div>`;
      if (el("radar-col-main-body")) el("radar-col-main-body").innerHTML = msg;
      if (el("treemap-container")) el("treemap-container").innerHTML = msg;
    }
  }

  init();
})();
