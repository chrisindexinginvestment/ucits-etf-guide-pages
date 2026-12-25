const loadResearch = async (url) => {
  const response = await fetch(url, { cache: "no-store" });
  if (!response.ok) throw new Error(`研究結果載入失敗：HTTP ${response.status}`);
  return response.json();
};

const legend = (series) => `<p class="chart-legend">${series.map((item) => `<span><i style="background:${item.color}"></i>${item.name}</span>`).join("")}</p>`;

const renderBacktest = async () => {
  const root = document.querySelector("#backtest-status");
  try {
    const [chart, periods, drawdown, wealth, smallDrawdown, smallPeriods, recovery] = await Promise.all([
      loadResearch("./data/us-vs-intl-chart.json"),
      loadResearch("./data/us-vs-intl-periods.json"),
      loadResearch("./data/us-vs-intl-dd.json"),
      loadResearch("./data/small-value-wealth.json"),
      loadResearch("./data/small-value-drawdown.json"),
      loadResearch("./data/small-value-periods.json"),
      loadResearch("./data/small-value-recovery.json"),
    ]);
    if (wealth.sv.length !== chart.us.length || smallDrawdown.sv.length !== drawdown.us.length) {
      throw new Error("小型價值月份與美國序列長度不一致");
    }
    const cumulativeSeries = [
      { name: "美國", color: "var(--chart-a)", values: chart.us },
      { name: "美國以外", color: "var(--chart-b)", values: chart.ex },
      { name: "已發展市場小型價值", color: "var(--chart-c)", values: wealth.sv },
    ];
    const yearLabels = (drawdown.m || []).map((month) => String(month).slice(0, 4));
    document.querySelector("#cumulative-chart").innerHTML = `${svgLineChart({ series: cumulativeSeries, yDigits: 1, xLabels: yearLabels })}${legend(cumulativeSeries)}
      <p class="research-note">終點：美國 ${formatGrouped(chart.us.at(-1), 1)}，美國以外 ${formatGrouped(chart.ex.at(-1), 1)}。小型價值到 ${wealth.m[wealth.sv.findLastIndex((value) => value != null)]} 是 ${formatGrouped(wealth.sv.findLast((value) => value != null), 2)} 美元。</p>`;
    const ending = recovery.ending_wealth;
    document.querySelector("#wealth-note").textContent = `若由 ${ending.from} 的 1 美元算到 ${ending.to}：小型價值 ${formatGrouped(ending.sv_1usd_became, 2)} 美元（年化 ${formatRatioPercent(ending.sv_annualized)}），美國 ${formatGrouped(ending.us_1usd_became, 2)}（年化 ${formatRatioPercent(ending.us_annualized)}），美國以外 ${formatGrouped(ending.ex_1usd_became, 2)}（年化 ${formatRatioPercent(ending.ex_annualized)}）。上面的線由 1974 年 12 月起計，起點不同。`;

    const smallByRange = new Map((smallPeriods.periods || []).map((period) => [`${period.start}|${period.end}`, period]));
    document.querySelector("#periods-table").innerHTML = (periods.periods || []).map((period) => {
      const small = smallByRange.get(`${period.start}|${period.end}`);
      const smallCell = small && Number.isFinite(small.sv) ? formatRatioPercent(small.sv) : "無數據";
      return `<tr>
        <td>${period.start} 至 ${period.end}</td>
        <td>${period.months}</td>
        <td>${formatRatioPercent(period.us)}</td>
        <td>${formatRatioPercent(period.ex)}</td>
        <td>${formatRatioPercent(period.ann_us)}</td>
        <td>${formatRatioPercent(period.ann_ex)}</td>
        <td>${formatRatioPercent(period.ann_gap)}</td>
        <td>${smallCell}</td>
      </tr>`;
    }).join("");
    document.querySelector("#periods-count").textContent = String((periods.periods || []).length);

    const drawdownSeries = [
      { name: "美國", color: "var(--chart-a)", values: drawdown.us },
      { name: "美國以外", color: "var(--chart-b)", values: drawdown.ex },
      { name: "已發展市場小型價值", color: "var(--chart-c)", values: smallDrawdown.sv },
    ];
    const usEpisode = deepestEpisode(drawdownEpisodes(drawdown.m, drawdown.us));
    const exEpisode = deepestEpisode(drawdownEpisodes(drawdown.m, drawdown.ex));
    document.querySelector("#drawdown-chart").innerHTML = `${svgLineChart({ series: drawdownSeries, yDigits: 0, xLabels: yearLabels })}${legend(drawdownSeries)}
      <p class="research-note">美國最深約 ${usEpisode ? usEpisode.depth : "—"} 個百分點，谷底在 ${usEpisode ? usEpisode.trough : "—"}。美國以外最深約 ${exEpisode ? exEpisode.depth : "—"} 個百分點，谷底在 ${exEpisode ? exEpisode.trough : "—"}。</p>`;
    document.querySelector("#sv-drawdown-table").innerHTML = (recovery.sv_own_drawdown_episodes_15pct || []).map((episode) => `<tr>
      <td>${episode.peak}</td>
      <td>${episode.trough}</td>
      <td>${formatRatioPercent(episode.depth)}</td>
      <td>${episode.recovery || "尚未回到"}</td>
      <td>${episode.underwater_months}</td>
    </tr>`).join("");
    root.hidden = true;
    root.textContent = "";
  } catch (error) {
    console.error(error);
    root.hidden = false;
    root.textContent = "研究結果未能載入。";
  }
};

renderBacktest();
