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

test("annuity page uses the MSCI World 30-year study and hides internal names", () => {
  const summary = readJson("annuity-summary.json");
  const fixed = summary["MSCIWORLD+7_10y|real|30|0.035"];
  assert.equal(fixed.n, 27);
  assert.equal(fixed.surv, 27);
  assert.equal(fixed.first, 1970);
  assert.equal(fixed.last, 1996);
  assert.equal(Math.round(fixed.med_end), 1959890);
  assert.equal(Math.round(fixed.p10_end), 1248545);
  assert.equal(Math.round(fixed.min_end), 608582);
  assert.equal(fixed.worst_year, 1973);
  const fixed20 = summary["MSCIWORLD+7_10y|real|20|0.035"];
  assert.equal(fixed20.n, 37);
  assert.equal(Math.round(fixed20.med_end), 1351894);
  assert.equal(Math.round(fixed20.min_end), 623802);
  const fixed25 = summary["MSCIWORLD+7_10y|real|25|0.035"];
  assert.equal(fixed25.n, 32);
  assert.equal(Math.round(fixed25.med_end), 1625764);
  assert.equal(fixed25.worst_year, 2000);
  const gk = readJson("annuity-gk-summary.json")["gk|30|0.035"];
  assert.equal(gk.starts_with_cut, 3);
  assert.equal(Math.round(gk.med_end), 1753581);
  assert.equal(gk.worst_minw_start, 1972);
  const chart = readJson("annuity-balance-30.json");
  assert.equal(chart.horizon, 30);
  assert.equal(chart.n, 27);
  assert.equal(chart.worst_start, 1973);
  const cohorts = readJson("annuity-cohorts-30.json");
  assert.equal(cohorts.length, 27);
  assert.equal(cohorts[0].start, 1970);
  const annuity = fs.readFileSync(path.join(root, "annuity.html"), "utf8");
  const script = fs.readFileSync(path.join(root, "annuity.js"), "utf8");
  const backtest = fs.readFileSync(path.join(root, "backtest.html"), "utf8");
  const index = fs.readFileSync(path.join(root, "index.html"), "utf8");
  assert.match(annuity, /MSCI World/);
  assert.match(annuity, /1,000,000/);
  assert.match(annuity, /35,000/);
  assert.match(annuity, /0\.07%/);
  assert.match(annuity, /0\.10%/);
  assert.match(annuity, /相關係數是 0\.977/);
  assert.match(annuity, /2\.97%/);
  assert.match(annuity, /3\.68%/);
  assert.match(annuity, /沒有做匯率換算/);
  assert.match(annuity, /23 個已發展市場/);
  assert.match(annuity, /1986 年 3 月 31 日/);
  assert.match(annuity, /2001 至 2025/);
  assert.match(annuity, /30 年是主結果|主結果是 30 年/);
  assert.doesNotMatch(annuity, /ACWI IMI|30 年窗口不存在|30 年窗口是 0|400,000|14,000|標普 500|VGIT|US\+5y|\.json/);
  assert.doesNotMatch(script, /ACWIIMI/);
  assert.match(backtest, /Fama-French 已發展市場小型價值/);
  assert.match(backtest, /不包括新興市場/);
  assert.doesNotMatch(index, /id="holding-cost"|持有成本估算/);
  assert.match(index, /id="allocation-calculator"/);
  assert.match(index, /id="rebalance-tool"/);
});
