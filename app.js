const ETFS_URL = "./data/etfs.json";
const QUOTES_URL = "./data/market-data.json";
const PERFORMANCE_URL = "./data/performance.json";
const LOW_LIQUIDITY_THRESHOLD_USD = 10_000;
const MAX_COMPARE = 3;
const TIGHT_SPREAD_BPS = 5;
const SORT_COLUMNS = [
  ["aum", "sort-aum"],
  ["spread", "sort-spread"],
  ["ter", "sort-ter"],
  ["inception", "sort-inception"],
  ["oneYear", "sort-one-year"],
  ["threeYear", "sort-three-year"],
  ["fiveYear", "sort-five-year"],
];

const rowsElement = document.querySelector("#etf-rows");
const searchElement = document.querySelector("#search");
const emptyStateElement = document.querySelector("#empty-state");
const quoteStatusElement = document.querySelector("#quote-status");
const quoteUpdatedElement = document.querySelector("#quote-updated");
const quoteSnapshotDateElement = document.querySelector("#quote-snapshot-date");
const dataDateElement = document.querySelector("#data-date");
const sourceLinksElement = document.querySelector("#source-links");
const categoryFilter = document.querySelector("#category-filter");
const marketFilter = document.querySelector("#market-filter");
const replicationFilter = document.querySelector("#replication-filter");
const factorFilter = document.querySelector("#factor-filter");
const issuerFilter = document.querySelector("#issuer-filter");
const incomeFilter = document.querySelector("#income-filter");
const tightSpreadFilter = document.querySelector("#tight-spread-filter");
const hideLowLiquidityFilter = document.querySelector("#hide-low-liquidity-filter");
const filterCountElement = document.querySelector("#filter-count");
const quoteFilterNote = document.querySelector("#quote-filter-note");
const comparisonPanel = document.querySelector("#comparison-panel");
const comparisonSummary = document.querySelector("#comparison-summary");
const comparisonHead = document.querySelector("#comparison-head");
const comparisonBody = document.querySelector("#comparison-body");
const compareLimitElement = document.querySelector("#compare-limit");
const clearComparisonButton = document.querySelector("#clear-comparison");
const etfTable = document.querySelector("#etf-table");
const cardsElement = document.querySelector("#etf-cards");
const comparisonCards = document.querySelector("#comparison-cards");
const mobileSort = document.querySelector("#mobile-sort");

const comparisonTickers = [];
let compareLimitMessage = "";
let sortKey = null;
let sortDirection = null;

const FACTOR_LABELS = {
  size: "規模（SMB）",
  value: "價值（HML）",
  profitability: "盈利能力（RMW）",
  investment: "投資（CMA）",
  momentum: "動能（Carhart UMD）",
  "low-volatility": "低波動（非 FF3/5）",
};

const ACCUMULATING_INCOME = /(?:\bacc\b|accumulat(?:ion|ing)|capitalisation|\b1c\b)/i;
const DISTRIBUTING_INCOME = /(?:\bdist\b|distributing|distribution|\b1d\b)/i;

const formatMoney = (value, currency = "USD", maximumFractionDigits = 0) => {
  if (value === null || value === undefined) return null;
  return new Intl.NumberFormat("en-GB", {
    style: "currency",
    currency,
    minimumFractionDigits: maximumFractionDigits > 0 ? Math.min(2, maximumFractionDigits) : 0,
    maximumFractionDigits,
  }).format(value);
};

const formatDate = (value) => {
  if (!value) return null;
  const date = new Date(`${value}T00:00:00`);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("zh-HK", {
    year: "numeric",
    month: "short",
    day: "numeric",
    timeZone: "Asia/Hong_Kong",
  }).format(date);
};

const formatQuoteTime = (value) => {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return new Intl.DateTimeFormat("zh-HK", {
    dateStyle: "medium",
    timeStyle: "medium",
    timeZone: "Asia/Hong_Kong",
  }).format(date);
};

const hongKongDayKey = (value) => {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Hong_Kong",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
};

const formatDayKey = (dayKey) => {
  const [year, month, day] = dayKey.split("-");
  return `${Number(year)}年${Number(month)}月${Number(day)}日`;
};

const escapeHtml = (value) => String(value).replace(/[&<>"']/g, (char) => ({
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
}[char]));

const displayValue = (value, label = "待更新") =>
  value === null || value === undefined || value === "" ? `<span class="pending">${label}</span>` : value;

const criterionCheck = (label) =>
  `<span class="criterion-check" role="img" aria-label="${label}" title="${label}">✓</span>`;

const incomeClass = (etf) => {
  const incomeTreatment = etf.incomeTreatment || "";
  if (ACCUMULATING_INCOME.test(incomeTreatment)) return "accumulating";
  if (DISTRIBUTING_INCOME.test(incomeTreatment)) return "distributing";
  return "unknown";
};

const incomeTreatmentMarkup = (etf) => {
  const income = incomeClass(etf);
  if (income === "accumulating") return `<span class="data-main">累積型</span>`;
  if (income === "distributing") return `<span class="data-main">派息型</span>`;
  return `<span class="pending">待核實</span>`;
};

const factorMarkup = (etf) => {
  const factors = (etf.factorTags || []).map((factor) =>
    `<span class="factor-pill">${FACTOR_LABELS[factor] || factor}</span>`,
  ).join("");
  const note = etf.factorNote ? `<span class="data-sub">${etf.factorNote}</span>` : "";
  return factors || note ? `${factors}${note}` : `<span class="pending">不適用</span>`;
};

const quoteMarkup = (quote, fallbackUpdatedAt) => {
  if (!quote || quote.bidUsd === null || quote.bidUsd === undefined || quote.askUsd === null || quote.askUsd === undefined) {
    const message = quote && quote.currency !== "USD" ? "等待 FX 換算" : "未有快照";
    return `<span class="pending">${message}</span>`;
  }
  const bid = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 2, maximumFractionDigits: 4 }).format(quote.bidUsd);
  const ask = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 2, maximumFractionDigits: 4 }).format(quote.askUsd);
  const spread = quote.spreadPct === null || quote.spreadPct === undefined || quote.spreadUsd === null
    ? ""
    : `<span class="spread-pill">差 ${formatMoney(quote.spreadUsd, "USD", 4)} · ${Number.isFinite(quote.spreadBps) ? quote.spreadBps.toFixed(1) : "—"} bps · ${quote.spreadPct.toFixed(3)}%${Number.isFinite(quote.spreadBps) && quote.spreadBps <= TIGHT_SPREAD_BPS ? criterionCheck("買賣差價不高於 5 bps") : ""}</span>`;
  const quoteTimestamp = formatQuoteTime(quote.updatedAt || fallbackUpdatedAt);
  const quoteDate = quoteTimestamp ? `<span class="data-sub">報價：${quoteTimestamp}（香港時間）</span>` : "";
  const liquidity = quote.liquidityStatus === "low"
    ? `<span class="liquidity-warning" title="IB 頂層 bid/ask 較小一側掛單金額低於 US$${LOW_LIQUIDITY_THRESHOLD_USD.toLocaleString()} 門檻"><span aria-hidden="true">⚠</span> IB 流動性偏低</span>`
    : quote.liquidityCheckedAt && quote.liquidityStatus !== "adequate"
      ? `<span class="liquidity-unknown">IB 未提供完整 size，流動性待核實 <span class="data-sub">size 檢查 ${formatQuoteTime(quote.liquidityCheckedAt)}（香港時間）</span></span>`
      : "";
  return `<span class="quote-values"><span>B ${bid}</span><span>A ${ask}</span></span>${spread}${liquidity}${quoteDate}`;
};

