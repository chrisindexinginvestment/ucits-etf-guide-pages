// 組合健檢：純計算函數 + 頁面綁定。
// 分類按 data/etfs.json 實際欄位：category、marketTags、marketScope。
// 注意 marketTags 分唔到「已發展包括美國」同「美國本身」（兩者都係
// developed + usa），所以美國／歐洲範圍要睇 marketScope 開頭。

function healthScopeClass(etf) {
  if (!etf) return "unknown";
  const tags = etf.marketTags || [];
  const scope = etf.marketScope || "";
  if (etf.category === "bond") {
    if (scope.includes("全球投資級")) return "bond-global-agg";
    if (scope.includes("美國國庫")) return "bond-us-treasury";
    if (scope.includes("G7")) return "bond-g7";
    return "bond-other";
  }
  if (scope.startsWith("美國")) return "us-only";
  if (scope.startsWith("歐洲")) return "europe";
  if (tags.includes("ex-usa")) return "developed-ex-us";
  if (tags.length === 1 && tags[0] === "emerging") return "emerging-only";
  if (tags.includes("developed") && tags.includes("emerging") && tags.includes("usa")) return "global";
  if (tags.includes("developed") && tags.includes("usa")) return "developed-incl-us";
  if (tags.includes("developed") && tags.includes("emerging")) return "developed-emerging";
  return "other";
}

const HEALTH_SCOPE_LABELS = {
  global: "全球（已發展 + 新興，包括美國）",
  "developed-incl-us": "已發展市場（包括美國）",
  "us-only": "美國",
  "emerging-only": "新興市場",
  "developed-ex-us": "已發展市場（不包括美國）",
  europe: "歐洲已發展市場",
  "developed-emerging": "已發展 + 新興市場",
  "bond-global-agg": "全球投資級債券",
  "bond-us-treasury": "美國國庫債券",
  "bond-g7": "G7 政府債券",
  "bond-other": "其他債券",
  other: "其他",
  unknown: "未知",
};

// 股票市值加權基金之間嘅範圍包含關係：[較闊, 較窄, 說明]
// 因子基金（category = factor）係刻意傾斜，唔入呢個警告，
// 只會喺 factor tilt 佔比度反映；槓桿基金另行提示。
const HEALTH_EQUITY_OVERLAP_PAIRS = [
  ["global", "developed-incl-us", "全球基金已經包括已發展市場部分"],
  ["global", "us-only", "全球基金已經包括美國部分"],
  ["global", "emerging-only", "全球基金已經包括新興市場部分"],
  ["global", "developed-ex-us", "全球基金已經包括已發展（不包括美國）部分"],
  ["global", "europe", "全球基金已經包括歐洲部分"],
  ["developed-incl-us", "us-only", "已發展市場基金已經包括美國部分"],
  ["developed-incl-us", "developed-ex-us", "已發展（包括美國）基金已經包括已發展（不包括美國）部分"],
  ["developed-incl-us", "europe", "已發展市場基金已經包括歐洲部分"],
  ["developed-ex-us", "europe", "已發展（不包括美國）基金已經包括歐洲部分"],
];

