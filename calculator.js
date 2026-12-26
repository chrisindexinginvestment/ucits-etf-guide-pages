const MAX_SEARCH_MONTHS = 1200;
const MAX_FIRE_YEARS = 80;

function monthlyRateFrom(rate, unit) {
  if (!Number.isFinite(rate) || rate <= -1) return null;
  if (unit === "month") return rate;
  if (unit === "year") return (1 + rate) ** (1 / 12) - 1;
  return null;
}

function annualRateFrom(rate, unit) {
  if (!Number.isFinite(rate) || rate <= -1) return null;
  if (unit === "year") return rate;
  if (unit === "month") return (1 + rate) ** 12 - 1;
  return null;
}

function monthsFrom(period, unit) {
  if (!Number.isFinite(period) || period <= 0) return null;
  const months = unit === "year" ? period * 12 : unit === "month" ? period : null;
  if (!Number.isFinite(months) || months <= 0) return null;
  return months;
}

function contributionCount(months, contributionUnit) {
  if (contributionUnit === "month") return Math.floor(months + 1e-10);
  if (contributionUnit === "year") return Math.floor(months / 12 + 1e-10);
  return 0;
}

function growOneMonth(balance, monthlyRate) {
  return balance * (1 + monthlyRate);
}

function projectBalance({
  principal,
  contribution,
  contributionUnit,
  months,
  monthlyRate,
}) {
  if (![principal, contribution, months, monthlyRate].every(Number.isFinite)) return null;
  if (principal < 0 || contribution < 0 || months < 0 || monthlyRate <= -1) return null;
  if (contributionUnit !== "month" && contributionUnit !== "year") return null;

  let balance = principal;
  const wholeMonths = Math.floor(months + 1e-10);
  const fraction = months - wholeMonths;

  for (let month = 1; month <= wholeMonths; month += 1) {
    balance = growOneMonth(balance, monthlyRate);
    if (contributionUnit === "month") balance += contribution;
    if (contributionUnit === "year" && month % 12 === 0) balance += contribution;
  }
  if (fraction > 1e-10) balance *= (1 + monthlyRate) ** fraction;
  return balance;
}

function sipTotals({
  principal,
  contribution,
  contributionUnit,
  months,
  monthlyRate,
}) {
  const ending = projectBalance({
    principal,
    contribution,
    contributionUnit,
    months,
    monthlyRate,
  });
  if (!Number.isFinite(ending)) return null;
  const contributions = contribution * contributionCount(months, contributionUnit);
  const invested = principal + contributions;
  return {
    ending,
    contributions,
    invested,
    growth: ending - invested,
    months,
  };
}

function solveFinalAmount(input) {
  const months = monthsFrom(input.period, input.periodUnit);
  const monthlyRate = monthlyRateFrom(input.rate, input.rateUnit);
  if (months === null || monthlyRate === null) return { ok: false, reason: "invalid" };
  if (!Number.isFinite(input.principal) || input.principal < 0) return { ok: false, reason: "invalid" };
  if (!Number.isFinite(input.contribution) || input.contribution < 0) return { ok: false, reason: "invalid" };
  const totals = sipTotals({
    principal: input.principal,
    contribution: input.contribution,
    contributionUnit: input.contributionUnit,
    months,
    monthlyRate,
  });
  if (!totals) return { ok: false, reason: "invalid" };
  return { ok: true, ...totals };
}

function solveRequiredPeriod(input) {
  const monthlyRate = monthlyRateFrom(input.rate, input.rateUnit);
  if (monthlyRate === null) return { ok: false, reason: "invalid" };
  if (!Number.isFinite(input.principal) || input.principal < 0) return { ok: false, reason: "invalid" };
  if (!Number.isFinite(input.contribution) || input.contribution < 0) return { ok: false, reason: "invalid" };
  if (!Number.isFinite(input.target) || input.target <= 0) return { ok: false, reason: "invalid" };
  if (input.contributionUnit !== "month" && input.contributionUnit !== "year") {
    return { ok: false, reason: "invalid" };
  }
  if (input.principal >= input.target) return { ok: false, reason: "already" };

  let balance = input.principal;
  for (let month = 1; month <= MAX_SEARCH_MONTHS; month += 1) {
    balance = growOneMonth(balance, monthlyRate);
    if (input.contributionUnit === "month") balance += input.contribution;
    if (input.contributionUnit === "year" && month % 12 === 0) balance += input.contribution;
    if (balance + 1e-8 >= input.target) {
      const totals = sipTotals({
        principal: input.principal,
        contribution: input.contribution,
        contributionUnit: input.contributionUnit,
        months: month,
        monthlyRate,
      });
      return { ok: true, months: month, ...totals };
    }
  }
  return { ok: false, reason: "unreachable" };
}