const aumUsdMillions = (etf, fxRates) => {
  const aumFx = etf.aumReportedCurrency === "USD"
    ? 1
    : fxRates[`${etf.aumReportedCurrency}USD`]?.mid;
  if (etf.aumReportedM === null || etf.aumReportedM === undefined || !aumFx) return null;
  return etf.aumReportedM * aumFx;
};

const aumMarkup = (etf, fxRates) => {
  const aumFx = etf.aumReportedCurrency === "USD"
    ? 1
    : fxRates[`${etf.aumReportedCurrency}USD`]?.mid;
  const aumUsdM = aumUsdMillions(etf, fxRates);
  const aumBillions = aumUsdM === null ? null : aumUsdM / 1000;
  const aum = aumUsdM === null
    ? null
    : `${aumBillions < 0.005 ? `$${aumUsdM.toFixed(2)}m` : `$${aumBillions.toFixed(2)}bn`}${etf.aumReportedCurrency !== "USD" ? ` <span class="data-sub">按 ${etf.aumReportedCurrency}/USD ${aumFx.toFixed(4)} 換算</span>` : ""}`;
  const aumCheck = aumUsdM > 1000 ? criterionCheck("資產規模超過 US$1bn") : "";
  const aumScope = etf.aumScope === "fund" ? "整隻基金" : "文件 AUM（未分份額類別）";
  return `<span class="data-main">${displayValue(aum, etf.aumReportedM === null ? "待核實" : "等待 FX 換算")}${aumCheck}</span>${aum ? `<span class="data-sub">${aumScope} · 截至 ${etf.aumAsOf || "日期待核實"}</span>` : ""}${etf.aumNote ? `<span class="data-sub">${etf.aumNote}</span>` : ""}`;
};

const durationMarkup = (etf) => {
  const useAverageDuration = !Number.isFinite(etf.effectiveDurationYears)
    && Number.isFinite(etf.reportedDurationYears)
    && etf.reportedDurationLabel?.startsWith("Average duration");
  const durationYears = useAverageDuration ? etf.reportedDurationYears : etf.effectiveDurationYears;
  const durationAsOf = useAverageDuration ? etf.reportedDurationAsOf : etf.durationAsOf;
  if (etf.category !== "bond") return `<span class="pending">—</span>`;
  if (!Number.isFinite(durationYears)) {
    return `<span class="pending">待核實</span>${etf.maturityRange ? `<span class="data-sub">指數到期範圍：${etf.maturityRange}</span>` : ""}`;
  }
  return `<span class="data-main">${durationYears.toFixed(2)} 年${useAverageDuration ? `<span aria-label="平均存續期，非有效存續期" title="平均存續期，非有效存續期">*</span>` : ""}</span>${useAverageDuration ? `<span class="data-sub">* 平均存續期（Average duration）</span>` : ""}${durationAsOf ? `<span class="data-sub">截至 ${formatDate(durationAsOf)}</span>` : ""}`;
};

const terMarkup = (etf) => {
  const ter = etf.ter === null || etf.ter === undefined ? null : `${etf.ter.toFixed(2)}%`;
  const terCheck = etf.ter !== null && etf.ter !== undefined && etf.ter < 0.2
    ? criterionCheck("TER 低於 0.20%")
    : "";
  return `<span class="data-main">${displayValue(ter, "待核實")}${terCheck}</span><span class="data-sub">${etf.terLabel || "TER"}${etf.terAsOf ? ` · ${etf.terAsOf}` : ""}</span>`;
};

const replicationMarkup = (etf) => {
  const swapBadge = etf.replicationType === "swap" ? `<span class="warning-pill">SWAP 式</span>` : "";
  const replication = etf.replicationLabel || (etf.replicationType === "unknown" ? "待核實" : "實物複製");
  return `<span class="data-main">${replication}</span>${swapBadge}`;
};

const trackingMarkup = (etf) => {
  const trackingError = etf.trackingError === null || etf.trackingError === undefined
    ? null
    : `${etf.trackingError.toFixed(2)}% <span class="data-sub">${etf.trackingErrorPeriod || ""}</span>`;
  return `<span class="data-main">${displayValue(trackingError, etf.trackingErrorNote ? "未提供可核實百分比" : "待核實")}</span>${etf.trackingErrorNote ? `<span class="data-sub">${etf.trackingErrorNote}</span>` : ""}`;
};

const domicileMarkup = (etf) => {
  if (!etf.domicileVerified || !etf.domicile) {
    const note = etf.domicileNote ? `<span class="data-sub">${escapeHtml(etf.domicileNote)}</span>` : "";
    return `<span class="pending">待核實</span>${note}`;
  }
  const note = escapeHtml(etf.domicileNote || "");
  const source = etf.domicileSource
    ? `<a class="data-sub" href="${escapeHtml(etf.domicileSource)}" target="_blank" rel="noreferrer">核對來源 ↗</a>`
    : "";
  return `<span class="data-main" title="${note}">${escapeHtml(etf.domicile)}</span><span class="data-sub">${note}</span>${source}`;
};

const spreadFaceMarkup = (quote) => {
  if (!quote || !Number.isFinite(quote.spreadBps)) return `<span class="pending">待核實</span>`;
  const pct = Number.isFinite(quote.spreadPct) ? `<span class="data-sub">${quote.spreadPct.toFixed(3)}%</span>` : "";
  return `<span class="data-main">${quote.spreadBps.toFixed(1)} bps</span>${pct}`;
};

const returnValueMarkup = (label, value) =>
  `<span class="data-main">${label} <strong>${Number.isFinite(value) ? `${value.toFixed(2)}%` : "—"}</strong></span>`;

const sortValue = (etf, key, marketData, performanceData) => {
  if (key === "ter") return Number.isFinite(etf.ter) ? etf.ter : null;
  if (key === "aum") return aumUsdMillions(etf, marketData.fxRates || {});
  if (key === "spread") {
    const spreadBps = marketData.quotes?.[etf.ticker]?.spreadBps;
    return Number.isFinite(spreadBps) ? spreadBps : null;
  }
  if (key === "inception") return etf.inceptionDate || null;
  const performanceValue = performanceData.returns?.[etf.ticker]?.[key];
  return Number.isFinite(performanceValue) ? performanceValue : null;
};

const compareBySort = (left, right, key, direction, marketData, performanceData) => {
  const leftValue = sortValue(left, key, marketData, performanceData);
  const rightValue = sortValue(right, key, marketData, performanceData);
  const leftMissing = leftValue === null || leftValue === undefined || leftValue === "";
  const rightMissing = rightValue === null || rightValue === undefined || rightValue === "";
  if (leftMissing && rightMissing) return 0;
  if (leftMissing) return 1;
  if (rightMissing) return -1;
  if (leftValue === rightValue) return 0;
  if (direction === "asc") return leftValue > rightValue ? 1 : -1;
  return leftValue < rightValue ? 1 : -1;
};

const cycleSort = (key) => {
  if (sortKey !== key) {
    sortKey = key;
    sortDirection = "desc";
    return;
  }
  if (sortDirection === "desc") {
    sortDirection = "asc";
    return;
  }
  sortKey = null;
  sortDirection = null;
};

const toggleComparison = (ticker, shouldSelect) => {
  const index = comparisonTickers.indexOf(ticker);
  if (!shouldSelect) {
    if (index >= 0) comparisonTickers.splice(index, 1);
    if (comparisonTickers.length < MAX_COMPARE) compareLimitMessage = "";
    return true;
  }
  if (index >= 0) return true;
  if (comparisonTickers.length >= MAX_COMPARE) {
    compareLimitMessage = `最多只能比較 ${MAX_COMPARE} 隻 ETF，未能加入 ${ticker}。請先移除其中一隻。`;
    return false;
  }
  comparisonTickers.push(ticker);
  compareLimitMessage = "";
  return true;
};

