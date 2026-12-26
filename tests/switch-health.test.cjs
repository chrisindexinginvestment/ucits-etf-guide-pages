const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { test } = require("node:test");

const root = path.resolve(__dirname, "..");
const switchHtml = fs.readFileSync(path.join(root, "switch.html"), "utf8");
const healthHtml = fs.readFileSync(path.join(root, "health.html"), "utf8");
const index = fs.readFileSync(path.join(root, "index.html"), "utf8");
const etfs = JSON.parse(fs.readFileSync(path.join(root, "data/etfs.json"), "utf8"));
const market = JSON.parse(fs.readFileSync(path.join(root, "data/market-data.json"), "utf8"));
const etfsByTicker = new Map(etfs.map((etf) => [etf.ticker, etf]));

const context = vm.createContext({ console });
vm.runInContext(fs.readFileSync(path.join(root, "switch.js"), "utf8"), context);
vm.runInContext(fs.readFileSync(path.join(root, "health.js"), "utf8"), context);
const {
  switchEstimate, switchTaxDragDiffPct, switchConclusion, switchProject,
  healthEstimate, healthScopeClass,
} = context;

const close = (actual, expected, digits = 6) => {
  assert.equal(Number(actual.toFixed(digits)), Number(expected.toFixed(digits)));
};

const baseSwitch = {
  currentAmount: 100000,
  monthlyContribution: 0,
  years: 10,
  grossReturnPct: 6,
  currentTerPct: 0.2,
  targetTerPct: 0.1,
  dividendYieldPct: 0,
  withholdingRateDiffPp: 0,
  sellSpreadCostPct: 0,
  buySpreadCostPct: 0,
  commissionHkd: 0,
};

test("switch pages exist, sit in the tools dropdown, and carry the disclaimer", () => {
  assert.match(switchHtml, /<html lang="zh-Hant" data-theme="dark">/);
  assert.match(switchHtml, /<title>基斯的理財投資筆記｜換倉計算器<\/title>/);
  assert.match(switchHtml, /<h1>換倉值唔值得。<\/h1>/);
  assert.match(switchHtml, /<a href="\.\/switch\.html" aria-current="page">換倉計算器<\/a>/);
  assert.match(switchHtml, /<a href="\.\/health\.html">組合健檢<\/a>/);
  assert.match(switchHtml, /id="switch-current"|id="switch-target"/);
  assert.match(switchHtml, /預扣稅/);
  assert.match(switchHtml, /TER 唔係總成本/);
  assert.match(switchHtml, /追蹤差異/);
  assert.match(switchHtml, /不構成投資建議/);
  assert.match(healthHtml, /<title>基斯的理財投資筆記｜組合健檢<\/title>/);
  assert.match(healthHtml, /<h1>組合健檢。<\/h1>/);
  assert.match(healthHtml, /<a href="\.\/health\.html" aria-current="page">組合健檢<\/a>/);
  assert.match(healthHtml, /<a href="\.\/switch\.html">換倉計算器<\/a>/);
  assert.match(healthHtml, /id="health-legs"/);
  assert.match(healthHtml, /id="health-add"/);
  assert.match(healthHtml, /不構成投資建議/);
  assert.match(index, /<a href="\.\/switch\.html">換倉計算器<\/a>/);
  assert.match(index, /<a href="\.\/health\.html">組合健檢<\/a>/);
});

test("switch estimate compounds net of TER with no one-off cost", () => {
  const result = switchEstimate(baseSwitch);
  assert.equal(result.ok, true);
  close(result.stayFinal, 100000 * 1.058 ** 10, 4);
  close(result.switchFinal, 100000 * 1.059 ** 10, 4);
  close(result.difference, result.switchFinal - result.stayFinal, 6);
  close(result.annualSavingPct, 0.1, 10);
  assert.equal(result.oneOffCost, 0);
  assert.equal(result.breakEvenMonths, 0);
});

