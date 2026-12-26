// 換倉總成本計算：純計算函數 + 頁面綁定。
// 模型：兩隻基金假設有相同毛回報（未扣基金成本），差異只來自
// TER、股息預扣稅拖累差異，同一次性換倉成本。唔同指數／市場範圍
// 嘅回報差異唔會被模型捕捉，頁面上有講明。

function switchTaxDragDiffPct(dividendYieldPct, withholdingRateDiffPp) {
  // 每年拖累差異（百分點）= 股息率 × 預扣稅率差異。
  // 正數代表目標基金每年被預扣稅拖累多啲。
  if (!Number.isFinite(dividendYieldPct) || !Number.isFinite(withholdingRateDiffPp)) return null;
  return (dividendYieldPct * withholdingRateDiffPp) / 100;
}

function switchProject({ startBalance, monthlyContribution, months, netAnnualReturnPct }) {
  if (![startBalance, monthlyContribution, months, netAnnualReturnPct].every(Number.isFinite)) return null;
  if (startBalance < 0 || monthlyContribution < 0 || months < 0) return null;
  if (netAnnualReturnPct <= -100) return null;
  const monthlyRate = (1 + netAnnualReturnPct / 100) ** (1 / 12) - 1;
  let balance = startBalance;
  const wholeMonths = Math.floor(months + 1e-10);
  for (let month = 1; month <= wholeMonths; month += 1) {
    balance *= 1 + monthlyRate;
    balance += monthlyContribution; // 每期供款在該期期末計入，同月供計算器一致
  }
  return balance;
}

function switchBreakEvenMonths(input) {
  // 由第 0 個月起逐月比較，最多睇 50 年；回傳換倉方案首次
  // 追平／超越唔換方案嘅月數，追唔到就回傳 null。
  const {
    currentAmount, monthlyContribution, oneOffCost,
    stayNetPct, switchNetPct,
  } = input;
  if (oneOffCost <= 0) return switchNetPct >= stayNetPct ? 0 : null;
  if (switchNetPct <= stayNetPct) return null;
  const stayMonthly = (1 + stayNetPct / 100) ** (1 / 12) - 1;
  const switchMonthly = (1 + switchNetPct / 100) ** (1 / 12) - 1;
  let stay = currentAmount;
  let switched = currentAmount - oneOffCost;
  if (switched < 0) return null;
  for (let month = 1; month <= 600; month += 1) {
    stay = stay * (1 + stayMonthly) + monthlyContribution;
    switched = switched * (1 + switchMonthly) + monthlyContribution;
    if (switched >= stay) return month;
  }
  return null;
}

function switchEstimate(input) {
  const {
    currentAmount, monthlyContribution, years, grossReturnPct,
    currentTerPct, targetTerPct,
    dividendYieldPct, withholdingRateDiffPp,
    sellSpreadCostPct, buySpreadCostPct, commissionHkd,
  } = input;
  const numbers = [
    currentAmount, monthlyContribution, years, grossReturnPct,
    currentTerPct, targetTerPct, dividendYieldPct, withholdingRateDiffPp,
    sellSpreadCostPct, buySpreadCostPct, commissionHkd,
  ];
  if (!numbers.every(Number.isFinite)) return { ok: false, reason: "invalid" };
  if (currentAmount < 0 || monthlyContribution < 0 || years <= 0) return { ok: false, reason: "invalid" };
  if (currentTerPct < 0 || targetTerPct < 0) return { ok: false, reason: "invalid" };
  if (sellSpreadCostPct < 0 || buySpreadCostPct < 0 || commissionHkd < 0) return { ok: false, reason: "invalid" };
  if (dividendYieldPct < 0) return { ok: false, reason: "invalid" };

  const taxDragDiffPct = switchTaxDragDiffPct(dividendYieldPct, withholdingRateDiffPp);
  const annualSavingPct = (currentTerPct - targetTerPct) - taxDragDiffPct;
  const stayNetPct = grossReturnPct - currentTerPct;
  const switchNetPct = grossReturnPct - targetTerPct - taxDragDiffPct;
  if (stayNetPct <= -100 || switchNetPct <= -100) return { ok: false, reason: "invalid" };

  const oneOffCost = currentAmount * ((sellSpreadCostPct + buySpreadCostPct) / 100) + commissionHkd;
  if (oneOffCost > currentAmount) return { ok: false, reason: "cost-exceeds-amount" };

  const months = Math.round(years * 12);
  const stayFinal = switchProject({
    startBalance: currentAmount, monthlyContribution, months, netAnnualReturnPct: stayNetPct,
  });
  const switchFinal = switchProject({
    startBalance: currentAmount - oneOffCost, monthlyContribution, months, netAnnualReturnPct: switchNetPct,
  });
  if (stayFinal === null || switchFinal === null) return { ok: false, reason: "invalid" };

  const breakEvenMonths = switchBreakEvenMonths({
    currentAmount, monthlyContribution, oneOffCost, stayNetPct, switchNetPct,
  });

  return {
    ok: true,
    months,
    taxDragDiffPct,
    annualSavingPct,
    stayNetPct,
    switchNetPct,
    oneOffCost,
    stayFinal,
    switchFinal,
    difference: switchFinal - stayFinal,
    breakEvenMonths,
    breakEvenYears: breakEvenMonths === null ? null : breakEvenMonths / 12,
  };
}

