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
      { name: "美國", color: "#294739", values: chart.us },
      { name: "美國以外", color: "#8eb83f", values: chart.ex },
      { name: "已發展市場小型價值", color: "#88591c", values: wealth.sv },
    ];
    document.querySelector("#cumulative-chart").innerHTML = `${svgLineChart({ series: cumulativeSeries, yDigits: 1 })}${legend(cumulativeSeries)}
      <p class="research-note">終點：美國 ${formatGrouped(chart.us.at(-1), 1)}，美國以外 ${formatGrouped(chart.ex.at(-1), 1)}，由 1974 年 12 月的 1 起計，計價貨幣待核實。小型價值最後有數據的月份是 ${wealth.m[wealth.sv.findLastIndex((value) => value != null)]}，累計 ${formatGrouped(wealth.sv.findLast((value) => value != null), 2)} 美元。缺月沒有連成一線。過往表現不代表未來回報。</p>`;
    const ending = recovery.ending_wealth;
    document.querySelector("#wealth-note").textContent = `由 ${ending.from} 至 ${ending.to}，1 美元的已發展市場小型價值變成 ${formatGrouped(ending.sv_1usd_became, 2)} 美元，年化 ${formatRatioPercent(ending.sv_annualized)}。同期美國變成 ${formatGrouped(ending.us_1usd_became, 2)}，年化 ${formatRatioPercent(ending.us_annualized)}；美國以外變成 ${formatGrouped(ending.ex_1usd_became, 2)}，年化 ${formatRatioPercent(ending.ex_annualized)}。這段比較把三者都從 1990 年 6 月重新看，與上面整條由 1974 年 12 月起計的線不是同一個起點。未扣成本。`;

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
      { name: "美國", color: "#294739", values: drawdown.us },
      { name: "美國以外", color: "#8eb83f", values: drawdown.ex },
      { name: "已發展市場小型價值", color: "#88591c", values: smallDrawdown.sv },
    ];
    const usEpisode = deepestEpisode(drawdownEpisodes(drawdown.m, drawdown.us));
    const exEpisode = deepestEpisode(drawdownEpisodes(drawdown.m, drawdown.ex));
    document.querySelector("#drawdown-chart").innerHTML = `${svgLineChart({ series: drawdownSeries, yDigits: 0 })}${legend(drawdownSeries)}
      <p class="research-note">美國最深約 ${usEpisode ? usEpisode.depth : "—"} 個百分點，谷底 ${usEpisode ? usEpisode.trough : "—"}。美國以外最深約 ${exEpisode ? exEpisode.depth : "—"} 個百分點，谷底 ${exEpisode ? exEpisode.trough : "—"}。小型價值在沒有數據的月份留空。計價：小型價值為美元；美國與美國以外待核實。過往表現不代表未來回報。</p>`;
    document.querySelector("#sv-drawdown-table").innerHTML = (recovery.sv_own_drawdown_episodes_15pct || []).map((episode) => `<tr>
      <td>${episode.peak}</td>
      <td>${episode.trough}</td>
      <td>${formatRatioPercent(episode.depth)}</td>
      <td>${episode.recovery || "尚未回到"}</td>
      <td>${episode.underwater_months}</td>
    </tr>`).join("");
    root.textContent = "已讀入美國、美國以外，以及已發展市場小型價值。";
  } catch (error) {
    console.error(error);
    root.textContent = "研究結果未能載入。";
  }
};

renderBacktest();
