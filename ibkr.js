// IBKR 月供落單助手：用快照價估算整數股、佣金、換匯同差價成本。
// 收費預設來自 IBKR 官方收費頁（見 calculator.html 來源連結），全部可編輯，
// 請按你帳戶實際收費核對。快照價不是即時價，不構成投資建議或下單指示。

const IBKR_DEFAULT_SCHEDULE = {
  tieredRatePct: 0.05,
  fixedRatePct: 0.05,
  thirdPartyPerOrder: 0,
  currencies: {
    USD: { tieredMin: 1.7, tieredMax: 39, fixedMin: 4 },
    GBP: { tieredMin: 1.0, tieredMax: null, fixedMin: 3.0 },
    EUR: { tieredMin: 1.25, tieredMax: 29, fixedMin: 3.0 },
  },
  fxAutoPct: 0.03,
  fxManualPct: 0.002,
  fxManualMinUsd: 2,
};

function ibkrCommission({ value, currency, mode, schedule = IBKR_DEFAULT_SCHEDULE }) {
  if (!Number.isFinite(value) || value <= 0) return null;
  const table = schedule.currencies?.[currency];
  if (!table) return null;
  if (mode === "fixed") {
    const rate = Number(schedule.fixedRatePct) / 100;
    if (!Number.isFinite(rate) || rate < 0) return null;
    return Math.max(value * rate, Number(table.fixedMin) || 0);
  }
  if (mode !== "tiered") return null;
  const rate = Number(schedule.tieredRatePct) / 100;
  if (!Number.isFinite(rate) || rate < 0) return null;
  let commission = Math.max(value * rate, Number(table.tieredMin) || 0);
  if (Number.isFinite(table.tieredMax) && table.tieredMax > 0) {
    commission = Math.min(commission, table.tieredMax);
  }
  const thirdParty = Number(schedule.thirdPartyPerOrder);
  if (Number.isFinite(thirdParty) && thirdParty > 0) commission += thirdParty;
  return commission;
}

function ibkrFxCostHkd({ amountHkd, method, hkdPerUsd, schedule = IBKR_DEFAULT_SCHEDULE }) {
  if (!Number.isFinite(amountHkd) || amountHkd <= 0) return null;
  if (method === "manual") {
    const pct = Number(schedule.fxManualPct) / 100;
    const minHkd = Number(schedule.fxManualMinUsd) * (Number.isFinite(hkdPerUsd) ? hkdPerUsd : 0);
    if (!Number.isFinite(pct) || pct < 0) return null;
    return Math.max(amountHkd * pct, minHkd);
  }
  if (method !== "auto") return null;
  const pct = Number(schedule.fxAutoPct) / 100;
  if (!Number.isFinite(pct) || pct < 0) return null;
  return amountHkd * pct;
}

