function formatGrouped(value, digits = 0) {
  if (!Number.isFinite(value)) return "—";
  return value.toLocaleString("en-HK", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

function formatRatioPercent(value, digits = 1) {
  if (!Number.isFinite(value)) return "—";
  return `${(value * 100).toFixed(digits)}%`;
}

function drawdownEpisodes(months, values) {
  const episodes = [];
  let start = null;
  for (let index = 0; index < values.length; index += 1) {
    const underwater = values[index] < 0;
    if (underwater && start === null) start = index;
    const last = index === values.length - 1;
    if (start !== null && (!underwater || last)) {
      const recovered = !underwater;
      const endExclusive = recovered ? index : values.length;
      let trough = start;
      for (let cursor = start; cursor < endExclusive; cursor += 1) {
        if (values[cursor] < values[trough]) trough = cursor;
      }
      episodes.push({
        start: months[start],
        trough: months[trough],
        recovery: recovered ? months[index] : null,
        depth: values[trough],
        monthsUnderwater: endExclusive - start,
        monthsFromTroughToRecovery: recovered ? index - trough : null,
      });
      start = null;
    }
  }
  return episodes;
}

function deepestEpisode(episodes) {
  return episodes.reduce((best, episode) => (
    best === null || episode.depth < best.depth ? episode : best
  ), null);
}

function svgLineChart({ series, width = 760, height = 300, yDigits = 0, xLabels = [] }) {
  const finite = series.flatMap((item) => item.values.filter((value) => Number.isFinite(value)));
  if (!finite.length) return "";
  let min = Math.min(...finite);
  let max = Math.max(...finite);
  if (min === max) {
    min -= 1;
    max += 1;
  }
  const pad = (max - min) * 0.08;
  const yMin = min - pad;
  const yMax = max + pad;
  const left = 72;
  const right = 16;
  const top = 14;
  const bottom = xLabels.length ? 42 : 28;
  const innerW = width - left - right;
  const innerH = height - top - bottom;
  const xOf = (index, count) => left + (count <= 1 ? 0 : (index / (count - 1)) * innerW);
  const yOf = (value) => top + ((yMax - value) / (yMax - yMin)) * innerH;
  const ticks = [max, (min + max) / 2, min];
  const grid = ticks.map((tick) => {
    const y = yOf(tick);
    return `<line x1="${left}" y1="${y.toFixed(1)}" x2="${width - right}" y2="${y.toFixed(1)}" stroke="var(--chart-grid)" /><text x="${left - 8}" y="${(y + 4).toFixed(1)}" text-anchor="end" fill="var(--chart-label)" font-size="11">${formatGrouped(tick, yDigits)}</text>`;
  }).join("");
  const lines = series.map((item) => {
    const segments = [];
    let current = [];
    item.values.forEach((value, index) => {
      if (Number.isFinite(value)) {
        current.push(`${xOf(index, item.values.length).toFixed(1)},${yOf(value).toFixed(1)}`);
      } else if (current.length) {
        segments.push(current);
        current = [];
      }
    });
    if (current.length) segments.push(current);
    return segments.filter((segment) => segment.length > 1).map((segment) => (
      `<polyline fill="none" stroke="${item.color}" stroke-width="1.7" points="${segment.join(" ")}" />`
    )).join("");
  }).join("");
  const labelCount = xLabels.length;
  const tickIndexes = [];
  if (labelCount) {
    const seen = new Set();
    const step = Math.max(1, Math.round((labelCount - 1) / 6));
    for (let index = 0; index < labelCount; index += step) {
      tickIndexes.push(index);
      seen.add(xLabels[index]);
    }
    if (tickIndexes.at(-1) !== labelCount - 1) tickIndexes.push(labelCount - 1);
  }
  const xAxis = tickIndexes.map((index) => {
    const x = xOf(index, labelCount);
    const anchor = index === 0 ? "start" : index === labelCount - 1 ? "end" : "middle";
    return `<text x="${x.toFixed(1)}" y="${height - 14}" text-anchor="${anchor}" fill="var(--chart-label)" font-size="11">${xLabels[index]}</text>`;
  }).join("");
  return `<svg viewBox="0 0 ${width} ${height}" role="img">${grid}${lines}${xAxis}</svg>`;
}
