"use strict";

/* 通用分享（opt-in）：頁面在 <body> 加 data-share、data-share-title、
   data-share-result（結果元素 selector），欄位加 data-share-field，
   再載入本檔，即可得到「複製分享連結／複製結果／下載結果圖卡」。
   表單輸入會同步入 URL 參數，開啟分享連結時自動還原並觸發 input/change，
   讓頁面原有計算邏輯照常重算；本檔不改任何計算邏輯。
   需要按提交才出結果的頁面（如風險評估）可加 data-share-submit（form selector），
   還原後會代為提交一次。 */

/* Analytics：未啟用。ohin 未有帳戶，暫不載入任何第三方追蹤 script。
   之後如選用 privacy-friendly 方案（例如 GoatCounter／Plausible），
   在此填 provider 與 site id，再按該服務文件加入 script；保持預設關閉。 */
const ANALYTICS_CONFIG = { provider: null, siteId: null, enabled: false };

const SHARE_SITE_NAME = "基斯的理財投資筆記";

/* fields: [{ key, value, type, checked }]；defaults: { key: 預設值 }。
   與預設相同的值不寫入參數，連結保持簡短；被清空的欄位會寫入空值，
   還原時才不會誤用預設。radio／checkbox 只記錄已選取的一項。 */
function shareParamsFromFields(fields, defaults = {}) {
  const params = new URLSearchParams();
  const seen = new Set();
  for (const field of fields) {
    if (!field || !field.key || seen.has(field.key)) continue;
    if ((field.type === "radio" || field.type === "checkbox") && !field.checked) continue;
    seen.add(field.key);
    const value = field.value == null ? "" : String(field.value);
    if (Object.prototype.hasOwnProperty.call(defaults, field.key) && defaults[field.key] === value) continue;
    params.set(field.key, value);
  }
  /* radio／checkbox 全部未選取、但預設有選取時，寫入空值以免還原成預設。 */
  for (const field of fields) {
    if (!field || !field.key || seen.has(field.key)) continue;
    if (field.type !== "radio" && field.type !== "checkbox") continue;
    seen.add(field.key);
    if (defaults[field.key]) params.set(field.key, "");
  }
  return params;
}

/* 只取已知欄位 key，避免把無關參數塞回表單。params 可為 URLSearchParams 或 query string。 */
function shareValuesFromParams(params, keys) {
  const search = typeof params === "string" ? new URLSearchParams(params) : params;
  const values = {};
  for (const key of keys) {
    if (search.has(key)) values[key] = search.get(key);
  }
  return values;
}

function shareCleanSummary(text, maxLines = 12) {
  const lines = String(text || "")
    .split(/\r?\n/)
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter(Boolean);
  return lines.slice(0, maxLines).join("\n");
}

function shareSummaryText({ title, summary, url }) {
  const parts = [title, shareCleanSummary(summary), `— ${SHARE_SITE_NAME}（教育用途，不構成投資建議）`];
  if (url) parts.push(url);
  return parts.filter(Boolean).join("\n");
}

/* 圖卡文字排版：按字數換行（中英文混排的近似），超出上限以省略號收尾。 */
function shareCardLines(summary, maxCharsPerLine = 28, maxLines = 9) {
  const lines = [];
  for (const raw of shareCleanSummary(summary, 40).split("\n")) {
    let rest = raw;
    while (rest.length > maxCharsPerLine) {
      lines.push(rest.slice(0, maxCharsPerLine));
      rest = rest.slice(maxCharsPerLine);
    }
    if (rest) lines.push(rest);
  }
  if (lines.length > maxLines) {
    return [...lines.slice(0, maxLines - 1), `${lines[maxLines - 1].slice(0, maxCharsPerLine - 1)}…`];
  }
  return lines;
}

function shareFieldKey(element) {
  return element.getAttribute("data-share-key") || element.id || element.name || "";
}

