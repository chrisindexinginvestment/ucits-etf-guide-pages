const STATUTORY_DEDUCTION_CAP = 60000;
const MAX_COMPARE_YEARS = 80;
const TVC_WITHDRAWAL_AGE = 65;
const LIQUIDITY_GAP_LIMIT = 0.001;

function formatMoney(value) {
  if (!Number.isFinite(value)) return "—";
  const rounded = Math.round(value);
  const sign = rounded < 0 ? "-" : "";
  return `${sign}$${Math.abs(rounded).toLocaleString("en-HK")}`;
}

function formatPercent(value, digits) {
  if (!Number.isFinite(value)) return "—";
  return `${(value * 100).toFixed(digits)}%`;
}

function advantageFromTotals(winnerTotal, loserTotal, years) {
  if (![winnerTotal, loserTotal, years].every(Number.isFinite) || years <= 0) return null;
  if (loserTotal <= 0) {
    if (winnerTotal <= 0) return { cumulative: 0, annualized: 0 };
    return null;
  }
  const ratio = winnerTotal / loserTotal;
  return {
    cumulative: ratio - 1,
    annualized: ratio ** (1 / years) - 1,
  };
}

function readNumber(element) {
  if (!element) return NaN;
  const value = Number(element.value);
  return Number.isFinite(value) ? value : NaN;
}

function allowableDeduction({ contribution, deductibleAmount }) {
  if (![contribution, deductibleAmount].every(Number.isFinite)) return null;
  if (contribution < 0 || deductibleAmount < 0) return null;
  return Math.min(contribution, deductibleAmount, STATUTORY_DEDUCTION_CAP);
}

function compareTvcAnnuity(input) {
  const currentAge = input.currentAge;
  const withdrawalAge = input.withdrawalAge;
  const contribution = input.contribution;
  const deductibleAmount = input.deductibleAmount;
  const expectedReturn = input.expectedReturn;
  const feeDifference = input.feeDifference;
  const taxRate = input.taxRate;

  if (
    ![currentAge, withdrawalAge, contribution, deductibleAmount, expectedReturn, feeDifference, taxRate]
      .every(Number.isFinite)
  ) {
    return { ok: false, reason: "invalid" };
  }
  if (currentAge < 0 || withdrawalAge <= currentAge) return { ok: false, reason: "age" };
  if (contribution < 0 || deductibleAmount < 0) return { ok: false, reason: "invalid" };
  if (expectedReturn <= -1) return { ok: false, reason: "invalid" };
  if (taxRate < 0 || taxRate > 1) return { ok: false, reason: "tax" };

  const years = withdrawalAge - currentAge;
  if (years > MAX_COMPARE_YEARS) return { ok: false, reason: "years" };

  const lockedReturn = expectedReturn - feeDifference;
  if (lockedReturn <= -1) return { ok: false, reason: "fee" };

  const deductible = allowableDeduction({ contribution, deductibleAmount });
  if (deductible === null) return { ok: false, reason: "invalid" };
  const yearlyTaxSaved = deductible * taxRate;

  let locked = 0;
  let taxPot = 0;
  let direct = 0;
  const wholeYears = Math.floor(years + 1e-10);
  const fraction = years - wholeYears;

  for (let year = 1; year <= wholeYears; year += 1) {
    locked = locked * (1 + lockedReturn) + contribution;
    direct = direct * (1 + expectedReturn) + contribution;
    taxPot = taxPot * (1 + expectedReturn) + yearlyTaxSaved;
  }
  if (fraction > 1e-10) {
    locked *= (1 + lockedReturn) ** fraction;
    direct *= (1 + expectedReturn) ** fraction;
    taxPot *= (1 + expectedReturn) ** fraction;
  }

  const tvcTotal = locked + taxPot;
  const difference = tvcTotal - direct;
  let leader = "tie";
  if (difference > 0.5) leader = "tvc";
  else if (difference < -0.5) leader = "index";

  const winnerTotal = leader === "index" ? direct : tvcTotal;
  const loserTotal = leader === "index" ? tvcTotal : direct;
  const advantage = advantageFromTotals(winnerTotal, loserTotal, years);
  if (!advantage) return { ok: false, reason: "invalid" };

  return {
    ok: true,
    years,
    contribution,
    deductibleAmount,
    deductible,
    yearlyTaxSaved,
    expectedReturn,
    feeDifference,
    lockedReturn,
    taxRate,
    locked,
    taxPot,
    tvcTotal,
    direct,
    difference,
    leader,
    cumulativeAdvantage: advantage.cumulative,
    annualizedAdvantage: advantage.annualized,
    withinLiquidityGap: Math.abs(advantage.annualized) <= LIQUIDITY_GAP_LIMIT + 1e-12,
    capApplied: deductibleAmount > STATUTORY_DEDUCTION_CAP,
    earlyWithdrawal: withdrawalAge < TVC_WITHDRAWAL_AGE,
  };
}