function healthOverlapWarnings(holdings) {
  // holdings: [{ ticker, weightPct, etf }]，weightPct > 0，ticker 已合併。
  const warnings = [];
  const broadEquity = holdings.filter((holding) => holding.etf.category === "market-cap");
  for (let i = 0; i < broadEquity.length; i += 1) {
    for (let j = i + 1; j < broadEquity.length; j += 1) {
      const a = broadEquity[i];
      const b = broadEquity[j];
      const classA = healthScopeClass(a.etf);
      const classB = healthScopeClass(b.etf);
      if (classA === classB && classA !== "other") {
        warnings.push({
          rule: "same-scope",
          tickers: [a.ticker, b.ticker],
          message: `${a.ticker} 同 ${b.ticker} 都係${HEALTH_SCOPE_LABELS[classA]}市值加權基金，範圍重複；持有兩隻唔會增加分散，只係將同一範圍拆開。`,
        });
        continue;
      }
      const pair = HEALTH_EQUITY_OVERLAP_PAIRS.find(([wide, narrow]) => (
        (classA === wide && classB === narrow) || (classA === narrow && classB === wide)
      ));
      if (pair) {
        const wideHolding = classA === pair[0] ? a : b;
        const narrowHolding = classA === pair[0] ? b : a;
        warnings.push({
          rule: `${pair[0]}-contains-${pair[1]}`,
          tickers: [wideHolding.ticker, narrowHolding.ticker],
          message: `${wideHolding.ticker}（${HEALTH_SCOPE_LABELS[pair[0]]}）同 ${narrowHolding.ticker}（${HEALTH_SCOPE_LABELS[pair[1]]}）重疊：${pair[2]}，同時持有會令${HEALTH_SCOPE_LABELS[pair[1]]}被重複加權。`,
        });
      }
    }
  }

  const bonds = holdings.filter((holding) => holding.etf.category === "bond");
  for (let i = 0; i < bonds.length; i += 1) {
    for (let j = i + 1; j < bonds.length; j += 1) {
      const a = bonds[i];
      const b = bonds[j];
      const classA = healthScopeClass(a.etf);
      const classB = healthScopeClass(b.etf);
      const pairKey = [classA, classB].sort().join("+");
      if (pairKey === "bond-global-agg+bond-us-treasury" || pairKey === "bond-g7+bond-global-agg") {
        warnings.push({
          rule: "bond-global-contains-regional",
          tickers: [a.ticker, b.ticker],
          message: `${a.ticker} 同 ${b.ticker} 債券範圍重疊：全球投資級債券已經包括美國／G7 政府債部分，同時持有會重複加權嗰部分。`,
        });
      } else if (classA === classB
        && (a.etf.maturityRange || null) === (b.etf.maturityRange || null)) {
        warnings.push({
          rule: "bond-same-scope-maturity",
          tickers: [a.ticker, b.ticker],
          message: `${a.ticker} 同 ${b.ticker} 都係${HEALTH_SCOPE_LABELS[classA]}${a.etf.maturityRange ? `（${a.etf.maturityRange}）` : ""}，範圍同年期相同，持有兩隻唔會增加分散。`,
        });
      }
    }
  }

  for (const holding of holdings) {
    if (holding.etf.category === "leveraged") {
      warnings.push({
        rule: "leveraged-holding",
        tickers: [holding.ticker],
        message: `${holding.ticker} 係槓桿 ETF（每日重置），唔適合作長期核心持倉直接同其他基金用權重比較；健檢數字只按名義權重計算。`,
      });
    }
  }
  return warnings;
}

