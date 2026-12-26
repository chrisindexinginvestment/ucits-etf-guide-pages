const SELLING_COST_DEFAULT = 5;
const CLOSING_COST_DEFAULT = 1;

function formatMoney(value) {
  if (!Number.isFinite(value)) return "—";
  const rounded = Math.round(value);
  const sign = rounded < 0 ? "-" : "";
  return `${sign}$${Math.abs(rounded).toLocaleString("en-HK")}`;
}

function monthlyMortgageRate(annualRate) {
  if (!Number.isFinite(annualRate) || annualRate <= -1) return null;
  if (annualRate === 0) return 0;
  return (1 + annualRate / 2) ** (1 / 6) - 1;
}

function monthlyPayment(principal, annualRate, years) {
  if (!Number.isFinite(principal) || principal < 0) return null;
  if (!Number.isFinite(years) || years <= 0) return null;
  if (principal === 0) return 0;
  const months = Math.round(years * 12);
  const rate = monthlyMortgageRate(annualRate);
  if (rate === null || months <= 0) return null;
  if (rate === 0) return principal / months;
  return principal * rate * (1 + rate) ** months / ((1 + rate) ** months - 1);
}

function investmentReturn(parts) {
  const values = [
    parts.localDividend,
    parts.foreignDividend,
    parts.income,
    parts.unrealizedGain,
    parts.realizedGain,
  ];
  if (!values.every(Number.isFinite)) return null;
  return values.reduce((sum, value) => sum + value, 0);
}

function simulateRentBuy(input) {
  const horizon = Math.round(input.horizonYears);
  const price = input.purchasePrice;
  const downPct = input.downPaymentPct / 100;
  const closingPct = (input.closingCostPct ?? CLOSING_COST_DEFAULT) / 100;
  const sellingPct = (input.sellingCostPct ?? SELLING_COST_DEFAULT) / 100;
  const annualRate = input.mortgageRatePct / 100;
  const amortYears = Math.round(input.amortizationYears);
  const taxRate = input.propertyTaxPct / 100;
  const maintRate = input.maintenancePct / 100;
  const inflation = input.inflationPct / 100;
  const homeGrowth = input.homeGrowthPct / 100;
  const totalReturn = investmentReturn({
    localDividend: input.localDividendPct / 100,
    foreignDividend: input.foreignDividendPct / 100,
    income: input.incomePct / 100,
    unrealizedGain: input.unrealizedGainPct / 100,
    realizedGain: input.realizedGainPct / 100,
  });

  if (
    !Number.isFinite(horizon) || horizon <= 0
    || !Number.isFinite(price) || price <= 0
    || !Number.isFinite(downPct) || downPct < 0 || downPct > 1
    || !Number.isFinite(closingPct) || closingPct < 0
    || !Number.isFinite(sellingPct) || sellingPct < 0 || sellingPct >= 1
    || !Number.isFinite(annualRate) || annualRate <= -1
    || !Number.isFinite(amortYears) || amortYears <= 0
    || !Number.isFinite(taxRate) || taxRate < 0
    || !Number.isFinite(maintRate) || maintRate < 0
    || !Number.isFinite(inflation) || inflation <= -1
    || !Number.isFinite(homeGrowth) || homeGrowth <= -1
    || !Number.isFinite(totalReturn) || totalReturn <= -1
    || !Number.isFinite(input.monthlyRent) || input.monthlyRent < 0
    || !Number.isFinite(input.homeInsuranceMonthly) || input.homeInsuranceMonthly < 0
    || !Number.isFinite(input.rentInsuranceMonthly) || input.rentInsuranceMonthly < 0
  ) {
    return { ok: false };
  }

  const downPayment = price * downPct;
  const closingCosts = price * closingPct;
  const loan = price - downPayment;
  const payment = monthlyPayment(loan, annualRate, amortYears);
  if (payment === null) return { ok: false };

  const monthlyRate = monthlyMortgageRate(annualRate);
  let balance = loan;
  const buyNetWorth = [price * (1 - sellingPct) - balance];
  const rentNetWorth = [downPayment + closingCosts];
  const buyCashFlow = [downPayment + closingCosts];
  const rentCashFlow = [0];
  const renterSavings = [downPayment + closingCosts];
  const homeValues = [price];
  const mortgageBalances = [balance];

  let rentPortfolio = downPayment + closingCosts;
  let homeValue = price;

  for (let year = 1; year <= horizon; year += 1) {
    let paid = 0;
    for (let month = 0; month < 12; month += 1) {
      if (balance > 1e-8) {
        const interest = balance * monthlyRate;
        const installment = Math.min(payment, balance + interest);
        balance = Math.max(0, balance + interest - installment);
        paid += installment;
      }
    }
    if (balance < 1e-6) balance = 0;
    homeValue *= 1 + homeGrowth;

    const propertyTax = taxRate * homeValue;
    const maintenance = maintRate * homeValue;
    const homeInsurance = input.homeInsuranceMonthly * 12 * (1 + inflation) ** (year - 1);
    const rent = input.monthlyRent * 12 * (1 + homeGrowth) ** (year - 1);
    const rentInsurance = input.rentInsuranceMonthly * 12 * (1 + inflation) ** (year - 1);
    const ownerCost = paid + propertyTax + maintenance + homeInsurance;
    const renterCost = rent + rentInsurance;
    const savings = ownerCost - renterCost;
    rentPortfolio = (rentPortfolio + savings) * (1 + totalReturn);

    homeValues.push(homeValue);
    mortgageBalances.push(balance);
    buyCashFlow.push(ownerCost);
    rentCashFlow.push(renterCost);
    renterSavings.push(savings);
    buyNetWorth.push(homeValue * (1 - sellingPct) - balance);
    rentNetWorth.push(rentPortfolio);
  }

  const buyFinal = buyNetWorth[buyNetWorth.length - 1];
  const rentFinal = rentNetWorth[rentNetWorth.length - 1];
  return {
    ok: true,
    totalReturn,
    monthlyPayment: payment,
    closingCosts,
    downPayment,
    loan,
    rentFinal,
    buyFinal,
    advantage: rentFinal - buyFinal,
    rentToPrice: (input.monthlyRent * 12) / price,
    buyNetWorth,
    rentNetWorth,
    buyCashFlow,
    rentCashFlow,
    renterSavings,
    homeValues,
    mortgageBalances,
  };
}