const renderSortHeaders = () => {
  for (const [key, id] of SORT_COLUMNS) {
    const header = document.querySelector(`#${id}`);
    if (!header?.setAttribute) continue;
    const active = sortKey === key && (sortDirection === "asc" || sortDirection === "desc");
    header.setAttribute("aria-sort", !active ? "none" : sortDirection === "asc" ? "ascending" : "descending");
  }
  if (mobileSort) {
    const next = sortKey && sortDirection ? `${sortKey}:${sortDirection}` : "default";
    if (mobileSort.value !== next) mobileSort.value = next;
  }
};

const renderIssuerOptions = (etfs) => {
  const issuers = [...new Set(etfs.map((etf) => etf.issuer).filter(Boolean))]
    .sort((left, right) => left.localeCompare(right, "en", { sensitivity: "base" }));
  const current = issuerFilter.value || "all";
  issuerFilter.innerHTML = `<option value="all">全部發行商</option>${issuers.map((issuer) => {
    const safe = escapeHtml(issuer);
    return `<option value="${safe}">${safe}</option>`;
  }).join("")}`;
  issuerFilter.value = issuers.includes(current) || current === "all" ? current : "all";
};

const renderQuoteFilterNote = (marketData) => {
  if (!quoteFilterNote) return;
  const groups = new Map();
  for (const [ticker, quote] of Object.entries(marketData.quotes || {})) {
    const key = hongKongDayKey(quote?.updatedAt || marketData.updatedAt);
    if (!key) continue;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(ticker);
  }
  const typeLabel = marketData.marketDataTypeLabel || (marketData.marketDataType === 1 ? "即時報價" : "報價");
  const freshness = marketData.marketDataType === 1 ? `${typeLabel}快照` : `${typeLabel}快照，並非即時報價`;
  if (!groups.size) {
    quoteFilterNote.textContent = `差價與流動性篩選使用${freshness}。目前尚未匯入報價日期。`;
    return;
  }
  const ranked = [...groups.entries()].sort((left, right) => right[1].length - left[1].length || left[0].localeCompare(right[0]));
  const [mainKey, mainTickers] = ranked[0];
  const exceptions = ranked.slice(1).map(([key, tickers]) => {
    const names = [...tickers].sort((left, right) => left.localeCompare(right)).join("、");
    return `${names} 為 ${formatDayKey(key)}`;
  });
  const exceptionText = exceptions.length ? `；${exceptions.join("；")}` : "";
  quoteFilterNote.textContent = `差價與流動性篩選使用${freshness}。多數報價日期為 ${formatDayKey(mainKey)}（${mainTickers.length} 隻）${exceptionText}。`;
};

const renderComparison = (etfs, marketData, performanceData) => {
  const selected = comparisonTickers
    .map((ticker) => etfs.find((etf) => etf.ticker === ticker))
    .filter(Boolean);
  const limitText = selected.length ? compareLimitMessage : "";
  comparisonPanel.hidden = selected.length === 0;
  comparisonPanel.classList.toggle("is-limit", Boolean(limitText));
  if (compareLimitElement.textContent !== limitText) compareLimitElement.textContent = limitText;
  compareLimitElement.hidden = !limitText;
  if (etfTable) etfTable.classList.toggle("is-compare-full", comparisonTickers.length >= MAX_COMPARE);
  if (!selected.length) {
    comparisonSummary.textContent = "";
    comparisonHead.innerHTML = "";
    comparisonBody.innerHTML = "";
    if (comparisonCards) comparisonCards.innerHTML = "";
    return;
  }

  comparisonSummary.textContent = selected.length >= MAX_COMPARE
    ? `已選 ${selected.length} / ${MAX_COMPARE} 隻，已達並列比較上限。`
    : `已選 ${selected.length} / ${MAX_COMPARE} 隻，並列比較。`;
  comparisonHead.innerHTML = `<tr><th scope="col">項目</th>${selected.map((etf) => {
    const ticker = etf.displayTicker || etf.ticker;
    return `<th scope="col"><div class="compare-value"><span class="ticker-badge">${ticker}</span><button type="button" class="compare-remove" data-remove-ticker="${etf.ticker}" aria-label="移除 ${ticker}">移除</button></div></th>`;
  }).join("")}</tr>`;

  const fxRates = marketData.fxRates || {};
  const showDuration = selected.some((etf) => etf.category === "bond");
  const metrics = [
    ["名稱", (etf) => `<span class="data-main">${etf.name}</span>`],
    ["ISIN", (etf) => `<span class="data-main">${displayValue(etf.isin, "待核實")}</span>`],
    ["註冊地", (etf) => domicileMarkup(etf)],
    ["收益處理", (etf) => incomeTreatmentMarkup(etf)],
    ["資產規模", (etf) => aumMarkup(etf, fxRates)],
    ["TER", (etf) => terMarkup(etf)],
    ["Bid / ask 及差價", (etf) => quoteMarkup(marketData.quotes?.[etf.ticker], marketData.updatedAt)],
    ["複製方式", (etf) => replicationMarkup(etf)],
    ["因子曝險", (etf) => factorMarkup(etf)],
    ["1年年化", (etf) => returnValueMarkup("1年", performanceData.returns?.[etf.ticker]?.oneYear)],
    ["3年年化", (etf) => returnValueMarkup("3年", performanceData.returns?.[etf.ticker]?.threeYear)],
    ["5年年化", (etf) => returnValueMarkup("5年", performanceData.returns?.[etf.ticker]?.fiveYear)],
    ["追蹤誤差", (etf) => trackingMarkup(etf)],
  ];
  if (showDuration) metrics.push(["有效存續期", (etf) => durationMarkup(etf)]);
  comparisonBody.innerHTML = metrics.map(([label, renderCell]) =>
    `<tr><th scope="row">${label}</th>${selected.map((etf) => `<td><div class="compare-value">${renderCell(etf)}</div></td>`).join("")}</tr>`,
  ).join("");
  if (comparisonCards) {
    comparisonCards.innerHTML = selected.map((etf) => {
      const ticker = etf.displayTicker || etf.ticker;
      const rows = metrics.map(([label, renderCell]) =>
        `<div><dt>${label}</dt><dd>${renderCell(etf)}</dd></div>`,
      ).join("");
      return `<article class="compare-card"><header><span class="ticker-badge">${ticker}</span><button type="button" class="compare-remove" data-remove-ticker="${etf.ticker}" aria-label="移除 ${ticker}">移除</button></header><dl>${rows}</dl></article>`;
    }).join("");
  }
};