function healthEstimate(rows, etfsByTicker, quotes) {
  const usable = (rows || []).filter((row) => row && row.ticker);
  if (!usable.length) return { ok: false, reason: "empty" };
  const unknown = usable.filter((row) => !etfsByTicker.has(row.ticker)).map((row) => row.ticker);
  if (unknown.length) return { ok: false, reason: "unknown", unknown };
  if (usable.some((row) => !Number.isFinite(row.weightPct) || row.weightPct < 0)) {
    return { ok: false, reason: "invalid" };
  }

  const warnings = [];
  const merged = new Map();
  for (const row of usable) {
    if (merged.has(row.ticker)) {
      warnings.push({
        rule: "duplicate-ticker",
        tickers: [row.ticker],
        message: `${row.ticker} 出現多過一行，已合併權重計算。`,
      });
    }
    merged.set(row.ticker, (merged.get(row.ticker) || 0) + row.weightPct);
  }
  const holdings = [...merged.entries()]
    .filter(([, weightPct]) => weightPct > 0)
    .map(([ticker, weightPct]) => ({ ticker, weightPct, etf: etfsByTicker.get(ticker) }));
  const totalWeight = holdings.reduce((sum, holding) => sum + holding.weightPct, 0);
  if (totalWeight <= 0) return { ok: false, reason: "empty" };
  const weightOk = Math.abs(totalWeight - 100) <= 0.01;
  if (!weightOk) {
    warnings.push({
      rule: "weight-not-100",
      tickers: [],
      message: `權重加埋係 ${totalWeight.toFixed(2)}%，唔係 100%；下面數字已按總權重正規化（即當 ${totalWeight.toFixed(2)}% 係成個組合）計算，請核對係咪漏咗持倉或者現金。`,
    });
  }
  const share = (holding) => holding.weightPct / totalWeight;

  const weightedTerPct = holdings.reduce(
    (sum, holding) => sum + share(holding) * (Number.isFinite(holding.etf.ter) ? holding.etf.ter : 0),
    0,
  );
  let spreadWeight = 0;
  let weightedSpreadPct = 0;
  for (const holding of holdings) {
    const spread = quotes?.[holding.ticker]?.spreadPct;
    if (Number.isFinite(spread)) {
      spreadWeight += share(holding);
      weightedSpreadPct += share(holding) * spread;
    }
  }
  weightedSpreadPct = spreadWeight > 0 ? weightedSpreadPct / spreadWeight : null;

  const pctOf = (predicate) => holdings
    .filter(predicate)
    .reduce((sum, holding) => sum + share(holding) * 100, 0);
  const bondPct = pctOf((holding) => holding.etf.category === "bond");
  const leveragedPct = pctOf((holding) => holding.etf.category === "leveraged");
  const equityPct = 100 - bondPct;
  const factorPct = pctOf((holding) => holding.etf.category === "factor");
  const factorOfEquityPct = equityPct > 0 ? (factorPct / equityPct) * 100 : null;

  const bondHoldings = holdings.filter((holding) => holding.etf.category === "bond");
  const bondWeight = bondHoldings.reduce((sum, holding) => sum + holding.weightPct, 0);
  let durationWeight = 0;
  let weightedDuration = 0;
  for (const holding of bondHoldings) {
    const duration = holding.etf.effectiveDurationYears;
    if (Number.isFinite(duration)) {
      durationWeight += holding.weightPct;
      weightedDuration += holding.weightPct * duration;
    }
  }
  const bondDurationYears = durationWeight > 0 ? weightedDuration / durationWeight : null;
  const durationCoveragePct = bondWeight > 0 ? (durationWeight / bondWeight) * 100 : null;

  const maxHolding = holdings.reduce((best, holding) => (
    !best || holding.weightPct > best.weightPct ? holding : best
  ), null);

  warnings.push(...healthOverlapWarnings(holdings));

  return {
    ok: true,
    totalWeight,
    weightOk,
    holdings: holdings.map((holding) => ({
      ticker: holding.ticker,
      weightPct: holding.weightPct,
      normalizedPct: share(holding) * 100,
      scopeClass: healthScopeClass(holding.etf),
      category: holding.etf.category,
    })),
    weightedTerPct,
    weightedSpreadPct,
    spreadCoveragePct: spreadWeight * 100,
    equityPct,
    bondPct,
    leveragedPct,
    factorPct,
    factorOfEquityPct,
    bondDurationYears,
    durationCoveragePct,
    maxHolding: maxHolding
      ? { ticker: maxHolding.ticker, normalizedPct: share(maxHolding) * 100 }
      : null,
    warnings,
  };
}

function healthEscape(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  }[char]));
}

