const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { test } = require("node:test");

const root = path.resolve(__dirname, "..");
const pages = ["index.html", "annuity.html", "backtest.html"].map((name) => ({
  name,
  html: fs.readFileSync(path.join(root, name), "utf8"),
}));
const themeScript = fs.readFileSync(path.join(root, "theme.js"), "utf8");
const css = fs.readFileSync(path.join(root, "styles.css"), "utf8");

test("every page keeps a named dark-mode control in the header", () => {
  for (const page of pages) {
    assert.match(page.html, /<button class="theme-toggle" type="button" aria-pressed="false" aria-label="切換至深色模式">深色模式<\/button>/, page.name);
    assert.match(page.html, /theme\.js\?v=20261225-dark/, page.name);
    assert.match(page.html, /localStorage\.getItem\("ucits-etf-theme"\) === "dark"/, page.name);
    assert.doesNotMatch(page.html, /data-theme="dark"/, page.name);
    const header = page.html.match(/<header class="site-header">([\s\S]*?)<\/header>/)[1];
    assert.ok(header.includes('class="theme-toggle"'), page.name);
    assert.ok(header.lastIndexOf("theme-toggle") > header.lastIndexOf("header-social-links"), page.name);
  }
});

test("dark mode keeps the sticky fund-name and ISIN columns readable", () => {
  assert.match(css, /\.etf-table thead th:nth-child\(2\),\s*\.etf-table \.isin-cell \{[\s\S]*?position: sticky;[\s\S]*?left: 320px;[\s\S]*?min-width: 145px;/);
  assert.match(css, /html\[data-theme="dark"\] \.etf-table \.isin-cell,\s*html\[data-theme="dark"\] \.fund-cell \{ background: #1b2420; \}/);
  assert.match(css, /html\[data-theme="dark"\] tbody tr:hover \.isin-cell \{ background: #222c27; \}/);
  assert.match(css, /--chart-a: #294739;/);
  assert.match(css, /html\[data-theme="dark"\][\s\S]*--chart-a: #d5e8c8;/);
});

const createThemeRuntime = (stored) => {
  const store = new Map(stored ? [["ucits-etf-theme", stored]] : []);
  const attributes = new Map();
  const buttonAttributes = new Map([
    ["aria-pressed", "false"],
    ["aria-label", "切換至深色模式"],
  ]);
  const button = {
    textContent: "深色模式",
    handlers: {},
    setAttribute(name, value) { buttonAttributes.set(name, String(value)); },
    getAttribute(name) { return buttonAttributes.has(name) ? buttonAttributes.get(name) : null; },
    addEventListener(event, handler) { this.handlers[event] = handler; },
  };
  const themeColor = {
    content: "#f5f7f4",
    setAttribute(name, value) { if (name === "content") this.content = value; },
  };
  const document = {
    documentElement: {
      style: {},
      setAttribute(name, value) { attributes.set(name, String(value)); },
      removeAttribute(name) { attributes.delete(name); },
      getAttribute(name) { return attributes.has(name) ? attributes.get(name) : null; },
    },
    querySelector(selector) {
      if (selector === ".theme-toggle") return button;
      if (selector === 'meta[name="theme-color"]') return themeColor;
      return null;
    },
  };
  const context = vm.createContext({
    document,
    localStorage: {
      getItem: (key) => (store.has(key) ? store.get(key) : null),
      setItem: (key, value) => { store.set(key, String(value)); },
    },
  });
  vm.runInContext(themeScript, context);
  return { button, document, store, themeColor };
};

test("theme switch defaults to light, persists dark, and can return to light", () => {
  const first = createThemeRuntime();
  assert.equal(first.document.documentElement.getAttribute("data-theme"), null);
  assert.equal(first.button.textContent, "深色模式");
  first.button.handlers.click();
  assert.equal(first.document.documentElement.getAttribute("data-theme"), "dark");
  assert.equal(first.store.get("ucits-etf-theme"), "dark");
  assert.equal(first.button.getAttribute("aria-pressed"), "true");
  assert.equal(first.button.getAttribute("aria-label"), "切換至淺色模式");
  assert.equal(first.button.textContent, "淺色模式");
  assert.equal(first.themeColor.content, "#121814");

  const restored = createThemeRuntime("dark");
  assert.equal(restored.document.documentElement.getAttribute("data-theme"), "dark");
  restored.button.handlers.click();
  assert.equal(restored.document.documentElement.getAttribute("data-theme"), null);
  assert.equal(restored.store.get("ucits-etf-theme"), "light");
  assert.equal(restored.button.textContent, "深色模式");
});