function renderMpfTvc() {
  const result = document.querySelector("#mpf-tvc-result");
  if (!result) return;

  const outcome = compareTvcAnnuity({
    currentAge: readNumber(document.querySelector("#mpf-age")),
    withdrawalAge: readNumber(document.querySelector("#mpf-withdraw-age")),
    contribution: readNumber(document.querySelector("#mpf-contribution")),
    deductibleAmount: readNumber(document.querySelector("#mpf-deductible")),
    expectedReturn: readNumber(document.querySelector("#mpf-return")) / 100,
    feeDifference: readNumber(document.querySelector("#mpf-fee")) / 100,
    taxRate: readNumber(document.querySelector("#mpf-tax")) / 100,
  });

  if (!outcome.ok) {
    const messages = {
      age: "請填寫有效年齡。退休提領年齡須高於現有年齡。",
      tax: "邊際稅率須介乎 0% 至 100%。",
      years: "比較年期不可超過 80 年。",
      fee: "預期年回報減手續費差異後，須高於 -100%。",
      invalid: "請填寫有效數字。供款和可扣稅份額不可為負數，預期年回報須高於 -100%。",
    };
    result.innerHTML = `<p class="calc-message">${messages[outcome.reason] || messages.invalid}</p>`;
    return;
  }

  const cumulativeText = formatPercent(outcome.cumulativeAdvantage, 2);
  const annualizedText = formatPercent(outcome.annualizedAdvantage, 3);
  let resultText = "兩邊期末金額相同";
  if (outcome.leader === "tvc") {
    resultText = `MPF 自願供款／扣稅年金勝，累計贏 ${cumulativeText}，年化贏 ${annualizedText}`;
  } else if (outcome.leader === "index") {
    resultText = `投資全球指數勝，累計贏 ${cumulativeText}，年化贏 ${annualizedText}`;
  }

  const rows = [
    ["比較結果", resultText, "calc-result"],
    ["比較年期", `${Number(outcome.years.toFixed(2))} 年`],
    ["每年可扣稅金額", formatMoney(outcome.deductible)],
    ["每年節省稅款", formatMoney(outcome.yearlyTaxSaved)],
    ["扣稅一邊：鎖定帳戶", formatMoney(outcome.locked)],
    ["扣稅一邊：稅款再投資", formatMoney(outcome.taxPot)],
    ["扣稅一邊期末總額", formatMoney(outcome.tvcTotal)],
    ["直接投資全球指數", formatMoney(outcome.direct)],
  ];

  const notes = [];
  if (outcome.withinLiquidityGap) {
    notes.push("年化差距在 10 個基點以內。MPF 自願供款／扣稅年金的資金不能自由進出，建議使用可以自由進出的全球指數。");
  }
  if (outcome.capApplied) {
    notes.push(`每年可以扣稅的份額高於法定合計上限 ${formatMoney(STATUTORY_DEDUCTION_CAP)}，計算時以上限為準。`);
  }
  if (outcome.earlyWithdrawal) {
    notes.push("可扣稅自願性供款一般須保存至 65 歲才可提取。這裡仍按你填的提領年齡比較期末總額。");
  }
  notes.push("這是按固定假設計算的教育結果，不是保證，也不構成稅務或投資建議。");

  result.innerHTML = `<dl class="calc-figures">${rows.map(([label, value, extra]) => (
    `<div${extra ? ` class="${extra}"` : ""}><dt>${label}</dt><dd>${value}</dd></div>`
  )).join("")}</dl>${notes.map((note) => `<p class="calc-mode-note">${note}</p>`).join("")}`;
}

if (typeof document !== "undefined") {
  const form = document.querySelector("#mpf-tvc-form");
  if (form) {
    form.addEventListener("input", renderMpfTvc);
    form.addEventListener("change", renderMpfTvc);
    renderMpfTvc();
  }
}