function initShare() {
  const body = document.body;
  if (!body || !body.hasAttribute("data-share")) return;
  const title = body.getAttribute("data-share-title") || document.title;
  const resultElement = document.querySelector(body.getAttribute("data-share-result") || "");
  const fields = [...document.querySelectorAll("[data-share-field]")].filter((el) => shareFieldKey(el));

  const readFields = () => fields.map((el) => ({
    key: shareFieldKey(el),
    value: el.value,
    type: el.type || el.tagName.toLowerCase(),
    checked: Boolean(el.checked),
  }));

  /* 先記下 HTML 預設值，之後才還原 URL 參數。 */
  const defaults = {};
  for (const field of readFields()) {
    if ((field.type === "radio" || field.type === "checkbox") && !field.checked) {
      if (!(field.key in defaults)) defaults[field.key] = "";
      continue;
    }
    defaults[field.key] = field.value;
  }

  const keys = [...new Set(fields.map(shareFieldKey))];
  const restored = shareValuesFromParams(new URLSearchParams(window.location.search), keys);
  let restoredAny = false;
  for (const el of fields) {
    const key = shareFieldKey(el);
    if (!(key in restored)) continue;
    if (el.type === "radio" || el.type === "checkbox") {
      el.checked = el.value === restored[key];
    } else {
      el.value = restored[key];
    }
    restoredAny = true;
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
  }
  if (restoredAny && body.getAttribute("data-share-submit")) {
    const form = document.querySelector(body.getAttribute("data-share-submit"));
    if (form) form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
  }

  const shareUrl = () => {
    const params = shareParamsFromFields(readFields(), defaults);
    const query = params.toString();
    return `${window.location.origin}${window.location.pathname}${query ? `?${query}` : ""}`;
  };
  const resultSummary = () => shareCleanSummary(resultElement ? resultElement.innerText : "");

  const bar = document.createElement("div");
  bar.className = "share-bar";
  bar.innerHTML = `
    <button type="button" class="filter-reset" data-share-action="link">複製分享連結</button>
    <button type="button" class="filter-reset" data-share-action="copy">複製結果</button>
    <button type="button" class="filter-reset" data-share-action="card">下載結果圖卡</button>
    <span class="share-note" aria-live="polite"></span>`;
  if (resultElement && resultElement.parentNode) {
    resultElement.after(bar);
  } else {
    document.querySelector("main")?.appendChild(bar);
  }
  const note = bar.querySelector(".share-note");
  const say = (message) => { note.textContent = message; };

  async function copyText(text, doneMessage) {
    try {
      await navigator.clipboard.writeText(text);
    } catch (error) {
      const textarea = document.createElement("textarea");
      textarea.value = text;
      textarea.style.position = "fixed";
      textarea.style.opacity = "0";
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand("copy");
      textarea.remove();
    }
    say(doneMessage);
  }

  function downloadCard() {
    const canvas = document.createElement("canvas");
    canvas.width = 1200;
    canvas.height = 630;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#121814";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = "#bbef62";
    ctx.fillRect(0, 0, 14, canvas.height);
    ctx.fillStyle = "#e8f0e4";
    ctx.font = "700 52px 'Noto Sans TC', 'PingFang TC', sans-serif";
    ctx.fillText(title, 72, 110, canvas.width - 144);
    ctx.font = "34px 'Noto Sans TC', 'PingFang TC', sans-serif";
    ctx.fillStyle = "#c5d0c8";
    shareCardLines(resultSummary()).forEach((line, index) => {
      ctx.fillText(line, 72, 190 + index * 48, canvas.width - 144);
    });
    ctx.font = "26px 'Noto Sans TC', 'PingFang TC', sans-serif";
    ctx.fillStyle = "#8eae78";
    ctx.fillText(`${SHARE_SITE_NAME} · 教育用途，不構成投資建議`, 72, canvas.height - 56);
    canvas.toBlob((blob) => {
      if (!blob) { say("圖卡生成失敗，請改用複製結果。"); return; }
      const link = document.createElement("a");
      link.href = URL.createObjectURL(blob);
      link.download = `${title}-結果圖卡.png`;
      link.click();
      URL.revokeObjectURL(link.href);
      say("已下載結果圖卡（PNG）。");
    }, "image/png");
  }

  bar.addEventListener("click", (event) => {
    const action = event.target.closest("[data-share-action]")?.getAttribute("data-share-action");
    if (action === "link") {
      const url = shareUrl();
      window.history.replaceState(null, "", url);
      copyText(url, "已複製分享連結，開啟後會還原目前輸入。");
    } else if (action === "copy") {
      if (!resultSummary()) { say("未有結果可複製，請先完成計算。"); return; }
      copyText(shareSummaryText({ title, summary: resultSummary(), url: shareUrl() }), "已複製結果摘要。");
    } else if (action === "card") {
      if (!resultSummary()) { say("未有結果可製圖，請先完成計算。"); return; }
      downloadCard();
    }
  });
}

if (typeof document !== "undefined") {
  initShare();
}