const renderRows = (etfs, marketData, performanceData = {}) => {
  const query = searchElement.value.trim().toLocaleLowerCase();
  const quotes = marketData.quotes || {};
  const fxRates = marketData.fxRates || {};
  const cards = [];
  const visibleEtfs = etfs.filter((etf) => {
    const haystack = `${etf.ticker} ${etf.displayTicker || ""} ${(etf.ibSearchTickers || []).join(" ")} ${etf.name} ${etf.index} ${etf.issuer} ${etf.marketScope} ${etf.weighting} ${etf.factorTags || []}`.toLocaleLowerCase();
    if (!haystack.includes(query)) return false;
    if (categoryFilter.value !== "all" && etf.category !== categoryFilter.value) return false;
    if (marketFilter.value !== "all" && !(etf.marketTags || []).includes(marketFilter.value)) return false;
    if (replicationFilter.value !== "all" && etf.replicationType !== replicationFilter.value) return false;
    if (factorFilter.value !== "all" && !(etf.factorTags || []).includes(factorFilter.value)) return false;
    if (issuerFilter.value !== "all" && etf.issuer !== issuerFilter.value) return false;
    if (incomeFilter.value !== "all" && incomeClass(etf) !== incomeFilter.value) return false;
    const quote = quotes[etf.ticker];
    if (tightSpreadFilter.checked && !(Number.isFinite(quote?.spreadBps) && quote.spreadBps <= TIGHT_SPREAD_BPS)) return false;
    if (hideLowLiquidityFilter.checked && quote?.liquidityStatus === "low") return false;
    return true;
  });
  if (sortKey) {
    visibleEtfs.sort((left, right) => compareBySort(left, right, sortKey, sortDirection, marketData, performanceData));
  }

  rowsElement.innerHTML = visibleEtfs.map((etf) => {
    const quote = quotes[etf.ticker];
    const inception = formatDate(etf.inceptionDate);
    const currencyDescription = etf.shareClassCurrency
      ? `${etf.shareClassCurrency} 基金貨幣`
      : "基金貨幣待核實";
    const listingCurrencyDescription = `${etf.quoteCurrency || "貨幣待核實"} 上市報價${etf.quoteUnitLabel ? `（${etf.quoteUnitLabel}）` : ""}`;
    const fundName = etf.listingGroup
      ? `${etf.name}<span class="fund-meta">同一 ISIN 的另一上市代號；非另一隻基金</span>`
      : etf.name;
    const ibSearchTickers = etf.ibSearchTickers?.length
      ? `<span class="fund-meta">IB 搜尋代號：${etf.ibSearchTickers.join(" / ")}</span>`
      : "";
    const warning = etf.leverageWarning
      ? `<span class="warning-pill" title="${etf.leverageWarning}">⚠ 2× 每日槓桿</span>`
      : "";
    const performance = performanceData.returns?.[etf.ticker];
    const performanceDate = performance?.asOf
      ? `截至 ${formatDate(performance.asOf)}`
      : performance?.note || "未有可用歷史價格";
    const performanceSource = performance
      ? `<a class="data-sub" href="https://finance.yahoo.com/quote/${encodeURIComponent(performance.symbol)}/history/" target="_blank" rel="noreferrer">${performanceData.source || "歷史價格"} · ${performanceDate} ↗</a>`
      : `<span class="data-sub">未有資料</span>`;
    const compared = comparisonTickers.includes(etf.ticker);
    const compareBlocked = !compared && comparisonTickers.length >= MAX_COMPARE;
    const tickerLabel = etf.displayTicker || etf.ticker;
    const compareBox = `<label class="compare-check"><input class="compare-toggle" type="checkbox" data-ticker="${etf.ticker}" aria-label="比較 ${tickerLabel}，最多 ${MAX_COMPARE} 隻" aria-describedby="compare-limit"${compared ? " checked" : ""}${compareBlocked ? ' aria-disabled="true"' : ""}></label>`;
    const card = `<article class="etf-card${compared ? " is-compared" : ""}">
      <div class="etf-card-head">${compareBox}<span class="ticker-badge">${tickerLabel}</span><div><strong>${fundName}</strong>${ibSearchTickers}</div></div>
      <dl class="etf-card-face">
        <div><dt>TER</dt><dd>${terMarkup(etf)}</dd></div>
        <div><dt>資產規模</dt><dd>${aumMarkup(etf, fxRates)}</dd></div>
        <div><dt>差價</dt><dd>${spreadFaceMarkup(quote)}</dd></div>
        <div><dt>1年年化</dt><dd>${returnValueMarkup("1年", performance?.oneYear)}</dd></div>
      </dl>
      <details class="etf-card-more">
        <summary>更多資料</summary>
        <dl>
          <div><dt>ISIN</dt><dd><span class="data-main">${displayValue(etf.isin, "待核實")}</span></dd></div>
          <div><dt>註冊地</dt><dd>${domicileMarkup(etf)}</dd></div>
          <div><dt>收益處理</dt><dd>${incomeTreatmentMarkup(etf)}</dd></div>
          <div><dt>Bid / ask</dt><dd>${quoteMarkup(quote, marketData.updatedAt)}</dd></div>
          <div><dt>計價 / 上市貨幣</dt><dd><span class="data-main">${currencyDescription}</span><span class="data-sub">${listingCurrencyDescription}</span></dd></div>
          <div><dt>投資市場</dt><dd><span class="market-main">${etf.marketScope}</span></dd></div>
          <div><dt>有效存續期</dt><dd>${durationMarkup(etf)}</dd></div>
          <div><dt>加權方式</dt><dd><span class="data-main">${etf.weighting}</span>${warning}</dd></div>
          <div><dt>複製方式</dt><dd>${replicationMarkup(etf)}</dd></div>
          <div><dt>因子曝險</dt><dd>${factorMarkup(etf)}</dd></div>
          <div><dt>成立日期</dt><dd><span class="data-main">${displayValue(inception, "待核實")}</span>${etf.inceptionDateLabel ? `<span class="data-sub">${etf.inceptionDateLabel}</span>` : ""}</dd></div>
          <div><dt>3年年化</dt><dd>${returnValueMarkup("3年", performance?.threeYear)}</dd></div>
          <div><dt>5年年化</dt><dd>${returnValueMarkup("5年", performance?.fiveYear)}</dd></div>
          <div><dt>追蹤誤差</dt><dd>${trackingMarkup(etf)}</dd></div>
          <div><dt>來源</dt><dd>${performanceSource}<a class="fund-meta" href="${etf.factsheetUrl || etf.sourceUrl}" target="_blank" rel="noreferrer">${etf.factsheetLabel || "官方 factsheet"} · ${etf.factsheetAsOf || "日期待核實"} ↗</a>${etf.verificationNote ? `<span class="fund-meta verification-warning">${etf.verificationNote}</span>` : ""}</dd></div>
        </dl>
      </details>
    </article>`;
    cards.push(card);

    return `<tr${compared ? ' class="is-compared"' : ""}>
      <td class="fund-cell">
        <div class="fund-name">
          ${compareBox}
          <span class="ticker-badge">${tickerLabel}</span>
          <span><strong>${fundName}</strong>${ibSearchTickers}<span class="fund-meta">${etf.index}</span><a class="fund-meta" href="${etf.factsheetUrl || etf.sourceUrl}" target="_blank" rel="noreferrer">${etf.factsheetLabel || "官方 factsheet"} · ${etf.factsheetAsOf || "日期待核實"} ↗</a>${etf.verificationNote ? `<span class="fund-meta verification-warning">${etf.verificationNote}</span>` : ""}</span>
        </div>
      </td>
      <td class="isin-cell"><span class="data-main">${displayValue(etf.isin, "待核實")}</span></td>
      <td class="domicile-cell">${domicileMarkup(etf)}</td>
      <td>${incomeTreatmentMarkup(etf)}</td>
      <td class="aum-cell">${aumMarkup(etf, fxRates)}</td>
      <td>${quoteMarkup(quote, marketData.updatedAt)}</td>
      <td><span class="data-main">${currencyDescription}</span><span class="data-sub">${listingCurrencyDescription}</span></td>
      <td><span class="market-main">${etf.marketScope}</span></td>
      <td class="duration-cell">${durationMarkup(etf)}</td>
      <td><span class="data-main">${etf.weighting}</span>${warning}</td>
      <td>${replicationMarkup(etf)}</td>
      <td class="factor-cell">${factorMarkup(etf)}</td>
      <td class="cost-cell">${terMarkup(etf)}</td>
      <td class="date-cell"><span class="data-main">${displayValue(inception, "待核實")}</span>${etf.inceptionDateLabel ? `<span class="data-sub">${etf.inceptionDateLabel}</span>` : ""}</td>
      <td class="returns-cell">${returnValueMarkup("1年", performance?.oneYear)}${performanceSource}</td>
      <td class="returns-cell">${returnValueMarkup("3年", performance?.threeYear)}</td>
      <td class="returns-cell">${returnValueMarkup("5年", performance?.fiveYear)}</td>
      <td class="tracking-cell">${trackingMarkup(etf)}</td>
    </tr>`;
  }).join("");
  if (cardsElement) cardsElement.innerHTML = cards.join("");

  emptyStateElement.hidden = visibleEtfs.length > 0;
  filterCountElement.textContent = `顯示 ${visibleEtfs.length} / ${etfs.length} 隻`;
  renderSortHeaders();
  renderComparison(etfs, marketData, performanceData);
};

