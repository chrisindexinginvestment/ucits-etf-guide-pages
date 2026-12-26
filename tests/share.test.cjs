const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { test } = require("node:test");

const root = path.resolve(__dirname, "..");
const read = (name) => fs.readFileSync(path.join(root, name), "utf8");
const script = read("share.js");

const context = vm.createContext({ console, URLSearchParams });
vm.runInContext(
  `${script}\n;globalThis.__share = { shareParamsFromFields, shareValuesFromParams, shareCleanSummary, shareSummaryText, shareCardLines, ANALYTICS_CONFIG };`,
  context,
);
const { shareParamsFromFields, shareValuesFromParams, shareCleanSummary, shareSummaryText, shareCardLines, ANALYTICS_CONFIG } = context.__share;

test("share params round-trip through a query string", () => {
  const fields = [
    { key: "fire-age", value: "40", type: "number" },
    { key: "fire-spending", value: "360000", type: "number" },
    { key: "sip-mode", value: "final", type: "radio", checked: false },
    { key: "sip-mode", value: "period", type: "radio", checked: true },
  ];
  const params = shareParamsFromFields(fields, { "fire-age": "35" });
  const restored = shareValuesFromParams(params.toString(), ["fire-age", "fire-spending", "sip-mode", "unknown"]);
  assert.deepEqual({ ...restored }, { "fire-age": "40", "fire-spending": "360000", "sip-mode": "period" });
});

test("values equal to defaults are omitted, cleared fields stay explicit", () => {
  const params = shareParamsFromFields(
    [
      { key: "a", value: "100", type: "number" },
      { key: "b", value: "", type: "number" },
      { key: "c", value: "", type: "number" },
    ],
    { a: "100", b: "5000", c: "" },
  );
  assert.equal(params.toString(), "b=");
  assert.deepEqual({ ...shareValuesFromParams(params, ["a", "b", "c"]) }, { b: "" });
});

test("a fully unchecked radio group overrides a checked default", () => {
  const params = shareParamsFromFields(
    [
      { key: "mode", value: "final", type: "radio", checked: false },
      { key: "mode", value: "period", type: "radio", checked: false },
    ],
    { mode: "final" },
  );
  assert.equal(params.toString(), "mode=");
});

test("unknown params are ignored when restoring", () => {
  const restored = shareValuesFromParams("?fire-age=41&utm_source=threads&evil=1", ["fire-age"]);
  assert.deepEqual({ ...restored }, { "fire-age": "41" });
});

test("summary text carries title, result, site name, disclaimer and link", () => {
  const text = shareSummaryText({
    title: "FIRE 計算器",
    summary: "  財務自由目標 $7,500,000 \n\n 預計 52 歲達到 ",
    url: "https://example.com/fire.html?fire-age=40",
  });
  assert.match(text, /^FIRE 計算器\n財務自由目標 \$7,500,000\n預計 52 歲達到\n/);
  assert.match(text, /基斯的理財投資筆記（教育用途，不構成投資建議）/);
  assert.match(text, /fire\.html\?fire-age=40$/);
  assert.equal(shareCleanSummary("\n\n  a  b \n c \n"), "a b\nc");
});

test("card lines wrap long text and cap with an ellipsis", () => {
  const lines = shareCardLines("結果".repeat(200), 28, 9);
  assert.equal(lines.length, 9);
  assert.ok(lines.every((line) => line.length <= 28));
  assert.match(lines[8], /…$/);
  assert.deepEqual([...shareCardLines("短結果")], ["短結果"]);
});

test("goatcounter analytics is loaded on every page and no other tracker", () => {
  assert.equal(ANALYTICS_CONFIG.enabled, true);
  assert.equal(ANALYTICS_CONFIG.provider, "goatcounter");
  assert.equal(ANALYTICS_CONFIG.siteId, "chrisindexinginvestment");
  for (const name of fs.readdirSync(root).filter((file) => file.endsWith(".html"))) {
    assert.match(read(name), /data-goatcounter="https:\/\/chrisindexinginvestment\.goatcounter\.com\/count"/, name);
    assert.doesNotMatch(read(name), /plausible|googletagmanager|google-analytics/i, name);
  }
});

test("tools hub covers the four scenarios and every tool", () => {
  const tools = read("tools.html");
  for (const scenario of ["我想開始投資", "我每月供款", "我想退休", "我已經有組合"]) {
    assert.match(tools, new RegExp(scenario));
  }
  for (const href of ["wizard.html", "index.html#compare", "index.html#allocation", "calculator.html",
    "fire.html", "coast-fire.html", "rebalance.html", "risk.html", "rent-buy.html", "mpf-tvc.html",
    "annuity.html", "backtest.html", "dip-strategy.html", "switch.html", "health.html"]) {
    assert.ok(tools.includes(`href="./${href}"`), href);
  }
  assert.match(tools, /不構成投資建議/);
  assert.match(read("index.html"), /href="\.\/tools\.html">全部工具<\/a>/);
});

test("every page carries Open Graph metadata", () => {
  for (const name of fs.readdirSync(root).filter((file) => file.endsWith(".html"))) {
    const html = read(name);
    assert.match(html, /property="og:title" content="基斯的理財投資筆記｜/, name);
    assert.match(html, /property="og:description" content="[^"]+"/, name);
    assert.match(html, /property="og:type" content="website"/, name);
  }
});

test("share opt-in pages load share.js and mark their fields", () => {
  const pages = {
    "calculator.html": "#sip-result",
    "fire.html": "#fire-result",
    "coast-fire.html": "#coast-result",
    "rebalance.html": "#rebalance-result",
    "rent-buy.html": "#rent-buy-result",
    "mpf-tvc.html": "#mpf-tvc-result",
    "risk.html": "#risk-result",
  };
  for (const [name, result] of Object.entries(pages)) {
    const html = read(name);
    assert.ok(html.includes(`data-share-result="${result}"`), name);
    assert.match(html, /<script src="\.\/share\.js\?v=[^"]+" defer><\/script>/, name);
    assert.match(html, /data-share-field/, name);
    /* share.js 必須排在頁面本身 script 之後，還原時計算邏輯已綁定。 */
    assert.ok(html.indexOf("share.js") > html.search(/<script src="\.\/(calculator|rebalance|rent-buy|mpf-tvc|risk)\.js/), name);
  }
  assert.match(read("risk.html"), /data-share-submit="#risk-form"/);
});

test("funnel next-step blocks link onwards without duplicating the hub", () => {
  assert.match(read("risk.html"), /下一步[\s\S]*href="\.\/wizard\.html"/);
  assert.match(read("calculator.html"), /下一步[\s\S]*href="\.\/index\.html#allocation"/);
  assert.match(read("index.html"), /下一步：持有之後使用<a href="\.\/rebalance\.html">再平衡計算器<\/a>/);
});