// legs: [{ticker, weight}]；etfsByTicker / quotes 來自 data/*.json。
// 股數按「預算要包埋佣金同換匯估算」逐隻扣減，確保唔超支。
function ibkrPlanOrders({
  amountHkd,
  legs,
  etfsByTicker,
  quotes,
  hkdPerUsd,
  commissionMode = "tiered",
  fxMethod = "auto",
  schedule = IBKR_DEFAULT_SCHEDULE,
}) {
  if (!Number.isFinite(amountHkd) || amountHkd <= 0) return { ok: false, reason: "amount" };
  if (!Number.isFinite(hkdPerUsd) || hkdPerUsd <= 0) return { ok: false, reason: "fx" };
  const usable = (legs || []).filter((leg) => leg.ticker && Number.isFinite(Number(leg.weight)) && Number(leg.weight) > 0);
  if (!usable.length) return { ok: false, reason: "legs" };
  const weightSum = usable.reduce((sum, leg) => sum + Number(leg.weight), 0);
  if (Math.abs(weightSum - 100) >= 0.05) return { ok: false, reason: "weights", weightSum };

  const fxPct = (fxMethod === "manual" ? Number(schedule.fxManualPct) : Number(schedule.fxAutoPct)) / 100;
  const lines = usable.map((leg) => {
    const etf = etfsByTicker?.[leg.ticker] || {};
    const quote = quotes?.[leg.ticker] || {};
    const currency = quote.currency || etf.quoteCurrency || null;
    const ask = Number(quote.ask);
    const fxToUsd = Number(quote.fxRateToUsd) || (currency === "USD" ? 1 : NaN);
    const priceHkd = Number.isFinite(ask) && ask > 0 && Number.isFinite(fxToUsd)
      ? ask * fxToUsd * hkdPerUsd
      : null;
    const budgetHkd = amountHkd * (Number(leg.weight) / 100);
    let shares = priceHkd ? Math.floor(budgetHkd / priceHkd) : null;
    const lineCost = (count) => {
      if (!count) return { spentHkd: 0, commission: 0, commissionHkd: 0, fxHkd: 0 };
      const value = count * ask;
      const commission = ibkrCommission({ value, currency, mode: commissionMode, schedule }) || 0;
      const commissionHkd = commission * fxToUsd * hkdPerUsd;
      const spentHkd = count * priceHkd;
      return { spentHkd, commission, commissionHkd, fxHkd: (spentHkd + commissionHkd) * (Number.isFinite(fxPct) ? fxPct : 0) };
    };
    if (shares !== null) {
      while (shares > 0) {
        const cost = lineCost(shares);
        if (cost.spentHkd + cost.commissionHkd + cost.fxHkd <= budgetHkd + 1e-9) break;
        shares -= 1;
      }
    }
    const cost = shares === null ? { spentHkd: null, commission: null, commissionHkd: null, fxHkd: null } : lineCost(shares);
    const spreadBps = Number(quote.spreadBps);
    // 差價成本口徑：用賣價買入相對中間價的成本，即差價的一半。
    const spreadCostHkd = cost.spentHkd !== null && Number.isFinite(spreadBps)
      ? cost.spentHkd * (spreadBps / 2) / 10000
      : null;
    return {
      ticker: leg.ticker,
      ibTicker: etf.ibTicker || null,
      isin: etf.isin || null,
      exchange: etf.quoteExchange || quote.exchange || null,
      ibPrimaryExchange: etf.ibPrimaryExchange || null,
      currency,
      weight: Number(leg.weight),
      budgetHkd,
      ask: Number.isFinite(ask) ? ask : null,
      bid: Number.isFinite(Number(quote.bid)) ? Number(quote.bid) : null,
      spreadBps: Number.isFinite(spreadBps) ? spreadBps : null,
      priceHkd,
      shares,
      value: shares === null ? null : shares * ask,
      ...cost,
      spreadCostHkd,
      quoteUpdatedAt: quote.updatedAt || null,
    };
  });

  if (lines.some((line) => line.shares === null)) return { ok: false, reason: "quote", lines };

  // 手動換匯最低收費按貨幣逐組計：把每組換匯成本提升到最低額。
  if (fxMethod === "manual") {
    const minHkd = Number(schedule.fxManualMinUsd) * hkdPerUsd;
    const byCurrency = new Map();
    lines.forEach((line) => {
      if (line.shares > 0) byCurrency.set(line.currency, (byCurrency.get(line.currency) || 0) + line.fxHkd);
    });
    byCurrency.forEach((groupFx, currency) => {
      if (groupFx >= minHkd) return;
      const first = lines.find((line) => line.currency === currency && line.shares > 0);
      if (first) first.fxHkd += minHkd - groupFx;
    });
  }

  const spentHkd = lines.reduce((sum, line) => sum + line.spentHkd, 0);
  const commissionHkd = lines.reduce((sum, line) => sum + line.commissionHkd, 0);
  const fxHkd = lines.reduce((sum, line) => sum + line.fxHkd, 0);
  const spreadCostHkd = lines.reduce((sum, line) => sum + (line.spreadCostHkd || 0), 0);
  const totalCostHkd = commissionHkd + fxHkd + spreadCostHkd;
  const leftoverHkd = amountHkd - spentHkd - commissionHkd - fxHkd;
  const costPct = (totalCostHkd / amountHkd) * 100;
  const zeroShareTickers = lines.filter((line) => line.shares === 0).map((line) => line.ticker);
  const smallAmount = costPct > 1 || zeroShareTickers.length > 0;

  let accumulate = null;
  if (smallAmount) {
    accumulate = [2, 3].map((months) => {
      const bigger = ibkrPlanOrders({
        amountHkd: amountHkd * months, legs, etfsByTicker, quotes, hkdPerUsd,
        commissionMode, fxMethod, schedule,
      });
      if (!bigger.ok) return null;
      return {
        months,
        costPct: bigger.costPct,
        // 每月等值慳到的成本：逐月買 months 次的總成本，減儲埋一次買的成本，再除 months。
        // 慳到的只計佣金+換匯（差價隨金額比例變，不算慳到）
        savingPerMonthHkd: (commissionHkd + fxHkd) > 0 ? ((commissionHkd + fxHkd) * months - (bigger.commissionHkd + bigger.fxHkd)) / months : null,
        totalShares: bigger.lines.reduce((sum, line) => sum + line.shares, 0),
        zeroShareTickers: bigger.zeroShareTickers,
      };
    }).filter(Boolean);
  }

  return {
    ok: true,
    lines,
    weightSum,
    spentHkd,
    commissionHkd,
    fxHkd,
    spreadCostHkd,
    totalCostHkd,
    leftoverHkd,
    costPct,
    zeroShareTickers,
    smallAmount,
    accumulate,
  };
}