function switchFormatHkd(value) {
  if (!Number.isFinite(value)) return "—";
  const rounded = Math.round(value);
  const sign = rounded < 0 ? "-" : "";
  return `${sign}HK$${Math.abs(rounded).toLocaleString("en-HK")}`;
}

function switchConclusion({ currentTicker, targetTicker, years, result }) {
  if (!result || !result.ok) return "";
  const yearsText = Number.isInteger(years) ? `${years}` : `${years}`;
  const diffText = switchFormatHkd(Math.abs(result.difference));
  const breakEvenText = result.breakEvenMonths === null
    ? "喺呢組假設下，換倉成本 50 年內都回唔到本"
    : result.breakEvenMonths === 0
      ? "換倉成本即時回本"
      : `換倉成本約 ${result.breakEvenYears.toFixed(1)} 年回本`;
  const verdict = result.difference > 0
    ? `換去 ${targetTicker} 期末多約 ${diffText}`
    : result.difference < 0
      ? `換去 ${targetTicker} 期末反而少約 ${diffText}`
      : `換唔換去 ${targetTicker} 期末相若`;
  return `由 ${currentTicker} 換去 ${targetTicker}：${yearsText} 年後${verdict}；${breakEvenText}。`
    + "（假設兩隻基金毛回報相同，只計 TER、預扣稅拖累差異同一次性換倉成本；不構成投資建議。）";
}

function switchEscape(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  }[char]));
}

