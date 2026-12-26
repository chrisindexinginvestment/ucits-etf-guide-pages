"use strict";

/* 60 秒選 ETF wizard — prototype
   篩選邏輯只用本站已有數據（data/etfs.json + data/market-data.json 快照），
   按使用者揀嘅條件收窄清單，唔係個人化投資建議。 */

const WIZARD_QUESTIONS = [
  {
    key: "allocation",
    title: "你想股票佔幾多？",
    hint: "唔肯定嘅話，可以先做風險評估再返嚟。呢度只係用嚟示範股債比例。",
    options: [
      { value: "100", label: "100% 股票", note: "波動最大，唔要債券緩衝" },
      { value: "80", label: "80% 股票 / 20% 債券", note: "本站範例組合用嘅比例" },
      { value: "60", label: "60% 股票 / 40% 債券", note: "波動較低，債券佔比較高" },
    ],
  },
  {
    key: "scope",
    title: "股票想覆蓋邊啲市場？",
    hint: "全球包括新興市場係最分散嘅起點；只買美國即係押注單一國家。",
    options: [
      { value: "world", label: "全球，包括新興市場", note: "已發展 + 新興市場，一隻搞掂" },
      { value: "developed", label: "已發展市場，唔要新興市場", note: "包括美國，唔包括新興市場" },
      { value: "usa", label: "只買美國", note: "集中單一國家，波動同集中風險較高" },
      { value: "exusa", label: "美國以外", note: "通常用嚟配搭已有嘅美股持倉" },
    ],
  },
  {
    key: "style",
    title: "想唔想加因子傾斜？",
    hint: "市值加權最簡單。因子傾斜可能長期跑輸大市，要有心理準備持有多年。",
    options: [
      { value: "cap", label: "唔使，市值加權就夠", note: "簡單、費用通常最低" },
      { value: "smallvalue", label: "加小型價值股傾斜", note: "股票部分約 25% 放小型價值" },
      { value: "multifactor", label: "加多因子策略", note: "股票部分約 25% 放多因子" },
      { value: "lowvol", label: "加低波動策略", note: "股票部分約 25% 放低波動" },
    ],
  },
  {
    key: "income",
    title: "累積型定派息型？",
    hint: "累積型將收入留在基金內再投資；派息型按基金政策分派，金額唔保證。",
    options: [
      { value: "acc", label: "累積型", note: "唔使自己再投資派息" },
      { value: "dist", label: "派息型", note: "本站清單入面選擇好少" },
      { value: "any", label: "無所謂", note: "兩種都睇" },
    ],
  },
  {
    key: "replication",
    title: "接受 SWAP 式或主動管理基金嗎？",
    hint: "實物複製直接持有證券。SWAP 式涉及交易對手風險；主動管理靠基金經理選股。",
    options: [
      { value: "physical", label: "只睇實物複製", note: "複製方式待核實嘅都會排除" },
      { value: "any", label: "接受，連待核實都睇", note: "每隻會標明複製方式" },
    ],
  },
  {
    key: "priority",
    title: "排序時你最重視邊樣？",
    hint: "三樣都會考慮，呢度只係決定邊樣權重最高。",
    options: [
      { value: "balanced", label: "三樣平均", note: "費用、規模、差價同等重要" },
      { value: "cost", label: "費用（TER）最低", note: "長線持有，費用年年扣" },
      { value: "size", label: "基金規模最大", note: "規模大通常較穩陣、唔易清盤" },
      { value: "spread", label: "買賣差價最窄", note: "差價係即時交易成本（快照數據）" },
    ],
  },
];

const WIZARD_DEFAULTS = {
  allocation: "80",
  scope: "world",
  style: "cap",
  income: "acc",
  replication: "physical",
  priority: "balanced",
};

/* 規模太細嘅基金唔放入新手 shortlist（例如新上市、資產只有幾百萬），
   避免單靠低 TER 排第一。門檻以報告貨幣計約 1 億。 */
const WIZARD_MIN_AUM_M = 100;

const wizardIsAccumulating = (etf) => /accumul|capitalisation/i.test(etf.incomeTreatment || "");
const wizardIsDistributing = (etf) => /distribut/i.test(etf.incomeTreatment || "");

const wizardIncomeOk = (etf, income) =>
  income === "any" || (income === "acc" ? wizardIsAccumulating(etf) : wizardIsDistributing(etf));

