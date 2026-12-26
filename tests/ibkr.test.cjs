const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { test } = require("node:test");

const root = path.resolve(__dirname, "..");
const html = fs.readFileSync(path.join(root, "calculator.html"), "utf8");
const script = fs.readFileSync(path.join(root, "ibkr.js"), "utf8");
const etfs = JSON.parse(fs.readFileSync(path.join(root, "data/etfs.json"), "utf8"));
const market = JSON.parse(fs.readFileSync(path.join(root, "data/market-data.json"), "utf8"));
const context = vm.createContext({ console });
vm.runInContext(script, context);

const close = (actual, expected, digits = 6) => {
  assert.equal(Number(actual.toFixed(digits)), Number(expected.toFixed(digits)));
};

test("calculator page has the IBKR assistant section with editable fee defaults", () => {
  assert.match(html, /id="ibkr-assistant"/);
  assert.match(html, /IBKR 月供落單助手/);
  assert.match(html, /每月金額（港元）/);
  assert.match(html, /請按你帳戶實際收費核對/);
  assert.match(html, /data-fee="USD-tieredMin"[^>]*value="1\.70"/);
  assert.match(html, /data-fee="GBP-fixedMin"[^>]*value="3\.00"/);
  assert.match(html, /data-fee="EUR-tieredMax"[^>]*value="29"/);
  assert.match(html, /interactivebrokers\.com\.hk\/en\/pricing\/commissions-spot-currencies/);
  assert.match(html, /複製落單清單/);
  assert.match(html, /下載每月提醒 \.ics/);
  assert.match(html, /不構成投資建議/);
});

test("tiered commission applies rate, minimum and maximum per currency", () => {
  // USD: 0.05% of 1000 = 0.5 -> minimum 1.70
  close(context.ibkrCommission({ value: 1000, currency: "USD", mode: "tiered" }), 1.7);
  // USD: 0.05% of 10000 = 5
  close(context.ibkrCommission({ value: 10000, currency: "USD", mode: "tiered" }), 5);
  // USD: 0.05% of 200000 = 100 -> maximum 39
  close(context.ibkrCommission({ value: 200000, currency: "USD", mode: "tiered" }), 39);
  // GBP minimum 1.00, no default maximum
  close(context.ibkrCommission({ value: 500, currency: "GBP", mode: "tiered" }), 1);
  close(context.ibkrCommission({ value: 200000, currency: "GBP", mode: "tiered" }), 100);
  // EUR minimum 1.25, maximum 29
  close(context.ibkrCommission({ value: 1000, currency: "EUR", mode: "tiered" }), 1.25);
  close(context.ibkrCommission({ value: 200000, currency: "EUR", mode: "tiered" }), 29);
  assert.equal(context.ibkrCommission({ value: 1000, currency: "JPY", mode: "tiered" }), null);
  assert.equal(context.ibkrCommission({ value: 0, currency: "USD", mode: "tiered" }), null);
});

test("fixed commission applies its minimum and editable third-party estimate adds on tiered", () => {
  close(context.ibkrCommission({ value: 1000, currency: "USD", mode: "fixed" }), 4);
  close(context.ibkrCommission({ value: 1000, currency: "GBP", mode: "fixed" }), 3);
  close(context.ibkrCommission({ value: 20000, currency: "EUR", mode: "fixed" }), 10);
  const schedule = JSON.parse(JSON.stringify(context.IBKR_DEFAULT_SCHEDULE));
  schedule.thirdPartyPerOrder = 0.5;
  close(context.ibkrCommission({ value: 10000, currency: "USD", mode: "tiered", schedule }), 5.5);
});

test("fx cost: auto percentage, manual percentage with USD minimum", () => {
  close(context.ibkrFxCostHkd({ amountHkd: 10000, method: "auto", hkdPerUsd: 7.8 }), 3);
  close(context.ibkrFxCostHkd({ amountHkd: 1000000, method: "manual", hkdPerUsd: 7.8 }), 20);
  close(context.ibkrFxCostHkd({ amountHkd: 10000, method: "manual", hkdPerUsd: 7.8 }), 15.6);
});