const renderSources = (etfs) => {
  const groups = [
    { label: "市值加權", funds: etfs.filter((etf) => etf.category !== "bond" && !(etf.factorTags || []).length) },
    { label: "因子", funds: etfs.filter((etf) => etf.category !== "bond" && (etf.factorTags || []).length > 0) },
    { label: "債券", funds: etfs.filter((etf) => etf.category === "bond") },
  ];
  sourceLinksElement.innerHTML = groups.map(({ label, funds }) =>
    `<section class="source-group"><h3>${label}</h3><div class="source-group-links">${funds.map((etf) =>
      `<a href="${etf.factsheetUrl || etf.sourceUrl}" target="_blank" rel="noreferrer">${etf.ticker} ${etf.factsheetLabel || "factsheet"} · ${etf.factsheetAsOf || "日期待核實"} ↗</a>`,
    ).join("")}</div></section>`,
  ).join("");
};

const renderQuoteStatus = (marketData) => {
  const timestamp = formatQuoteTime(marketData.updatedAt);
  const snapshotDateValue = marketData.updatedAt ? new Date(marketData.updatedAt) : null;
  const snapshotDate = snapshotDateValue && !Number.isNaN(snapshotDateValue.getTime())
    ? new Intl.DateTimeFormat("zh-HK", { dateStyle: "long", timeZone: "Asia/Hong_Kong" }).format(snapshotDateValue)
    : null;
  quoteSnapshotDateElement.textContent = snapshotDate || "尚未匯入 IB 報價";
  if (!timestamp) {
    quoteStatusElement.textContent = "尚未匯入 IB Gateway 報價";
    quoteUpdatedElement.textContent = "尚未匯入 IB 報價";
  } else {
    const failureCount = Object.keys(marketData.errors || {}).length + Object.keys(marketData.fxErrors || {}).length;
    const quoteCount = Object.keys(marketData.quotes || {}).length;
    quoteUpdatedElement.textContent = `${timestamp}（香港時間）`;
    document.querySelector(".live-indicator").classList.toggle("is-live", !failureCount && marketData.marketDataType === 1);
    if (marketData.partialUpdatedAt) {
      const partialTime = formatQuoteTime(marketData.partialUpdatedAt);
      const updatedTickers = (marketData.partialTickers || []).join("、");
      const dataType = marketData.partialMarketDataTypeLabel || marketData.marketDataTypeLabel || "IB 快照";
      quoteStatusElement.textContent = `${dataType} · ${updatedTickers} 已更新（${partialTime}，香港時間）；其他標的沿用原快照${failureCount ? ` · ${failureCount} 項報價未成功` : ""}`;
    } else {
      const dataType = marketData.marketDataTypeLabel || "IB 快照";
      quoteStatusElement.textContent = `${dataType} · ${failureCount ? `${failureCount} 項未成功` : `${quoteCount} 個報價已更新`}`;
    }
  }
  const fxTimestamp = formatQuoteTime(marketData.fxUpdatedAt || marketData.updatedAt);
  const fxDateElement = document.querySelector("#fx-updated");
  if (fxDateElement) fxDateElement.textContent = fxTimestamp ? `${fxTimestamp}（香港時間）` : "尚未更新";
  const fxSourceElement = document.querySelector("#fx-source");
  if (fxSourceElement) fxSourceElement.textContent = marketData.fxRateSource || "來源未標示";
  renderQuoteFilterNote(marketData);
};

const resolveHkdPerUsd = (fxRates = {}) => {
  const usdHkd = fxRates.USDHKD?.mid ?? fxRates.USDHKD?.ask;
  if (Number.isFinite(usdHkd) && usdHkd > 0) return { hkdPerUsd: usdHkd, method: "快照 USDHKD" };
  const hkdUsd = fxRates.HKDUSD?.mid ?? fxRates.HKDUSD?.ask;
  if (Number.isFinite(hkdUsd) && hkdUsd > 0) return { hkdPerUsd: 1 / hkdUsd, method: "1 ÷ 快照 HKDUSD" };
  return null;
};

const allocationEstimate = ({ amountHkd, legs, quotes, fxRates }) => {
  const fx = resolveHkdPerUsd(fxRates);
  const usable = (legs || []).filter((leg) => leg.ticker && Number.isFinite(Number(leg.weight)));
  const weightSum = usable.reduce((sum, leg) => sum + Number(leg.weight), 0);
  const weightsOk = Math.abs(weightSum - 100) < 0.05;
  const lines = usable.map((leg) => {
    const quote = quotes?.[leg.ticker];
    const budgetHkd = Number.isFinite(amountHkd) ? amountHkd * (Number(leg.weight) / 100) : null;
    const ask = quote?.ask;
    const fxToUsd = quote?.fxRateToUsd;
    const priceHkd = fx && Number.isFinite(ask) && ask > 0 && Number.isFinite(fxToUsd)
      ? ask * fxToUsd * fx.hkdPerUsd
      : null;
    const shares = weightsOk && priceHkd && Number.isFinite(budgetHkd) && budgetHkd > 0
      ? Math.floor(budgetHkd / priceHkd)
      : null;
    const spentHkd = shares === null ? null : shares * priceHkd;
    return {
      ticker: leg.ticker,
      weight: Number(leg.weight),
      budgetHkd,
      ask,
      currency: quote?.currency || null,
      askUsd: quote?.askUsd,
      fxToUsd,
      updatedAt: quote?.updatedAt || null,
      priceHkd,
      shares,
      spentHkd,
    };
  });
  const convertible = Boolean(fx) && weightsOk && lines.length > 0 && lines.every((line) => line.spentHkd !== null);
  const spent = convertible ? lines.reduce((sum, line) => sum + line.spentHkd, 0) : null;
  return {
    fx,
    weightSum,
    weightsOk,
    convertible,
    lines,
    leftoverHkd: spent === null || !Number.isFinite(amountHkd) ? null : amountHkd - spent,
    fxPairs: Object.keys(fxRates || {}),
  };
};

const holdingCostEstimate = ({ amount, years, terPercent, spreadPercent, includeSell }) => {
  if (!Number.isFinite(amount) || amount < 0 || !Number.isFinite(years) || years <= 0) return null;
  if (!Number.isFinite(terPercent) || !Number.isFinite(spreadPercent)) return null;
  const annualFee = amount * (terPercent / 100);
  const buyCost = amount * (spreadPercent / 100) / 2;
  const sellCost = includeSell ? buyCost : 0;
  const total = annualFee * years + buyCost + sellCost;
  return { annualFee, buyCost, sellCost, total, averageAnnual: total / years };
};

