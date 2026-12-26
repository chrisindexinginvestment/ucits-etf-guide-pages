const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { test } = require("node:test");

const root = path.resolve(__dirname, "..");
const html = fs.readFileSync(path.join(root, "calculator.html"), "utf8");
const fireHtml = fs.readFileSync(path.join(root, "fire.html"), "utf8");
const coastHtml = fs.readFileSync(path.join(root, "coast-fire.html"), "utf8");
const rebalanceHtml = fs.readFileSync(path.join(root, "rebalance.html"), "utf8");
const rentBuyHtml = fs.readFileSync(path.join(root, "rent-buy.html"), "utf8");
const riskHtml = fs.readFileSync(path.join(root, "risk.html"), "utf8");
const mpfTvcHtml = fs.readFileSync(path.join(root, "mpf-tvc.html"), "utf8");
const rebalanceScript = fs.readFileSync(path.join(root, "rebalance.js"), "utf8");
const rentBuyScript = fs.readFileSync(path.join(root, "rent-buy.js"), "utf8");
const mpfTvcScript = fs.readFileSync(path.join(root, "mpf-tvc.js"), "utf8");
const script = fs.readFileSync(path.join(root, "calculator.js"), "utf8");
const index = fs.readFileSync(path.join(root, "index.html"), "utf8");
const annuity = fs.readFileSync(path.join(root, "annuity.html"), "utf8");
const backtest = fs.readFileSync(path.join(root, "backtest.html"), "utf8");
const dip = fs.readFileSync(path.join(root, "dip-strategy.html"), "utf8");
const context = vm.createContext({ console });
vm.runInContext(script, context);
vm.runInContext(rebalanceScript, context);
vm.runInContext(rentBuyScript, context);
vm.runInContext(mpfTvcScript, context);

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
  assert.match(html, /初期本金（\$）/);
  assert.match(html, /IBKR 月供落單助手/);
  assert.doesNotMatch(fireHtml, /港元/);
  assert.doesNotMatch(coastHtml, /港元/);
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
  assert.match(rebalanceHtml, /<h1>再平衡計算器。<\/h1>/);
  assert.match(rebalanceHtml, /id="rebalance-legs"/);
  assert.doesNotMatch(rebalanceHtml, /id="sip-form"|id="fire-form"|id="rent-buy-form"|港元|首頁的年度再平衡清單/);
  assert.doesNotMatch(index, /id="rebalance-tool"|年度再平衡清單/);
  assert.match(rentBuyHtml, /<h1>買樓 vs 租樓。<\/h1>/);
  assert.match(rentBuyHtml, /id="rent-buy-form"/);
  assert.match(rentBuyHtml, /https:\/\/research-tools\.pwlcapital\.com\/research\/rent-vs-buy/);
  assert.doesNotMatch(rentBuyHtml, /id="sip-form"|id="rebalance-legs"|港元|Canadian Dividends|PWL Capital Inc|加拿大|香港|差餉|應稅|Tax-Free|Taxable|province/);
  assert.match(mpfTvcHtml, /<html lang="zh-Hant" data-theme="dark">/);
  assert.match(mpfTvcHtml, /<title>基斯的理財投資筆記｜MPF自願供款\/扣稅年金計算器<\/title>/);
  assert.match(mpfTvcHtml, /<h1>MPF自願供款\/扣稅年金計算器。<\/h1>/);
  assert.match(mpfTvcHtml, /<a href="\.\/mpf-tvc\.html" aria-current="page">MPF自願供款\/扣稅年金計算器<\/a>/);
  assert.match(mpfTvcHtml, /<summary>回測<\/summary>/);
  assert.doesNotMatch(mpfTvcHtml, /<summary>全球分散回測<\/summary>/);
  assert.match(mpfTvcHtml, /<a href="\.\/backtest\.html">全球分散回測<\/a>/);
  assert.match(mpfTvcHtml, /<a href="\.\/dip-strategy\.html">撈底策略<\/a>/);
  assert.match(mpfTvcHtml, /現有年齡/);
  assert.match(mpfTvcHtml, /退休提領年齡/);
  assert.match(mpfTvcHtml, /每年供款（\$）/);
  assert.match(mpfTvcHtml, /每年可以扣稅的份額（\$）/);
  assert.match(mpfTvcHtml, /預期年回報（%）/);
  assert.match(mpfTvcHtml, /手續費差異（%）/);
  assert.match(mpfTvcHtml, /邊際稅率（%）/);
  assert.match(mpfTvcHtml, /每年供款在該年期末計入/);
  assert.match(mpfTvcHtml, /\$60,000/);
  assert.match(mpfTvcHtml, /不構成投資或稅務建議/);
  assert.doesNotMatch(mpfTvcHtml, /港元|巿|id="sip-form"|id="fire-form"|id="rent-buy-form"/);
  const mpfVisible = mpfTvcHtml.replace(/<script[\s\S]*?<\/script>/g, "").replace(/<[^>]+>/g, " ");
  assert.doesNotMatch(mpfVisible, /mpf-tvc\.js|mpf-age|STATUTORY_DEDUCTION_CAP/);
  for (const page of [index, annuity, backtest, dip, html, fireHtml, coastHtml, rebalanceHtml, rentBuyHtml, riskHtml, mpfTvcHtml]) {
    assert.match(page, /<summary>理財小工具<\/summary>/);
    assert.match(page, /<a href="\.\/risk\.html"(?: aria-current="page")?>風險評估<\/a>/);
    assert.match(page, /<a href="\.\/calculator\.html"(?: aria-current="page")?>月供計算器<\/a>/);
    assert.match(page, /<a href="\.\/fire\.html"(?: aria-current="page")?>FIRE 計算器<\/a>/);
    assert.match(page, /<a href="\.\/coast-fire\.html"(?: aria-current="page")?>Coast FIRE 計算器<\/a>/);
    assert.match(page, /<a href="\.\/rebalance\.html"(?: aria-current="page")?>再平衡計算器<\/a>/);
    assert.match(page, /<a href="\.\/rent-buy\.html"(?: aria-current="page")?>買樓 vs 租樓<\/a>/);
    assert.match(page, /<a href="\.\/mpf-tvc\.html"(?: aria-current="page")?>MPF自願供款\/扣稅年金計算器<\/a>/);
    assert.match(page, /<a href="\.\/annuity\.html"(?: aria-current="page")?>自製年金<\/a>/);
    assert.match(page, /MPF自願供款\/扣稅年金計算器<\/a>\s*<a href="\.\/annuity\.html"(?: aria-current="page")?>自製年金<\/a>/);
    assert.doesNotMatch(page, /<\/details>\s*<a href="\.\/annuity\.html"(?: aria-current="page")?>自製年金<\/a>/);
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

test("calculator money formatting uses a dollar sign", () => {
  assert.equal(context.formatMoney(2587907), "$2,587,907");
  assert.equal(context.rebalanceEstimate({
    rows: [
      { name: "持倉 A", targetPct: 60, value: 800000 },
      { name: "持倉 B", targetPct: 40, value: 200000 },
    ],
    thresholdPp: 5,
  })[0].trade, -200000);
});

test("rent versus buy keeps buyer equity and invests the renter cash-flow gap", () => {
  const outcome = context.simulateRentBuy({
    horizonYears: 50,
    purchasePrice: 1000000,
    downPaymentPct: 20,
    closingCostPct: 1,
    sellingCostPct: 5,
    mortgageRatePct: 6,
    amortizationYears: 25,
    propertyTaxPct: 1,
    maintenancePct: 1,
    homeInsuranceMonthly: 300,
    monthlyRent: 4166.666666666667,
    rentInsuranceMonthly: 40,
    localDividendPct: 0.6,
    foreignDividendPct: 0.75,
    incomePct: 0.67,
    unrealizedGainPct: 3.85,
    realizedGainPct: 0.43,
    inflationPct: 2.5,
    homeGrowthPct: 3.5,
  });
  assert.equal(outcome.ok, true);
  assert.equal(Math.round(outcome.buyFinal), 5305681);
  assert.equal(Math.round(outcome.monthlyPayment), 5118);
  assert.ok(outcome.rentFinal > outcome.buyFinal);
  assert.equal(Math.round(outcome.rentToPrice * 1000) / 10, 5);
  assert.equal(outcome.mortgageBalances[25], 0);
  assert.ok(outcome.buyCashFlow[25] > outcome.buyCashFlow[26] + 50000);
});

test("MPF tax-deductible comparison uses the same contribution, fee drag, and invested tax savings", () => {
  const outcome = context.compareTvcAnnuity({
    currentAge: 35,
    withdrawalAge: 65,
    contribution: 60000,
    deductibleAmount: 60000,
    expectedReturn: 0.06,
    feeDifference: 0.01,
    taxRate: 0.17,
  });
  assert.equal(outcome.ok, true);
  assert.equal(outcome.years, 30);
  assert.equal(outcome.deductible, 60000);
  assert.equal(outcome.yearlyTaxSaved, 10200);
  close(outcome.lockedReturn, 0.05, 10);

  let locked = 0;
  let taxPot = 0;
  let direct = 0;
  for (let year = 1; year <= 30; year += 1) {
    locked = locked * 1.05 + 60000;
    direct = direct * 1.06 + 60000;
    taxPot = taxPot * 1.06 + 10200;
  }
  close(outcome.locked, locked, 6);
  close(outcome.taxPot, taxPot, 6);
  close(outcome.direct, direct, 6);
  close(outcome.tvcTotal, locked + taxPot, 6);
  assert.equal(outcome.leader, "tvc");
  assert.equal(Math.round(outcome.direct), 4743491);
  assert.equal(Math.round(outcome.tvcTotal), 4792724);
  close(outcome.cumulativeAdvantage, outcome.tvcTotal / outcome.direct - 1, 10);
  close(outcome.annualizedAdvantage, (outcome.tvcTotal / outcome.direct) ** (1 / 30) - 1, 10);
  assert.equal(outcome.withinLiquidityGap, true);
  assert.equal(context.formatPercent(outcome.cumulativeAdvantage, 2), "1.04%");
  assert.equal(context.formatPercent(outcome.annualizedAdvantage, 3), "0.034%");
});

test("the result names the winning side with cumulative and annualized percentages", () => {
  const source = fs.readFileSync(path.join(root, "mpf-tvc.js"), "utf8");
  assert.match(source, /MPF 自願供款／扣稅年金勝/);
  assert.match(source, /投資全球指數勝/);
  assert.match(source, /兩邊期末金額相同/);
  assert.match(source, /累計贏/);
  assert.match(source, /年化贏/);
  assert.match(source, /建議使用可以自由進出的全球指數/);
  assert.doesNotMatch(source, /高出 \$|扣稅一邊較高|直接投資全球指數較高/);

  const indexWins = context.compareTvcAnnuity({
    currentAge: 35,
    withdrawalAge: 65,
    contribution: 60000,
    deductibleAmount: 60000,
    expectedReturn: 0.06,
    feeDifference: 0.02,
    taxRate: 0.17,
  });
  assert.equal(indexWins.ok, true);
  assert.equal(indexWins.leader, "index");
  assert.ok(indexWins.direct > indexWins.tvcTotal);
  close(indexWins.cumulativeAdvantage, indexWins.direct / indexWins.tvcTotal - 1, 10);
  close(indexWins.annualizedAdvantage, (indexWins.direct / indexWins.tvcTotal) ** (1 / 30) - 1, 10);
  assert.equal(indexWins.withinLiquidityGap, false);
  assert.equal(context.formatPercent(indexWins.cumulativeAdvantage, 2), "13.71%");
  assert.equal(context.formatPercent(indexWins.annualizedAdvantage, 3), "0.429%");

  const same = context.compareTvcAnnuity({
    currentAge: 35,
    withdrawalAge: 65,
    contribution: 60000,
    deductibleAmount: 0,
    expectedReturn: 0.06,
    feeDifference: 0,
    taxRate: 0.17,
  });
  assert.equal(same.ok, true);
  assert.equal(same.leader, "tie");
  close(same.tvcTotal, same.direct, 8);
  assert.equal(same.cumulativeAdvantage, 0);
  assert.equal(same.annualizedAdvantage, 0);
  assert.equal(same.withinLiquidityGap, true);

  const justInside = context.compareTvcAnnuity({
    currentAge: 35,
    withdrawalAge: 65,
    contribution: 60000,
    deductibleAmount: 60000,
    expectedReturn: 0.06,
    feeDifference: 0.0087,
    taxRate: 0.17,
  });
  const justOutside = context.compareTvcAnnuity({
    currentAge: 35,
    withdrawalAge: 65,
    contribution: 60000,
    deductibleAmount: 60000,
    expectedReturn: 0.06,
    feeDifference: 0.0086,
    taxRate: 0.17,
  });
  assert.equal(justInside.leader, "tvc");
  assert.equal(justInside.withinLiquidityGap, true);
  assert.ok(justInside.annualizedAdvantage <= 0.001);
  assert.equal(justOutside.leader, "tvc");
  assert.equal(justOutside.withinLiquidityGap, false);
  assert.ok(justOutside.annualizedAdvantage > 0.001);
});

test("deduction cannot exceed contribution, the entered deductible amount, or the statutory cap", () => {
  assert.equal(context.allowableDeduction({ contribution: 80000, deductibleAmount: 60000 }), 60000);
  assert.equal(context.allowableDeduction({ contribution: 40000, deductibleAmount: 60000 }), 40000);
  assert.equal(context.allowableDeduction({ contribution: 80000, deductibleAmount: 80000 }), 60000);
  const capped = context.compareTvcAnnuity({
    currentAge: 40,
    withdrawalAge: 41,
    contribution: 80000,
    deductibleAmount: 80000,
    expectedReturn: 0.06,
    feeDifference: 0.01,
    taxRate: 0.15,
  });
  assert.equal(capped.ok, true);
  assert.equal(capped.capApplied, true);
  assert.equal(capped.deductible, 60000);
  assert.equal(capped.yearlyTaxSaved, 9000);
  close(capped.locked, 80000, 8);
  close(capped.direct, 80000, 8);
  close(capped.taxPot, 9000, 8);
});

test("end-of-year convention leaves the first contribution ungrown", () => {
  const outcome = context.compareTvcAnnuity({
    currentAge: 64,
    withdrawalAge: 65,
    contribution: 60000,
    deductibleAmount: 60000,
    expectedReturn: 0.06,
    feeDifference: 0.01,
    taxRate: 0.17,
  });
  close(outcome.locked, 60000, 8);
  close(outcome.direct, 60000, 8);
  close(outcome.taxPot, 10200, 8);
  close(outcome.tvcTotal, 70200, 8);
});
