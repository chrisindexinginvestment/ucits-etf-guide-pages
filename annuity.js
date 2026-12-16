const loadAnnuity = async (url) => {
  const response = await fetch(url, { cache: "no-store" });
  if (!response.ok) throw new Error(`研究結果載入失敗：HTTP ${response.status}`);
  return response.json();
};

const money = (value) => (Number.isFinite(value) ? formatGrouped(Math.round(value), 0) : "—");

const summaryRow = (label, row) => {
  if (!row || !row.n) {
    return `<tr><td>${label}</td><td colspan="7">沒有完整窗口</td></tr>`;
  }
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
    { name: "中位數", color: "#294739", values: chart.median },
    { name: "第 10 百分位", color: "#8eb83f", values: chart.p10 },
    { name: "最差一組", color: "#88591c", values: chart.worst },
  ];
  return `${svgLineChart({ series, yDigits: 0 })}
    <p class="chart-legend">${series.map((item) => `<span><i style="background:${item.color}"></i>${item.name}</span>`).join("")}</p>
    <p class="research-note">${caption}最差一組由 ${chart.worst_start} 年開始。過往表現不代表未來回報。</p>`;
};

const renderAnnuity = async () => {
  const status = document.querySelector("#annuity-status");
  try {
    const [summary, gkSummary, chart, chart25, paths, cohorts] = await Promise.all([
      loadAnnuity("./data/annuity-summary.json"),
      loadAnnuity("./data/annuity-gk-summary.json"),
      loadAnnuity("./data/annuity-balance-20.json"),
      loadAnnuity("./data/annuity-balance-25.json"),
      loadAnnuity("./data/annuity-withdrawal-paths.json"),
      loadAnnuity("./data/annuity-cohorts-20.json"),
    ]);
    const fixed = summary["ACWIIMI+7_10y|real|20|0.035"];
    const percent = gkSummary["pct|20|0.035"];
    const gk = gkSummary["gk|20|0.035"];
    document.querySelector("#annuity-summary").innerHTML = [
      summaryRow("固定 3.5%，按通脹調整", fixed),
      summaryRow("固定 3%，按通脹調整", summary["ACWIIMI+7_10y|real|20|0.03"]),
      summaryRow("固定 4%，按通脹調整", summary["ACWIIMI+7_10y|real|20|0.04"]),
      summaryRow("餘額百分比 3.5%", summary["ACWIIMI+7_10y|pct|20|0.035"]),
      summaryRow("Guyton-Klinger 3.5%", gk),
    ].join("");
    document.querySelector("#annuity-main-note").textContent = `固定 3.5% 的 20 年結果：${fixed.surv}/${fixed.n} 仍有餘額，中位期末約 ${money(fixed.med_end)} 港元，第 10 百分位約 ${money(fixed.p10_end)} 港元，最差約 ${money(fixed.min_end)} 港元，最差由 ${fixed.worst_year} 年開始。第一年提取是 35,000 港元。`;
    document.querySelector("#annuity-chart").innerHTML = chartBlock(chart, "20 年、固定 3.5%、實質餘額。");
    document.querySelector("#annuity-cohorts").innerHTML = cohorts.map((row) => `<tr>
      <td>${row.start}</td>
      <td>${row.survived && row.years_paid === 20 ? "是" : "否"}</td>
      <td>${money(row.end_real)}</td>
      <td>${money(row.min_real)}</td>
    </tr>`).join("");

    document.querySelector("#gk-note").textContent = `在這 9 組 20 年裡，固定 3.5%、餘額百分比 3.5% 和 Guyton-Klinger 3.5% 都是 ${gk.surv}/${gk.n} 仍有餘額。固定 3.5% 的中位期末約 ${money(fixed.med_end)} 港元，實質提款維持每年 35,000 港元。餘額百分比的中位期末約 ${money(percent.med_end)} 港元；各組最低實質提款的中位數約 ${money(percent.med_of_minw)} 港元，最低的一組約 ${money(percent.worst_minw)} 港元。Guyton-Klinger 的中位期末約 ${money(gk.med_end)} 港元。困難的起始年會凍結或削減提款；最低的實質提款約 ${money(gk.worst_minw)} 港元，出現在 ${gk.worst_minw_start} 年開始的那一組。中位凍結次數是 ${gk.med_freezes}，最多削減 ${gk.max_cuts} 次。過往表現不代表未來回報。`;
    const withdrawalSeries = [
      { name: "2000 年開始 · 固定 3.5%", color: "#294739", values: paths["2000|real|0.035"] },
      { name: "2000 年開始 · 餘額百分比", color: "#8eb83f", values: paths["2000|pct|0.035"] },
      { name: "2000 年開始 · Guyton-Klinger", color: "#88591c", values: paths["2000|gk|0.035"] },
    ];
    document.querySelector("#gk-chart").innerHTML = `${svgLineChart({ series: withdrawalSeries, yDigits: 0 })}
      <p class="chart-legend">${withdrawalSeries.map((item) => `<span><i style="background:${item.color}"></i>${item.name}</span>`).join("")}</p>
      <p class="research-note">2000 年開始的每年實質提取。固定 3.5% 每年都是 35,000 港元。過往表現不代表未來回報。</p>`;
    const pathRows = [
      ["2000", "固定 3.5%", paths["2000|real|0.035"]],
      ["2000", "餘額百分比 3.5%", paths["2000|pct|0.035"]],
      ["2000", "Guyton-Klinger 3.5%", paths["2000|gk|0.035"]],
      ["2001", "固定 3.5%", paths["2001|real|0.035"]],
      ["2001", "餘額百分比 3.5%", paths["2001|pct|0.035"]],
      ["2001", "Guyton-Klinger 3.5%", paths["2001|gk|0.035"]],
      ["2002", "固定 3.5%", paths["2002|real|0.035"]],
      ["2002", "餘額百分比 3.5%", paths["2002|pct|0.035"]],
      ["2002", "Guyton-Klinger 3.5%", paths["2002|gk|0.035"]],
    ];
    document.querySelector("#gk-table").innerHTML = pathRows.map(([year, method, values]) => `<tr>
      <td>${year}</td><td>${method}</td><td>${money(values[0])}</td><td>${money(values.at(-1))}</td>
    </tr>`).join("");

    document.querySelector("#annuity-summary-25").innerHTML = [
      summaryRow("固定 3.5%，按通脹調整", summary["ACWIIMI+7_10y|real|25|0.035"]),
      summaryRow("固定 3%，按通脹調整", summary["ACWIIMI+7_10y|real|25|0.03"]),
      summaryRow("固定 4%，按通脹調整", summary["ACWIIMI+7_10y|real|25|0.04"]),
    ].join("");
    document.querySelector("#annuity-chart-25").innerHTML = chartBlock(chart25, "25 年、固定 3.5%、實質餘額。只有 4 組。");
    const missingThirty = summary["ACWIIMI+7_10y|real|30|0.035"];
    if (missingThirty && missingThirty.n !== 0) {
      status.textContent = "30 年結果與研究說明不一致，頁面沒有採用。";
      return;
    }
    status.textContent = "20 年是主結果。30 年窗口不存在。";
  } catch (error) {
    console.error(error);
    status.textContent = "年金研究結果未能載入。";
  }
};

renderAnnuity();