const rebalanceEstimate = ({ rows, thresholdPp }) => {
  const usable = (rows || []).map((row) => ({
    ticker: row.ticker,
    targetPct: Number(row.targetPct),
    value: Number(row.value),
  }));
  const total = usable.reduce((sum, row) => sum + (Number.isFinite(row.value) ? row.value : 0), 0);
  return usable.map((row) => {
    const currentPct = total > 0 && Number.isFinite(row.value) ? (row.value / total) * 100 : null;
    const driftPp = currentPct === null || !Number.isFinite(row.targetPct) ? null : currentPct - row.targetPct;
    const targetValue = total > 0 && Number.isFinite(row.targetPct) ? total * (row.targetPct / 100) : null;
    const trade = targetValue === null || !Number.isFinite(row.value) ? null : targetValue - row.value;
    const flagged = Number.isFinite(thresholdPp) && driftPp !== null && Math.abs(driftPp) > thresholdPp;
    return { ...row, currentPct, driftPp, trade, flagged };
  });
};

const formatPlain = (value) => Number.isFinite(value)
  ? value.toLocaleString("en-HK", { minimumFractionDigits: 2, maximumFractionDigits: 2 })
  : "待核實";

const signedAmount = (value, currency) => {
  if (!Number.isFinite(value)) return "待核實";
  const prefix = value > 0 ? "買入 " : value < 0 ? "賣出 " : "不變 ";
  const amount = currency === "USD" ? formatMoney(Math.abs(value), "USD", 2) : formatPlain(Math.abs(value));
  return `${prefix}${amount}`;
};

