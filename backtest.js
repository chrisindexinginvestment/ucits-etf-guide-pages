const loadResearch = async (url) => {
  const response = await fetch(url, { cache: "no-store" });
  if (!response.ok) throw new Error(`${url} HTTP ${response.status}`);
  return response.json();
};

const legend = (series) => `<p class="chart-legend">${series.map((item) => `<span><i style="background:${item.color}"></i>${item.name}</span>`).join("")}</p>`;

const renderBacktest = async () => {
  const root = document.querySelector("#backtest-status");
  try {
    const [chart, periods, drawdown, regions] = await Promise.all([
      loadResearch("./data/us-vs-intl-chart.json"),
      loadResearch("./data/us-vs-intl-periods.json"),
      loadResearch("./data/us-vs-intl-dd.json"),
      loadResearch("./data/us-vs-intl-regions.json"),
    ]);
    const cumulative = document.querySelector("#cumulative-chart");
    const cumulativeSeries = [
      { name: "us", color: "#294739", values: chart.us },
      { name: "ex", color: "#8eb83f", values: chart.ex },
    ];
    cumulative.innerHTML = `${svgLineChart({ series: cumulativeSeries, yDigits: 0 })}${legend(cumulativeSeries)}
      <p class="research-note">資料來源：us-vs-intl-chart.json 的 us 與 ex。起點 ${chart.start}，序列長度 ${chart.us.length}。檔案沒有逐月標籤、指數名稱或計價貨幣，貨幣與指數供應商均為待核實。終點數值：us ${formatGrouped(chart.us.at(-1), 2)}，ex ${formatGrouped(chart.ex.at(-1), 2)}（以起點 1 累積）。過往表現不代表未來回報。</p>`;

    const periodRows = (periods.periods || []).map((period) => `<tr>
      <td>${period.start} 至 ${period.end}</td>
      <td>${period.months}</td>
      <td>${formatRatioPercent(period.us)}</td>
      <td>${formatRatioPercent(period.ex)}</td>
      <td>${formatRatioPercent(period.ann_us)}</td>
      <td>${formatRatioPercent(period.ann_ex)}</td>
      <td>${formatRatioPercent(period.ann_gap)}</td>
      <td>${Object.hasOwn(period, "acwixus") ? formatRatioPercent(period.acwixus) : "—"}</td>
      <td>${Object.hasOwn(period, "em") ? formatRatioPercent(period.em) : "—"}</td>
    </tr>`).join("");
    document.querySelector("#periods-table").innerHTML = periodRows;
    document.querySelector("#periods-count").textContent = String((periods.periods || []).length);

    const usEpisode = deepestEpisode(drawdownEpisodes(drawdown.m, drawdown.us));
    const exEpisode = deepestEpisode(drawdownEpisodes(drawdown.m, drawdown.ex));
    const describe = (label, episode) => episode
      ? `${label}：最深 ${episode.depth}% ，谷底 ${episode.trough}，由 ${episode.start} 開始。${episode.recovery ? `回到 0 的月份是 ${episode.recovery}，谷底至該月 ${episode.monthsFromTroughToRecovery} 個月，水下共 ${episode.monthsUnderwater} 個月。` : "至序列結束仍未回到 0。"}`
      : `${label}：檔案沒有負值回撤。`;
    const drawdownSeries = [
      { name: "us", color: "#294739", values: drawdown.us },
      { name: "ex", color: "#8eb83f", values: drawdown.ex },
    ];
    document.querySelector("#drawdown-chart").innerHTML = `${svgLineChart({ series: drawdownSeries, yDigits: 0 })}${legend(drawdownSeries)}
      <p class="research-note">資料來源：us-vs-intl-dd.json。期間 ${drawdown.m[0]} 至 ${drawdown.m.at(-1)}，共 ${drawdown.m.length} 個月。圖中數字已是檔案裡的百分點，不是再乘 100。計價貨幣待核實。${describe("us", usEpisode)}${describe("ex", exEpisode)}過往表現不代表未來回報。</p>`;

    const indexCount = Array.isArray(regions.indexes) ? regions.indexes.length : 0;
    document.querySelector("#regions-count").textContent = String(indexCount);
    root.textContent = "已讀入隨附研究檔。";
  } catch (error) {
    console.error(error);
    root.textContent = "研究檔未能載入。";
  }
};

renderBacktest();