function ibkrChecklistText(plan, { amountHkd, commissionMode, fxMethod, snapshotLabel } = {}) {
  if (!plan?.ok) return "";
  const money = (value, digits = 2) => (Number.isFinite(value) ? value.toFixed(digits) : "—");
  const rows = plan.lines.map((line) => {
    const symbol = line.ibTicker ? `IB 代號 ${line.ibTicker}` : "IB 代號未核實，以 ISIN 搜尋核對";
    const limit = Number.isFinite(line.ask)
      ? `限價提示：快照賣價 ${money(line.ask, 4)} ${line.currency}，落單前按即時報價自訂限價`
      : "限價提示：無快照價，落單前查即時報價";
    return [
      `□ ${line.ticker}（${symbol}）買入 ${line.shares} 股`,
      `  ISIN ${line.isin || "—"}｜交易所 ${line.exchange || "—"}${line.ibPrimaryExchange ? `（IB 主要交易所 ${line.ibPrimaryExchange}）` : ""}｜貨幣 ${line.currency || "—"}`,
      `  預算 HK$${money(line.budgetHkd)}｜估算金額 ${money(line.value)} ${line.currency}｜佣金估算 ${money(line.commission)} ${line.currency}`,
      `  ${limit}`,
    ].join("\n");
  });
  return [
    `IBKR 月供落單清單（每月 HK$${money(amountHkd)}，佣金 ${commissionMode}，換匯 ${fxMethod === "manual" ? "手動" : "自動"}）`,
    snapshotLabel ? `價格為快照（${snapshotLabel}），不是即時價；落單前逐項核對代號、ISIN、交易所、貨幣同限價。` : "價格為快照，不是即時價；落單前逐項核對。",
    ...rows,
    `估算總成本 HK$${money(plan.totalCostHkd)}（佔月供 ${money(plan.costPct)}%），剩餘現金約 HK$${money(plan.leftoverHkd)}。`,
    "教育用途，不構成投資建議或下單指示。",
  ].join("\n");
}

function ibkrReminderIcs({ day, hour, minute = 0, startDate }) {
  const safeDay = Math.min(28, Math.max(1, Math.floor(Number(day) || 1)));
  const safeHour = Math.min(23, Math.max(0, Math.floor(Number(hour) || 0)));
  const safeMinute = Math.min(59, Math.max(0, Math.floor(Number(minute) || 0)));
  const pad = (value) => String(value).padStart(2, "0");
  const start = startDate instanceof Date ? startDate : new Date();
  let year = start.getFullYear();
  let month = start.getMonth() + 1;
  const candidate = new Date(year, month - 1, safeDay, safeHour, safeMinute);
  if (candidate <= start) {
    month += 1;
    if (month > 12) { month = 1; year += 1; }
  }
  const dtStart = `${year}${pad(month)}${pad(safeDay)}T${pad(safeHour)}${pad(safeMinute)}00`;
  const stamp = `${start.getUTCFullYear()}${pad(start.getUTCMonth() + 1)}${pad(start.getUTCDate())}T${pad(start.getUTCHours())}${pad(start.getUTCMinutes())}${pad(start.getUTCSeconds())}Z`;
  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//ucits-etf-guide//ibkr-reminder//ZH",
    "BEGIN:VTIMEZONE",
    "TZID:Asia/Hong_Kong",
    "BEGIN:STANDARD",
    "DTSTART:19700101T000000",
    "TZOFFSETFROM:+0800",
    "TZOFFSETTO:+0800",
    "TZNAME:HKT",
    "END:STANDARD",
    "END:VTIMEZONE",
    "BEGIN:VEVENT",
    `UID:ibkr-monthly-${dtStart}@ucits-etf-guide`,
    `DTSTAMP:${stamp}`,
    `DTSTART;TZID=Asia/Hong_Kong:${dtStart}`,
    "RRULE:FREQ=MONTHLY",
    "SUMMARY:IBKR 月供落單",
    "DESCRIPTION:核對組合、即時報價同限價後落單。教育用途，不構成投資建議。",
    "END:VEVENT",
    "END:VCALENDAR",
    "",
  ].join("\r\n");
}

