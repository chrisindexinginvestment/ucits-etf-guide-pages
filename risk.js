const LEVELS = [
  { level: 0, mix: "現金或短期債券為主", assumedReturn: 0.01 },
  { level: 1, mix: "20/80", assumedReturn: 0.02 },
  { level: 2, mix: "40/60", assumedReturn: 0.03 },
  { level: 3, mix: "60/40", assumedReturn: 0.04 },
  { level: 4, mix: "80/20", assumedReturn: 0.05 },
  { level: 5, mix: "100/0", assumedReturn: 0.06 },
];

const ABILITY_CAPS = {
  1: { A: 0, B: 2, C: 4, D: 5 },
  3: { A: 1, B: 3, C: 4, D: 5 },
  4: { A: 2, B: 3, C: 4, D: 5 },
  5: { A: 3, B: 4, C: 5, D: 5 },
  6: { A: 2, B: 3, C: 5, D: 5 },
  7: { A: 2, B: 4, C: 5 },
  8: { A: 1, B: 3, C: 4, D: 5 },
  9: { A: 3, B: 4, C: 5, D: 5 },
};

const HORIZON_YEARS = { A: 2, B: 4, C: 8, D: 15 };
const HORIZON_LABELS = {
  A: "3 年內",
  B: "3 年至 5 年",
  C: "6 年至 10 年",
  D: "10 年以上",
};
const WILLINGNESS_QUESTIONS = [10, 11, 12, 13, 15, 16, 17, 18, 21];
const SKIP_ANSWERS = { 12: "F", 13: "E", 16: "E" };
const REQUIRED_QUESTIONS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21];

function formatMoney(value) {
  if (!Number.isFinite(value)) return "—";
  const rounded = Math.round(value);
  const sign = rounded < 0 ? "-" : "";
  return `${sign}$${Math.abs(rounded).toLocaleString("en-HK")}`;
}

function formatPercent(rate) {
  if (!Number.isFinite(rate)) return "—";
  return `${(rate * 100).toFixed(1)}%`;
}

function mixLabel(level) {
  const item = LEVELS[level];
  if (!item) return "—";
  if (item.level === 0) return item.mix;
  return `股票／債券 ${item.mix}`;
}

function willingnessScore(question, answer) {
  if (!answer) return null;
  if (SKIP_ANSWERS[question] === answer) return null;
  const scores = { A: 1, B: 2, C: 3, D: 4, E: 5 };
  return scores[answer] ?? null;
}

function willingnessLevelFromAverage(average) {
  if (!Number.isFinite(average)) return null;
  if (average <= 1.79) return 1;
  if (average <= 2.59) return 2;
  if (average <= 3.39) return 3;
  if (average <= 4.19) return 4;
  return 5;
}

function abilityCapFromAnswers(answers) {
  const caps = [];
  for (const [question, table] of Object.entries(ABILITY_CAPS)) {
    const answer = answers[question];
    if (!answer || table[answer] == null) return null;
    caps.push(table[answer]);
  }
  return Math.min(...caps);
}

function projectNeed({ current, yearly, years, rate }) {
  if (![current, yearly, years, rate].every(Number.isFinite)) return null;
  if (years <= 0) return current;
  if (Math.abs(rate) < 1e-12) return current + yearly * years;
  return current * (1 + rate) ** years + yearly * (((1 + rate) ** years - 1) / rate);
}

function requiredAnnualReturn({ current, yearly, years, target }) {
  if (![current, yearly, years, target].every(Number.isFinite)) return { ok: false, reason: "invalid" };
  if (current < 0 || yearly < 0 || years <= 0 || target < 0) return { ok: false, reason: "invalid" };
  if (target === 0) return { ok: true, rate: 0, alreadyCovered: true };

  const atZero = projectNeed({ current, yearly, years, rate: 0 });
  if (atZero + 1e-8 >= target) {
    if (current >= target) return { ok: true, rate: 0, alreadyCovered: true };
    let low = -0.99;
    let high = 0;
    for (let i = 0; i < 80; i += 1) {
      const mid = (low + high) / 2;
      if (projectNeed({ current, yearly, years, rate: mid }) < target) low = mid;
      else high = mid;
    }
    return { ok: true, rate: (low + high) / 2, alreadyCovered: false };
  }

  if (current === 0 && yearly === 0) return { ok: false, reason: "unreachable" };

  let low = 0;
  let high = 0.06;
  while (projectNeed({ current, yearly, years, rate: high }) < target && high < 8) {
    high *= 2;
  }
  if (projectNeed({ current, yearly, years, rate: high }) < target) {
    return { ok: false, reason: "unreachable" };
  }
  for (let i = 0; i < 80; i += 1) {
    const mid = (low + high) / 2;
    if (projectNeed({ current, yearly, years, rate: mid }) < target) low = mid;
    else high = mid;
  }
  return { ok: true, rate: (low + high) / 2, alreadyCovered: false };
}

