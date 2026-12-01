const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { test } = require("node:test");

const root = path.resolve(__dirname, "..");
const etfs = JSON.parse(fs.readFileSync(path.join(root, "data", "etfs.json"), "utf8"));
const marketData = JSON.parse(fs.readFileSync(path.join(root, "data", "market-data.json"), "utf8"));
const performanceData = JSON.parse(fs.readFileSync(path.join(root, "data", "performance.json"), "utf8"));
const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
const script = fs.readFileSync(path.join(root, "app.js"), "utf8");
const byTicker = (ticker) => etfs.find((etf) => etf.ticker === ticker);

const createApp = async () => {
  const elements = new Map();
  const errors = [];
  const document = {
    querySelector(selector) {
      if (!elements.has(selector)) {
        elements.set(selector, {
          value: selector.endsWith("-filter") ? "all" : "",
          innerHTML: "",
          textContent: "",
          hidden: false,
          handlers: {},
          classList: { toggle() {} },
          addEventListener(event, handler) { this.handlers[event] = handler; },
        });
      }
      return elements.get(selector);
    },
  };
  const context = vm.createContext({
    document,
    Intl,
    console: { error: (...args) => errors.push(args) },
    fetch: async (url) => ({
      ok: true,
      json: async () => structuredClone(
        url.includes("etfs.json") ? etfs : url.includes("performance.json") ? performanceData : marketData,
      ),
    }),
  });
  vm.runInContext(script.replace(/load\(\);\s*$/, "globalThis.ready = load();"), context);
  vm.runInContext("globalThis.api = { renderRows, renderSources, incomeTreatmentMarkup };", context);
  await context.ready;
  assert.deepEqual(errors, []);
  return { document, api: context.api };
};

test("the original 46 listing records have official factsheet provenance and verified core fields", () => {
  assert.equal(etfs.length, 50);
  assert.equal(new Set(etfs.map((etf) => etf.ticker)).size, 50);
  const hosts = new Set([
    "fund-docs.vanguard.com", "www.ishares.com", "www.ssga.com", "etf.dws.com",
    "www.invesco.com", "www.amundietf.com", "www.amundietf.co.uk",
    "res.avantisinvestors.com", "www.avantisinvestors.com", "docfinder.bnpparibas-am.com", "jp.techrules.com",
  ]);
  const original = etfs.filter((etf) => etf.verifiedAt === "2026-10-21");
  assert.equal(original.length, 46);
  for (const etf of original) {
    assert.match(etf.isin, /^[A-Z]{2}[A-Z0-9]{10}$/, etf.ticker);
    assert.equal(etf.verifiedAt, "2026-10-21", etf.ticker);
    assert.equal(etf.sourceUrl, etf.factsheetUrl, etf.ticker);
    assert.ok(hosts.has(new URL(etf.factsheetUrl).hostname), etf.ticker);
    assert.ok(Number.isFinite(etf.aumReportedM) && etf.aumReportedM > 0, etf.ticker);
    assert.ok(Number.isFinite(etf.ter) && etf.ter >= 0, etf.ticker);
    for (const field of ["aumAsOf", "factsheetAsOf", "terAsOf", "inceptionDate"]) {
      assert.match(etf[field], /^\d{4}-\d{2}-\d{2}$/, `${etf.ticker}: ${field}`);
    }
    assert.ok(etf.terLabel && etf.incomeTreatment, etf.ticker);
    assert.ok(etf.listingDate || etf.listingDateNote, etf.ticker);
    assert.ok(etf.trackingError !== null || etf.trackingErrorNote, etf.ticker);
    if (etf.trackingError !== null) {
      assert.ok(Number.isFinite(etf.trackingError) && etf.trackingError >= 0, etf.ticker);
      assert.ok(etf.trackingErrorPeriod, etf.ticker);
    }
  }
});