const IBKR_STORAGE_KEY = "ucits-ibkr-assistant-v1";

function initIbkrAssistant() {
  const root = document.querySelector("#ibkr-assistant");
  if (!root) return;
  const legsElement = root.querySelector("#ibkr-legs");
  const resultElement = root.querySelector("#ibkr-result");
  const amountInput = root.querySelector("#ibkr-amount");
  const modeSelect = root.querySelector("#ibkr-commission-mode");
  const fxSelect = root.querySelector("#ibkr-fx-method");
  const addButton = root.querySelector("#ibkr-add");
  const copyButton = root.querySelector("#ibkr-copy");
  const icsButton = root.querySelector("#ibkr-ics");
  const snapshotNote = root.querySelector("#ibkr-snapshot-note");
  const feeInputs = {};
  root.querySelectorAll("[data-fee]").forEach((input) => { feeInputs[input.dataset.fee] = input; });

  let state = {
    amount: 10000,
    commissionMode: "tiered",
    fxMethod: "auto",
    legs: [{ ticker: "VALU", weight: 80 }, { ticker: "CBU0", weight: 20 }],
    fees: {},
    reminderDay: 5,
    reminderHour: 21,
  };
  try {
    const saved = JSON.parse(localStorage.getItem(IBKR_STORAGE_KEY) || "null");
    if (saved && Array.isArray(saved.legs) && saved.legs.length) state = { ...state, ...saved };
  } catch (error) { /* localStorage 不可用時用預設 */ }

  const scheduleFromInputs = () => {
    const schedule = JSON.parse(JSON.stringify(IBKR_DEFAULT_SCHEDULE));
    const read = (key) => {
      const value = Number(feeInputs[key]?.value);
      return Number.isFinite(value) && feeInputs[key]?.value !== "" ? value : null;
    };
    if (read("tieredRatePct") !== null) schedule.tieredRatePct = read("tieredRatePct");
    if (read("fixedRatePct") !== null) schedule.fixedRatePct = read("fixedRatePct");
    if (read("thirdPartyPerOrder") !== null) schedule.thirdPartyPerOrder = read("thirdPartyPerOrder");
    if (read("fxAutoPct") !== null) schedule.fxAutoPct = read("fxAutoPct");
    if (read("fxManualPct") !== null) schedule.fxManualPct = read("fxManualPct");
    if (read("fxManualMinUsd") !== null) schedule.fxManualMinUsd = read("fxManualMinUsd");
    ["USD", "GBP", "EUR"].forEach((currency) => {
      ["tieredMin", "tieredMax", "fixedMin"].forEach((field) => {
        const value = read(`${currency}-${field}`);
        if (value !== null) schedule.currencies[currency][field] = value;
        else if (feeInputs[`${currency}-${field}`]?.value === "") schedule.currencies[currency][field] = null;
      });
    });
    return schedule;
  };

  const saveState = () => {
    try {
      const fees = {};
      Object.entries(feeInputs).forEach(([key, input]) => { fees[key] = input.value; });
      localStorage.setItem(IBKR_STORAGE_KEY, JSON.stringify({ ...state, fees }));
    } catch (error) { /* 忽略儲存失敗 */ }
  };

  const money = (value, digits = 0) => (Number.isFinite(value)
    ? `HK$${value.toLocaleString("en-HK", { minimumFractionDigits: digits, maximumFractionDigits: digits })}`
    : "—");
  const escapeHtml = (text) => String(text ?? "").replace(/[&<>"']/g, (ch) => (
    { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]
  ));

  let etfs = [];
  let marketData = null;
  let lastPlan = null;
  let snapshotLabel = "";

  const render = (rebuildLegs = true) => {
    if (rebuildLegs && etfs.length) {
      legsElement.innerHTML = state.legs.map((leg, index) => `<div class="tool-leg">
        <label>ETF<select data-index="${index}" data-field="ticker">${etfs.map((etf) => (
          `<option value="${escapeHtml(etf.ticker)}"${etf.ticker === leg.ticker ? " selected" : ""}>${escapeHtml(etf.displayTicker || etf.ticker)}</option>`
        )).join("")}</select></label>
        <label>權重 %<input data-index="${index}" data-field="weight" type="number" min="0" max="100" step="1" value="${leg.weight}"></label>
        ${state.legs.length > 1 ? `<button type="button" class="filter-reset" data-remove="${index}">移除</button>` : ""}
      </div>`).join("");
    }
    if (!marketData) return;
    const hkdPerUsd = Number(marketData.fxRates?.USDHKD?.mid);
    const etfsByTicker = Object.fromEntries(etfs.map((etf) => [etf.ticker, etf]));
    const plan = ibkrPlanOrders({
      amountHkd: Number(state.amount),
      legs: state.legs,
      etfsByTicker,
      quotes: marketData.quotes || {},
      hkdPerUsd,
      commissionMode: state.commissionMode,
      fxMethod: state.fxMethod,
      schedule: scheduleFromInputs(),
    });
    lastPlan = plan.ok ? plan : null;
    if (!plan.ok) {
      const messages = {
        amount: "請填寫每月金額（港元，大於 0）。",
        weights: `權重合計 ${Number.isFinite(plan.weightSum) ? plan.weightSum.toFixed(1) : "—"}%，須等於 100%。`,
        legs: "請至少選一隻 ETF 並填權重。",
        fx: "未能取得港元匯率快照，暫時計唔到。",
        quote: "有 ETF 無快照報價，暫時計唔到該組合。",
      };
      resultElement.innerHTML = `<p class="calc-message">${messages[plan.reason] || "請檢查輸入。"}</p>`;
      return;
    }
    const rows = plan.lines.map((line) => `<tr>
      <td>${escapeHtml(line.ticker)}${line.ibTicker && line.ibTicker !== line.ticker ? `（IB：${escapeHtml(line.ibTicker)}）` : ""}</td>
      <td>${line.weight}%</td>
      <td>${money(line.budgetHkd)}</td>
      <td>${line.shares} 股</td>
      <td>${Number.isFinite(line.value) ? `${line.value.toFixed(2)} ${escapeHtml(line.currency)}` : "—"}</td>
      <td>${Number.isFinite(line.commission) ? `${line.commission.toFixed(2)} ${escapeHtml(line.currency)}` : "—"}</td>
      <td>${money(line.spreadCostHkd, 2)}</td>
    </tr>`).join("");
    const warning = plan.smallAmount
      ? `<p class="calc-message">金額偏細：總成本佔月供 ${plan.costPct.toFixed(2)}%${plan.zeroShareTickers.length ? `，而且 ${plan.zeroShareTickers.join("、")} 買唔到 1 股` : ""}。${(plan.accumulate || []).map((option) => (
        `儲 ${option.months} 個月一次買可買 ${option.totalShares} 股，成本佔比約 ${option.costPct.toFixed(2)}%${option.savingPerMonthHkd > 0 ? `，每月等值慳約 ${money(option.savingPerMonthHkd, 2)}` : ""}${option.zeroShareTickers.length ? `（仍有 ${option.zeroShareTickers.join("、")} 買唔到 1 股）` : ""}。`
      )).join("")}可以考慮合併買入或減少持倉數目。</p>`
      : "";
    resultElement.innerHTML = `${warning}
      <div class="research-table-wrap"><table class="research-table">
        <thead><tr><th>ETF</th><th>權重</th><th>預算</th><th>股數</th><th>金額</th><th>佣金估算</th><th>差價成本（半差價）</th></tr></thead>
        <tbody>${rows}</tbody>
      </table></div>
      <dl class="calc-figures">
        <div><dt>買入總額</dt><dd>${money(plan.spentHkd)}</dd></div>
        <div><dt>佣金 + 換匯 + 差價</dt><dd>${money(plan.totalCostHkd, 2)}</dd></div>
        <div><dt>總成本佔月供</dt><dd>${plan.costPct.toFixed(2)}%</dd></div>
        <div><dt>剩餘現金</dt><dd>${money(plan.leftoverHkd, 2)}</dd></div>
      </dl>
      <p class="tool-note">股數已預留佣金同換匯估算；差價成本用快照差價一半（賣價相對中間價）估算。實際成交價、佣金同換匯以 IBKR 為準。</p>`;
  };

  amountInput.value = state.amount;
  modeSelect.value = state.commissionMode;
  fxSelect.value = state.fxMethod;
  root.querySelector("#ibkr-reminder-day").value = state.reminderDay;
  root.querySelector("#ibkr-reminder-hour").value = state.reminderHour;
  Object.entries(state.fees || {}).forEach(([key, value]) => {
    if (feeInputs[key]) feeInputs[key].value = value;
  });

  root.addEventListener("input", (event) => {
    const { index, field } = event.target?.dataset || {};
    if (index !== undefined && field) {
      state.legs[Number(index)][field] = field === "weight" ? Number(event.target.value) : event.target.value;
    } else if (event.target === amountInput) state.amount = Number(amountInput.value);
    else if (event.target.id === "ibkr-reminder-day") state.reminderDay = Number(event.target.value);
    else if (event.target.id === "ibkr-reminder-hour") state.reminderHour = Number(event.target.value);
    saveState();
    render(false);
  });
  root.addEventListener("change", (event) => {
    if (event.target === modeSelect) state.commissionMode = modeSelect.value;
    if (event.target === fxSelect) state.fxMethod = fxSelect.value;
    const { index, field } = event.target?.dataset || {};
    if (index !== undefined && field === "ticker") state.legs[Number(index)].ticker = event.target.value;
    saveState();
    render(false);
  });
  legsElement.addEventListener("click", (event) => {
    const index = event.target?.dataset?.remove;
    if (index === undefined) return;
    state.legs.splice(Number(index), 1);
    saveState();
    render(true);
  });
  addButton.addEventListener("click", () => {
    if (state.legs.length >= 8) return;
    state.legs.push({ ticker: etfs[0]?.ticker || "VALU", weight: 0 });
    saveState();
    render(true);
  });
  copyButton.addEventListener("click", async () => {
    if (!lastPlan) return;
    const text = ibkrChecklistText(lastPlan, {
      amountHkd: Number(state.amount),
      commissionMode: state.commissionMode,
      fxMethod: state.fxMethod,
      snapshotLabel,
    });
    try {
      await navigator.clipboard.writeText(text);
      copyButton.textContent = "已複製清單";
    } catch (error) {
      copyButton.textContent = "複製失敗，請手動複製";
    }
    setTimeout(() => { copyButton.textContent = "複製落單清單"; }, 2000);
  });
  icsButton.addEventListener("click", () => {
    const ics = ibkrReminderIcs({ day: state.reminderDay, hour: state.reminderHour });
    const url = URL.createObjectURL(new Blob([ics], { type: "text/calendar" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "ibkr-monthly-reminder.ics";
    link.click();
    URL.revokeObjectURL(url);
  });

  Promise.all([
    fetch("./data/etfs.json").then((response) => response.json()),
    fetch("./data/market-data.json").then((response) => response.json()),
  ]).then(([etfData, market]) => {
    etfs = etfData;
    marketData = market;
    const updated = market.partialUpdatedAt || market.updatedAt;
    snapshotLabel = updated ? `IB 延遲報價快照 ${String(updated).slice(0, 10)}` : "IB 報價快照";
    if (snapshotNote) {
      snapshotNote.textContent = `價格用${snapshotLabel}的賣價估算，不是即時價；港元匯率 1 美元 = ${Number(market.fxRates?.USDHKD?.mid).toFixed(4)} 港元（${market.fxRates?.USDHKD?.source || "快照"} ${market.fxRates?.USDHKD?.asOf || ""}）。`;
    }
    render(true);
  }).catch(() => {
    resultElement.innerHTML = `<p class="calc-message">未能載入 ETF 或報價數據，請稍後再試。</p>`;
  });
}

globalThis.IBKR_DEFAULT_SCHEDULE = IBKR_DEFAULT_SCHEDULE;
if (typeof document !== "undefined") initIbkrAssistant();
