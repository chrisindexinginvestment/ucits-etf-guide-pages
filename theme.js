(() => {
  const storageKey = "ucits-etf-theme";
  const root = document.documentElement;
  const button = document.querySelector(".theme-toggle");
  const themeColor = document.querySelector('meta[name="theme-color"]');

  const readStoredTheme = () => {
    try {
      return localStorage.getItem(storageKey) === "light" ? "light" : "dark";
    } catch (error) {
      return "dark";
    }
  };

  const applyTheme = (theme) => {
    const dark = theme === "dark";
    if (dark) root.setAttribute("data-theme", "dark");
    else root.removeAttribute("data-theme");
    root.style.colorScheme = dark ? "dark" : "light";
    if (themeColor) themeColor.setAttribute("content", dark ? "#121814" : "#f5f7f4");
    if (!button) return;
    button.setAttribute("aria-pressed", dark ? "true" : "false");
    button.setAttribute("aria-label", dark ? "切換至淺色模式" : "切換至深色模式");
    button.textContent = dark ? "淺色模式" : "深色模式";
  };

  applyTheme(readStoredTheme());

  if (!button) return;
  button.addEventListener("click", () => {
    const next = root.getAttribute("data-theme") === "dark" ? "light" : "dark";
    try {
      localStorage.setItem(storageKey, next);
    } catch (error) {
      // Keep the in-page switch even if the browser blocks storage.
    }
    applyTheme(next);
  });
})();