const wizardReplicationOk = (etf, replication) =>
  replication === "any" || etf.replicationType === "physical";

const wizardScopeOk = (etf, scope) => {
  const tags = etf.marketTags || [];
  if (scope === "world") return tags.includes("developed") && tags.includes("emerging") && tags.includes("usa");
  if (scope === "developed") return tags.includes("developed") && tags.includes("usa") && !tags.includes("emerging") && !/^美國/.test(etf.marketScope || "");
  if (scope === "usa") return /^美國/.test(etf.marketScope || "");
  if (scope === "exusa") return tags.includes("ex-usa");
  return false;
};

const wizardDuration = (etf) =>
  Number.isFinite(etf.effectiveDurationYears) ? etf.effectiveDurationYears
    : Number.isFinite(etf.reportedDurationYears) ? etf.reportedDurationYears : null;

const wizardSpreadBps = (etf, quotes) => {
  const quote = quotes && quotes[etf.ticker];
  return quote && Number.isFinite(quote.spreadBps) ? quote.spreadBps : null;
};

const wizardScorePool = (pool, quotes, priority, bonusFn) => {
  const weights = {
    balanced: { cost: 1 / 3, size: 1 / 3, spread: 1 / 3 },
    cost: { cost: 0.6, size: 0.2, spread: 0.2 },
    size: { cost: 0.2, size: 0.6, spread: 0.2 },
    spread: { cost: 0.2, size: 0.2, spread: 0.6 },
  }[priority] || { cost: 1 / 3, size: 1 / 3, spread: 1 / 3 };

  const ters = pool.map((etf) => etf.ter).filter(Number.isFinite);
  const sizes = pool.map((etf) => Math.log10(Math.max(etf.aumReportedM || 1, 1)));
  const spreads = pool.map((etf) => wizardSpreadBps(etf, quotes)).filter(Number.isFinite);
  const norm = (value, values, invert) => {
    if (!Number.isFinite(value) || !values.length) return 0.5;
    const min = Math.min(...values);
    const max = Math.max(...values);
    if (max === min) return 1;
    const ratio = (value - min) / (max - min);
    return invert ? 1 - ratio : ratio;
  };

  return pool
    .map((etf) => {
      const spread = wizardSpreadBps(etf, quotes);
      const score = (bonusFn ? bonusFn(etf) : 0) +
        weights.cost * norm(etf.ter, ters, true) +
        weights.size * norm(Math.log10(Math.max(etf.aumReportedM || 1, 1)), sizes, false) +
        weights.spread * norm(spread, spreads, true);
      const reasons = [];
      if (Number.isFinite(etf.ter) && etf.ter === Math.min(...ters)) reasons.push("呢組入面費用最低");
      if ((etf.aumReportedM || 0) === Math.max(...pool.map((item) => item.aumReportedM || 0))) reasons.push("呢組入面規模最大");
      if (Number.isFinite(spread) && spreads.length && spread === Math.min(...spreads)) reasons.push("快照差價最窄");
      if (etf.replicationType === "swap") reasons.push("SWAP 式複製，留意交易對手風險");
      if (etf.replicationType === "active") reasons.push("主動管理，唔係追蹤指數");
      if (etf.replicationType === "unknown") reasons.push("複製方式待核實");
      return { etf, score, spreadBps: spread, reasons };
    })
    .sort((a, b) => b.score - a.score || (a.etf.ter ?? 99) - (b.etf.ter ?? 99) || (b.etf.aumReportedM || 0) - (a.etf.aumReportedM || 0));
};

