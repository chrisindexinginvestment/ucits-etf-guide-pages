const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { test } = require("node:test");

const root = path.resolve(__dirname, "..");
const html = fs.readFileSync(path.join(root, "risk.html"), "utf8");
const script = fs.readFileSync(path.join(root, "risk.js"), "utf8");
const context = vm.createContext({ console });
vm.runInContext(script, context);

const close = (actual, expected, digits = 3) => {
  assert.equal(Number(actual.toFixed(digits)), Number(expected.toFixed(digits)));
};

const exampleOneAnswers = {
  1: "D",
  2: "C",
  3: "D",
  4: "B",
  5: "C",
  6: "C",
  7: "C",
  8: "B",
  9: "B",
  10: "D",
  11: "C",
  12: "C",
  13: "D",
  14: "C",
  15: "D",
  16: "C",
  17: "C",
  18: "D",
  19: "D",
  20: "C",
  21: "D",
  22: "A",
  target: "4000000",
  current: "200000",
  yearly: "120000",
};

const exampleTwoAnswers = {
  ...exampleOneAnswers,
  1: "A",
  10: "E",
  11: "E",
  12: "E",
  13: "D",
  15: "E",
  16: "D",
  17: "E",
  18: "E",
  19: "E",
  21: "E",
  target: "",
  current: "",
  yearly: "",
};

const exampleThreeAnswers = {
  1: "D",
  2: "B",
  3: "D",
  4: "D",
  5: "D",
  6: "D",
  7: "C",
  8: "D",
  9: "D",
  10: "E",
  11: "D",
  12: "D",
  13: "D",
  14: "E",
  15: "E",
  16: "D",
  17: "D",
  18: "E",
  19: "E",
  20: "D",
  21: "D",
  22: "D",
  target: "900000",
  current: "500000",
  yearly: "30000",
};

test("risk page keeps the site shell, 25 questions, and dollar amounts", () => {
  assert.match(html, /<html lang="zh-Hant" data-theme="dark">/);
  assert.match(html, /<title>基斯的理財投資筆記｜風險評估<\/title>/);
  assert.match(html, /<h1>風險評估。<\/h1>/);
  assert.match(html, /<a href="\.\/risk\.html" aria-current="page">風險評估<\/a>/);
  assert.match(html, /theme\.js\?v=20261225-dark-default/);
  assert.match(html, /localStorage\.getItem\("ucits-etf-theme"\) === "light"/);
  assert.match(html, /這筆錢預計在多久之後開始使用？/);
  assert.match(html, /之後每年大約可以為這個目標投入多少錢？/);
  assert.match(html, /目標大約需要多少錢？（\$）/);
  assert.match(html, /不構成投資建議/);
  assert.match(html, /股票部分以全球分散為前提/);
  assert.doesNotMatch(html, /港元|巿|ABILITY_CAPS|q23/);
  const visible = html.replace(/<script[\s\S]*?<\/script>/g, "").replace(/<[^>]+>/g, " ");
  assert.doesNotMatch(visible, /risk\.js|abilityCap|willingnessLevel/);
  for (let question = 1; question <= 22; question += 1) {
    assert.match(html, new RegExp(`name="q${question}"`));
  }
});

test("ability uses the lowest cap and question 2 does not set a cap", () => {
  const highHold = context.assessRisk({ ...exampleOneAnswers, 2: "D", target: "" });
  const lumpSum = context.assessRisk({ ...exampleOneAnswers, 2: "A", target: "" });
  assert.equal(highHold.ok, true);
  assert.equal(highHold.abilityCap, 3);
  assert.equal(lumpSum.abilityCap, 3);
  assert.equal(context.abilityCapFromAnswers({ ...exampleOneAnswers, 1: "A" }), 0);
  assert.equal(context.abilityCapFromAnswers({ ...exampleOneAnswers, 8: "A" }), 1);
});

test("willingness skips never-experienced answers and maps the average to a level", () => {
  const skipped = context.assessRisk({
    ...exampleThreeAnswers,
    12: "F",
    13: "E",
    16: "E",
    target: "",
  });
  assert.equal(skipped.ok, true);
  assert.equal(skipped.scoredCount, 6);
  assert.equal(context.willingnessLevelFromAverage(1.79), 1);
  assert.equal(context.willingnessLevelFromAverage(1.8), 2);
  assert.equal(context.willingnessLevelFromAverage(3.4), 4);
  assert.equal(context.willingnessLevelFromAverage(4.2), 5);
  const capped = context.assessRisk({ ...exampleThreeAnswers, 19: "A", target: "" });
  assert.equal(capped.willingnessLevel, 4);
});