function solveMonthlyContribution(input) {
  const months = monthsFrom(input.period, input.periodUnit);
  const monthlyRate = monthlyRateFrom(input.rate, input.rateUnit);
  if (months === null || monthlyRate === null) return { ok: false, reason: "invalid" };
  if (!Number.isFinite(input.principal) || input.principal < 0) return { ok: false, reason: "invalid" };
  if (!Number.isFinite(input.target) || input.target <= 0) return { ok: false, reason: "invalid" };

  const grownPrincipal = projectBalance({
    principal: input.principal,
    contribution: 0,
    contributionUnit: "month",
    months,
    monthlyRate,
  });
  if (!Number.isFinite(grownPrincipal)) return { ok: false, reason: "invalid" };
  if (grownPrincipal + 1e-8 >= input.target) return { ok: false, reason: "already" };

  const unitGrowth = projectBalance({
    principal: 0,
    contribution: 1,
    contributionUnit: "month",
    months,
    monthlyRate,
  });
  if (!Number.isFinite(unitGrowth) || unitGrowth <= 0) return { ok: false, reason: "unreachable" };

  const contribution = (input.target - grownPrincipal) / unitGrowth;
  if (!Number.isFinite(contribution) || contribution < 0) return { ok: false, reason: "unreachable" };

  const totals = sipTotals({
    principal: input.principal,
    contribution,
    contributionUnit: "month",
    months,
    monthlyRate,
  });
  return { ok: true, contribution, contributionUnit: "month", ...totals };
}

function fireTarget(annualSpending, withdrawalRate) {
  if (!Number.isFinite(annualSpending) || annualSpending <= 0) return null;
  if (!Number.isFinite(withdrawalRate) || withdrawalRate <= 0) return null;
  return annualSpending / withdrawalRate;
}

function projectFire({
  currentAssets,
  annualContribution,
  annualReturn,
  target,
  maxYears = MAX_FIRE_YEARS,
}) {
  if (![currentAssets, annualContribution, annualReturn, target].every(Number.isFinite)) {
    return { ok: false, reason: "invalid" };
  }
  if (currentAssets < 0 || annualContribution < 0 || annualReturn <= -1 || target <= 0) {
    return { ok: false, reason: "invalid" };
  }
  if (currentAssets >= target) {
    return { ok: true, reached: true, years: 0, ending: currentAssets, target };
  }

  let balance = currentAssets;
  for (let year = 1; year <= maxYears; year += 1) {
    balance = balance * (1 + annualReturn) + annualContribution;
    if (balance + 1e-8 >= target) {
      return { ok: true, reached: true, years: year, ending: balance, target };
    }
  }
  return { ok: true, reached: false, years: null, ending: balance, target, reason: "unreachable" };
}

function coastFireAmount({ target, annualReturn, years }) {
  if (!Number.isFinite(target) || target <= 0) return null;
  if (!Number.isFinite(annualReturn) || annualReturn <= -1) return null;
  if (!Number.isFinite(years) || years < 0) return null;
  if (years === 0) return target;
  return target / (1 + annualReturn) ** years;
}

function formatMoney(value) {
  if (!Number.isFinite(value)) return "—";
  const rounded = Math.round(value);
  const sign = rounded < 0 ? "-" : "";
  return `${sign}$${Math.abs(rounded).toLocaleString("en-HK")}`;
}