const planInput = (overrides = {}) => ({
  amountHkd: 10000,
  legs: [{ ticker: "VALU", weight: 80 }, { ticker: "CBU0", weight: 20 }],
  etfsByTicker: Object.fromEntries(etfs.map((etf) => [etf.ticker, etf])),
  quotes: market.quotes,
  hkdPerUsd: market.fxRates.USDHKD.mid,
  commissionMode: "tiered",
  fxMethod: "auto",
  ...overrides,
});

test("plan buys whole shares within budget including commission and fx reserve", () => {
  const plan = context.ibkrPlanOrders(planInput());
  assert.equal(plan.ok, true);
  assert.equal(plan.lines.length, 2);
  plan.lines.forEach((line) => {
    assert.ok(Number.isInteger(line.shares) && line.shares > 0);
    assert.ok(line.spentHkd + line.commissionHkd + line.fxHkd <= line.budgetHkd + 1e-6);
    // 差價成本 = 半差價口徑
    close(line.spreadCostHkd, line.spentHkd * (line.spreadBps / 2) / 10000);
  });
  assert.ok(plan.leftoverHkd >= 0);
  close(plan.totalCostHkd, plan.commissionHkd + plan.fxHkd + plan.spreadCostHkd);
  close(plan.costPct, (plan.totalCostHkd / 10000) * 100);
});

test("plan rejects weights that do not sum to 100 and invalid amounts", () => {
  assert.equal(context.ibkrPlanOrders(planInput({ legs: [{ ticker: "VALU", weight: 70 }] })).reason, "weights");
  assert.equal(context.ibkrPlanOrders(planInput({ amountHkd: 0 })).reason, "amount");
});

test("small monthly amount warns and quantifies accumulating for 2-3 months", () => {
  const plan = context.ibkrPlanOrders(planInput({
    amountHkd: 1000,
    legs: [{ ticker: "VWRA", weight: 100 }],
  }));
  assert.equal(plan.ok, true);
  assert.equal(plan.smallAmount, true);
  assert.deepEqual([...plan.zeroShareTickers], ["VWRA"]);
  assert.equal(plan.accumulate.length, 2);
  assert.equal(plan.accumulate[0].savingPerMonthHkd, null);
  assert.ok(plan.accumulate[0].totalShares > 0);
  assert.ok(plan.accumulate[1].costPct < 1);
  const trading = context.ibkrPlanOrders(planInput({ amountHkd: 2000, legs: [{ ticker: "VALU", weight: 50 }, { ticker: "CBU0", weight: 50 }] }));
  assert.equal(trading.smallAmount, true);
  assert.ok(trading.accumulate[1].savingPerMonthHkd > 0);
  assert.ok(trading.accumulate[1].costPct < trading.costPct);
});

test("checklist uses ibTicker only when present and flags ISIN check otherwise", () => {
  const plan = context.ibkrPlanOrders(planInput({
    legs: [{ ticker: "VALU", weight: 50 }, { ticker: "VWRA", weight: 50 }],
  }));
  const text = context.ibkrChecklistText(plan, {
    amountHkd: 10000, commissionMode: "tiered", fxMethod: "auto", snapshotLabel: "IB 延遲報價快照 2026-11-05",
  });
  assert.match(text, /IB 代號 VALL/);
  assert.match(text, /IB 代號未核實，以 ISIN 搜尋核對/);
  assert.match(text, /ISIN IE00BK5BQT80/);
  assert.match(text, /不是即時價/);
  assert.match(text, /不構成投資建議/);
});

test("monthly reminder ics is Asia/Hong_Kong recurring", () => {
  const ics = context.ibkrReminderIcs({ day: 5, hour: 21, startDate: new Date(2026, 11, 26, 18, 0) });
  assert.match(ics, /DTSTART;TZID=Asia\/Hong_Kong:20270105T210000/);
  assert.match(ics, /RRULE:FREQ=MONTHLY/);
  assert.match(ics, /SUMMARY:IBKR 月供落單/);
  const clamped = context.ibkrReminderIcs({ day: 31, hour: 25, startDate: new Date(2026, 11, 1) });
  assert.match(clamped, /DTSTART;TZID=Asia\/Hong_Kong:20261228T230000/);
});
