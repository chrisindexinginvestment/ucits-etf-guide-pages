const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { test } = require("node:test");

const root = path.resolve(__dirname, "..");
const script = fs.readFileSync(path.join(root, "wizard.js"), "utf8");
const html = fs.readFileSync(path.join(root, "wizard.html"), "utf8");
const index = fs.readFileSync(path.join(root, "index.html"), "utf8");
const app = fs.readFileSync(path.join(root, "app.js"), "utf8");
const etfs = JSON.parse(fs.readFileSync(path.join(root, "data/etfs.json"), "utf8"));
const market = JSON.parse(fs.readFileSync(path.join(root, "data/market-data.json"), "utf8"));

const context = vm.createContext({ console, URLSearchParams });
vm.runInContext(`${script}\n;globalThis.__wizard = { wizardScreen, wizardAnswersFromParams, wizardParamsFromAnswers, WIZARD_QUESTIONS, WIZARD_DEFAULTS };`, context);
const { wizardScreen, wizardAnswersFromParams, wizardParamsFromAnswers, WIZARD_QUESTIONS, WIZARD_DEFAULTS } = context.__wizard;

test("wizard page is linked from the homepage and carries share metadata", () => {
  assert.match(html, /<title>基斯的理財投資筆記｜60 秒選 ETF<\/title>/);
  assert.match(html, /property="og:title"/);
  assert.match(index, /href="\.\/wizard\.html"/);
  assert.match(app, /URLSearchParams\(window\.location\.search\)\.get\("compare"\)/);
});

test("default answers return a global core, intermediate bonds and a 100% example", () => {
  const result = wizardScreen(etfs, market.quotes, WIZARD_DEFAULTS);
  assert.ok(result.core.length >= 2);
  assert.ok(result.core.every((item) => item.etf.category === "market-cap"));
  assert.ok(result.bonds.length >= 1);
  assert.equal(result.example.reduce((sum, leg) => sum + leg.pct, 0), 100);
});

test("every answer combination screens without crashing or leaking leveraged/tiny funds", () => {
  let combos = 0;
  let emptyCore = 0;
  const walk = (index, answers) => {
    if (index === WIZARD_QUESTIONS.length) {
      combos += 1;
      const result = wizardScreen(etfs, market.quotes, answers);
      if (!result.core.length) emptyCore += 1;
      for (const group of [result.core, result.satellite, result.bonds]) {
        for (const item of group) {
          assert.notEqual(item.etf.category, "leveraged");
          assert.ok(item.etf.aumReportedM >= 100, `${item.etf.ticker} below AUM floor`);
          /* 債券唔按複製方式排除（數據多數待核實），只標明；股票要跟足條件。 */
          if (answers.replication === "physical" && item.etf.category !== "bond") assert.equal(item.etf.replicationType, "physical");
          if (answers.income === "dist") assert.match(item.etf.incomeTreatment, /distribut/i);
        }
      }
      if (result.core.length) {
        assert.equal(result.example.reduce((sum, leg) => sum + leg.pct, 0), 100);
      }
      return;
    }
    for (const option of WIZARD_QUESTIONS[index].options) {
      walk(index + 1, { ...answers, [WIZARD_QUESTIONS[index].key]: option.value });
    }
  };
  walk(0, {});
  assert.equal(combos, 1152);
  /* 派息型選擇太少，某啲範圍冇核心基金係預期之內，頁面會俾放寬條件按鈕。 */
  assert.ok(emptyCore > 0);
});

test("distributing world equity narrows to the distributing share class", () => {
  const result = wizardScreen(etfs, market.quotes, { ...WIZARD_DEFAULTS, income: "dist" });
  assert.deepEqual(Array.from(result.core, (item) => item.etf.ticker), ["VWRD"]);
});

test("small-value style adds a satellite leg at a quarter of the equity part", () => {
  const result = wizardScreen(etfs, market.quotes, { ...WIZARD_DEFAULTS, style: "smallvalue", replication: "any" });
  assert.ok(result.satellite.length >= 1);
  assert.ok(result.satellite.every((item) => /小型股/.test(item.etf.weighting) && /價值/.test(item.etf.weighting)));
  assert.deepEqual(Array.from(result.example, (leg) => leg.pct), [60, 20, 20]);
});

test("share-link params round-trip and invalid values fall back to defaults", () => {
  const answers = { ...WIZARD_DEFAULTS, scope: "usa", style: "lowvol", priority: "cost" };
  assert.deepEqual({ ...wizardAnswersFromParams(wizardParamsFromAnswers(answers)) }, answers);
  const invalid = wizardAnswersFromParams(new URLSearchParams("scope=moon&priority=cost"));
  assert.equal(invalid.scope, WIZARD_DEFAULTS.scope);
  assert.equal(invalid.priority, "cost");
});