function healthInit() {
  const legsElement = document.querySelector("#health-legs");
  const resultElement = document.querySelector("#health-result");
  const addButton = document.querySelector("#health-add");
  const noteElement = document.querySelector("#health-data-note");
  if (!legsElement || !resultElement) return;

  let etfs = [];
  let etfsByTicker = new Map();
  let quotes = {};
  let rows = [
    { ticker: "VWRA", weight: "70" },
    { ticker: "AGGG", weight: "30" },
  ];

  const optionsHtml = (selected) => etfs.map((etf) => (
    `<option value="${healthEscape(etf.ticker)}"${etf.ticker === selected ? " selected" : ""}>`
    + `${healthEscape(etf.ticker)}｜${healthEscape(etf.marketScope)}｜TER ${Number.isFinite(etf.ter) ? `${etf.ter.toFixed(2)}%` : "待核實"}</option>`
  )).join("");

  const render = (rebuild = true) => {
    if (rebuild) {
      legsElement.innerHTML = rows.map((row, index) => `<div class="tool-leg">
        <label>ETF<select data-index="${index}" data-field="ticker">${optionsHtml(row.ticker)}</select></label>
        <label>權重 %<input data-index="${index}" data-field="weight" type="number" min="0" step="1" value="${healthEscape(row.weight)}"></label>
        ${rows.length > 1 ? `<button type="button" class="filter-reset" data-remove="${index}">移除</button>` : ""}
      </div>`).join("");
    }
    if (!etfs.length) {
      resultElement.innerHTML = `<p class="calc-message">基金清單載入中…</p>`;
      return;
    }
    const estimate = healthEstimate(
      rows.map((row) => ({
        ticker: row.ticker,
        weightPct: row.weight.trim() === "" ? NaN : Number(row.weight),
      })),
      etfsByTicker,
      quotes,
    );
    if (!estimate.ok) {
      resultElement.innerHTML = `<p class="calc-message">請為每一行揀 ETF 並填寫權重（唔可以係負數）。</p>`;
      return;
    }
    const pct = (value, digits = 2) => (Number.isFinite(value) ? `${value.toFixed(digits)}%` : "—");
    const figures = [
      ["加權 TER", pct(estimate.weightedTerPct, 3)],
      ["加權差價（快照）", estimate.weightedSpreadPct === null
        ? "未有快照"
        : `${pct(estimate.weightedSpreadPct, 3)}（覆蓋 ${pct(estimate.spreadCoveragePct, 0)} 權重）`],
      ["股／債比例", `股 ${pct(estimate.equityPct, 1)} ／ 債 ${pct(estimate.bondPct, 1)}${estimate.leveragedPct > 0 ? `（含槓桿 ${pct(estimate.leveragedPct, 1)}）` : ""}`],
      ["債券加權 duration", estimate.bondPct <= 0
        ? "冇債券持倉"
        : estimate.bondDurationYears === null
          ? "duration 資料未齊"
          : `${estimate.bondDurationYears.toFixed(2)} 年（覆蓋 ${pct(estimate.durationCoveragePct, 0)} 債券權重）`],
      ["Factor tilt 佔比", `${pct(estimate.factorPct, 1)}（佔股票部分 ${estimate.factorOfEquityPct === null ? "—" : pct(estimate.factorOfEquityPct, 1)}）`],
      ["最大單一持倉", estimate.maxHolding
        ? `${estimate.maxHolding.ticker} ${pct(estimate.maxHolding.normalizedPct, 1)}`
        : "—"],
    ];
    const warningsHtml = estimate.warnings.length
      ? `<h3>提示同重疊警告</h3><ul class="risk-notes">${estimate.warnings.map((warning) => (
        `<li>${healthEscape(warning.message)}</li>`
      )).join("")}</ul>`
      : `<p>冇偵測到範圍重疊警告。因子基金同核心基金重疊係刻意傾斜，唔會喺度警告，只反映喺 factor tilt 佔比。</p>`;
    resultElement.innerHTML = `<dl class="calc-figures">${figures.map(([label, value]) => (
      `<div><dt>${label}</dt><dd>${healthEscape(value)}</dd></div>`
    )).join("")}</dl>${warningsHtml}`;
  };

  legsElement.addEventListener("input", (event) => {
    const index = Number(event.target.dataset.index);
    const field = event.target.dataset.field;
    if (!Number.isInteger(index) || !rows[index] || !field) return;
    rows[index][field] = event.target.value;
    render(false);
  });
  legsElement.addEventListener("change", (event) => {
    const index = Number(event.target.dataset.index);
    const field = event.target.dataset.field;
    if (Number.isInteger(index) && rows[index] && field) rows[index][field] = event.target.value;
    render(false);
  });
  legsElement.addEventListener("click", (event) => {
    const remove = event.target.dataset.remove;
    if (remove === undefined) return;
    rows.splice(Number(remove), 1);
    render(true);
  });
  addButton?.addEventListener("click", () => {
    rows.push({ ticker: etfs[0]?.ticker || "", weight: "0" });
    render(true);
  });

  const load = async () => {
    try {
      const [etfData, market] = await Promise.all([
        fetch("./data/etfs.json").then((response) => response.json()),
        fetch("./data/market-data.json").then((response) => response.json()),
      ]);
      etfs = etfData;
      etfsByTicker = new Map(etfs.map((etf) => [etf.ticker, etf]));
      quotes = market.quotes || {};
      rows = rows.map((row) => (etfsByTicker.has(row.ticker) ? row : { ...row, ticker: etfs[0].ticker }));
      if (noteElement && market.updatedAt) {
        noteElement.textContent = `差價係快照數值（${market.updatedAt}，延遲報價），只作估算；duration 用 effectiveDurationYears，有幾隻債券基金未有呢個欄位，覆蓋率會一併顯示。`;
      }
    } catch (error) {
      if (noteElement) noteElement.textContent = "基金清單載入失敗，請重新整理頁面再試。";
    }
    render(true);
  };

  render(true);
  load();
}

if (typeof document !== "undefined") {
  healthInit();
}