function neededLevelFromReturn(rate) {
  if (!Number.isFinite(rate)) return null;
  for (const item of LEVELS) {
    if (rate <= item.assumedReturn + 1e-12) return item.level;
  }
  return 6;
}

function referenceRange(ceiling, inconsistent) {
  if (ceiling === 0) {
    return { cashOnly: true, low: 0, high: 0, label: "現金或短期債券為主" };
  }
  let low = Math.max(0, ceiling - 1);
  if (inconsistent) low = Math.max(0, low - 1);
  let label;
  if (low === 0) label = `現金或短期債券至 ${LEVELS[ceiling].mix}`;
  else if (low === ceiling) label = mixLabel(ceiling);
  else label = `股票／債券 ${LEVELS[low].mix} 至 ${LEVELS[ceiling].mix}`;
  return { cashOnly: false, low, high: ceiling, label };
}

function parseAmount(value) {
  if (value == null) return null;
  const text = String(value).trim();
  if (!text) return null;
  const number = Number(text);
  return Number.isFinite(number) ? number : NaN;
}

function missingRequired(answers) {
  return REQUIRED_QUESTIONS.filter((question) => !answers[question]);
}

function assessRisk(answers) {
  const missing = missingRequired(answers);
  if (missing.length) {
    return { ok: false, reason: "incomplete", missing };
  }

  const abilityCap = abilityCapFromAnswers(answers);
  if (abilityCap == null) return { ok: false, reason: "invalid" };

  const scored = [];
  for (const question of WILLINGNESS_QUESTIONS) {
    const score = willingnessScore(question, answers[question]);
    if (score != null) scored.push(score);
  }
  if (!scored.length) return { ok: false, reason: "invalid" };

  const average = scored.reduce((sum, score) => sum + score, 0) / scored.length;
  let willingnessLevel = willingnessLevelFromAverage(average);
  const experienceCap = answers[19] === "A" || answers[19] === "B";
  if (experienceCap) willingnessLevel = Math.min(willingnessLevel, 4);

  const spread = Math.max(...scored) - Math.min(...scored);
  const inconsistent = spread >= 3;
  const ceiling = Math.min(abilityCap, willingnessLevel);
  const range = referenceRange(ceiling, inconsistent);

  const notes = [];
  if (answers[2] && answers[2] !== "A") {
    notes.push("開始使用之後，這筆錢還要維持一段時間。實際投資期比第 1 題長，但上限不會因此提高。");
  } else if (answers[2] === "A") {
    notes.push("這筆錢預計一次過使用。");
  }
  if (answers[14] === "A" || answers[14] === "B") {
    notes.push("市場大幅波動時經常查看價值，本身不代表意願較低。");
  }
  if (answers[20] === "A" || answers[20] === "B") {
    notes.push("你表示對股票和債券的基本特點了解不多。這題只作提示，不計入意願分數。");
  }
  if (experienceCap) {
    notes.push("投資股票或股票基金的時間較短，意願級別最高為 4。");
  }
  if (inconsistent) {
    notes.push("意願題目的答案相差較大，請重看相關答案。參考範圍已向下擴闊一級。");
  }

  const target = parseAmount(answers.target);
  const need = { skipped: true };
  if (target != null) {
    need.skipped = false;
    if (!Number.isFinite(target) || target <= 0) {
      need.ok = false;
      need.reason = "invalid-target";
    } else {
      const current = parseAmount(answers.current);
      const yearly = parseAmount(answers.yearly);
      const years = HORIZON_YEARS[answers[1]];
      need.years = years;
      need.horizonLabel = HORIZON_LABELS[answers[1]];
      need.target = target;
      need.goal = answers[22] || "";
      if (current == null || yearly == null) {
        need.ok = false;
        need.reason = "missing-amounts";
      } else if (!Number.isFinite(current) || !Number.isFinite(yearly) || current < 0 || yearly < 0) {
        need.ok = false;
        need.reason = "invalid-amounts";
      } else {
        const solved = requiredAnnualReturn({
          current,
          yearly,
          years,
          target,
        });
        need.current = current;
        need.yearly = yearly;
        if (!solved.ok) {
          need.ok = false;
          need.reason = solved.reason;
        } else {
          const neededLevel = neededLevelFromReturn(solved.rate);
          need.ok = true;
          need.rate = solved.rate;
          need.neededLevel = neededLevel;
          need.alreadyCovered = solved.alreadyCovered;
          if (neededLevel > ceiling) need.comparison = "above";
          else if (neededLevel < range.low) need.comparison = "below";
          else need.comparison = "within";
        }
      }
    }
  }

  return {
    ok: true,
    abilityCap,
    willingnessAverage: average,
    willingnessLevel,
    scoredCount: scored.length,
    inconsistent,
    ceiling,
    range,
    notes,
    need,
    shortHorizon: answers[1] === "A",
  };
}