const initTools = (etfs, marketData) => {
  const amountInput = document.querySelector("#alloc-amount");
  const legsElement = document.querySelector("#alloc-legs");
  const resultElement = document.querySelector("#alloc-result");
  const addLegButton = document.querySelector("#alloc-add");
  const presetBalanced = document.querySelector("#alloc-preset-80");
  const presetTilt = document.querySelector("#alloc-preset-60");
  const holdingEtf = document.querySelector("#holding-etf");
  const holdingAmount = document.querySelector("#holding-amount");
  const holdingYears = document.querySelector("#holding-years");
  const holdingSell = document.querySelector("#holding-sell");
  const holdingResult = document.querySelector("#holding-result");
  const rebalanceLegs = document.querySelector("#rebalance-legs");
  const rebalanceMode = document.querySelector("#rebalance-mode");
  const rebalanceThreshold = document.querySelector("#rebalance-threshold");
  const rebalanceResult = document.querySelector("#rebalance-result");
  const rebalanceAdd = document.querySelector("#rebalance-add");
  const rebalancePreset80 = document.querySelector("#rebalance-preset-80");
  const rebalancePreset60 = document.querySelector("#rebalance-preset-60");
  if (!amountInput || !legsElement || !resultElement || !holdingEtf || !rebalanceLegs) return;

  const tickerOptions = (selected) => etfs.map((etf) => {
    const label = etf.displayTicker || etf.ticker;
    return `<option value="${escapeHtml(etf.ticker)}"${etf.ticker === selected ? " selected" : ""}>${escapeHtml(label)}</option>`;
  }).join("");
  holdingEtf.innerHTML = `<option value="">選擇 ETF</option>${tickerOptions("")}`;

  let legs = [
    { ticker: "VALU", weight: 80 },
    { ticker: "CBU0", weight: 20 },
  ];
  let holdings = [
    { ticker: "VALU", target: 80, amount: "" },
    { ticker: "CBU0", target: 20, amount: "" },
  ];

  const renderAllocation = (rebuildLegs = true) => {
    if (rebuildLegs) legsElement.innerHTML = legs.map((leg, index) => `<div class="tool-leg">
      <label>ETF<select data-index="${index}" data-field="ticker">${tickerOptions(leg.ticker)}</select></label>
      <label>權重 %<input data-index="${index}" data-field="weight" type="number" min="0" max="100" step="1" value="${leg.weight}"></label>
      ${legs.length > 1 ? `<button type="button" class="filter-reset" data-remove-leg="${index}">移除</button>` : ""}
    </div>`).join("");
    const amountHkd = Number(amountInput.value);
    const outcome = allocationEstimate({
      amountHkd,
      legs,
      quotes: marketData.quotes || {},
      fxRates: marketData.fxRates || {},
    });
    const pairText = outcome.fxPairs.length ? outcome.fxPairs.join("、") : "沒有";
    const blocked = !outcome.fx
      ? `快照 fxRates 目前有 ${pairText}，沒有 USDHKD 或 HKDUSD。EURUSD 與 GBPUSD 不能換算成港元，因此不能把港元金額換成股數，也不會填入估計匯率。`
      : "";
    const weightText = outcome.weightsOk
      ? ""
      : `權重合計現為 ${outcome.weightSum.toFixed(1)}%，須為 100% 才估算股數。`;
    const lines = outcome.lines.map((line) => {
      const quoteDate = formatQuoteTime(line.updatedAt);
      const askText = Number.isFinite(line.ask)
        ? `${line.currency || ""} ${line.ask}（快照 ask）${Number.isFinite(line.askUsd) ? `，約 ${formatMoney(line.askUsd, "USD", 4)}` : ""}`
        : "未有快照賣價";
      const budget = Number.isFinite(line.budgetHkd) ? formatMoney(line.budgetHkd, "HKD", 2) : "—";
      const shares = line.shares === null ? "未能換算" : `${line.shares} 股`;
      const spent = line.spentHkd === null ? "—" : formatMoney(line.spentHkd, "HKD", 2);
      return `<li><strong>${escapeHtml(line.ticker)}</strong> ${line.weight}% · 目標 ${budget} · 賣價 ${askText} · 整數股 ${shares} · 估用 ${spent}${quoteDate ? ` · 報價 ${quoteDate}（香港時間）` : ""}</li>`;
    }).join("");
    const leftover = outcome.leftoverHkd === null
      ? ""
      : `<p>未用現金（港元）：${formatMoney(outcome.leftoverHkd, "HKD", 2)}。股數以快照 ask 向下取整。</p>`;
    resultElement.innerHTML = `<p>${blocked || (outcome.fx ? `港元匯率：${outcome.fx.method} ${outcome.fx.hkdPerUsd}。` : "")}</p><p>${weightText}</p><ul>${lines}</ul>${leftover}<p class="tool-note">報價是快照賣價，不是即時可成交價；實際交易價格會不同。未計佣金。</p>`;
  };

  const renderHolding = () => {
    const etf = etfs.find((item) => item.ticker === holdingEtf.value);
    const quote = etf ? marketData.quotes?.[etf.ticker] : null;
    if (!etf) {
      holdingResult.innerHTML = `<p>請選擇一隻清單內的 ETF。</p>`;
      return;
    }
    const amount = Number(holdingAmount.value);
    const years = Number(holdingYears.value);
    const terLabel = etf.terLabel || "TER";
    if (!Number.isFinite(etf.ter)) {
      holdingResult.innerHTML = `<p>${escapeHtml(etf.ticker)} 的${escapeHtml(terLabel)}待核實，不估算持有成本。</p>`;
      return;
    }
    if (!quote || !Number.isFinite(quote.spreadPct)) {
      holdingResult.innerHTML = `<p>${escapeHtml(etf.ticker)} 未有快照差價，買入成本待核實，不估算總成本。</p>`;
      return;
    }
    const estimate = holdingCostEstimate({
      amount,
      years,
      terPercent: etf.ter,
      spreadPercent: quote.spreadPct,
      includeSell: Boolean(holdingSell.checked),
    });
    if (!estimate) {
      holdingResult.innerHTML = `<p>請輸入大於 0 的金額和持有年數。</p>`;
      return;
    }
    const quoteDate = formatQuoteTime(quote.updatedAt || marketData.updatedAt);
    holdingResult.innerHTML = `<ul>
      <li>費用名稱：${escapeHtml(terLabel)} ${etf.ter.toFixed(2)}%${etf.terAsOf ? ` · ${escapeHtml(etf.terAsOf)}` : ""}</li>
      <li>每年費用 = 金額 × ${escapeHtml(terLabel)} = ${formatPlain(estimate.annualFee)}</li>
      <li>買入成本 = 金額 × 差價 ${quote.spreadPct.toFixed(3)}% ÷ 2 = ${formatPlain(estimate.buyCost)}（由中間價買入、承擔一半差價）</li>
      <li>賣出成本 = ${holdingSell.checked ? formatPlain(estimate.sellCost) : "未計（可勾選另一半差價）"}</li>
      <li>持有 ${years} 年總成本 ${formatPlain(estimate.total)}，平均每年 ${formatPlain(estimate.averageAnnual)}</li>
    </ul><p class="tool-note">未計佣金及稅項。差價會變；此處用${quoteDate ? ` ${quoteDate}（香港時間）` : ""}的快照差價，不是未來差價。金額與費用都按你輸入的貨幣計算，沒有做匯率換算。</p>`;
  };

  const valueFromHolding = (row) => {
    const amount = Number(row.amount);
    if (!Number.isFinite(amount) || amount < 0 || row.amount === "") return { ok: false, reason: "未輸入" };
    if (rebalanceMode.value !== "units") return { ok: true, value: amount, currency: "同一貨幣" };
    const quote = marketData.quotes?.[row.ticker];
    if (!quote || !Number.isFinite(quote.ask) || !Number.isFinite(quote.fxRateToUsd)) {
      return { ok: false, reason: "未有快照賣價或兌美元匯率" };
    }
    return { ok: true, value: amount * quote.ask * quote.fxRateToUsd, currency: "USD" };
  };

  const renderRebalance = (rebuildLegs = true) => {
    if (rebuildLegs) rebalanceLegs.innerHTML = holdings.map((row, index) => `<div class="tool-leg">
      <label>ETF<select data-index="${index}" data-field="ticker">${tickerOptions(row.ticker)}</select></label>
      <label>目標權重 %<input data-index="${index}" data-field="target" type="number" min="0" max="100" step="1" value="${row.target}"></label>
      <label>${rebalanceMode.value === "units" ? "單位" : "現值"}<input data-index="${index}" data-field="amount" type="number" min="0" step="any" value="${escapeHtml(row.amount)}"></label>
      ${holdings.length > 1 ? `<button type="button" class="filter-reset" data-remove-holding="${index}">移除</button>` : ""}
    </div>`).join("");
    const thresholdRaw = rebalanceThreshold.value.trim();
    const thresholdPp = thresholdRaw === "" ? null : Number(thresholdRaw);
    const valued = holdings.map((row) => ({ row, priced: valueFromHolding(row) }));
    if (valued.some((item) => !item.priced.ok)) {
      const problems = valued.filter((item) => !item.priced.ok).map((item) => `${item.row.ticker}：${item.priced.reason}`).join("、");
      const missingNote = rebalanceMode.value === "units"
        ? "單位模式用快照 ask 乘該列 fxRateToUsd 換成美元；快照沒有港元匯率，所以算得出來的金額是美元，不是港元。"
        : "現值模式請為每一列輸入同一貨幣的現值。";
      rebalanceResult.innerHTML = `<p>${escapeHtml(problems)}。未能計算漂移。</p><p class="tool-note">這是清單，不會下單。${missingNote}</p>`;
      return;
    }
    const currency = valued[0]?.priced.currency || "同一貨幣";
    const targetSum = holdings.reduce((sum, row) => sum + Number(row.target || 0), 0);
    const estimated = rebalanceEstimate({
      rows: valued.map((item) => ({ ticker: item.row.ticker, targetPct: Number(item.row.target), value: item.priced.value })),
      thresholdPp: Number.isFinite(thresholdPp) ? thresholdPp : null,
    });
    const body = estimated.map((row) => {
      const flag = row.flagged ? "超過門檻" : (Number.isFinite(thresholdPp) ? "未超過門檻" : "未設門檻");
      return `<tr><td>${escapeHtml(row.ticker)}</td><td>${row.currentPct === null ? "—" : `${row.currentPct.toFixed(2)}%`}</td><td>${Number.isFinite(row.targetPct) ? `${row.targetPct.toFixed(2)}%` : "—"}</td><td>${row.driftPp === null ? "—" : `${row.driftPp > 0 ? "+" : ""}${row.driftPp.toFixed(2)} 個百分點`}</td><td>${signedAmount(row.trade, currency === "USD" ? "USD" : "")}</td><td>${flag}</td></tr>`;
    }).join("");
    const currencyNote = currency === "USD"
      ? "單位模式的現值用快照 ask × fxRateToUsd，金額是美元。快照沒有港元匯率，沒有換成港元。"
      : "現值模式假設你輸入的是同一貨幣，漂移和買賣金額沿用該貨幣，不使用匯率，也不標成港元。";
    rebalanceResult.innerHTML = `<p>目標權重合計 ${targetSum.toFixed(1)}%。</p>
      <div class="table-scroll"><table class="tool-table"><thead><tr><th>ETF</th><th>現時權重</th><th>目標權重</th><th>漂移</th><th>建議</th><th>門檻</th></tr></thead><tbody>${body}</tbody></table></div>
      <p class="tool-note">${currencyNote}正數漂移表示現時權重高於目標，建議賣出；負數表示低於目標，建議買入。只列出，不會下單。差價與報價會變。</p>`;
  };

  const onLegInput = (event) => {
    const index = Number(event.target?.dataset?.index ?? event.target?.getAttribute?.("data-index"));
    const field = event.target?.dataset?.field || event.target?.getAttribute?.("data-field");
    if (!Number.isInteger(index) || !legs[index] || !field) return;
    legs[index][field] = field === "weight" ? Number(event.target.value) : event.target.value;
    renderAllocation(false);
  };
  amountInput.addEventListener("input", renderAllocation);
  legsElement.addEventListener("input", onLegInput);
  legsElement.addEventListener("change", onLegInput);
  legsElement.addEventListener("click", (event) => {
    const target = event.target;
    const index = target?.dataset?.removeLeg ?? target?.getAttribute?.("data-remove-leg");
    if (index === undefined || index === null || index === "") return;
    legs.splice(Number(index), 1);
    renderAllocation();
  });
  if (addLegButton) addLegButton.addEventListener("click", () => {
    if (legs.length >= 8) return;
    legs.push({ ticker: etfs[0]?.ticker || "", weight: 0 });
    renderAllocation();
  });
  if (presetBalanced) presetBalanced.addEventListener("click", () => {
    legs = [{ ticker: "VALU", weight: 80 }, { ticker: "CBU0", weight: 20 }];
    renderAllocation();
  });
  if (presetTilt) presetTilt.addEventListener("click", () => {
    legs = [{ ticker: "VALU", weight: 60 }, { ticker: "AVGS", weight: 20 }, { ticker: "CBU0", weight: 20 }];
    renderAllocation();
  });

  const renderHoldingInputs = () => renderHolding();
  holdingEtf.addEventListener("change", renderHoldingInputs);
  holdingAmount.addEventListener("input", renderHoldingInputs);
  holdingYears.addEventListener("input", renderHoldingInputs);
  holdingSell.addEventListener("change", renderHoldingInputs);

  const onHoldingInput = (event) => {
    const index = Number(event.target?.dataset?.index ?? event.target?.getAttribute?.("data-index"));
    const field = event.target?.dataset?.field || event.target?.getAttribute?.("data-field");
    if (!Number.isInteger(index) || !holdings[index] || !field) return;
    holdings[index][field] = field === "amount" ? event.target.value : field === "target" ? Number(event.target.value) : event.target.value;
    renderRebalance(false);
  };
  rebalanceLegs.addEventListener("input", onHoldingInput);
  rebalanceLegs.addEventListener("change", onHoldingInput);
  rebalanceLegs.addEventListener("click", (event) => {
    const target = event.target;
    const index = target?.dataset?.removeHolding ?? target?.getAttribute?.("data-remove-holding");
    if (index === undefined || index === null || index === "") return;
    holdings.splice(Number(index), 1);
    renderRebalance();
  });
  rebalanceMode.addEventListener("change", renderRebalance);
  rebalanceThreshold.addEventListener("input", () => renderRebalance(false));
  if (rebalanceAdd) rebalanceAdd.addEventListener("click", () => {
    if (holdings.length >= 8) return;
    holdings.push({ ticker: etfs[0]?.ticker || "", target: 0, amount: "" });
    renderRebalance();
  });
  const applyRebalancePreset = (next) => {
    holdings = next;
    renderRebalance();
  };
  if (rebalancePreset80) rebalancePreset80.addEventListener("click", () => applyRebalancePreset([
    { ticker: "VALU", target: 80, amount: "" },
    { ticker: "CBU0", target: 20, amount: "" },
  ]));
  if (rebalancePreset60) rebalancePreset60.addEventListener("click", () => applyRebalancePreset([
    { ticker: "VALU", target: 60, amount: "" },
    { ticker: "AVGS", target: 20, amount: "" },
    { ticker: "CBU0", target: 20, amount: "" },
  ]));

  renderAllocation();
  renderHolding();
  renderRebalance();
};