function lineChart(series, labels) {
  const width = 720;
  const height = 280;
  const left = 64;
  const right = 16;
  const top = 16;
  const bottom = 36;
  const values = series.flatMap((item) => item.values.filter(Number.isFinite));
  if (!values.length) return "";
  const min = Math.min(0, ...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const x = (index) => left + (index / Math.max(labels.length - 1, 1)) * (width - left - right);
  const y = (value) => top + (1 - (value - min) / span) * (height - top - bottom);
  const ticks = [min, min + span / 2, max];
  const lines = series.map((item) => {
    const points = item.values.map((value, index) => `${x(index).toFixed(1)},${y(value).toFixed(1)}`).join(" ");
    return `<polyline fill="none" stroke="${item.color}" stroke-width="2" points="${points}"></polyline>`;
  }).join("");
  const grid = ticks.map((tick) => {
    const yy = y(tick).toFixed(1);
    return `<line x1="${left}" y1="${yy}" x2="${width - right}" y2="${yy}" stroke="var(--chart-grid)"></line>
      <text x="${left - 8}" y="${Number(yy) + 4}" text-anchor="end" fill="var(--chart-label)" font-size="11">${formatMoney(tick)}</text>`;
  }).join("");
  const xLabels = [0, Math.floor((labels.length - 1) / 2), labels.length - 1].map((index) => (
    `<text x="${x(index).toFixed(1)}" y="${height - 10}" text-anchor="middle" fill="var(--chart-label)" font-size="11">${labels[index]}</text>`
  )).join("");
  return `<svg viewBox="0 0 ${width} ${height}" role="img">${grid}${lines}${xLabels}</svg>`;
}

function readNumber(id) {
  const value = Number(document.querySelector(id)?.value);
  return Number.isFinite(value) ? value : NaN;
}

function renderRentBuy() {
  const result = document.querySelector("#rent-buy-result");
  const chart = document.querySelector("#rent-buy-chart");
  const view = document.querySelector("input[name='rent-buy-view']:checked")?.value || "netWorth";
  const outcome = simulateRentBuy({
    horizonYears: readNumber("#rb-horizon"),
    purchasePrice: readNumber("#rb-price"),
    downPaymentPct: readNumber("#rb-down"),
    closingCostPct: readNumber("#rb-closing"),
    sellingCostPct: readNumber("#rb-selling"),
    mortgageRatePct: readNumber("#rb-rate"),
    amortizationYears: readNumber("#rb-amort"),
    propertyTaxPct: readNumber("#rb-tax"),
    maintenancePct: readNumber("#rb-maint"),
    homeInsuranceMonthly: readNumber("#rb-home-ins"),
    monthlyRent: readNumber("#rb-rent"),
    rentInsuranceMonthly: readNumber("#rb-rent-ins"),
    localDividendPct: readNumber("#rb-local-div"),
    foreignDividendPct: readNumber("#rb-foreign-div"),
    incomePct: readNumber("#rb-income"),
    unrealizedGainPct: readNumber("#rb-unrealized"),
    realizedGainPct: readNumber("#rb-realized"),
    inflationPct: readNumber("#rb-inflation"),
    homeGrowthPct: readNumber("#rb-home-growth"),
  });

  if (!outcome.ok) {
    result.innerHTML = `<p class="calc-message">請填寫有效數字。年期、樓價和還款年期須大於 0。</p>`;
    chart.innerHTML = "";
    return;
  }

  const advantageLabel = outcome.advantage > 0 ? "租樓較高" : outcome.advantage < 0 ? "買樓較高" : "相同";
  const rows = [
    ["租樓期末淨值", formatMoney(outcome.rentFinal)],
    ["買樓期末淨值", formatMoney(outcome.buyFinal)],
    ["差額", `${formatMoney(Math.abs(outcome.advantage))}，${advantageLabel}`],
    ["年租相對樓價", `${(outcome.rentToPrice * 100).toFixed(1)}%`],
    ["每月供款", formatMoney(outcome.monthlyPayment)],
    ["投資總回報", `${(outcome.totalReturn * 100).toFixed(2)}%`],
  ];
  result.innerHTML = `<dl class="calc-figures">${rows.map(([label, value]) => (
    `<div><dt>${label}</dt><dd>${value}</dd></div>`
  )).join("")}</dl>`;

  const years = outcome.buyNetWorth.map((_, index) => `${index}年`);
  let series;
  if (view === "cashFlow") {
    series = [
      { name: "買樓現金流", color: "var(--chart-a)", values: outcome.buyCashFlow },
      { name: "租樓現金流", color: "var(--chart-b)", values: outcome.rentCashFlow },
    ];
  } else if (view === "savings") {
    series = [
      { name: "租樓節省／開支", color: "var(--chart-c)", values: outcome.renterSavings },
    ];
  } else {
    series = [
      { name: "租樓淨值", color: "var(--chart-b)", values: outcome.rentNetWorth },
      { name: "買樓淨值", color: "var(--chart-a)", values: outcome.buyNetWorth },
    ];
  }
  chart.innerHTML = `${lineChart(series, years)}
    <p class="chart-legend">${series.map((item) => `<span><i style="background:${item.color}"></i>${item.name}</span>`).join("")}</p>`;
}

function initRentBuyPage() {
  const form = document.querySelector("#rent-buy-form");
  if (!form) return;
  form.addEventListener("input", renderRentBuy);
  form.addEventListener("change", renderRentBuy);
  renderRentBuy();
}

if (typeof document !== "undefined") initRentBuyPage();