function needMessage(result) {
  const { need, ceiling, range } = result;
  if (need.skipped) return "";
  if (!need.ok) {
    if (need.reason === "unreachable") {
      return "按目前填寫的金額，這段時間內未能達到目標。可增加每年投入、延長時間或降低目標。";
    }
    if (need.reason === "missing-amounts") {
      return "已填目標金額，請一併填寫目前已準備的金額和每年投入。空白不會當作 0。";
    }
    if (need.reason === "invalid-amounts") {
      return "現有金額和每年投入須為 0 或以上的數字。";
    }
    if (need.reason === "invalid-target") {
      return "請填寫大於 0 的目標金額，或留空以略過這一部分。";
    }
    return "請填寫有效的目標金額、現有金額和每年投入。";
  }

  const rateText = formatPercent(need.rate);
  const assumed = LEVELS.map((item) => `${item.level === 0 ? "現金或短期債券" : item.mix} ${Math.round(item.assumedReturn * 100)}%`).join("、");
  let comparison;
  if (need.comparison === "above") {
    comparison = "按目前儲蓄，達到目標需要的風險高於你的能力或意願。建議增加每年投入、延長時間或調整目標，而不是提高股票比例。";
  } else if (need.comparison === "within") {
    comparison = "目前的儲蓄計劃和參考範圍大致配合。";
  } else {
    comparison = "目標不需要參考範圍那麼高的股票比例，上限不是一定要達到的目標。";
  }

  const neededText = need.neededLevel > 5
    ? "所需年回報高於股票／債券 100/0 的假設回報"
    : `對應${mixLabel(need.neededLevel)}`;
  return `第 1 題選「${need.horizonLabel}」，計算用 ${need.years} 年。達到目標所需年回報約 ${rateText}，${neededText}。${comparison} 假設年回報只作示範：${assumed}。這些數字不是市場預測。`;
}

function renderResult(result) {
  const box = document.querySelector("#risk-result");
  if (!box) return;
  if (!result.ok) {
    if (result.reason === "incomplete") {
      box.innerHTML = `<p class="calc-message">請先完成第 1 至 21 題。尚未作答：第 ${result.missing.join("、")} 題。</p>`;
      return;
    }
    box.innerHTML = `<p class="calc-message">請檢查答案後再查看結果。</p>`;
    return;
  }

  const rows = [
    ["承受風險的能力", `上限級別 ${result.abilityCap}，${mixLabel(result.abilityCap)}`],
    ["承受風險的意願", `級別 ${result.willingnessLevel}，${mixLabel(result.willingnessLevel)}`],
    ["參考範圍", result.range.label],
  ];

  const notes = result.notes.map((note) => `<li>${note}</li>`).join("");
  let needHtml = "";
  if (!result.need.skipped) {
    const links = result.need.ok && result.need.comparison === "above"
      ? `<p>可到 <a href="./calculator.html">月供計算器</a> 估算增加投入或延長時間後的結果，或到 <a href="./fire.html">FIRE 計算器</a> 重看長期目標。</p>`
      : "";
    const needClass = result.need.ok ? "" : ` class="calc-message"`;
    needHtml = `<h3>需要承擔的風險</h3><p${needClass}>${needMessage(result)}</p>${links}`;
  }

  box.innerHTML = `
    <dl class="calc-figures risk-figures">${rows.map(([label, value]) => (
      `<div><dt>${label}</dt><dd>${value}</dd></div>`
    )).join("")}</dl>
    ${notes ? `<ul class="risk-notes">${notes}</ul>` : ""}
    ${needHtml}
    <p class="tool-note">股票部分以全球分散為前提。各級別的分界是設計上的選擇，不是研究計算出來的準確數字。結果只作教育參考，不構成投資建議。</p>
  `;
}

function readFormAnswers(form) {
  const answers = {};
  for (let question = 1; question <= 22; question += 1) {
    const checked = form.querySelector(`input[name="q${question}"]:checked`);
    answers[question] = checked ? checked.value : "";
  }
  answers.target = form.querySelector("#risk-target")?.value ?? "";
  answers.current = form.querySelector("#risk-current")?.value ?? "";
  answers.yearly = form.querySelector("#risk-yearly")?.value ?? "";
  return answers;
}

function bindRiskForm() {
  const form = document.querySelector("#risk-form");
  const result = document.querySelector("#risk-result");
  if (!form || !result) return;

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    renderResult(assessRisk(readFormAnswers(form)));
    result.scrollIntoView({ behavior: "smooth", block: "start" });
  });

  form.addEventListener("reset", () => {
    result.innerHTML = "";
  });
}

if (typeof document !== "undefined") {
  bindRiskForm();
}