test("switch one-off cost delays break-even to the crossing month", () => {
  const result = switchEstimate({ ...baseSwitch, commissionHkd: 1000, years: 20 });
  assert.equal(result.ok, true);
  assert.equal(result.oneOffCost, 1000);
  assert.ok(result.breakEvenMonths > 0);
  const at = (months) => ({
    stay: switchProject({
      startBalance: 100000, monthlyContribution: 0, months, netAnnualReturnPct: result.stayNetPct,
    }),
    switched: switchProject({
      startBalance: 99000, monthlyContribution: 0, months, netAnnualReturnPct: result.switchNetPct,
    }),
  });
  assert.ok(at(result.breakEvenMonths).switched >= at(result.breakEvenMonths).stay);
  assert.ok(at(result.breakEvenMonths - 1).switched < at(result.breakEvenMonths - 1).stay);
  close(result.breakEvenYears, result.breakEvenMonths / 12, 10);
});

test("switch spread costs apply to the existing amount only", () => {
  const result = switchEstimate({
    ...baseSwitch, sellSpreadCostPct: 0.05, buySpreadCostPct: 0.03, commissionHkd: 20,
  });
  close(result.oneOffCost, 100000 * 0.0008 + 20, 8);
});

test("withholding drag difference is yield times rate difference", () => {
  close(switchTaxDragDiffPct(2, -15), -0.3, 10);
  const result = switchEstimate({
    ...baseSwitch, dividendYieldPct: 2, withholdingRateDiffPp: -15,
  });
  close(result.taxDragDiffPct, -0.3, 10);
  close(result.annualSavingPct, 0.4, 10);
  close(result.switchNetPct, 6 - 0.1 + 0.3, 10);
});

test("switching to a pricier fund never breaks even", () => {
  const result = switchEstimate({
    ...baseSwitch, targetTerPct: 0.3, commissionHkd: 500,
  });
  assert.equal(result.ok, true);
  assert.equal(result.breakEvenMonths, null);
  assert.ok(result.difference < 0);
});

test("switch estimate rejects invalid input", () => {
  assert.equal(switchEstimate({ ...baseSwitch, currentAmount: -1 }).ok, false);
  assert.equal(switchEstimate({ ...baseSwitch, years: 0 }).ok, false);
  assert.equal(switchEstimate({ ...baseSwitch, currentTerPct: NaN }).ok, false);
  assert.equal(switchEstimate({ ...baseSwitch, commissionHkd: 200000 }).reason, "cost-exceeds-amount");
});

test("switch conclusion is one shareable sentence with the disclaimer", () => {
  const result = switchEstimate({ ...baseSwitch, commissionHkd: 1000, years: 20 });
  const text = switchConclusion({
    currentTicker: "VWRA", targetTicker: "VALU", years: 20, result,
  });
  assert.match(text, /VWRA/);
  assert.match(text, /VALU/);
  assert.match(text, /HK\$/);
  assert.match(text, /回本/);
  assert.match(text, /不構成投資建議/);
});

test("health scope classification uses marketTags and marketScope", () => {
  assert.equal(healthScopeClass(etfsByTicker.get("VWRA")), "global");
  assert.equal(healthScopeClass(etfsByTicker.get("SWDA")), "developed-incl-us");
  assert.equal(healthScopeClass(etfsByTicker.get("CSPX")), "us-only");
  assert.equal(healthScopeClass(etfsByTicker.get("EIMI")), "emerging-only");
  assert.equal(healthScopeClass(etfsByTicker.get("EXUS")), "developed-ex-us");
  assert.equal(healthScopeClass(etfsByTicker.get("AGGG")), "bond-global-agg");
  assert.equal(healthScopeClass(etfsByTicker.get("CBU7")), "bond-us-treasury");
  assert.equal(healthScopeClass(etfsByTicker.get("IGLA")), "bond-g7");
});

test("health estimate weights TER, spread, stock/bond and duration", () => {
  const result = healthEstimate(
    [{ ticker: "VWRA", weightPct: 70 }, { ticker: "AGGG", weightPct: 30 }],
    etfsByTicker,
    market.quotes,
  );
  assert.equal(result.ok, true);
  assert.equal(result.weightOk, true);
  close(result.weightedTerPct, 0.7 * etfsByTicker.get("VWRA").ter + 0.3 * etfsByTicker.get("AGGG").ter, 10);
  close(result.equityPct, 70, 10);
  close(result.bondPct, 30, 10);
  close(result.bondDurationYears, etfsByTicker.get("AGGG").effectiveDurationYears, 10);
  close(result.durationCoveragePct, 100, 10);
  assert.equal(result.maxHolding.ticker, "VWRA");
  close(result.maxHolding.normalizedPct, 70, 10);
  assert.equal(result.warnings.length, 0);
  const expectedSpread = (0.7 * market.quotes.VWRA.spreadPct + 0.3 * market.quotes.AGGG.spreadPct);
  close(result.weightedSpreadPct, expectedSpread, 10);
});

