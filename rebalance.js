function rebalanceEstimate({ rows, thresholdPp }) {
  const usable = (rows || []).map((row) => ({
    name: row.name,
    targetPct: Number(row.targetPct),
    value: Number(row.value),
  }));
  const total = usable.reduce((sum, row) => sum + (Number.isFinite(row.value) ? row.value : 0), 0);
  return usable.map((row) => {
    const currentPct = total > 0 && Number.isFinite(row.value) ? (row.value / total) * 100 : null;
    const driftPp = currentPct === null || !Number.isFinite(row.targetPct) ? null : currentPct - row.targetPct;
    const targetValue = total > 0 && Number.isFinite(row.targetPct) ? total * (row.targetPct / 100) : null;
    const trade = targetValue === null || !Number.isFinite(row.value) ? null : targetValue - row.value;
    const flagged = Number.isFinite(thresholdPp) && driftPp !== null && Math.abs(driftPp) > thresholdPp;
    return { ...row, currentPct, driftPp, trade, flagged };
  });
}

function formatMoney(value) {
  if (!Number.isFinite(value)) return "—";
  const rounded = Math.round(value);
  const sign = rounded < 0 ? "-" : "";
  return `${sign}$${Math.abs(rounded).toLocaleString("en-HK")}`;
}

function tradeText(value) {
  if (!Number.isFinite(value)) return "—";
  if (Math.abs(value) < 0.5) return "不變";
  return `${value > 0 ? "買入" : "賣出"} ${formatMoney(Math.abs(value))}`;
}

const defaultHoldings = () => ([
  { name: "持倉 A", target: 60, value: "800000" },
  { name: "持倉 B", target: 40, value: "200000" },
]);

function initRebalancePage() {
  const legsElement = document.querySelector("#rebalance-legs");
  const resultElement = document.querySelector("#rebalance-result");
  const thresholdInput = document.querySelector("#rebalance-threshold");
  const addButton = document.querySelector("#rebalance-add");
  if (!legsElement || !resultElement) return;

  let holdings = defaultHoldings();

  const render = (rebuild = true) => {
    if (rebuild) {
      legsElement.innerHTML = holdings.map((row, index) => `<div class="tool-leg">
        <label>持倉名稱<input data-index="${index}" data-field="name" type="text" value="${row.name}"></label>
        <label>目標權重 %<input data-index="${index}" data-field="target" type="number" min="0" max="100" step="1" value="${row.target}"></label>
        <label>現值（$）<input data-index="${index}" data-field="value" type="number" min="0" step="1000" value="${row.value}"></label>
        ${holdings.length > 1 ? `<button type="button" class="filter-reset" data-remove="${index}">移除</button>` : ""}
      </div>`).join("");
    }

    const thresholdRaw = thresholdInput.value.trim();
    const thresholdPp = thresholdRaw === "" ? null : Number(thresholdRaw);
    const missing = holdings.some((row) => row.value === "" || !Number.isFinite(Number(row.value)) || Number(row.value) < 0);
    if (missing) {
      resultElement.innerHTML = `<p class="calc-message">請為每一項持倉填寫現值。</p>`;
      return;
    }

    const targetSum = holdings.reduce((sum, row) => sum + Number(row.target || 0), 0);
    const estimated = rebalanceEstimate({
      rows: holdings.map((row) => ({ name: row.name || "未命名", targetPct: Number(row.target), value: Number(row.value) })),
      thresholdPp: Number.isFinite(thresholdPp) ? thresholdPp : null,
    });
    const total = holdings.reduce((sum, row) => sum + Number(row.value), 0);
    const rows = estimated.map((row) => {
      const flag = row.flagged ? "超過門檻" : (Number.isFinite(thresholdPp) ? "未超過門檻" : "未設門檻");
      return `<tr>
        <td>${row.name}</td>
        <td>${formatMoney(row.value)}</td>
        <td>${row.currentPct === null ? "—" : `${row.currentPct.toFixed(2)}%`}</td>
        <td>${Number.isFinite(row.targetPct) ? `${row.targetPct.toFixed(2)}%` : "—"}</td>
        <td>${row.driftPp === null ? "—" : `${row.driftPp > 0 ? "+" : ""}${row.driftPp.toFixed(2)} 個百分點`}</td>
        <td>${tradeText(row.trade)}</td>
        <td>${flag}</td>
      </tr>`;
    }).join("");

    resultElement.innerHTML = `<p>總值 ${formatMoney(total)}。目標權重合計 ${targetSum.toFixed(1)}%。</p>
      <div class="research-table-wrap">
        <table class="research-table rebalance-table">
          <thead><tr><th>持倉</th><th>現值</th><th>現時權重</th><th>目標權重</th><th>漂移</th><th>建議</th><th>門檻</th></tr></thead>
          <tbody>${rows}</tbody>
        </table>
      </div>
      <p class="tool-note">正數漂移表示現時權重高於目標，建議賣出；負數表示低於目標，建議買入。只列出，不會下單。</p>`;
  };

  legsElement.addEventListener("input", (event) => {
    const index = Number(event.target?.dataset?.index);
    const field = event.target?.dataset?.field;
    if (!Number.isInteger(index) || !holdings[index] || !field) return;
    holdings[index][field] = field === "target" ? Number(event.target.value) : event.target.value;
    render(false);
  });
  legsElement.addEventListener("click", (event) => {
    const index = event.target?.dataset?.remove;
    if (index === undefined) return;
    holdings.splice(Number(index), 1);
    render(true);
  });
  thresholdInput.addEventListener("input", () => render(false));
  addButton.addEventListener("click", () => {
    if (holdings.length >= 8) return;
    holdings.push({ name: `持倉 ${holdings.length + 1}`, target: 0, value: "" });
    render(true);
  });
  document.querySelector("#rebalance-preset").addEventListener("click", () => {
    holdings = defaultHoldings();
    render(true);
  });
  render(true);
}

if (typeof document !== "undefined") initRebalancePage();
