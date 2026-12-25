const loadAnnuity = async (url) => {
  const response = await fetch(url, { cache: "no-store" });
  if (!response.ok) throw new Error(`研究結果載入失敗：HTTP ${response.status}`);
  return response.json();
};

const money = (value) => (Number.isFinite(value) ? formatGrouped(Math.round(value), 0) : "—");

const summaryRow = (label, row) => {
  if (!row || !row.n) return `<tr><td>${label}</td><td colspan="7">沒有完整窗口</td></tr>`;
  const worst = row.worst_year ?? row.worst_start;
  return `<tr>
    <td>${label}</td>
    <td>${row.n}</td>
    <td>${row.first}–${row.last}</td>
    <td>${row.surv}/${row.n}</td>
    <td>${money(row.med_end)}</td>
    <td>${money(row.p10_end)}</td>
    <td>${money(row.min_end ?? row.worst_end)}</td>
    <td>${worst}</td>
  </tr>`;
};

const chartBlock = (chart, caption) => {
  const series = [
    { name: "中位數", color: "var(--chart-a)", values: chart.median },
    { name: "第 10 百分位", color: "var(--chart-b)", values: chart.p10 },
    { name: "最差一組", color: "var(--chart-c)", values: chart.worst },
  ];
  const xLabels = (chart.years || []).map((year) => `${year}年`);
  return `${svgLineChart({ series, yDigits: 0, xLabels })}
    <p class="chart-legend">${series.map((item) => `<span><i style="background:${item.color}"></i>${item.name}</span>`).join("")}</p>
    <p class="research-note">${caption}最差由 ${chart.worst_start} 年開始。</p>`;
};

const renderAnnuity = async () => {
  const status = document.querySelector("#annuity-status");
  try {
    const [summary, gkSummary, chart30, chart20, chart25, cohorts] = await Promise.all([
      loadAnnuity("./data/annuity-summary.json"),
      loadAnnuity("./data/annuity-gk-summary.json"),
      loadAnnuity("./data/annuity-balance-30.json"),
      loadAnnuity("./data/annuity-balance-20.json"),
      loadAnnuity("./data/annuity-balance-25.json"),
      loadAnnuity("./data/annuity-cohorts-30.json"),
    ]);
    const fixed = summary["MSCIWORLD+7_10y|real|30|0.035"];
    const percent = gkSummary["pct|30|0.035"];
    const gk = gkSummary["gk|30|0.035"];
    document.querySelector("#annuity-summary").innerHTML = [
      summaryRow("固定 3.5%，按通脹調整", fixed),
      summaryRow("固定 3%，按通脹調整", summary["MSCIWORLD+7_10y|real|30|0.03"]),
      summaryRow("固定 4%，按通脹調整", summary["MSCIWORLD+7_10y|real|30|0.04"]),
      summaryRow("餘額百分比 3.5%", summary["MSCIWORLD+7_10y|pct|30|0.035"]),
      summaryRow("Guyton-Klinger 3.5%", gk),
    ].join("");
    document.querySelector("#annuity-main-note").textContent = `固定 3.5%、按通脹調整：${fixed.surv}/${fixed.n} 仍有餘額，中位期末約 ${money(fixed.med_end)} 港元，第 10 百分位約 ${money(fixed.p10_end)} 港元，最差約 ${money(fixed.min_end)} 港元，最差由 ${fixed.worst_year} 年開始。第一年提取是 35,000 港元。`;
    document.querySelector("#annuity-chart").innerHTML = chartBlock(chart30, "30 年、固定 3.5%、實質餘額。");
    document.querySelector("#annuity-cohorts").innerHTML = cohorts.map((row) => `<tr>
      <td>${row.start}</td>
      <td>${row.survived && row.years_paid === 30 ? "是" : "否"}</td>
      <td>${money(row.end_real)}</td>
      <td>${money(row.min_real)}</td>
    </tr>`).join("");
    document.querySelector("#gk-note").textContent = `固定 3.5%：${fixed.surv}/${fixed.n} 仍有餘額，中位期末約 ${money(fixed.med_end)} 港元，每年實質提款維持 35,000 港元。餘額的 3.5%：${percent.surv}/${percent.n} 仍有餘額，中位期末約 ${money(percent.med_end)} 港元。各組最低提款的中位數約 ${money(percent.med_of_minw)} 港元，最低約 ${money(percent.worst_minw)} 港元，是 ${percent.worst_minw_start} 年開始的那組。Guyton-Klinger 3.5%：${gk.surv}/${gk.n} 仍有餘額，中位期末約 ${money(gk.med_end)} 港元。各組最低提款的中位數約 ${money(gk.med_of_minw)} 港元，最低約 ${money(gk.worst_minw)} 港元，是 ${gk.worst_minw_start} 年開始的那組。有 ${gk.starts_with_cut} 組至少減過一次提款。`;

    const fixed20 = summary["MSCIWORLD+7_10y|real|20|0.035"];
    const fixed25 = summary["MSCIWORLD+7_10y|real|25|0.035"];
    document.querySelector("#annuity-summary-shorter").innerHTML = [
      summaryRow("20 年", fixed20),
      summaryRow("25 年", fixed25),
    ].join("");
    document.querySelector("#annuity-chart-20").innerHTML = chartBlock(chart20, "20 年、固定 3.5%、實質餘額。");
    document.querySelector("#annuity-chart-25").innerHTML = chartBlock(chart25, "25 年、固定 3.5%、實質餘額。");
    status.hidden = true;
    status.textContent = "";
  } catch (error) {
    console.error(error);
    status.hidden = false;
    status.textContent = "自製年金研究結果未能載入。";
  }
};

renderAnnuity();