function formatPeriod(months) {
  if (!Number.isFinite(months) || months < 0) return "—";
  const whole = Math.round(months);
  const years = Math.floor(whole / 12);
  const rest = whole % 12;
  if (years && rest) return `${years} 年 ${rest} 個月`;
  if (years) return `${years} 年`;
  return `${rest} 個月`;
}

function readNumber(element) {
  if (!element) return NaN;
  const value = Number(element.value);
  return Number.isFinite(value) ? value : NaN;
}

function setHidden(element, hidden) {
  if (!element) return;
  element.hidden = hidden;
  element.querySelectorAll("input, select").forEach((field) => {
    field.disabled = hidden;
  });
}

function sipMessage(reason) {
  if (reason === "already") return "初期本金已達到或超過目標金額。";
  if (reason === "unreachable") return "以目前供款和收益率，未能在可計算年期內達到目標金額。";
  return "請填寫有效數字。收益率須高於 -100%。";
}

function renderSip() {
  const mode = document.querySelector("input[name='sip-mode']:checked")?.value || "final";
  const principalField = document.querySelector("#sip-principal-field");
  const contributionField = document.querySelector("#sip-contribution-field");
  const contributionUnitField = document.querySelector("#sip-contribution-unit-field");
  const periodField = document.querySelector("#sip-period-field");
  const periodUnitField = document.querySelector("#sip-period-unit-field");
  const targetField = document.querySelector("#sip-target-field");
  const result = document.querySelector("#sip-result");
  const note = document.querySelector("#sip-mode-note");

  setHidden(contributionField, mode === "contribution");
  setHidden(contributionUnitField, mode === "contribution");
  setHidden(periodField, mode === "period");
  setHidden(periodUnitField, mode === "period");
  setHidden(targetField, mode === "final");
  setHidden(principalField, false);

  if (mode === "final") note.textContent = "用初期本金、每期投資、年期和收益率，計算最終金額。";
  if (mode === "period") note.textContent = "用初期本金、每期投資、目標金額和收益率，計算所需年期。";
  if (mode === "contribution") note.textContent = "用初期本金、目標金額、年期和收益率，計算每月供款。";

  const payload = {
    principal: readNumber(document.querySelector("#sip-principal")),
    contribution: readNumber(document.querySelector("#sip-contribution")),
    contributionUnit: document.querySelector("#sip-contribution-unit").value,
    period: readNumber(document.querySelector("#sip-period")),
    periodUnit: document.querySelector("#sip-period-unit").value,
    rate: readNumber(document.querySelector("#sip-rate")) / 100,
    rateUnit: document.querySelector("#sip-rate-unit").value,
    target: readNumber(document.querySelector("#sip-target")),
  };

  let outcome;
  if (mode === "final") outcome = solveFinalAmount(payload);
  else if (mode === "period") outcome = solveRequiredPeriod(payload);
  else outcome = solveMonthlyContribution(payload);

  if (!outcome.ok) {
    result.innerHTML = `<p class="calc-message">${sipMessage(outcome.reason)}</p>`;
    return;
  }

  const rows = [];
  if (mode === "final") rows.push(["最終金額", formatMoney(outcome.ending)]);
  if (mode === "period") {
    rows.push(["所需年期", formatPeriod(outcome.months)]);
    rows.push(["達到目標時的金額", formatMoney(outcome.ending)]);
  }
  if (mode === "contribution") {
    rows.push(["月供金額", formatMoney(outcome.contribution)]);
    rows.push(["最終金額", formatMoney(outcome.ending)]);
  }
  rows.push(["累計投入", formatMoney(outcome.invested)]);
  rows.push(["其中供款", formatMoney(outcome.contributions)]);
  rows.push(["投資增長", formatMoney(outcome.growth)]);

  result.innerHTML = `<dl class="calc-figures">${rows.map(([label, value]) => (
    `<div><dt>${label}</dt><dd>${value}</dd></div>`
  )).join("")}</dl>`;
}