const wizardSatellitePool = (etfs, answers) => {
  if (answers.style === "cap") return [];
  const pool = etfs.filter((etf) => {
    if ((etf.aumReportedM || 0) < WIZARD_MIN_AUM_M) return false;
    if (!wizardIncomeOk(etf, answers.income)) return false;
    if (!wizardReplicationOk(etf, answers.replication)) return false;
    const weighting = etf.weighting || "";
    if (answers.style === "smallvalue") {
      if (!(/小型股/.test(weighting) && /價值/.test(weighting))) return false;
      if (answers.scope === "usa") return /^美國/.test(etf.marketScope || "");
      if (answers.scope === "exusa") return (etf.marketTags || []).includes("ex-usa");
      return (etf.marketTags || []).includes("developed");
    }
    if (answers.style === "multifactor" || answers.style === "lowvol") {
      const styleOk = answers.style === "multifactor"
        ? /多因子/.test(weighting) || etf.ticker === "AVGC"
        : /最低波動/.test(weighting);
      if (!styleOk) return false;
      if (answers.scope === "usa") return /^美國/.test(etf.marketScope || "");
      if (answers.scope === "exusa") return (etf.marketTags || []).includes("ex-usa");
      return (etf.marketTags || []).includes("developed");
    }
    return false;
  });
  /* 全球／已發展範圍之下優先全球型因子基金，避免示範組合變成無意嘅
     地區押注；冇全球型符合條件（例如只睇實物複製）先用地區型。 */
  if (answers.scope === "world" || answers.scope === "developed") {
    const globalPool = pool.filter((etf) => /全球/.test(etf.marketScope || ""));
    if (globalPool.length) return globalPool;
  }
  return pool;
};

/* 回傳 { core, satellite, bonds, example }，每組係已排序嘅
   [{ etf, score, spreadBps, reasons }]。example 係示範比例，唔係建議。 */
const wizardScreen = (etfs, quotes, answers) => {
  const equityPct = Number(answers.allocation) || 80;
  const corePool = etfs.filter((etf) =>
    etf.category === "market-cap" &&
    (etf.aumReportedM || 0) >= WIZARD_MIN_AUM_M &&
    wizardScopeOk(etf, answers.scope) &&
    wizardIncomeOk(etf, answers.income) &&
    wizardReplicationOk(etf, answers.replication));
  /* 債券只睇中期（存續期約 3–8 年）：超短債近似現金、20 年以上長債
     對利率太敏感，唔適合做一般股債組合嘅債券部分示範。
     中期債券嘅複製方式喺本站數據多數待核實，所以債券唔按複製方式
     條件排除，改為逐隻標明，唔好令 80/20 組合冇債券揀。 */
  const bondPool = equityPct >= 100 ? [] : etfs.filter((etf) => {
    if (etf.category !== "bond") return false;
    const duration = wizardDuration(etf);
    return duration !== null && duration >= 3 && duration <= 8 &&
      (etf.aumReportedM || 0) >= WIZARD_MIN_AUM_M &&
      wizardIncomeOk(etf, answers.income);
  });

  const core = wizardScorePool(corePool, quotes, answers.priority).slice(0, 3);
  const satellite = wizardScorePool(wizardSatellitePool(etfs, answers), quotes, answers.priority).slice(0, 2);
  const bonds = wizardScorePool(bondPool, quotes, answers.priority).slice(0, 2);

  const satellitePct = satellite.length ? Math.round(equityPct * 0.25) : 0;
  const example = [];
  if (core.length) example.push({ role: "核心股票", ticker: core[0].etf.ticker, pct: equityPct - satellitePct });
  if (satellite.length) example.push({ role: "因子傾斜", ticker: satellite[0].etf.ticker, pct: satellitePct });
  if (bonds.length) example.push({ role: "債券", ticker: bonds[0].etf.ticker, pct: 100 - equityPct });

  return { core, satellite, bonds, example };
};

const wizardAnswersFromParams = (params) => {
  const answers = { ...WIZARD_DEFAULTS };
  for (const question of WIZARD_QUESTIONS) {
    const value = params.get(question.key);
    if (value && question.options.some((option) => option.value === value)) answers[question.key] = value;
  }
  return answers;
};

const wizardParamsFromAnswers = (answers) => {
  const params = new URLSearchParams();
  for (const question of WIZARD_QUESTIONS) params.set(question.key, answers[question.key]);
  return params;
};

/* ---------- 以下係頁面互動，Node 測試唔會行 ---------- */

const wizardEscape = (value) => String(value ?? "").replace(/[&<>"']/g, (char) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
}[char]));

const wizardFormatAum = (etf) => {
  const value = etf.aumReportedM;
  if (!Number.isFinite(value)) return "規模待核實";
  const currency = etf.aumReportedCurrency || "USD";
  return value >= 1000
    ? `${currency} ${(value / 1000).toFixed(1)}B`
    : `${currency} ${Math.round(value)}M`;
};

