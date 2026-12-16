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
  const periods = readJson("us-vs-intl-periods.json").periods;
  assert.equal(periods.length, 6);
  assert.equal(periods[4].start, "2002-01");
  assert.equal(periods[4].end, "2007-11");
});

test("small-value series keeps missing months empty", () => {
  const wealth = readJson("small-value-wealth.json");
  const drawdown = readJson("small-value-drawdown.json");
  const periods = readJson("small-value-periods.json");
  assert.equal(wealth.label, "Fama-French 已發展市場小型價值");
  assert.equal(wealth.sv.length, 624);
  assert.equal(wealth.sv[0], null);
  assert.equal(wealth.m[wealth.sv.findIndex((value) => value != null)], "1990-06");
  assert.equal(wealth.sv.at(-1), null);
  assert.equal(drawdown.sv.filter((value) => value == null).length, wealth.sv.filter((value) => value == null).length);
  assert.equal(periods.periods.filter((period) => period.sv == null).length, 3);
  assert.equal(periods.periods.find((period) => period.start === "2002-01").sv_pct_display, "+231.8%");
  const svg = context.svgLineChart({
    series: [{ name: "缺口", color: "#000", values: [1, 2, null, 4, 5] }],
  });
  assert.equal((svg.match(/<polyline /g) || []).length, 2);
});

test("annuity page uses the ACWI IMI 20-year study and hides internal names", () => {
  const summary = readJson("annuity-summary.json");
  const fixed = summary["ACWIIMI+7_10y|real|20|0.035"];
  assert.equal(fixed.n, 9);
  assert.equal(fixed.surv, 9);
  assert.equal(fixed.first, 1998);
  assert.equal(fixed.last, 2006);
  assert.equal(Math.round(fixed.med_end), 1034339);
  assert.equal(Math.round(fixed.p10_end), 896767);
  assert.equal(Math.round(fixed.min_end), 889286);
  assert.equal(fixed.worst_year, 2000);
  assert.equal(summary["ACWIIMI+7_10y|real|30|0.035"].n, 0);
  assert.equal(summary["ACWIIMI+7_10y|real|25|0.035"].n, 4);
  const chart = readJson("annuity-balance-20.json");
  assert.equal(chart.n, 9);
  assert.equal(chart.horizon, 20);
  assert.equal(chart.worst_start, 2000);
  assert.equal(chart.start_amount, 1000000);
  const annuity = fs.readFileSync(path.join(root, "annuity.html"), "utf8");
  const backtest = fs.readFileSync(path.join(root, "backtest.html"), "utf8");
  assert.match(annuity, /1,000,000/);
  assert.match(annuity, /35,000/);
  assert.match(annuity, /沒有把其他指數接上去湊出 30 年/);
  assert.match(annuity, /MSCI ACWI IMI/);
  assert.match(annuity, /0\.07%/);
  assert.match(annuity, /0\.10%/);
  assert.match(annuity, /相關係數是 0\.977/);
  assert.match(annuity, /沒有做匯率換算/);
  assert.doesNotMatch(annuity, /400,000|14,000|標普 500|VGIT|CBU0|US\+5y|\.json/);
  assert.match(backtest, /Fama-French 已發展市場小型價值/);
  assert.match(backtest, /不包括新興市場/);
  assert.match(backtest, /1990 年 7 月/);
  assert.doesNotMatch(backtest, /不在隨附檔案內|不在這些檔案內|\.json/);
  assert.doesNotMatch(backtest, /1年年化|3年年化|5年年化/);
});