test("health warns and normalises when weights do not sum to 100", () => {
  const result = healthEstimate(
    [{ ticker: "VWRA", weightPct: 60 }, { ticker: "AGGG", weightPct: 30 }],
    etfsByTicker,
    market.quotes,
  );
  assert.equal(result.ok, true);
  assert.equal(result.weightOk, false);
  assert.ok(result.warnings.some((warning) => warning.rule === "weight-not-100"));
  close(result.equityPct, (60 / 90) * 100, 8);
  close(result.bondPct, (30 / 90) * 100, 8);
});

test("global + developed + US holdings overlap pairwise", () => {
  const result = healthEstimate(
    [
      { ticker: "VWRA", weightPct: 40 },
      { ticker: "SWDA", weightPct: 30 },
      { ticker: "CSPX", weightPct: 30 },
    ],
    etfsByTicker,
    market.quotes,
  );
  const rules = result.warnings.map((warning) => warning.rule);
  assert.ok(rules.includes("global-contains-developed-incl-us"));
  assert.ok(rules.includes("global-contains-us-only"));
  assert.ok(rules.includes("developed-incl-us-contains-us-only"));
});

test("same-scope broad funds and bond overlaps warn; ladders do not", () => {
  const sameScope = healthEstimate(
    [{ ticker: "VWRA", weightPct: 50 }, { ticker: "VALU", weightPct: 50 }],
    etfsByTicker,
    market.quotes,
  );
  assert.ok(sameScope.warnings.some((warning) => warning.rule === "same-scope"));

  const bondOverlap = healthEstimate(
    [{ ticker: "AGGG", weightPct: 50 }, { ticker: "CBU7", weightPct: 50 }],
    etfsByTicker,
    market.quotes,
  );
  assert.ok(bondOverlap.warnings.some(
    (warning) => warning.rule === "bond-global-contains-regional",
  ));

  const sameBond = healthEstimate(
    [{ ticker: "AGGU", weightPct: 50 }, { ticker: "AGGG", weightPct: 50 }],
    etfsByTicker,
    market.quotes,
  );
  assert.ok(sameBond.warnings.some(
    (warning) => warning.rule === "bond-same-scope-maturity",
  ));

  const ladder = healthEstimate(
    [{ ticker: "CBU3", weightPct: 50 }, { ticker: "DTLA", weightPct: 50 }],
    etfsByTicker,
    market.quotes,
  );
  assert.equal(ladder.warnings.length, 0);
});

test("factor tilt is reported, not warned as overlap", () => {
  const result = healthEstimate(
    [{ ticker: "VWRA", weightPct: 75 }, { ticker: "AVGS", weightPct: 25 }],
    etfsByTicker,
    market.quotes,
  );
  close(result.factorPct, 25, 10);
  close(result.factorOfEquityPct, 25, 10);
  assert.equal(result.warnings.length, 0);
});

test("health merges duplicates and flags leveraged and unknown tickers", () => {
  const duplicate = healthEstimate(
    [{ ticker: "VWRA", weightPct: 40 }, { ticker: "VWRA", weightPct: 60 }],
    etfsByTicker,
    market.quotes,
  );
  assert.ok(duplicate.warnings.some((warning) => warning.rule === "duplicate-ticker"));
  close(duplicate.maxHolding.normalizedPct, 100, 10);

  const leveraged = healthEstimate(
    [{ ticker: "LVWC", weightPct: 10 }, { ticker: "VWRA", weightPct: 90 }],
    etfsByTicker,
    market.quotes,
  );
  assert.ok(leveraged.warnings.some((warning) => warning.rule === "leveraged-holding"));
  close(leveraged.leveragedPct, 10, 10);

  assert.equal(healthEstimate(
    [{ ticker: "NOPE", weightPct: 100 }], etfsByTicker, market.quotes,
  ).ok, false);
  assert.equal(healthEstimate(
    [{ ticker: "VWRA", weightPct: -5 }], etfsByTicker, market.quotes,
  ).ok, false);
});