const load = async () => {
  try {
    const [etfsResponse, quotesResponse, performanceResponse] = await Promise.all([
      fetch(ETFS_URL, { cache: "no-store" }),
      fetch(QUOTES_URL, { cache: "no-store" }),
      fetch(PERFORMANCE_URL, { cache: "no-store" }),
    ]);
    if (!etfsResponse.ok) throw new Error(`ETF 資料載入失敗：HTTP ${etfsResponse.status}`);
    if (!quotesResponse.ok) throw new Error(`IB 報價檔載入失敗：HTTP ${quotesResponse.status}`);
    if (!performanceResponse.ok) throw new Error(`基金回報資料載入失敗：HTTP ${performanceResponse.status}`);
    const [etfs, marketData, performanceData] = await Promise.all([
      etfsResponse.json(),
      quotesResponse.json(),
      performanceResponse.json(),
    ]);
    const tickerOrder = ["IWRL", "VALU", "VWRA", "FWRA", "ISAC", "IMID", "ACWD", "SWRD", "SWDA", "LVWC", "VWRD", "IWDA", "EIMI", "SPYL", "CSPX", "VUAA", "MXUS", "SPXS", "EXUS", "XUSE", "WEXU", "ESAN", "AVGS", "AVEM.L", "AVGC", "ZPRX", "ZPRV", "MVOL", "JPGL", "IWMO", "XDEM", "WMSE", "IFSW", "WSML", "EMVL", "LEMA", "IWVL", "CBU0", "CBU3", "CBU7", "AGGU", "AGGG", "AGAC", "IGLA", "VAGU", "VDTA", "VDST", "DTLA", "IB01", "BB3M"];
    const orderIndex = new Map(tickerOrder.map((ticker, index) => [ticker, index]));
    etfs.sort((left, right) => (orderIndex.get(left.ticker) ?? Number.MAX_SAFE_INTEGER) - (orderIndex.get(right.ticker) ?? Number.MAX_SAFE_INTEGER));
    const researchDate = etfs[0]?.dataAsOf;
    dataDateElement.textContent = researchDate || "待更新";
    renderIssuerOptions(etfs);
    renderRows(etfs, marketData, performanceData);
    renderSources(etfs);
    renderQuoteStatus(marketData);
    const rerender = () => renderRows(etfs, marketData, performanceData);
    searchElement.addEventListener("input", rerender);
    for (const filter of [categoryFilter, marketFilter, replicationFilter, factorFilter, issuerFilter, incomeFilter, tightSpreadFilter, hideLowLiquidityFilter]) {
      filter.addEventListener("change", rerender);
    }
    document.querySelector("#reset-filters").addEventListener("click", () => {
      searchElement.value = "";
      categoryFilter.value = "all";
      marketFilter.value = "all";
      replicationFilter.value = "all";
      factorFilter.value = "all";
      issuerFilter.value = "all";
      incomeFilter.value = "all";
      tightSpreadFilter.checked = false;
      hideLowLiquidityFilter.checked = false;
      rerender();
    });
    for (const [key, id] of SORT_COLUMNS) {
      document.querySelector(`#${id}`).addEventListener("click", () => {
        cycleSort(key);
        rerender();
      });
    }
    const onCompareToggle = (event) => {
      const input = event.target;
      if (!input?.classList?.contains("compare-toggle")) return;
      const ticker = input.dataset?.ticker || input.getAttribute?.("data-ticker");
      if (!ticker) return;
      if (!toggleComparison(ticker, Boolean(input.checked))) input.checked = false;
      rerender();
    };
    rowsElement.addEventListener("change", onCompareToggle);
    if (cardsElement) cardsElement.addEventListener("change", onCompareToggle);
    if (mobileSort) {
      mobileSort.addEventListener("change", () => {
        if (!mobileSort.value || mobileSort.value === "default") {
          sortKey = null;
          sortDirection = null;
        } else {
          const [key, direction] = mobileSort.value.split(":");
          sortKey = key;
          sortDirection = direction;
        }
        rerender();
      });
    }
    initTools(etfs, marketData);
    clearComparisonButton.addEventListener("click", () => {
      comparisonTickers.splice(0, comparisonTickers.length);
      compareLimitMessage = "";
      rerender();
    });
    comparisonPanel.addEventListener("click", (event) => {
      const target = event.target;
      if (!target) return;
      const ticker = target.dataset?.removeTicker
        || target.getAttribute?.("data-remove-ticker")
        || (typeof target.closest === "function" ? target.closest("[data-remove-ticker]")?.getAttribute("data-remove-ticker") : null);
      if (!ticker) return;
      toggleComparison(ticker, false);
      rerender();
    });
  } catch (error) {
    console.error(error);
    quoteStatusElement.textContent = "資料載入失敗，請檢查 data/ 內的 JSON 檔案。";
    quoteUpdatedElement.textContent = "資料載入失敗";
    if (quoteFilterNote) quoteFilterNote.textContent = "報價日期未能載入。";
    rowsElement.innerHTML = "";
    emptyStateElement.hidden = false;
    emptyStateElement.textContent = "暫時無法載入基金資料。請重新整理，或檢查網頁的 data/ 檔案。";
  }
};

if (typeof document.getElementById === "function" && typeof location !== "undefined" && typeof window !== "undefined") {
  const openHashedTerm = () => {
    const id = (location.hash || "").replace(/^#/, "");
    if (!id) return;
    let el = document.getElementById(id);
    while (el) {
      if (el.tagName === "DETAILS") el.open = true;
      el = el.parentElement;
    }
  };
  window.addEventListener("hashchange", openHashedTerm);
  openHashedTerm();
}

load();
