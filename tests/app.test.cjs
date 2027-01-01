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

const createElement = (selector) => {
  const attributes = new Map();
  const classNames = new Set();
  return {
    value: selector.endsWith("-filter") ? "all" : "",
    checked: false,
    innerHTML: "",
    textContent: "",
    hidden: false,
    handlers: {},
    dataset: {},
    classList: {
      add(...names) { names.forEach((name) => classNames.add(name)); },
      remove(...names) { names.forEach((name) => classNames.delete(name)); },
      toggle(name, force) {
        const next = force === undefined ? !classNames.has(name) : Boolean(force);
        classNames[next ? "add" : "delete"](name);
        return next;
      },
      contains: (name) => classNames.has(name),
    },
    setAttribute(name, value) { attributes.set(name, String(value)); },
    getAttribute(name) { return attributes.has(name) ? attributes.get(name) : null; },
    removeAttribute(name) { attributes.delete(name); },
    addEventListener(event, handler) { this.handlers[event] = handler; },
  };
};

const createApp = async () => {
  const elements = new Map();
  const errors = [];
  const document = {
    querySelector(selector) {
      if (!elements.has(selector)) elements.set(selector, createElement(selector));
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
  vm.runInContext("globalThis.api = { renderRows, renderSources, incomeTreatmentMarkup, toggleComparison, compareBySort, comparisonTickers, incomeClass, resolveHkdPerUsd, allocationEstimate };", context);
  await context.ready;
  assert.deepEqual(errors, []);
  return { document, api: context.api };
};

test("the original 46 listing records have official factsheet provenance and verified core fields", () => {
  assert.equal(etfs.length, 50);
  assert.equal(new Set(etfs.map((etf) => etf.ticker)).size, 50);
  const hosts = new Set([
    "fund-docs.vanguard.com", "www.ishares.com", "www.ssga.com", "etf.dws.com",
    "www.invesco.com", "www.amundietf.com", "www.amundietf.co.uk", "www.amundietf.fr",
    "res.avantisinvestors.com", "www.avantisinvestors.com", "docfinder.bnpparibas-am.com", "jp.techrules.com",
  ]);
  const original = etfs.filter((etf) => etf.verifiedAt === "2027-01-01");
  assert.equal(original.length, 50);
  for (const etf of original) {
    assert.match(etf.isin, /^[A-Z]{2}[A-Z0-9]{10}$/, etf.ticker);
    assert.equal(etf.verifiedAt, "2027-01-01", etf.ticker);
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
  assert.equal(etf.aumReportedM, 5.96);
  assert.equal(etf.aumReportedCurrency, "USD");
  assert.equal(etf.aumAsOf, "2026-12-31");
  assert.equal(etf.inceptionDate, "2026-11-20");
  assert.equal(etf.listingDate, "2026-11-30");
  assert.equal(etf.trackingError, null);
  assert.equal(etf.trackingErrorPeriod, null);
  assert.equal(etf.ter, 0.07);
  assert.equal(etf.quoteCurrency, "GBP");
  assert.equal(etf.quoteExchange, "LSE");
  assert.equal(etf.ibPrimaryExchange, "LSEETF");
  const factsheet = "https://www.ishares.com/uk/individual/en/literature/fact-sheet/iwrl-ishares-msci-all-country-world-imi-swap-ucits-etf-fund-fact-sheet-en-gb.pdf";
  assert.equal(etf.sourceUrl, factsheet);
  assert.equal(etf.factsheetUrl, factsheet);
  assert.equal(etfs.filter((item) => item.isin === "IE0000ZUYO74").length, 1);
  assert.equal(etfs.some((item) => item.isin === "IE000AXZGHD3" || item.ticker === "IWLR"), false);
  assert.equal(performanceData.returns.IWRL.symbol, "IWRL.L");
  assert.equal(performanceData.returns.IWRL.asOf, "2026-12-31");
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
  assert.doesNotMatch(rows, /未滿一年|未滿三年|未滿五年/);
  assert.match(rows, /Yahoo Finance/);
  api.renderRows([etf], marketData, performanceData);
  const row = document.querySelector("#etf-rows").innerHTML;
  assert.match(row, /2026年11月20日/);
  assert.doesNotMatch(row, /2026年11月30日/);
  assert.match(row, /\$0\.01bn/);
  assert.doesNotMatch(row, /\$0\.00bn/);
  assert.match(row, /IB 流動性偏低/);
  assert.match(document.querySelector("#quote-status").textContent, /延遲報價 · IWRL 已更新/);
  assert.match(document.querySelector("#quote-snapshot-date").textContent, /2026年11月5日/);
});

test("the requested Avantis and iShares funds are present with verified factsheet data", () => {
  for (const ticker of ["AVEM.L", "AVGC", "DTLA"]) {
    const etf = byTicker(ticker);
    assert.ok(etf, ticker);
    assert.match(etf.isin, /^[A-Z]{2}[A-Z0-9]{10}$/, ticker);
    assert.ok(etf.factsheetUrl && etf.sourceUrl, ticker);
    assert.equal(etf.verifiedAt, "2027-01-01", ticker);
    assert.equal(etf.factsheetAsOf, "2026-11-30", ticker);
    assert.ok(Number.isFinite(etf.aumReportedM) && etf.aumReportedM > 0, ticker);
  }
  assert.equal(byTicker("AVEM.L").isin, "IE000K975W13");
  assert.equal(byTicker("AVEM.L").aumReportedM, 317.2);
  assert.equal(byTicker("AVGC").isin, "IE000RJECXS5");
  assert.equal(byTicker("AVGC").aumReportedM, 878.4);
  assert.equal(byTicker("DTLA").isin, "IE00BFM6TC58");
  assert.equal(byTicker("DTLA").aumReportedM, 7347.7);
  assert.equal(byTicker("DTLA").effectiveDurationYears, 14.97);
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
  assert.equal(performanceData.returns.AVGC.oneYear, 8.69);
  assert.equal(performanceData.returns.DTLA.fiveYear, -8.43);
  assert.equal(performanceData.returns.ESAN.oneYear, 19.52);
  assert.equal(performanceData.returns.AGAC.symbol, "AGAC.AS");
  assert.equal(performanceData.returns.AGAC.oneYear, -3.48);
  assert.equal(performanceData.source, "Yahoo Finance");
});

test("missing disclosures and the LVWC source note remain explicit", () => {
  assert.equal(etfs.filter((etf) => etf.factsheetAsOf === "2026-11-30").length, 50);
  const lvwc = byTicker("LVWC");
  assert.equal(lvwc.factsheetAsOf, "2026-11-30");
  assert.equal(lvwc.aumAsOf, "2026-12-30");
  assert.match(lvwc.verificationNote, /法國網站/);
  assert.equal(byTicker("ESAN").trackingError, null);
  assert.match(byTicker("ESAN").trackingErrorNote, /單位/);
  assert.equal(byTicker("SPYL").trackingError, 0.02);
  assert.equal(byTicker("AVGS").trackingError, null);
});

test("Avantis funds show benchmark return gaps instead of tracking error", async () => {
  const expected = {
    AVGS: {
      isin: "IE0003R87OG3",
      name: "Avantis Global Small Cap Value UCITS ETF USD Acc",
      benchmarkName: "MSCI World Small Cap Value Index",
      oneYear: { fund: 18.37, benchmark: 11.74, diff: "+6.63" },
      sinceInception: { fund: 16.85, benchmark: 12.91, diff: "+3.94" },
    },
    AVGC: {
      isin: "IE000RJECXS5",
      name: "Avantis Global Equity UCITS ETF USD Acc",
      benchmarkName: "MSCI World IMI Index",
      oneYear: { fund: 12.10, benchmark: 8.60, diff: "+3.50" },
      sinceInception: { fund: 14.96, benchmark: 13.14, diff: "+1.82" },
    },
    "AVEM.L": {
      isin: "IE000K975W13",
      name: "Avantis Emerging Markets Equity UCITS ETF USD Acc",
      benchmarkName: "MSCI Emerging Markets IMI Index",
      oneYear: { fund: 10.89, benchmark: 12.20, diff: "-1.31" },
      sinceInception: { fund: 18.97, benchmark: 18.12, diff: "+0.85" },
    },
  };
  assert.deepEqual(etfs.filter((etf) => etf.issuer === "Avantis").map((etf) => etf.ticker), ["AVGS", "AVEM.L", "AVGC"]);
  assert.equal(etfs.some((etf) => /America|Europe|Pacific/.test(etf.name) && etf.issuer === "Avantis"), false);
  for (const [ticker, spec] of Object.entries(expected)) {
    const etf = byTicker(ticker);
    assert.equal(etf.isin, spec.isin, ticker);
    assert.equal(etf.name, spec.name, ticker);
    assert.equal(etf.shareClassCurrency, "USD", ticker);
    assert.equal(etf.incomeTreatment, "Accumulation", ticker);
    assert.equal(etf.trackingError, null, ticker);
    assert.equal(etf.benchmarkComparison.benchmarkName, spec.benchmarkName, ticker);
    assert.equal(etf.benchmarkComparison.asOf, "2026-11-30", ticker);
    assert.deepEqual(etf.benchmarkComparison.oneYear, { fund: spec.oneYear.fund, benchmark: spec.oneYear.benchmark }, ticker);
    assert.deepEqual(etf.benchmarkComparison.sinceInception, { fund: spec.sinceInception.fund, benchmark: spec.sinceInception.benchmark }, ticker);
    assert.equal(performanceData.returns[ticker].threeYear, null, ticker);
  }
  assert.match(html, /追蹤\/基準誤差/);
  assert.doesNotMatch(html, /<a class="header-term" href="#term-tracking-error">追蹤誤差<\/a>/);
  assert.match(html, /不是統計追蹤誤差/);
  assert.match(html, /成立至今年化回報減基準年化回報的差距/);
  const { document, api } = await createApp();
  api.renderRows([byTicker("AVGS"), byTicker("AVGC"), byTicker("AVEM.L"), byTicker("SPYL")], marketData, performanceData);
  const rows = document.querySelector("#etf-rows").innerHTML;
  const cards = document.querySelector("#etf-cards").innerHTML;
  for (const htmlChunk of [rows, cards]) {
    assert.match(htmlChunk, /\+3\.94%/);
    assert.match(htmlChunk, /\+1\.82%/);
    assert.match(htmlChunk, /\+0\.85%/);
    assert.match(htmlChunk, /0\.02%/);
    assert.doesNotMatch(htmlChunk, /1年 \+|成立至今|個百分點|（年化）|相對基準的回報差距|MSCI World Small Cap Value Index|MSCI World IMI Index|MSCI Emerging Markets IMI Index/);
    assert.doesNotMatch(htmlChunk, /\+6\.63|\+3\.50|-1\.31/);
    assert.doesNotMatch(htmlChunk, /未滿一年|未滿三年|未滿五年/);
    assert.doesNotMatch(htmlChunk, /<dt>追蹤誤差<\/dt>/);
  }
  assert.match(cards, /<dt>追蹤\/基準誤差<\/dt>/);
  api.toggleComparison("AVGS", true);
  api.toggleComparison("SPYL", true);
  api.renderRows(etfs, marketData, performanceData);
  const comparison = document.querySelector("#comparison-body").innerHTML;
  const comparisonCards = document.querySelector("#comparison-cards").innerHTML;
  assert.match(comparison, /追蹤\/基準誤差/);
  assert.match(comparison, /\+3\.94%/);
  assert.match(comparison, /0\.02%/);
  assert.doesNotMatch(comparison, /1年 \+|成立至今|個百分點|相對基準的回報差距|未滿三年|未滿五年|\+6\.63/);
  assert.match(comparisonCards, /追蹤\/基準誤差/);
  assert.match(comparisonCards, /\+3\.94%/);
  assert.doesNotMatch(comparisonCards, /成立至今|\+6\.63/);
});

test("a missing return that is not due to fund age keeps its own note", async () => {
  const { document, api } = await createApp();
  const etf = { ...byTicker("SPYL"), inceptionDate: "2010-01-01" };
  api.renderRows([etf], marketData, {
    ...performanceData,
    returns: {
      ...performanceData.returns,
      SPYL: { ...performanceData.returns.SPYL, fiveYear: null, note: "來源未有足夠歷史價格" },
    },
  });
  const rows = document.querySelector("#etf-rows").innerHTML;
  assert.match(rows, /來源未有足夠歷史價格/);
  assert.doesNotMatch(rows, /5年 <strong>/);
  assert.doesNotMatch(rows, /未滿五年/);
});

test("verified fund assets do not get confused with share-class assets", () => {
  assert.equal(byTicker("SPYL").aumReportedM, 45658.55);
  assert.equal(byTicker("VWRA").aumReportedM, 90753);
  assert.equal(byTicker("VWRA").aumReportedM, byTicker("VWRD").aumReportedM);
  assert.equal(byTicker("SWDA").aumReportedM, byTicker("IWDA").aumReportedM);
  assert.equal(byTicker("AGAC").aumReportedM, byTicker("AGGU").aumReportedM);
  assert.equal(byTicker("EXUS").aumReportedM, 8370);
  assert.match(byTicker("AVGS").aumNote, /\$1\.9B/);
});

test("average duration is never stored as effective duration", () => {
  for (const ticker of ["VAGU", "VDTA", "VDST", "BB3M"]) {
    const etf = byTicker(ticker);
    assert.equal(etf.effectiveDurationYears, null, ticker);
    assert.ok(Number.isFinite(etf.reportedDurationYears), ticker);
    assert.match(etf.reportedDurationLabel, /Average duration/, ticker);
  }
  assert.equal(byTicker("CBU0").effectiveDurationYears, 6.95);
  assert.equal(byTicker("CBU7").effectiveDurationYears, 4.28);
  assert.equal(byTicker("CBU0").durationAsOf, "2026-12-08");
});

test("rendering preserves income, quotes, source links and the older-source warning", async () => {
  const { document } = await createApp();
  const rows = document.querySelector("#etf-rows").innerHTML;
  assert.equal((rows.match(/<tr>/g) || []).length, 50);
  assert.equal((rows.match(/官方 factsheet/g) || []).length, 50);
  assert.equal((rows.match(/>累積型</g) || []).length, 48);
  assert.equal((rows.match(/>派息型</g) || []).length, 2);
  assert.match(rows, /quote-values/);
  assert.match(rows, /verification-warning/);
  assert.match(rows, /2026-11-30/);
  const renderedRows = [...rows.matchAll(/<tr>([\s\S]*?)<\/tr>/g)];
  for (const [, row] of renderedRows) {
    const ticker = row.match(/<span class="ticker-badge">([^<]+)<\/span>/)[1];
    const etf = etfs.find((item) => item.ticker === ticker);
    assert.match(row, new RegExp(`<td class="isin-cell"><span class="data-main">${etf.isin}</span></td>`), ticker);
  }
  assert.equal(document.querySelector("#data-date").textContent, "2027-01-01");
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
  assert.match(rows, /\$45\.66bn/);
  assert.doesNotMatch(rows, /按 EUR\/USD/);
  api.renderRows([byTicker("ZPRX")], marketData);
  rows = document.querySelector("#etf-rows").innerHTML;
  assert.ok(rows.includes(`按 EUR/USD ${marketData.fxRates.EURUSD.mid.toFixed(4)} 換算`));
  assert.match(rows, /\$0\.93bn/);
  api.renderRows([byTicker("ZPRX")], { quotes: {}, fxRates: {} });
  assert.match(document.querySelector("#etf-rows").innerHTML, /等待 FX 換算/);
});

test("comparison table has 18 aligned columns including ISIN, domicile and no personal rating column", async () => {
  const { document } = await createApp();
  const header = html.match(/<table class="etf-table"[\s\S]*?<thead>[\s\S]*?<\/thead>/)[0];
  const headerCells = [...header.matchAll(/<th\b[^>]*>/g)];
  assert.equal(headerCells.length, 18);
  assert.equal(headerCells.filter((match) => match[0].includes('aria-sort="none"')).length, 7);
  assert.match(header, /<th scope="col">ISIN<\/th>/);
  assert.doesNotMatch(html, /我的評分|個人評分/);
  const rows = document.querySelector("#etf-rows").innerHTML;
  for (const row of rows.matchAll(/<tr>([\s\S]*?)<\/tr>/g)) {
    assert.equal((row[1].match(/<td(?:\s|>)/g) || []).length, 18);
  }
  assert.doesNotMatch(rows, /rating|待評分|個人評分/);
  assert.match(rows, /<strong>8\.69%<\/strong>/);
  assert.doesNotMatch(rows, /1年 <strong>/);
  assert.doesNotMatch(rows, /3年 <strong>/);
  assert.doesNotMatch(rows, /5年 <strong>/);
  assert.match(rows, /Yahoo Finance/);
});

test("date column displays share-class inception instead of listing date", async () => {
  const { document, api } = await createApp();
  api.renderRows([byTicker("AVGS")], marketData);
  let rows = document.querySelector("#etf-rows").innerHTML;
  assert.doesNotMatch(rows, /2024年12月4日/);
  assert.match(rows, /2024年9月25日/);
  assert.match(html, /data-sort-key="inception"[^>]*>份額類別成立日期/);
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
    assert.match(rows, /截至 2026年11月30日/);
    assert.doesNotMatch(rows, /Factsheet 只列平均存續期/);
  }
  api.renderRows([{ ...byTicker("CBU0"), reportedDurationYears: 9, reportedDurationLabel: "Average duration" }], marketData);
  let rows = document.querySelector("#etf-rows").innerHTML;
  assert.match(rows, /class="data-main">6\.95 年<\/span>/);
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

const rowTickers = (rows) => [...rows.matchAll(/ticker-badge">([^<]+)/g)].map((match) => match[1]);

const selectCompare = (document, ticker) => {
  document.querySelector("#etf-rows").handlers.change({
    target: {
      classList: { contains: (name) => name === "compare-toggle" },
      dataset: { ticker },
      checked: true,
    },
  });
};

test("side-by-side comparison keeps at most three funds and survives filters", async () => {
  const { document, api } = await createApp();
  selectCompare(document, "VWRA");
  selectCompare(document, "CSPX");
  selectCompare(document, "CBU0");
  selectCompare(document, "SPYL");
  assert.deepEqual([...api.comparisonTickers], ["VWRA", "CSPX", "CBU0"]);
  assert.equal(document.querySelector("#comparison-panel").hidden, false);
  assert.match(document.querySelector("#comparison-summary").textContent, /已達並列比較上限/);
  assert.match(document.querySelector("#compare-limit").textContent, /未能加入 SPYL/);
  assert.equal(document.querySelector("#compare-limit").hidden, false);
  const panel = document.querySelector("#comparison-body").innerHTML;
  for (const ticker of ["VWRA", "CSPX", "CBU0"]) {
    assert.ok(panel.includes(byTicker(ticker).isin), ticker);
    assert.ok(panel.includes(byTicker(ticker).name), ticker);
  }
  assert.doesNotMatch(panel, />SPYL</);
  assert.match(panel, /有效存續期/);
  assert.match(panel, /累積型/);
  assert.match(document.querySelector("#etf-rows").innerHTML, /data-ticker="VWRA"[^>]*checked/);
  assert.equal((document.querySelector("#etf-rows").innerHTML.match(/spread-pill/g) || []).length, 50);

  document.querySelector("#category-filter").value = "bond";
  document.querySelector("#category-filter").handlers.change();
  assert.deepEqual([...api.comparisonTickers], ["VWRA", "CSPX", "CBU0"]);
  assert.match(document.querySelector("#comparison-head").innerHTML, /data-remove-ticker="VWRA"/);
  assert.ok(document.querySelector("#comparison-body").innerHTML.includes(byTicker("VWRA").name));
  assert.doesNotMatch(document.querySelector("#etf-rows").innerHTML, /ticker-badge">VWRA/);
  assert.match(document.querySelector("#etf-rows").innerHTML, /data-ticker="CBU0"[^>]*checked/);

  document.querySelector("#comparison-panel").handlers.click({
    target: { dataset: { removeTicker: "VWRA" }, getAttribute: () => null },
  });
  assert.deepEqual([...api.comparisonTickers], ["CSPX", "CBU0"]);
  assert.equal(document.querySelector("#compare-limit").hidden, true);

  document.querySelector("#clear-comparison").handlers.click();
  assert.deepEqual([...api.comparisonTickers], []);
  assert.equal(document.querySelector("#comparison-panel").hidden, true);
  document.querySelector("#reset-filters").handlers.click();
  assert.equal((document.querySelector("#etf-rows").innerHTML.match(/<tr>/g) || []).length, 50);
});

test("equity-only comparison omits duration and does not duplicate the spread percentage", async () => {
  const { document, api } = await createApp();
  api.toggleComparison("VWRA", true);
  api.toggleComparison("CSPX", true);
  api.renderRows(etfs, marketData, performanceData);
  const panel = document.querySelector("#comparison-body").innerHTML;
  assert.match(panel, /Bid \/ ask 及差價/);
  assert.equal((panel.match(/spread-pill/g) || []).length, 2);
  assert.doesNotMatch(panel, /有效存續期/);
  api.renderRows([byTicker("VWRA")], marketData, performanceData);
  const row = document.querySelector("#etf-rows").innerHTML;
  assert.equal((row.match(/class="spread-pill"/g) || []).length, 1);
  assert.match(row, /bps · /);
});

test("sortable columns cycle high-to-low, low-to-high, then the default order", async () => {
  const { document } = await createApp();
  const tickers = () => rowTickers(document.querySelector("#etf-rows").innerHTML);
  const click = (id) => document.querySelector(id).handlers.click();

  click("#sort-ter");
  assert.equal(document.querySelector("#sort-ter").getAttribute("aria-sort"), "descending");
  assert.equal(tickers()[0], "LVWC");
  click("#sort-ter");
  assert.equal(document.querySelector("#sort-ter").getAttribute("aria-sort"), "ascending");
  assert.equal(tickers()[0], "SPYL");
  click("#sort-ter");
  assert.equal(document.querySelector("#sort-ter").getAttribute("aria-sort"), "none");
  assert.equal(tickers()[0], "IWRL");
  assert.equal(tickers()[1], "VALU");

  click("#sort-one-year");
  assert.equal(document.querySelector("#sort-ter").getAttribute("aria-sort"), "none");
  assert.equal(document.querySelector("#sort-one-year").getAttribute("aria-sort"), "descending");
  assert.deepEqual(tickers().slice(-2), ["IWRL", "VALU"]);
  click("#sort-one-year");
  assert.equal(document.querySelector("#sort-one-year").getAttribute("aria-sort"), "ascending");
  assert.deepEqual(tickers().slice(-2), ["IWRL", "VALU"]);
  const ascendingReturns = tickers().slice(0, -2).map((ticker) => performanceData.returns[ticker].oneYear);
  assert.ok(ascendingReturns.every((value, index) => index === 0 || value >= ascendingReturns[index - 1]));

  click("#sort-aum");
  assert.deepEqual(tickers().slice(-3), ["AVEM.L", "LVWC", "IWRL"]);
  click("#sort-aum");
  assert.equal(tickers()[0], "IWRL");
  assert.equal(tickers().at(-1), "CSPX");

  click("#sort-spread");
  assert.equal(document.querySelector("#sort-spread").getAttribute("aria-sort"), "descending");
  assert.equal(tickers()[0], "WMSE");
  click("#sort-spread");
  assert.equal(tickers()[0], "VDST");

  click("#sort-inception");
  assert.equal(tickers()[0], "IWRL");
  click("#sort-inception");
  assert.equal(tickers()[0], "MXUS");

  document.querySelector("#category-filter").value = "bond";
  document.querySelector("#category-filter").handlers.change();
  click("#sort-five-year");
  const bondTickers = tickers();
  assert.equal(bondTickers.length, 13);
  assert.ok(bondTickers.every((ticker) => byTicker(ticker).category === "bond"));
  const fiveYearTail = bondTickers.filter((ticker) => !Number.isFinite(performanceData.returns[ticker].fiveYear));
  assert.deepEqual(bondTickers.slice(-fiveYearTail.length), fiveYearTail);
});

test("spread, liquidity, issuer and income filters are computed from the data and reset together", async () => {
  const { document, api } = await createApp();
  const tight = etfs.filter((etf) => {
    const spreadBps = marketData.quotes[etf.ticker]?.spreadBps;
    return Number.isFinite(spreadBps) && spreadBps <= 5;
  });
  const low = etfs.filter((etf) => marketData.quotes[etf.ticker]?.liquidityStatus === "low");
  assert.equal(tight.length, 24);
  assert.equal(low.length, 11);
  assert.equal(api.incomeClass(byTicker("ESAN")), "accumulating");
  assert.equal(api.incomeClass(byTicker("VWRD")), "distributing");
  assert.equal(api.incomeClass(byTicker("AGGG")), "distributing");

  const note = document.querySelector("#quote-filter-note").textContent;
  assert.match(note, /延遲報價快照，並非即時報價/);
  assert.match(note, /2026年11月5日（49 隻）/);
  assert.match(note, /IWRL 為 2026年12月1日/);
  assert.doesNotMatch(html, /id="quote-filter-note">[^<]*2026年11月5日/);

  document.querySelector("#tight-spread-filter").checked = true;
  document.querySelector("#tight-spread-filter").handlers.change();
  assert.equal(rowTickers(document.querySelector("#etf-rows").innerHTML).length, tight.length);
  assert.ok(rowTickers(document.querySelector("#etf-rows").innerHTML).every((ticker) => tight.some((etf) => etf.ticker === ticker)));

  document.querySelector("#hide-low-liquidity-filter").checked = true;
  document.querySelector("#hide-low-liquidity-filter").handlers.change();
  const both = tight.filter((etf) => etf.liquidityStatus !== "low" && marketData.quotes[etf.ticker].liquidityStatus !== "low");
  assert.equal(rowTickers(document.querySelector("#etf-rows").innerHTML).length, both.length);

  document.querySelector("#reset-filters").handlers.click();
  assert.equal(document.querySelector("#tight-spread-filter").checked, false);
  assert.equal(document.querySelector("#hide-low-liquidity-filter").checked, false);

  document.querySelector("#issuer-filter").value = "iShares";
  document.querySelector("#issuer-filter").handlers.change();
  const shownIssuers = rowTickers(document.querySelector("#etf-rows").innerHTML);
  assert.deepEqual([...shownIssuers].sort(), etfs.filter((etf) => etf.issuer === "iShares").map((etf) => etf.ticker).sort());
  assert.ok(document.querySelector("#issuer-filter").innerHTML.includes("iShares"));
  assert.ok(document.querySelector("#issuer-filter").innerHTML.includes("State Street SPDR"));
  assert.match(html, /id="income-filter"[\s\S]*累積型[\s\S]*派息型/);

  document.querySelector("#income-filter").value = "distributing";
  document.querySelector("#issuer-filter").value = "all";
  document.querySelector("#income-filter").handlers.change();
  assert.deepEqual(rowTickers(document.querySelector("#etf-rows").innerHTML), ["VWRD", "AGGG"]);

  document.querySelector("#income-filter").value = "accumulating";
  document.querySelector("#income-filter").handlers.change();
  const accumulating = rowTickers(document.querySelector("#etf-rows").innerHTML);
  assert.equal(accumulating.length, 48);
  assert.ok(accumulating.includes("ESAN"));
  assert.ok(!accumulating.includes("VWRD"));
  assert.ok(!accumulating.includes("AGGG"));

  document.querySelector("#search").value = "VWRA";
  document.querySelector("#income-filter").value = "all";
  document.querySelector("#search").handlers.input();
  assert.deepEqual(rowTickers(document.querySelector("#etf-rows").innerHTML), ["VWRA"]);

  document.querySelector("#reset-filters").handlers.click();
  assert.equal(document.querySelector("#issuer-filter").value, "all");
  assert.equal(document.querySelector("#income-filter").value, "all");
  assert.equal(document.querySelector("#search").value, "");
  assert.equal(document.querySelector("#category-filter").value, "all");
  assert.equal(rowTickers(document.querySelector("#etf-rows").innerHTML).length, 50);
  assert.equal(rowTickers(document.querySelector("#etf-rows").innerHTML)[0], "IWRL");
});

test("header links follow the order a reader meets the sections", () => {
  assert.match(html, /<title>基斯的理財投資筆記｜UCITS ETF 比較<\/title>/);
  assert.match(html, /<a class="brand" href="#top" aria-label="基斯的理財投資筆記首頁">[\s\S]*?<span>基斯的理財投資筆記<span class="brand-subtitle">UCITS ETF FIELDNOTES<\/span><\/span>/);
  const navigation = html.match(/<nav aria-label="主導覽">([\s\S]*?)<\/nav>/)[1];
  const links = [...navigation.matchAll(/<a href="([^"]+)">([^<]+)<\/a>/g)]
    .map(([, href, label]) => ({ href, label }));
  assert.deepEqual(links, [
    { href: "./wizard.html", label: "60 秒選 ETF" },
    { href: "#compare", label: "ETF 比較" },
    { href: "#allocation", label: "範例組合" },
    { href: "#method", label: "閱讀指引" },
    { href: "#sources", label: "資料來源" },
    { href: "./backtest.html", label: "全球分散回測" },
    { href: "./dip-strategy.html", label: "撈底策略" },
    { href: "./tools.html", label: "全部工具" },
    { href: "./wizard.html", label: "60 秒選 ETF" },
    { href: "./risk.html", label: "風險評估" },
    { href: "./calculator.html", label: "月供計算器" },
    { href: "./fire.html", label: "FIRE 計算器" },
    { href: "./coast-fire.html", label: "Coast FIRE 計算器" },
    { href: "./rebalance.html", label: "再平衡計算器" },
    { href: "./switch.html", label: "換倉計算器" },
    { href: "./health.html", label: "組合健檢" },
    { href: "./rent-buy.html", label: "買樓 vs 租樓" },
    { href: "./mpf-tvc.html", label: "MPF自願供款/扣稅年金計算器" },
    { href: "./annuity.html", label: "自製年金" },
    { href: "./misconceptions.html#dividend", label: "收息不等如穩陣" },
    { href: "./misconceptions.html#dip", label: "等待撈底" },
    { href: "./misconceptions.html#withdrawal", label: "提領期熊市賣股" },
  ]);
  assert.match(navigation, /<summary>回測<\/summary>/);
  assert.doesNotMatch(navigation, /<summary>全球分散回測<\/summary>/);
  assert.match(navigation, /<summary>理財小工具<\/summary>/);
  assert.match(navigation, /<summary>常見謬誤<\/summary>/);
  assert.match(navigation, /<a href="\.\/mpf-tvc\.html">MPF自願供款\/扣稅年金計算器<\/a>\s*<a href="\.\/annuity\.html">自製年金<\/a>/);
  assert.doesNotMatch(navigation, /<\/details>\s*<a href="\.\/annuity\.html">自製年金<\/a>/);
  assert.doesNotMatch(html, /<a href="\.\/calculator\.html">月供計算器<\/a>\s*<\/nav>/);
  assert.ok(html.indexOf('id="compare"') < html.indexOf('id="allocation"'));
  assert.ok(html.indexOf('id="allocation"') < html.indexOf('id="method"'));
  assert.ok(html.indexOf('id="method"') < html.indexOf('id="sources"'));
  assert.match(html, /基斯的理財投資筆記<span class="brand-subtitle">UCITS ETF FIELDNOTES<\/span>/);
  assert.doesNotMatch(html, /UCITS ETF 指數投資指南/);
  assert.match(html, /數據來自基金官網以及justETF.com/);
  assert.doesNotMatch(html, /來至/);
});

test("domicile comes from a recorded source and is not filled from the ISIN prefix", async () => {
  assert.equal(etfs.filter((etf) => etf.domicileVerified && etf.domicile).length, 50);
  assert.equal(etfs.filter((etf) => !etf.domicileVerified).length, 0);
  assert.equal(byTicker("LVWC").domicile, "法國");
  assert.equal(byTicker("LEMA").domicile, "盧森堡");
  assert.match(byTicker("LVWC").domicileNote, /法國法律/);
  assert.match(byTicker("LEMA").domicileNote, /盧森堡/);
  assert.equal(etfs.some((etf) => /不以 ISIN 字首|資料檔|下載端點|404|invent|keyFundFacts|Domicile|DOMICILE|Fund structure/.test(`${etf.domicileNote || ""} ${etf.verificationNote || ""}`)), false);
  assert.equal(byTicker("IWRL").domicile, "愛爾蘭");
  assert.match(byTicker("IWRL").domicileNote, /發行商資料寫明註冊地是愛爾蘭/);
  assert.match(byTicker("IWRL").factsheetUrl, /fact-sheet\/iwrl-/);
  assert.match(byTicker("DTLA").domicileNote, /IE00BFM6TC58/);
  assert.match(byTicker("JPGL").domicileNote, /愛爾蘭註冊成立/);
  assert.match(byTicker("BB3M").domicileNote, /愛爾蘭註冊成立/);
  assert.match(byTicker("JPGL").domicileSource, /KIID/);
  assert.match(byTicker("BB3M").domicileSource, /KIID/);
  assert.equal(byTicker("AVEM.L").isin.startsWith("IE"), true);
  assert.match(byTicker("AVEM.L").domicileNote, /IE000K975W13/);
  const { document } = await createApp();
  const row = document.querySelector("#etf-rows").innerHTML;
  assert.match(row, /class="domicile-cell"/);
  assert.match(row, />法國</);
  assert.match(row, />盧森堡</);
  const cards = document.querySelector("#etf-cards").innerHTML;
  assert.equal((cards.match(/更多資料/g) || []).length, 50);
  assert.match(cards, /class="etf-card/);
  assert.match(cards, /data-ticker="IWRL"/);
});

test("allocation uses snapshot inputs without inventing HKD", async () => {
  const { api, document } = await createApp();
  const fx = api.resolveHkdPerUsd(marketData.fxRates);
  assert.equal(fx.source, "歐洲中央銀行");
  assert.equal(fx.asOf, "2026-12-24");
  assert.equal(Number(fx.hkdPerUsd.toFixed(4)), 7.8378);
  const valuedDefault = api.allocationEstimate({
    amountHkd: 100000,
    legs: [{ ticker: "VALU", weight: 80 }, { ticker: "CBU0", weight: 20 }],
    quotes: marketData.quotes,
    fxRates: marketData.fxRates,
  });
  assert.equal(valuedDefault.convertible, true);
  assert.equal(valuedDefault.lines[0].budgetHkd, 80000);
  assert.ok(valuedDefault.lines[0].shares > 0);
  assert.ok(valuedDefault.leftoverHkd >= 0);
  assert.match(document.querySelector("#alloc-result").innerHTML, /歐洲中央銀行/);
  assert.match(document.querySelector("#alloc-result").innerHTML, /2026年12月24日/);
  assert.doesNotMatch(document.querySelector("#alloc-result").innerHTML, /沒有港元匯率/);

  const blocked = api.allocationEstimate({
    amountHkd: 100000,
    legs: [{ ticker: "VALU", weight: 80 }, { ticker: "CBU0", weight: 20 }],
    quotes: marketData.quotes,
    fxRates: { USD: { mid: 1 } },
  });
  assert.equal(blocked.convertible, false);
  assert.equal(blocked.lines[0].shares, null);

  const rate = 7.8;
  const ask = marketData.quotes.VALU.ask;
  const fxToUsd = marketData.quotes.VALU.fxRateToUsd;
  const priceHkd = ask * fxToUsd * rate;
  const valued = api.allocationEstimate({
    amountHkd: 100000,
    legs: [{ ticker: "VALU", weight: 100 }],
    quotes: marketData.quotes,
    fxRates: { USDHKD: { mid: rate } },
  });
  assert.equal(valued.convertible, true);
  assert.equal(valued.lines[0].shares, Math.floor(100000 / priceHkd));
  assert.ok(valued.leftoverHkd >= 0);
  assert.ok(valued.leftoverHkd < priceHkd);

  assert.match(html, /id="allocation-calculator"/);
  assert.match(html, /配置計算器/);
  assert.doesNotMatch(html, /id="holding-cost"|持有成本估算/);
  assert.doesNotMatch(html, /id="rebalance-tool"|年度再平衡清單/);
  assert.match(html, /<a href="\.\/rebalance\.html">再平衡計算器<\/a>/);
});

test("glossary, changelog, tax comparison and author stay in the existing voice", () => {
  for (const id of ["term-ter", "term-tracking-error", "term-effective-duration", "term-average-duration", "term-accumulating", "term-distributing", "term-swap", "term-bid-ask", "term-bps"]) {
    assert.match(html, new RegExp(`id="${id}"`));
  }
  assert.match(html, /href="#term-ter"/);
  assert.match(html, /2026-10-21/);
  assert.match(html, /核對原有 46 個代號，並加入 AVEM\.L、AVGC 及 DTLA/);
  assert.match(html, /2026-12-01/);
  assert.match(html, /把 IWRL 加到清單頂端/);
  assert.match(html, /2026-12-16/);
  assert.match(html, /最多 3 隻並列比較/);
  assert.match(html, /2026 年 11 月 30 日/);
  assert.match(html, /id="us-ucits"/);
  assert.match(html, /不構成稅務建議/);
  assert.match(html, /90後、香港、理財知識普及/);
  assert.match(html, /獨立整理、不構成投資建議/);
  assert.match(html, /https:\/\/www\.threads\.com\/@chrisindexinginvestment/);
  assert.match(html, /https:\/\/www\.instagram\.com\/chrisindexinginvestment\//);
  assert.ok(html.indexOf('id="changelog"') < html.indexOf('id="sources"'));
});