const wizardReplicationLabel = (etf) => ({
  physical: "實物複製", swap: "SWAP 式", active: "主動管理", unknown: "複製方式待核實",
}[etf.replicationType] || "複製方式待核實");

function wizardInit() {
  const root = document.querySelector("#wizard");
  if (!root) return;
  const progress = document.querySelector("#wizard-progress");
  const stepLabel = document.querySelector("#wizard-step");
  let answers = { ...WIZARD_DEFAULTS };
  let step = 0;
  let data = null;

  const params = new URLSearchParams(window.location.search);
  const shared = WIZARD_QUESTIONS.some((question) => params.has(question.key));
  if (shared) {
    answers = wizardAnswersFromParams(params);
    step = WIZARD_QUESTIONS.length;
  }

  const load = async () => {
    if (window.__WIZARD_DATA__) return window.__WIZARD_DATA__;
    const [etfs, market] = await Promise.all([
      fetch("./data/etfs.json").then((response) => response.json()),
      fetch("./data/market-data.json").then((response) => response.json()),
    ]);
    return { etfs, quotes: market.quotes || {}, snapshotAt: market.updatedAt };
  };

  const card = (item, rank) => {
    const etf = item.etf;
    const spread = Number.isFinite(item.spreadBps) ? `差價約 ${item.spreadBps.toFixed(1)} bps（快照）` : "差價未有快照";
    return `<article class="wizard-card">
      <div class="wizard-card-head"><span class="ticker-badge">${wizardEscape(etf.ticker)}</span><span class="wizard-rank">#${rank}</span></div>
      <strong>${wizardEscape(etf.name)}</strong>
      <p>${wizardEscape(etf.marketScope)} · ${wizardEscape(etf.weighting)}</p>
      <ul class="wizard-facts">
        <li>TER ${Number.isFinite(etf.ter) ? `${etf.ter.toFixed(2)}%` : "待核實"}</li>
        <li>規模 ${wizardFormatAum(etf)}</li>
        <li>${spread}</li>
        <li>${wizardIsDistributing(etf) ? "派息型" : "累積型"} · ${wizardReplicationLabel(etf)}</li>
      </ul>
      ${item.reasons.length ? `<p class="wizard-reasons">${item.reasons.map(wizardEscape).join("；")}</p>` : ""}
    </article>`;
  };

  const renderResult = () => {
    const result = wizardScreen(data.etfs, data.quotes, answers);
    progress.style.width = "100%";
    stepLabel.textContent = "結果";
    const compareTickers = [...result.core, ...result.satellite].slice(0, 3).map((item) => item.etf.ticker);
    const shareUrl = `${window.location.pathname}?${wizardParamsFromAnswers(answers).toString()}`;
    const summary = WIZARD_QUESTIONS.map((question) => {
      const option = question.options.find((item) => item.value === answers[question.key]);
      return option ? option.label : "";
    }).join(" · ");

    if (!result.core.length) {
      root.innerHTML = `<div class="wizard-empty">
        <h2>呢組條件下冇符合嘅核心股票 ETF</h2>
        <p>本站清單入面派息型選擇好少，某啲市場範圍可能完全冇派息型。放寬一個條件再試：</p>
        <div class="wizard-actions">
          <button type="button" class="button button-dark" data-relax="income">收益處理改為「無所謂」</button>
          <button type="button" class="filter-reset" data-relax="replication">接受 SWAP／主動／待核實</button>
          <button type="button" class="filter-reset" data-restart>重新開始</button>
        </div></div>`;
      return;
    }

    root.innerHTML = `
      <p class="wizard-summary">你嘅條件：${wizardEscape(summary)}</p>
      <h2>符合條件嘅 shortlist</h2>
      <p class="wizard-note">按你重視嘅項目排序；規模細過約 1 億嘅基金已排除，槓桿 ETF 唔會出現。呢個係篩選結果，唔係買入建議。</p>
      <h3>核心股票</h3>
      <div class="wizard-cards">${result.core.map((item, index) => card(item, index + 1)).join("")}</div>
      ${result.satellite.length ? `<h3>因子傾斜（可選）</h3><div class="wizard-cards">${result.satellite.map((item, index) => card(item, index + 1)).join("")}</div>` : ""}
      ${answers.style !== "cap" && !result.satellite.length ? `<p class="wizard-note">你揀嘅因子傾斜喺呢組條件下冇符合嘅基金（例如派息型選擇太少），示範比例暫時只用核心股票。</p>` : ""}
      ${result.bonds.length ? `<h3>債券（中期存續期約 3–8 年）</h3><p class="wizard-note">中期債券嘅複製方式喺本站數據多數待核實，呢部分唔按複製方式條件排除，逐隻標明俾你核對。</p><div class="wizard-cards">${result.bonds.map((item, index) => card(item, index + 1)).join("")}</div>` : ""}
      <h3>示範比例</h3>
      <div class="wizard-example" role="img" aria-label="${wizardEscape(result.example.map((leg) => `${leg.ticker} ${leg.pct}%`).join("，"))}">
        ${result.example.map((leg, index) => `<span class="wizard-leg wizard-leg-${index}" style="--leg:${leg.pct}">${wizardEscape(leg.ticker)} ${leg.pct}%</span>`).join("")}
      </div>
      <p class="wizard-note">比例只係示範點樣將上面嘅選擇組合成組合（因子傾斜佔股票部分約 25%），唔係最佳化結果。實際比例要按你嘅風險承受能力決定。</p>
      <div class="wizard-actions">
        <a class="button button-dark" href="./index.html?compare=${encodeURIComponent(compareTickers.join(","))}#compare">去比較表並列睇 ${wizardEscape(compareTickers.join("、"))}</a>
        <a class="filter-reset wizard-link-button" href="./index.html#allocation">去配置計算器計股數</a>
        <button type="button" class="filter-reset" data-copy="${wizardEscape(shareUrl)}">複製分享連結</button>
        <button type="button" class="filter-reset" data-restart>重新開始</button>
      </div>
      <p class="wizard-note" id="wizard-copy-note" aria-live="polite"></p>`;
  };

  const renderQuestion = () => {
    const question = WIZARD_QUESTIONS[step];
    progress.style.width = `${(step / WIZARD_QUESTIONS.length) * 100}%`;
    stepLabel.textContent = `第 ${step + 1} / ${WIZARD_QUESTIONS.length} 題`;
    root.innerHTML = `
      <h2>${wizardEscape(question.title)}</h2>
      <p class="wizard-note">${wizardEscape(question.hint)}</p>
      <div class="wizard-options">
        ${question.options.map((option) => `<button type="button" class="wizard-option${answers[question.key] === option.value ? " is-selected" : ""}" data-value="${wizardEscape(option.value)}">
          <strong>${wizardEscape(option.label)}</strong><span>${wizardEscape(option.note)}</span>
        </button>`).join("")}
      </div>
      <div class="wizard-actions">
        ${step > 0 ? `<button type="button" class="filter-reset" data-back>上一題</button>` : ""}
        ${question.key === "allocation" ? `<a class="filter-reset wizard-link-button" href="./risk.html">唔肯定？先做風險評估</a>` : ""}
      </div>`;
  };

  const render = () => (step >= WIZARD_QUESTIONS.length ? renderResult() : renderQuestion());

  root.addEventListener("click", async (event) => {
    const option = event.target.closest(".wizard-option");
    if (option) {
      answers[WIZARD_QUESTIONS[step].key] = option.dataset.value;
      step += 1;
      render();
      return;
    }
    if (event.target.closest("[data-back]")) { step = Math.max(0, step - 1); render(); return; }
    if (event.target.closest("[data-restart]")) {
      answers = { ...WIZARD_DEFAULTS };
      step = 0;
      window.history.replaceState(null, "", window.location.pathname);
      render();
      return;
    }
    const relax = event.target.closest("[data-relax]");
    if (relax) {
      answers[relax.dataset.relax] = "any";
      render();
      return;
    }
    const copy = event.target.closest("[data-copy]");
    if (copy) {
      const url = new URL(copy.dataset.copy, window.location.href).toString();
      const note = document.querySelector("#wizard-copy-note");
      try {
        await navigator.clipboard.writeText(url);
        if (note) note.textContent = "已複製連結，貼俾朋友就會見到同一組條件同結果。";
      } catch (error) {
        if (note) note.textContent = url;
      }
    }
  });

  load()
    .then((loaded) => { data = loaded; render(); })
    .catch(() => { root.innerHTML = "<p>未能載入 ETF 數據，請重新整理頁面再試。</p>"; });
}

if (typeof document !== "undefined") wizardInit();
