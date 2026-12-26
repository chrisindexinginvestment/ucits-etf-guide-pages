const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { test } = require("node:test");

const root = path.resolve(__dirname, "..");
const html = fs.readFileSync(path.join(root, "calculator.html"), "utf8");
const fireHtml = fs.readFileSync(path.join(root, "fire.html"), "utf8");
const coastHtml = fs.readFileSync(path.join(root, "coast-fire.html"), "utf8");
const script = fs.readFileSync(path.join(root, "calculator.js"), "utf8");
const index = fs.readFileSync(path.join(root, "index.html"), "utf8");
const annuity = fs.readFileSync(path.join(root, "annuity.html"), "utf8");
const backtest = fs.readFileSync(path.join(root, "backtest.html"), "utf8");
const context = vm.createContext({ console });
vm.runInContext(script, context);

const close = (actual, expected, digits = 6) => {
  assert.equal(Number(actual.toFixed(digits)), Number(expected.toFixed(digits)));
};

test("each calculator has its own page and the tools sit in a small dropdown", () => {
  assert.match(html, /<html lang="zh-Hant" data-theme="dark">/);
  assert.match(html, /<title>基斯的理財投資筆記｜月供計算器<\/title>/);
  assert.match(html, /<h1>月供計算器。<\/h1>/);
  assert.match(html, /<a href="\.\/calculator\.html" aria-current="page">月供計算器<\/a>/);
  assert.match(html, /初期本金/);
  assert.match(html, /每期投資/);
  assert.match(html, /投資年期/);
  assert.match(html, /收益率/);
  assert.match(html, /最終金額/);
  assert.match(html, /所需年期/);
  assert.match(html, /月供金額/);
  assert.match(html, /每期供款在該期期末計入/);
  assert.match(html, /港元/);
  assert.match(html, /不構成投資建議/);
  assert.doesNotMatch(html, /id="fire-form"|id="coast-form"|FIRE 目標等於/);
  assert.match(fireHtml, /<title>基斯的理財投資筆記｜FIRE 計算器<\/title>/);
  assert.match(fireHtml, /<h1>FIRE 計算器。<\/h1>/);
  assert.match(fireHtml, /id="fire-form"/);
  assert.doesNotMatch(fireHtml, /id="sip-form"|id="coast-form"/);
  assert.match(coastHtml, /<title>基斯的理財投資筆記｜Coast FIRE 計算器<\/title>/);
  assert.match(coastHtml, /<h1>Coast FIRE 計算器。<\/h1>/);
  assert.match(coastHtml, /id="coast-form"/);
  assert.doesNotMatch(coastHtml, /id="sip-form"|id="fire-form"/);
  const visible = html.replace(/<script[\s\S]*?<\/script>/g, "").replace(/<[^>]+>/g, " ");
  assert.doesNotMatch(visible, /calculator\.js|sip-principal|sip-rate|每月供款在該期期初/);
  for (const page of [index, annuity, backtest, html, fireHtml, coastHtml]) {
    assert.match(page, /<summary>理財小工具<\/summary>/);
    assert.match(page, /<a href="\.\/calculator\.html"(?: aria-current="page")?>月供計算器<\/a>/);
    assert.match(page, /<a href="\.\/fire\.html"(?: aria-current="page")?>FIRE 計算器<\/a>/);
    assert.match(page, /<a href="\.\/coast-fire\.html"(?: aria-current="page")?>Coast FIRE 計算器<\/a>/);
  }
  assert.match(index, /理財小工具/);
  const css = fs.readFileSync(path.join(root, "styles.css"), "utf8");
  assert.match(css, /\.tool-controls label\[hidden\], \.tool-leg label\[hidden\] \{ display: none; \}/);
  assert.match(css, /\.nav-tools-menu \{/);
});

test("yearly and monthly rates that describe the same return give the same ending balance", () => {
  const yearly = context.solveFinalAmount({
    principal: 100000,
    contribution: 5000,
    contributionUnit: "month",
    period: 20,
    periodUnit: "year",
    rate: 0.06,
    rateUnit: "year",
  });
  const monthlyRate = (1.06 ** (1 / 12) - 1);
  const monthly = context.solveFinalAmount({
    principal: 100000,
    contribution: 5000,
    contributionUnit: "month",
    period: 240,
    periodUnit: "month",
    rate: monthlyRate,
    rateUnit: "month",
  });
  assert.equal(yearly.ok, true);
  assert.equal(monthly.ok, true);
  close(yearly.ending, monthly.ending, 6);
  close(yearly.months, 240, 8);
  assert.equal(yearly.contributions, 5000 * 240);
  assert.equal(yearly.invested, 100000 + 5000 * 240);
  close(yearly.growth, yearly.ending - yearly.invested, 6);
});

test("yearly contribution is not treated as a monthly contribution", () => {
  const monthly = context.solveFinalAmount({
    principal: 100000,
    contribution: 5000,
    contributionUnit: "month",
    period: 10,
    periodUnit: "year",
    rate: 0.06,
    rateUnit: "year",
  });
  const yearly = context.solveFinalAmount({
    principal: 100000,
    contribution: 60000,
    contributionUnit: "year",
    period: 10,
    periodUnit: "year",
    rate: 0.06,
    rateUnit: "year",
  });
  assert.equal(monthly.contributions, 600000);
  assert.equal(yearly.contributions, 600000);
  assert.ok(monthly.ending > yearly.ending);
});

test("end-of-period convention matches a one-year yearly contribution", () => {
  const outcome = context.solveFinalAmount({
    principal: 100000,
    contribution: 60000,
    contributionUnit: "year",
    period: 1,
    periodUnit: "year",
    rate: 0.06,
    rateUnit: "year",
  });
  close(outcome.ending, 100000 * 1.06 + 60000, 6);
});

test("required period and monthly contribution invert the final-amount result", () => {
  const finalAmount = context.solveFinalAmount({
    principal: 100000,
    contribution: 5000,
    contributionUnit: "month",
    period: 20,
    periodUnit: "year",
    rate: 0.06,
    rateUnit: "year",
  });
  const period = context.solveRequiredPeriod({
    principal: 100000,
    contribution: 5000,
    contributionUnit: "month",
    rate: 0.06,
    rateUnit: "year",
    target: finalAmount.ending,
  });
  const contribution = context.solveMonthlyContribution({
    principal: 100000,
    period: 20,
    periodUnit: "year",
    rate: 0.06,
    rateUnit: "year",
    target: finalAmount.ending,
  });
  assert.equal(period.ok, true);
  assert.equal(period.months, 240);
  assert.equal(contribution.ok, true);
  close(contribution.contribution, 5000, 4);
  close(contribution.ending, finalAmount.ending, 4);
});

test("unreachable or already-covered targets return a reason instead of a number", () => {
  const already = context.solveRequiredPeriod({
    principal: 200000,
    contribution: 1000,
    contributionUnit: "month",
    rate: 0.05,
    rateUnit: "year",
    target: 150000,
  });
  const covered = context.solveMonthlyContribution({
    principal: 200000,
    period: 10,
    periodUnit: "year",
    rate: 0.05,
    rateUnit: "year",
    target: 150000,
  });
  const unreachable = context.solveRequiredPeriod({
    principal: 10000,
    contribution: 0,
    contributionUnit: "month",
    rate: 0,
    rateUnit: "year",
    target: 20000,
  });
  const declining = context.solveRequiredPeriod({
    principal: 10000,
    contribution: 10,
    contributionUnit: "month",
    rate: -0.5,
    rateUnit: "year",
    target: 50000,
  });
  assert.equal(already.reason, "already");
  assert.equal(covered.reason, "already");
  assert.equal(unreachable.reason, "unreachable");
  assert.equal(declining.reason, "unreachable");
});

test("FIRE target, years to FIRE, and Coast FIRE follow the stated formulas", () => {
  const target = context.fireTarget(300000, 0.04);
  assert.equal(target, 7500000);
  const plan = context.projectFire({
    currentAssets: 800000,
    annualContribution: 180000,
    annualReturn: 0.05,
    target,
  });
  assert.equal(plan.ok, true);
  assert.equal(plan.reached, true);
  assert.ok(plan.years > 0);
  let balance = 800000;
  for (let year = 1; year < plan.years; year += 1) {
    balance = balance * 1.05 + 180000;
    assert.ok(balance < target);
  }
  balance = balance * 1.05 + 180000;
  assert.ok(balance >= target);
  close(plan.ending, balance, 6);

  const coast = context.coastFireAmount({ target, annualReturn: 0.05, years: 25 });
  close(coast, 7500000 / (1.05 ** 25), 6);
  close(coast * (1.05 ** 25), target, 6);
});