test("IWRL is the first row, with the accumulating swap share class and a partial quote only", async () => {
  const etf = etfs[0];
  assert.equal(etf.ticker, "IWRL");
  assert.equal(etf.isin, "IE0000ZUYO74");
  assert.equal(etf.ibTicker, "IWRL");
  assert.equal(etf.issuer, "iShares");
  assert.equal(etf.incomeTreatment, "Accumulating");
  assert.equal(etf.replicationType, "swap");
  assert.equal(etf.replicationLabel, "合成複製（掉期）");
  assert.equal(etf.aumScope, "fund");
  assert.equal(etf.aumReportedM, 2.515903);
  assert.equal(etf.aumReportedCurrency, "USD");
  assert.equal(etf.aumAsOf, "2026-11-30");
  assert.equal(etf.inceptionDate, "2026-11-20");
  assert.equal(etf.listingDate, "2026-11-30");
  assert.equal(etf.trackingError, null);
  assert.equal(etf.trackingErrorPeriod, null);
  assert.equal(etf.ter, 0.07);
  assert.equal(etf.quoteCurrency, "GBP");
  assert.equal(etf.quoteExchange, "LSE");
  assert.equal(etf.ibPrimaryExchange, "LSEETF");
  const productPage = "https://www.ishares.com/uk/individual/en/products/354148/ishares-msci-all-country-world-imi-swap-ucits-etf-";
  assert.equal(etf.sourceUrl, productPage);
  assert.equal(etf.factsheetUrl, productPage);
  assert.equal(etfs.filter((item) => item.isin === "IE0000ZUYO74").length, 1);
  assert.equal(etfs.some((item) => item.isin === "IE000AXZGHD3" || item.ticker === "IWLR"), false);
  assert.equal(performanceData.returns.IWRL.symbol, "IWRL.L");
  assert.equal(performanceData.returns.IWRL.asOf, "2026-12-01");
  assert.equal(performanceData.returns.IWRL.oneYear, null);
  assert.equal(performanceData.returns.IWRL.threeYear, null);
  assert.equal(performanceData.returns.IWRL.fiveYear, null);
  assert.equal(marketData.updatedAt, "2026-11-05T14:15:05+00:00");
  assert.equal(marketData.fxUpdatedAt, "2026-11-05T14:15:05+00:00");
  assert.equal(marketData.partialUpdatedAt, "2026-12-01T12:43:00+00:00");
  assert.equal(marketData.partialMarketDataType, 3);
  assert.equal(marketData.partialMarketDataTypeLabel, "延遲報價");
  assert.deepEqual(marketData.partialTickers, ["IWRL"]);
  assert.equal(marketData.fxRates.GBPUSD.mid, 1.3465950000000002);
  assert.equal(marketData.quotes.IWRL.bid, 3.8525);
  assert.equal(marketData.quotes.IWRL.ask, 3.859);
  assert.equal(marketData.quotes.IWRL.currency, "GBP");
  assert.equal(marketData.quotes.IWRL.fxRateToUsd, 1.3069350000000002);
  assert.equal(marketData.quotes.IWRL.updatedAt, "2026-12-01T12:43:00+00:00");
  assert.equal(marketData.quotes.VALU.bid, 3.6585);
  assert.equal(marketData.quotes.VALU.updatedAt, "2026-11-05T14:14:18+00:00");
  assert.equal(Object.keys(marketData.quotes).length, 50);
  const { document, api } = await createApp();
  const rows = document.querySelector("#etf-rows").innerHTML;
  assert.equal(rows.match(/ticker-badge">([^<]+)/)[1], "IWRL");
  assert.match(rows, /IE0000ZUYO74/);
  assert.match(rows, /2026年11月20日/);
  assert.match(rows, /合成複製（掉期）/);
  assert.match(rows, /SWAP 式/);
  assert.match(rows, /1年 <strong>—<\/strong>/);
  api.renderRows([etf], marketData, performanceData);
  const row = document.querySelector("#etf-rows").innerHTML;
  assert.match(row, /2026年11月20日/);
  assert.doesNotMatch(row, /2026年11月30日/);
  assert.match(row, /\$2\.52m/);
  assert.doesNotMatch(row, /\$0\.00bn/);
  assert.match(row, /IB 流動性偏低/);
  assert.match(document.querySelector("#quote-status").textContent, /延遲報價 · IWRL 已更新/);
  assert.match(document.querySelector("#quote-snapshot-date").textContent, /2026年11月5日/);
});

test("the requested Avantis and iShares funds are present with explicit unverified data", () => {
  for (const ticker of ["AVEM.L", "AVGC", "DTLA"]) {
    const etf = byTicker(ticker);
    assert.ok(etf, ticker);
    assert.match(etf.isin, /^[A-Z]{2}[A-Z0-9]{10}$/, ticker);
    assert.ok(etf.factsheetUrl && etf.sourceUrl, ticker);
    assert.ok(etf.verifiedAt, ticker);
    assert.equal(etf.aumReportedM, null, ticker);
    assert.equal(etf.aumNote, "官方資料中的資產規模尚待核實", ticker);
  }
  assert.equal(byTicker("AVEM.L").isin, "IE000K975W13");
  assert.equal(byTicker("AVGC").isin, "IE000RJECXS5");
  assert.equal(byTicker("DTLA").isin, "IE00BFM6TC58");
});

test("annualized returns have a dated Yahoo source for every listed fund", () => {
  assert.equal(Object.keys(performanceData.returns).length, etfs.length);
  for (const etf of etfs) {
    const result = performanceData.returns[etf.ticker];
    assert.ok(result, etf.ticker);
    assert.ok(result.symbol, etf.ticker);
    for (const field of ["oneYear", "threeYear", "fiveYear"]) {
      assert.ok(result[field] === null || Number.isFinite(result[field]), `${etf.ticker}: ${field}`);
    }
  }
  assert.equal(performanceData.returns["AVEM.L"].threeYear, null);
  assert.equal(performanceData.returns.AVGC.oneYear, 19.6);
  assert.equal(performanceData.returns.DTLA.fiveYear, -7.52);
});

test("missing disclosures and the older LVWC factsheet remain explicit", () => {
  assert.equal(etfs.filter((etf) => etf.factsheetAsOf === "2026-09-30").length, 45);
  const lvwc = byTicker("LVWC");
  assert.equal(lvwc.factsheetAsOf, "2025-11-30");
  assert.equal(lvwc.aumAsOf, "2025-11-28");
  assert.match(lvwc.verificationNote, /未能確認/);
  assert.equal(byTicker("ESAN").trackingError, null);
  assert.match(byTicker("ESAN").trackingErrorNote, /單位/);
  assert.equal(byTicker("SPYL").trackingError, null);
  assert.equal(byTicker("AVGS").trackingError, null);
});

test("verified fund assets do not get confused with share-class assets", () => {
  assert.equal(byTicker("SPYL").aumReportedM, 43773.94);
  assert.equal(byTicker("VWRA").aumReportedM, 87295);
  assert.equal(byTicker("VWRA").aumReportedM, byTicker("VWRD").aumReportedM);
  assert.equal(byTicker("SWDA").aumReportedM, byTicker("IWDA").aumReportedM);
  assert.equal(byTicker("AGAC").aumReportedM, byTicker("AGGU").aumReportedM);
  assert.equal(byTicker("EXUS").aumReportedM, 8110);
  assert.match(byTicker("AVGS").aumNote, /\$1\.7B/);
});

test("average duration is never stored as effective duration", () => {
  for (const ticker of ["VAGU", "VDTA", "VDST", "BB3M"]) {
    const etf = byTicker(ticker);
    assert.equal(etf.effectiveDurationYears, null, ticker);
    assert.ok(Number.isFinite(etf.reportedDurationYears), ticker);
    assert.match(etf.reportedDurationLabel, /Average duration/, ticker);
  }
  assert.equal(byTicker("CBU0").effectiveDurationYears, 6.86);
  assert.equal(byTicker("CBU7").effectiveDurationYears, 4.26);
  assert.equal(byTicker("CBU0").durationAsOf, "2026-10-05");
});

test("rendering preserves income, quotes, source links and the older-source warning", async () => {
  const { document } = await createApp();
  const rows = document.querySelector("#etf-rows").innerHTML;
  assert.equal((rows.match(/<tr>/g) || []).length, 50);
  assert.equal((rows.match(/官方 factsheet/g) || []).length, 48);
  assert.equal((rows.match(/>累積型</g) || []).length, 48);
  assert.equal((rows.match(/>派息型</g) || []).length, 2);
  assert.match(rows, /quote-values/);
  assert.match(rows, /verification-warning/);
  assert.match(rows, /2025-11-30/);
  const renderedRows = [...rows.matchAll(/<tr>([\s\S]*?)<\/tr>/g)];
  for (const [, row] of renderedRows) {
    const ticker = row.match(/<span class="ticker-badge">([^<]+)<\/span>/)[1];
    const etf = etfs.find((item) => item.ticker === ticker);
    assert.match(row, new RegExp(`<td class="isin-cell"><span class="data-main">${etf.isin}</span></td>`), ticker);
  }
  assert.equal(document.querySelector("#data-date").textContent, "2026-12-01");
  const sourceLinks = document.querySelector("#source-links").innerHTML;
  assert.equal((sourceLinks.match(/<a /g) || []).length, 50);
  assert.deepEqual(
    [...sourceLinks.matchAll(/<section class="source-group"><h3>([^<]+)<\/h3>/g)].map((match) => match[1]),
    ["市值加權", "因子", "債券"],
  );
  for (const [label, funds] of [
    ["市值加權", etfs.filter((etf) => etf.category !== "bond" && !(etf.factorTags || []).length)],
    ["因子", etfs.filter((etf) => etf.category !== "bond" && (etf.factorTags || []).length > 0)],
    ["債券", etfs.filter((etf) => etf.category === "bond")],
  ]) {
    const groupStart = sourceLinks.indexOf(`<section class="source-group"><h3>${label}</h3>`);
    assert.notEqual(groupStart, -1, label);
    const groupEnd = sourceLinks.indexOf("</section>", groupStart);
    const group = sourceLinks.slice(groupStart, groupEnd);
    assert.equal((group.match(/<a /g) || []).length, funds.length, label);
    for (const etf of funds) {
      assert.ok(group.includes(`${etf.ticker} ${etf.factsheetLabel || "factsheet"}`), `${label}: ${etf.ticker}`);
    }
  }
});

test("VALU is the website ticker and maps quotes through the VALL IB contract", async () => {
  const { document, api } = await createApp();
  const etf = byTicker("VALU");
  assert.ok(etf);
  assert.equal(etf.ibTicker, "VALL");
  assert.equal(byTicker("VALL"), undefined);
  assert.equal(marketData.quotes.VALU.ibSymbol, "VALL");
  assert.ok(performanceData.returns.VALU);
  api.renderRows([etf], marketData, performanceData);
  let row = document.querySelector("#etf-rows").innerHTML;
  assert.match(row, /class="ticker-badge">VALU<\/span>/);
  assert.match(row, /class="quote-values"/);

  document.querySelector("#search").value = "VALU";
  api.renderRows(etfs, marketData, performanceData);
  row = document.querySelector("#etf-rows").innerHTML;
  assert.match(row, /class="ticker-badge">VALU<\/span>/);
});

test("USD AUM is not labelled as EUR conversion; EUR AUM uses the actual FX snapshot", async () => {
  const { document, api } = await createApp();
  api.renderRows([byTicker("SPYL")], marketData);
  let rows = document.querySelector("#etf-rows").innerHTML;
  assert.match(rows, /\$43\.77bn/);
  assert.doesNotMatch(rows, /按 EUR\/USD/);
  api.renderRows([byTicker("ZPRX")], marketData);
  rows = document.querySelector("#etf-rows").innerHTML;
  assert.ok(rows.includes(`按 EUR/USD ${marketData.fxRates.EURUSD.mid.toFixed(4)} 換算`));
  assert.match(rows, /\$0\.94bn/);
  api.renderRows([byTicker("ZPRX")], { quotes: {}, fxRates: {} });
  assert.match(document.querySelector("#etf-rows").innerHTML, /等待 FX 換算/);
});

test("comparison table has 15 aligned columns including ISIN and no personal rating column", async () => {
  const { document } = await createApp();
  const header = html.match(/<thead>[\s\S]*?<\/thead>/)[0];
  assert.equal((header.match(/<th scope="col">/g) || []).length, 15);
  assert.match(header, /<th scope="col">ISIN<\/th>/);
  assert.doesNotMatch(html, /我的評分|個人評分/);
  const rows = document.querySelector("#etf-rows").innerHTML;
  for (const row of rows.matchAll(/<tr>([\s\S]*?)<\/tr>/g)) {
    assert.equal((row[1].match(/<td(?:\s|>)/g) || []).length, 15);
  }
  assert.doesNotMatch(rows, /rating|待評分|個人評分/);
  assert.match(rows, /1年 <strong>19\.60%<\/strong>/);
  assert.match(rows, /Yahoo Finance/);
});

test("date column displays share-class inception instead of listing date", async () => {
  const { document, api } = await createApp();
  api.renderRows([byTicker("AVGS")], marketData);
  let rows = document.querySelector("#etf-rows").innerHTML;
  assert.doesNotMatch(rows, /2024年12月4日/);
  assert.match(rows, /2024年9月25日/);
  assert.match(html, /<th scope="col">份額類別成立日期<\/th>/);
  assert.doesNotMatch(html, /<th scope="col">上市日期<\/th>/);
  api.renderRows([{ ...byTicker("AVGS"), inceptionDate: null }], marketData);
  rows = document.querySelector("#etf-rows").innerHTML;
  assert.match(rows, /class="date-cell">.*待核實/);
  assert.doesNotMatch(rows, /2024年12月4日/);
});

test("bond duration uses starred averages only when effective duration is unavailable", async () => {
  const { document, api } = await createApp();
  for (const ticker of ["VAGU", "VDTA", "VDST", "BB3M"]) {
    const etf = byTicker(ticker);
    api.renderRows([etf], marketData);
    const rows = document.querySelector("#etf-rows").innerHTML;
    assert.ok(rows.includes(`class="data-main">${etf.reportedDurationYears.toFixed(2)} 年<span`));
    assert.match(rows, />\*<\/span>/);
    assert.match(rows, /\* 平均存續期（Average duration）/);
    assert.match(rows, /截至 2026年9月30日/);
    assert.doesNotMatch(rows, /Factsheet 只列平均存續期/);
  }
  api.renderRows([{ ...byTicker("CBU0"), reportedDurationYears: 9, reportedDurationLabel: "Average duration" }], marketData);
  let rows = document.querySelector("#etf-rows").innerHTML;
  assert.match(rows, /class="data-main">6\.86 年<\/span>/);
  assert.doesNotMatch(rows, />\*<\/span>/);
  for (const invalidAverage of [
    { reportedDurationYears: null },
    { reportedDurationYears: 1, reportedDurationLabel: "Average maturity" },
  ]) {
    api.renderRows([{ ...byTicker("VAGU"), ...invalidAverage }], marketData);
    rows = document.querySelector("#etf-rows").innerHTML;
    assert.match(rows, /class="duration-cell"><span class="pending">待核實/);
    assert.doesNotMatch(rows, />\*<\/span>/);
  }
  api.renderRows([{ ...byTicker("VALU"), reportedDurationYears: 9, reportedDurationLabel: "Average duration" }], marketData);
  assert.match(document.querySelector("#etf-rows").innerHTML, /class="duration-cell"><span class="pending">—<\/span>/);
  assert.match(html, /\* 債券 ETF 未披露有效存續期時/);
});

test("unverified income is not inferred from a fund name", async () => {
  const { api } = await createApp();
  assert.match(api.incomeTreatmentMarkup({ name: "Example Acc" }), /待核實/);
  assert.match(api.incomeTreatmentMarkup({ incomeTreatment: "Accumulating" }), /累積型/);
});

test("filters, search, empty state and reset still work", async () => {
  const { document } = await createApp();
  const category = document.querySelector("#category-filter");
  category.value = "bond";
  category.handlers.change();
  assert.equal((document.querySelector("#etf-rows").innerHTML.match(/<tr>/g) || []).length, 13);
  const search = document.querySelector("#search");
  search.value = "NOT_A_REAL_TICKER";
  search.handlers.input();
  assert.equal(document.querySelector("#empty-state").hidden, false);
  document.querySelector("#reset-filters").handlers.click();
  assert.equal(category.value, "all");
  assert.equal(search.value, "");
  assert.equal((document.querySelector("#etf-rows").innerHTML.match(/<tr>/g) || []).length, 50);
});

test("IB search aliases are displayed and searchable without replacing primary tickers or quotes", async () => {
  const { document } = await createApp();
  const search = document.querySelector("#search");
  assert.equal(etfs.filter((etf) => etf.ibSearchTickers?.length).length, 3);
  for (const [ticker, alias] of [["CBU0", "CSBGU0"], ["CBU3", "CSBGU3"], ["CBU7", "CSBGU7"]]) {
    assert.deepEqual(byTicker(ticker).ibSearchTickers, [alias]);
    for (const query of [ticker, ` ${alias.toLowerCase()} `]) {
      search.value = query;
      search.handlers.input();
      const rows = document.querySelector("#etf-rows").innerHTML;
      assert.equal((rows.match(/<tr>/g) || []).length, 1);
      assert.ok(rows.includes(`<span class="ticker-badge">${ticker}</span>`));
      assert.ok(rows.includes(`IB 搜尋代號：${alias}`));
      assert.match(rows, /quote-values/);
      assert.equal(document.querySelector("#empty-state").hidden, true);
    }
  }
  document.querySelector("#category-filter").value = "equity";
  search.handlers.input();
  assert.equal(document.querySelector("#etf-rows").innerHTML, "");
  assert.equal(document.querySelector("#empty-state").hidden, false);
  document.querySelector("#reset-filters").handlers.click();
  assert.equal((document.querySelector("#etf-rows").innerHTML.match(/IB 搜尋代號：/g) || []).length, 3);
});

test("both portfolio examples have exact weights and distinguish the equity denominator", () => {
  assert.ok(html.indexOf('id="compare"') < html.indexOf('id="allocation"'));
  assert.ok(html.indexOf('id="allocation"') < html.indexOf('id="method"'));
  const allocation = html.slice(html.indexOf('<section class="allocation'), html.indexOf('<section class="method'));
  const weights = [...allocation.matchAll(/--allocation-weight: (\d+)/g)].map((match) => Number(match[1]));
  assert.deepEqual(weights, [80, 20, 60, 20, 20]);
  assert.equal(weights[0] + weights[1], 100);
  assert.equal(weights.slice(2).reduce((sum, value) => sum + value, 0), 100);
  assert.equal(60 / 80 * 100, 75);
  assert.equal(20 / 80 * 100, 25);
  assert.match(allocation, /75% market cap weighted/);
  assert.match(allocation, /25% 側重 small cap value tilt/);
  assert.match(allocation, /並非整體組合的 75%／25%/);
  assert.match(allocation, /不是個人化投資建議/);
});

test("header links to example portfolios between the field guide and sources", () => {
  assert.match(html, /<title>基斯的理財投資筆記｜UCITS ETF 比較<\/title>/);
  assert.match(html, /<a class="brand" href="#top" aria-label="基斯的理財投資筆記首頁">[\s\S]*?<span>基斯的理財投資筆記<span class="brand-subtitle">UCITS ETF FIELDNOTES<\/span><\/span>/);
  const navigation = html.match(/<nav aria-label="主導覽">([\s\S]*?)<\/nav>/)[1];
  const links = [...navigation.matchAll(/<a href="([^"]+)">([^<]+)<\/a>/g)]
    .map(([, href, label]) => ({ href, label }));
  const readingGuideIndex = links.findIndex((link) => link.href === "#method");
  assert.deepEqual(links[readingGuideIndex + 1], { href: "#allocation", label: "範例組合" });
  assert.equal(links[readingGuideIndex + 2].href, "#sources");
});
