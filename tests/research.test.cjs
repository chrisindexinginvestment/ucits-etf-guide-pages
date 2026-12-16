const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { test } = require("node:test");

const root = path.resolve(__dirname, "..");
const readJson = (name) => JSON.parse(fs.readFileSync(path.join(root, "data", name), "utf8"));
const context = vm.createContext({ console });
vm.runInContext(fs.readFileSync(path.join(root, "research.js"), "utf8"), context);

test("drawdown recovery is calculated from the attached series", () => {
  const drawdown = readJson("us-vs-intl-dd.json");
  assert.equal(Math.min(...drawdown.us), -50.6);
  assert.equal(Math.min(...drawdown.ex), -56.4);
  const usEpisodes = context.drawdownEpisodes(drawdown.m, drawdown.us);
  const deep = context.deepestEpisode(usEpisodes);
  assert.equal(deep.depth, -50.6);
  assert.equal(drawdown.us[drawdown.m.indexOf(deep.trough)], deep.depth);
  if (deep.recovery) {
    const recoveryIndex = drawdown.m.indexOf(deep.recovery);
    const troughIndex = drawdown.m.indexOf(deep.trough);
    assert.ok(drawdown.us[recoveryIndex] >= 0);
    assert.ok(drawdown.us[recoveryIndex - 1] < 0);
    assert.equal(deep.monthsFromTroughToRecovery, recoveryIndex - troughIndex);
  }
  const periods = readJson("us-vs-intl-periods.json").periods;
  assert.equal(periods.length, 6);
  assert.equal(periods[4].start, "2002-01");
  assert.equal(periods[4].end, "2007-11");
  const regions = readJson("us-vs-intl-regions.json");
  assert.equal(Object.keys(regions.indexes[0]).sort().join(), "index_name,msci_index_code");
  assert.equal(regions.indexes.some((item) => Object.hasOwn(item, "return")), false);
});

test("annuity files keep the 43-start 3.5% result separate from the chart", () => {
  const summary = readJson("annuity-bt2-summary.json");
  const fixed = summary["US+5y|real|30|0.035"];
  assert.equal(fixed.n, 43);
  assert.equal(fixed.first, 1954);
  assert.equal(fixed.last, 1996);
  assert.equal(fixed.surv, 43);
  assert.equal(Math.round(fixed.med_end), 675680);
  assert.equal(Math.round(fixed.min_end), 103345);
  assert.equal(fixed.worst_year, 1966);
  const chart = readJson("annuity-chart.json");
  assert.equal(chart.n, 69);
  assert.notEqual(Math.round(chart.median.at(-1)), Math.round(fixed.med_end));
  const paths = readJson("annuity-gk-paths.json");
  assert.equal(paths["1966|real|0.035"][0], 14000);
  assert.equal(paths["1966|real|0.035"].every((value) => value === 14000), true);
  assert.ok(paths["1966|gk|0.035"]);
  assert.equal(summary["US+5y|gk|30|0.035"], undefined);
  const backtest = fs.readFileSync(path.join(root, "backtest.html"), "utf8");
  const annuity = fs.readFileSync(path.join(root, "annuity.html"), "utf8");
  assert.match(backtest, /過往表現不代表未來回報/);
  assert.match(backtest, /全球小型價值股比較不在隨附檔案內/);
  assert.match(backtest, /待核實/);
  assert.doesNotMatch(backtest, /1年年化|3年年化|5年年化/);
  assert.match(annuity, /VGIT/);
  assert.match(annuity, /CBU0 或 VDTA/);
  assert.match(annuity, /標普 500 與美國國庫債券作代理/);
  assert.match(annuity, /不構成投資建議/);
});