function switchInit() {
  const form = document.querySelector("#switch-form");
  const resultElement = document.querySelector("#switch-result");
  if (!form || !resultElement) return;
  const currentSelect = document.querySelector("#switch-current");
  const targetSelect = document.querySelector("#switch-target");
  const fields = {
    amount: document.querySelector("#switch-amount"),
    monthly: document.querySelector("#switch-monthly"),
    years: document.querySelector("#switch-years"),
    gross: document.querySelector("#switch-gross"),
    currentTer: document.querySelector("#switch-current-ter"),
    targetTer: document.querySelector("#switch-target-ter"),
    dividendYield: document.querySelector("#switch-dividend-yield"),
    withholdingDiff: document.querySelector("#switch-withholding-diff"),
    sellSpread: document.querySelector("#switch-sell-spread"),
    buySpread: document.querySelector("#switch-buy-spread"),
    commission: document.querySelector("#switch-commission"),
  };
  const noteElement = document.querySelector("#switch-data-note");
  let etfsByTicker = new Map();
  let quotes = {};

  const readNumber = (input) => {
    const raw = input.value.trim();
    return raw === "" ? NaN : Number(raw);
  };

  const optionLabel = (etf) => {
    const spread = quotes[etf.ticker]?.spreadPct;
    const spreadText = Number.isFinite(spread) ? `差價快照 ${spread.toFixed(3)}%` : "差價未有快照";
    return `${etf.ticker}｜TER ${Number.isFinite(etf.ter) ? `${etf.ter.toFixed(2)}%` : "待核實"}｜${spreadText}｜${etf.marketScope}`;
  };

  const fillFromSelection = () => {
    const current = etfsByTicker.get(currentSelect.value);
    const target = etfsByTicker.get(targetSelect.value);
    if (current && Number.isFinite(current.ter)) fields.currentTer.value = current.ter;
    if (target && Number.isFinite(target.ter)) fields.targetTer.value = target.ter;
    // 快照差價係全幅 bid-ask spread；賣出／買入各跨越約一半。
    const currentSpread = quotes[currentSelect.value]?.spreadPct;
    const targetSpread = quotes[targetSelect.value]?.spreadPct;
    if (Number.isFinite(currentSpread)) fields.sellSpread.value = (currentSpread / 2).toFixed(4);
    if (Number.isFinite(targetSpread)) fields.buySpread.value = (targetSpread / 2).toFixed(4);
  };

  const render = () => {
    const years = readNumber(fields.years);
    const result = switchEstimate({
      currentAmount: readNumber(fields.amount),
      monthlyContribution: readNumber(fields.monthly),
      years,
      grossReturnPct: readNumber(fields.gross),
      currentTerPct: readNumber(fields.currentTer),
      targetTerPct: readNumber(fields.targetTer),
      dividendYieldPct: readNumber(fields.dividendYield),
      withholdingRateDiffPp: readNumber(fields.withholdingDiff),
      sellSpreadCostPct: readNumber(fields.sellSpread),
      buySpreadCostPct: readNumber(fields.buySpread),
      commissionHkd: readNumber(fields.commission),
    });
    if (!result.ok) {
      resultElement.innerHTML = result.reason === "cost-exceeds-amount"
        ? `<p class="calc-message">一次性換倉成本高過現有金額，請檢查差價同佣金輸入。</p>`
        : `<p class="calc-message">請填齊所有數字（金額、供款、年期同各項成本唔可以係負數）。</p>`;
      return;
    }
    const conclusion = switchConclusion({
      currentTicker: currentSelect.value || "現有基金",
      targetTicker: targetSelect.value || "目標基金",
      years,
      result,
    });
    const breakEvenText = result.breakEvenMonths === null
      ? "50 年內未回本"
      : result.breakEvenMonths === 0
        ? "即時回本"
        : `約 ${result.breakEvenYears.toFixed(1)} 年（${result.breakEvenMonths} 個月）`;
    const rows = [
      ["唔換：期末值", switchFormatHkd(result.stayFinal)],
      ["換倉：期末值", switchFormatHkd(result.switchFinal)],
      ["差額（換 − 唔換）", switchFormatHkd(result.difference)],
      ["一次性換倉成本", switchFormatHkd(result.oneOffCost)],
      ["每年成本差異（正數 = 換倉慳）", `${result.annualSavingPct >= 0 ? "+" : ""}${result.annualSavingPct.toFixed(3)} 個百分點`],
      ["換倉成本回本年期", breakEvenText],
    ];
    resultElement.innerHTML = `<dl class="calc-figures">${rows.map(([label, value]) => (
      `<div><dt>${label}</dt><dd>${value}</dd></div>`
    )).join("")}<div class="calc-result"><dt>一句結論（可複製分享）</dt><dd>${switchEscape(conclusion)}</dd></div></dl>
      <p><button type="button" class="filter-reset" id="switch-copy">複製結論</button>
      <span id="switch-copy-note" aria-live="polite"></span></p>`;
    const copyButton = document.querySelector("#switch-copy");
    copyButton?.addEventListener("click", async () => {
      const note = document.querySelector("#switch-copy-note");
      try {
        await navigator.clipboard.writeText(conclusion);
        if (note) note.textContent = " 已複製。";
      } catch (error) {
        if (note) note.textContent = " 複製失敗，請手動選取上面結論文字。";
      }
    });
  };

  const load = async () => {
    try {
      const [etfs, market] = await Promise.all([
        fetch("./data/etfs.json").then((response) => response.json()),
        fetch("./data/market-data.json").then((response) => response.json()),
      ]);
      quotes = market.quotes || {};
      etfsByTicker = new Map(etfs.map((etf) => [etf.ticker, etf]));
      const options = etfs.map((etf) => (
        `<option value="${switchEscape(etf.ticker)}">${switchEscape(optionLabel(etf))}</option>`
      )).join("");
      currentSelect.innerHTML = options;
      targetSelect.innerHTML = options;
      if (etfsByTicker.has("VWRA")) currentSelect.value = "VWRA";
      if (etfsByTicker.has("VALU")) targetSelect.value = "VALU";
      if (noteElement) {
        const snapshot = market.updatedAt ? `差價快照時間：${market.updatedAt}（延遲報價，只作估算）。` : "";
        noteElement.textContent = `TER 同差價已按所選基金自動帶入，可以再改。${snapshot}`;
      }
      fillFromSelection();
    } catch (error) {
      if (noteElement) {
        noteElement.textContent = "基金清單載入失敗；你仍然可以手動填 TER 同差價成本嚟計算。";
      }
      currentSelect.innerHTML = `<option value="">（清單載入失敗）</option>`;
      targetSelect.innerHTML = `<option value="">（清單載入失敗）</option>`;
    }
    render();
  };

  currentSelect.addEventListener("change", () => { fillFromSelection(); render(); });
  targetSelect.addEventListener("change", () => { fillFromSelection(); render(); });
  form.addEventListener("input", render);
  load();
}

if (typeof document !== "undefined") {
  switchInit();
}
