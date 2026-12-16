const loadAnnuity = async (url) => {
  const response = await fetch(url, { cache: "no-store" });
  if (!response.ok) throw new Error(`${url} HTTP ${response.status}`);
  return response.json();
};

const money = (value) => formatGrouped(value, 0);

const renderSummaryRow = (key, label, row) => `<tr>
  <td>${label}<span class="data-sub">${key}</span></td>
  <td>${row.n}</td>
  <td>${row.first}–${row.last}</td>
  <td>${row.surv}/${row.n}</td>
  <td>${money(row.med_end)}</td>
  <td>${money(row.p10_end)}</td>
  <td>${money(row.min_end)}</td>
  <td>${row.worst_year}（支付 ${row.worst_years_paid} 年）</td>
</tr>`;

const renderAnnuity = async () => {
  const status = document.querySelector("#annuity-status");
  try {
    const [summary, chart, paths] = await Promise.all([
      loadAnnuity("./data/annuity-bt2-summary.json"),
      loadAnnuity("./data/annuity-chart.json"),
      loadAnnuity("./data/annuity-gk-paths.json"),
    ]);
    const keys = [
      ["US+5y|real|30|0.035", "固定 3.5%，實質，30 年"],
      ["US+5y|real|30|0.03", "固定 3%，實質，30 年"],
      ["US+5y|real|30|0.04", "固定 4%，實質，30 年"],
      ["US+5y|real|30|0.045", "固定 4.5%，實質，30 年"],
      ["US+5y|pct|30|0.035", "餘額百分比 3.5%，30 年"],
      ["US+5y|nominal|30|0.035", "固定 3.5%，名義，30 年"],
    ];
    document.querySelector("#annuity-summary").innerHTML = keys.map(([key, label]) => renderSummaryRow(key, label, summary[key])).join("");
    const fixed = summary["US+5y|real|30|0.035"];
    const chartMedianEnd = chart.median.at(-1);
    const chartWorstEnd = chart.worst.at(-1);
    const tenYear = summary["US+10y(1954+)|real|30|0.035"];
    document.querySelector("#annuity-difference").textContent = `摘要鍵 US+5y|real|30|0.035：${fixed.n} 組，${fixed.first} 至 ${fixed.last}，存活 ${fixed.surv}/${fixed.n}，中位期末 ${fixed.med_end}，最差期末 ${fixed.min_end}，最差起始年 ${fixed.worst_year}。chart.json 第 30 年 median 是 ${chartMedianEnd}，worst 是 ${chartWorstEnd}，n 是 ${chart.n}，worst_start 是 ${chart.worst_start}。中位期末與摘要不同。worst 的最後一點 ${chartWorstEnd} 與另一鍵 US+10y(1954+)|real|30|0.035 的 min_end ${tenYear.min_end} 接近，但該鍵中位期末是 ${tenYear.med_end}，所以整張圖不是那一列。兩組數字分開列出。`;

    const balanceSeries = [
      { name: "median", color: "#294739", values: chart.median },
      { name: "p10", color: "#8eb83f", values: chart.p10 },
      { name: "worst", color: "#88591c", values: chart.worst },
    ];
    document.querySelector("#annuity-chart").innerHTML = `${svgLineChart({ series: balanceSeries, yDigits: 0 })}${`<p class="chart-legend">${balanceSeries.map((item) => `<span><i style="background:${item.color}"></i>${item.name}</span>`).join("")}</p>`}
      <p class="research-note">資料來源：annuity-chart.json。年份 1 至 ${chart.years.at(-1)}，n=${chart.n}，worst_start=${chart.worst_start}。檔案沒有貨幣欄位；研究說明把這類金額視為港元，這裡只四捨五入至元，沒有另做匯率換算。過往表現不代表未來回報。</p>`;

    const focus = ["1966|real|0.035", "1966|pct|0.035", "1966|gk|0.035", "1982|real|0.035", "1982|pct|0.035", "1982|gk|0.035"];
    const colors = {
      "1966|real|0.035": "#294739",
      "1966|pct|0.035": "#8eb83f",
      "1966|gk|0.035": "#88591c",
    };
    const gkSeries = Object.entries(colors).map(([name, color]) => ({ name, color, values: paths[name] }));
    document.querySelector("#gk-chart").innerHTML = `${svgLineChart({ series: gkSeries, yDigits: 0 })}<p class="chart-legend">${gkSeries.map((item) => `<span><i style="background:${item.color}"></i>${item.name}</span>`).join("")}</p>`;
    document.querySelector("#gk-table").innerHTML = Object.entries(paths).map(([key, values]) => `<tr>
      <td>${key}</td>
      <td>${values.length}</td>
      <td>${money(values[0])}</td>
      <td>${money(values.at(-1))}</td>
    </tr>`).join("");
    const firstWithdrawal = paths["1966|real|0.035"]?.[0];
    document.querySelector("#gk-note").textContent = `Guyton-Klinger 的存活組數不在 bt2_summary.json。比較只見於 annuity-gk-paths.json 的每年提取金額，涵蓋 ${Object.keys(paths).join("、")}。1966|real|0.035 的首年提取是 ${firstWithdrawal}。上表重點路徑包括 ${focus.join("、")}，其餘鍵亦如實列出。這些是提取額，不是期末資產。過往表現不代表未來回報。`;
    const globalRow = summary["GL+5y|real|30|0.035"];
    document.querySelector("#other-keys").textContent = globalRow
      ? `檔案另有 GL+5y|real|30|0.035：${globalRow.n} 組（${globalRow.first}–${globalRow.last}），存活 ${globalRow.surv}/${globalRow.n}。鍵名沒有再解釋 GL 指甚麼，所以不把它說成全球股票組合的結論。`
      : "";
    status.textContent = "已讀入年金研究檔。";
  } catch (error) {
    console.error(error);
    status.textContent = "年金研究檔未能載入。";
  }
};

renderAnnuity();