function renderFire() {
  const result = document.querySelector("#fire-result");
  const currentAge = readNumber(document.querySelector("#fire-age"));
  const currentAssets = readNumber(document.querySelector("#fire-assets"));
  const annualSpending = readNumber(document.querySelector("#fire-spending"));
  const annualReturn = readNumber(document.querySelector("#fire-return")) / 100;
  const withdrawalRate = readNumber(document.querySelector("#fire-withdrawal")) / 100;
  const annualContribution = readNumber(document.querySelector("#fire-contribution"));
  const target = fireTarget(annualSpending, withdrawalRate);
  const plan = projectFire({
    currentAssets,
    annualContribution,
    annualReturn,
    target,
  });

  if (!plan.ok || !Number.isFinite(currentAge) || currentAge < 0) {
    result.innerHTML = `<p class="calc-message">請填寫有效數字。提款率和每年開支須大於 0，預期年回報須高於 -100%。</p>`;
    return;
  }

  const rows = [
    ["FIRE 目標", formatMoney(plan.target)],
    ["現有資產佔目標", `${((currentAssets / plan.target) * 100).toFixed(1)}%`],
  ];
  if (plan.reached && plan.years === 0) {
    rows.push(["進度", "現有資產已達到 FIRE 目標"]);
  } else if (plan.reached) {
    rows.push(["預計達標", `${plan.years} 年後，約 ${Math.round(currentAge + plan.years)} 歲`]);
    rows.push(["達標時預計資產", formatMoney(plan.ending)]);
  } else {
    rows.push(["進度", "以目前假設，80 年內未能達到 FIRE 目標"]);
    rows.push(["80 年後預計資產", formatMoney(plan.ending)]);
  }

  result.innerHTML = `<dl class="calc-figures">${rows.map(([label, value]) => (
    `<div><dt>${label}</dt><dd>${value}</dd></div>`
  )).join("")}</dl>`;
}

function renderCoast() {
  const result = document.querySelector("#coast-result");
  const currentAge = readNumber(document.querySelector("#coast-age"));
  const targetAge = readNumber(document.querySelector("#coast-target-age"));
  const currentAssets = readNumber(document.querySelector("#coast-assets"));
  const annualSpending = readNumber(document.querySelector("#coast-spending"));
  const annualReturn = readNumber(document.querySelector("#coast-return")) / 100;
  const withdrawalRate = readNumber(document.querySelector("#coast-withdrawal")) / 100;
  const years = targetAge - currentAge;
  const target = fireTarget(annualSpending, withdrawalRate);
  const coast = coastFireAmount({ target, annualReturn, years });

  if (
    !Number.isFinite(currentAge) || currentAge < 0
    || !Number.isFinite(targetAge) || targetAge < currentAge
    || !Number.isFinite(currentAssets) || currentAssets < 0
    || !Number.isFinite(coast)
  ) {
    result.innerHTML = `<p class="calc-message">請填寫有效數字。目標年齡不可低於現年，提款率和每年開支須大於 0，預期年回報須高於 -100%。</p>`;
    return;
  }

  const projected = currentAssets * (1 + annualReturn) ** years;
  const gap = coast - currentAssets;
  const rows = [
    ["FIRE 目標", formatMoney(target)],
    ["距離目標年齡", `${years} 年`],
    ["現在需要的 Coast FIRE 金額", formatMoney(coast)],
    ["若不再投入，目標年齡時預計資產", formatMoney(projected)],
  ];
  if (currentAssets + 1e-8 >= coast) {
    rows.push(["進度", "現有資產已達到 Coast FIRE"]);
  } else {
    rows.push(["距離 Coast FIRE 尚欠", formatMoney(gap)]);
  }

  result.innerHTML = `<dl class="calc-figures">${rows.map(([label, value]) => (
    `<div><dt>${label}</dt><dd>${value}</dd></div>`
  )).join("")}</dl>`;
}

function bindCalculator(formSelector, render) {
  const form = document.querySelector(formSelector);
  if (!form) return;
  form.addEventListener("input", render);
  form.addEventListener("change", render);
  render();
}

if (typeof document !== "undefined") {
  bindCalculator("#sip-form", renderSip);
  bindCalculator("#fire-form", renderFire);
  bindCalculator("#coast-form", renderCoast);
}
