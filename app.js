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
};

const renderRows = (etfs, marketData, performanceData = {}) => {
  const query = searchElement.value.trim().toLocaleLowerCase();
  const quotes = marketData.quotes || {};
  const fxRates = marketData.fxRates || {};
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

    return `<tr${compared ? ' class="is-compared"' : ""}>
      <td class="fund-cell">
        <div class="fund-name">
          <label class="compare-check"><input class="compare-toggle" type="checkbox" data-ticker="${etf.ticker}" aria-label="比較 ${tickerLabel}，最多 ${MAX_COMPARE} 隻" aria-describedby="compare-limit"${compared ? " checked" : ""}${compareBlocked ? ' aria-disabled="true"' : ""}></label>
          <span class="ticker-badge">${tickerLabel}</span>
          <span><strong>${fundName}</strong>${ibSearchTickers}<span class="fund-meta">${etf.index}</span><a class="fund-meta" href="${etf.factsheetUrl || etf.sourceUrl}" target="_blank" rel="noreferrer">${etf.factsheetLabel || "官方 factsheet"} · ${etf.factsheetAsOf || "日期待核實"} ↗</a>${etf.verificationNote ? `<span class="fund-meta verification-warning">${etf.verificationNote}</span>` : ""}</span>
        </div>
      </td>
      <td class="isin-cell"><span class="data-main">${displayValue(etf.isin, "待核實")}</span></td>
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
    rowsElement.addEventListener("change", (event) => {
      const input = event.target;
      if (!input?.classList?.contains("compare-toggle")) return;
      const ticker = input.dataset?.ticker || input.getAttribute?.("data-ticker");
      if (!ticker) return;
      if (!toggleComparison(ticker, Boolean(input.checked))) input.checked = false;
      rerender();
    });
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

load();