test("inconsistent willingness answers widen the range one level down", () => {
  const mixed = context.assessRisk({
    ...exampleThreeAnswers,
    10: "A",
    11: "E",
    12: "E",
    17: "E",
    21: "E",
    target: "",
  });
  assert.equal(mixed.inconsistent, true);
  assert.equal(mixed.ceiling, 5);
  assert.equal(mixed.range.low, 3);
  assert.match(mixed.range.label, /60\/40/);
  assert.match(mixed.notes.join(" "), /請重看相關答案/);
});

test("example one needs more risk than the ceiling and requires about 8.3%", () => {
  const result = context.assessRisk(exampleOneAnswers);
  assert.equal(result.ok, true);
  assert.equal(result.abilityCap, 3);
  close(result.willingnessAverage, 32 / 9, 6);
  assert.equal(result.willingnessLevel, 4);
  assert.equal(result.ceiling, 3);
  assert.equal(result.range.label, "股票／債券 40/60 至 60/40");
  assert.equal(result.need.ok, true);
  close(result.need.rate * 100, 8.3, 1);
  assert.equal(result.need.neededLevel, 6);
  assert.equal(result.need.comparison, "above");
  assert.equal(result.need.years, 15);
  const message = context.needMessage(result);
  assert.match(message, /8\.3%/);
  assert.match(message, /按目前儲蓄，達到目標需要的風險高於你的能力或意願/);
});

test("example two shows cash or short-term bonds when money is needed within 3 years", () => {
  const result = context.assessRisk(exampleTwoAnswers);
  assert.equal(result.abilityCap, 0);
  assert.equal(result.ceiling, 0);
  assert.equal(result.range.label, "現金或短期債券為主");
  assert.equal(result.need.skipped, true);
  assert.ok(result.willingnessLevel >= 4);
});

test("example three needs about 3.0% and does not require the top of the range", () => {
  const result = context.assessRisk(exampleThreeAnswers);
  assert.equal(result.abilityCap, 5);
  close(result.willingnessAverage, 39 / 9, 6);
  assert.equal(result.willingnessLevel, 5);
  assert.equal(result.ceiling, 5);
  assert.equal(result.range.label, "股票／債券 80/20 至 100/0");
  const eightYearNeed = context.requiredAnnualReturn({
    current: 500000,
    yearly: 30000,
    years: 8,
    target: 900000,
  });
  close(eightYearNeed.rate * 100, 3.0, 1);
  assert.equal(context.neededLevelFromReturn(eightYearNeed.rate), 2);
  const eightYearForm = context.assessRisk({
    ...exampleThreeAnswers,
    1: "C",
  });
  assert.equal(eightYearForm.abilityCap, 4);
  assert.equal(eightYearForm.need.years, 8);
  close(eightYearForm.need.rate * 100, 3.0, 1);
  assert.equal(eightYearForm.need.neededLevel, 2);
  assert.equal(eightYearForm.need.comparison, "below");
  assert.match(context.needMessage(eightYearForm), /目標不需要參考範圍那麼高的股票比例/);
});

test("need never raises the ceiling and a blank target skips the need section", () => {
  const blank = context.assessRisk({ ...exampleOneAnswers, target: "" });
  assert.equal(blank.need.skipped, true);
  assert.equal(blank.ceiling, 3);
  const missingAmounts = context.assessRisk({ ...exampleOneAnswers, current: "", yearly: "" });
  assert.equal(missingAmounts.need.skipped, false);
  assert.equal(missingAmounts.need.ok, false);
  assert.equal(missingAmounts.need.reason, "missing-amounts");
  assert.match(context.needMessage(missingAmounts), /空白不會當作 0/);
  const negativeAmounts = context.assessRisk({ ...exampleOneAnswers, current: "-1" });
  assert.equal(negativeAmounts.need.reason, "invalid-amounts");
  assert.match(context.needMessage(negativeAmounts), /0 或以上/);
  assert.match(context.needMessage(context.assessRisk(exampleOneAnswers)), /10 年以上/);
  assert.match(context.needMessage(context.assessRisk(exampleOneAnswers)), /計算用 15 年/);
  const solved = context.requiredAnnualReturn({
    current: 200000,
    yearly: 120000,
    years: 15,
    target: 4000000,
  });
  close(solved.rate * 100, 8.3, 1);
  assert.equal(context.formatMoney(200000), "$200,000");
});
