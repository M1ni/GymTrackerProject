// A small line chart drawn as SVG, for progress over time (Bests page).
// One line, a dot for each workout, and a tooltip under the mouse or finger.
// Colours come from the CSS (.chart-*), so the chart follows the light and dark theme.
import { shortDate } from "./format.js";

const HEIGHT = 220;
const PAD = { top: 16, right: 16, bottom: 28, left: 48 };

// "2026-11-13" -> days since 1970, so dates can be spaced by time
function dayNumber(date) {
  return Date.UTC(Number(date.slice(0, 4)), Number(date.slice(5, 7)) - 1, Number(date.slice(8, 10))) / 86400000;
}

// Round numbers for the side of the chart, e.g. 92..118 -> 90, 100, 110, 120
function ticks(min, max) {
  if (min === max) {
    const spread = Math.abs(min) * 0.1 || 1;
    min -= spread;
    max += spread;
  }
  const rough = (max - min) / 4;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * power).find((s) => s >= rough);
  const first = Math.floor(min / step) * step;
  const list = [];
  for (let t = first; t <= max + step * 0.999; t += step) list.push(Math.round(t * 1000) / 1000);
  return list;
}

// Draws the chart into box. points: [{ date, value }] oldest first.
// format(value) is the text for a value, e.g. "117.5 kg". axis(value) is the shorter text on the side.
export function drawLineChart(box, points, { format, axis = format, label }) {
  const width = Math.max(280, Math.round(box.clientWidth || 600));
  const height = width < 480 ? 180 : HEIGHT;
  const inner = { w: width - PAD.left - PAD.right, h: height - PAD.top - PAD.bottom };

  const values = points.map((p) => p.value);
  const yTicks = ticks(Math.min(...values), Math.max(...values));
  const yMin = yTicks[0];
  const yMax = yTicks[yTicks.length - 1];
  const days = points.map((p) => dayNumber(p.date));
  const xMin = days[0];
  const xMax = days[days.length - 1];
  const x = (i) => PAD.left + (xMax === xMin ? inner.w / 2 : ((days[i] - xMin) / (xMax - xMin)) * inner.w);
  const y = (v) => PAD.top + inner.h - ((v - yMin) / (yMax - yMin)) * inner.h;

  const grid = yTicks.map((t) => `<line class="chart-grid" x1="${PAD.left}" x2="${width - PAD.right}" y1="${y(t)}" y2="${y(t)}"/>
    <text class="chart-axis" x="${PAD.left - 8}" y="${y(t)}" text-anchor="end" dominant-baseline="middle">${axis(t)}</text>`).join("");

  // Dates along the bottom: the first and the last (and the middle one on wide screens)
  const shown = [...new Set([0, width >= 480 && points.length > 2 ? Math.floor((points.length - 1) / 2) : 0, points.length - 1])];
  const dates = shown.map((i, n) => {
    const anchor = shown.length === 1 ? "middle" : n === 0 ? "start" : n === shown.length - 1 ? "end" : "middle";
    return `<text class="chart-axis" x="${x(i)}" y="${height - 8}" text-anchor="${anchor}">${shortDate(points[i].date)}</text>`;
  }).join("");

  const path = points.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(p.value).toFixed(1)}`).join(" ");
  const dots = points.map((p, i) => `<circle class="chart-dot" cx="${x(i)}" cy="${y(p.value)}" r="4"/>`).join("");

  // The newest value is written next to its dot
  const last = points.length - 1;
  const lastLabel = `<text class="chart-value" x="${x(last) - 8}" y="${y(points[last].value) - 10}" text-anchor="end">${format(points[last].value)}</text>`;

  box.innerHTML = `<svg class="chart" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" role="img" aria-label="${label}">
      ${grid}${dates}
      <path class="chart-line" d="${path}"/>
      ${dots}${lastLabel}
      <line class="chart-cross" y1="${PAD.top}" y2="${PAD.top + inner.h}" hidden/>
      <circle class="chart-dot chart-dot-on" r="6" hidden/>
      <rect class="chart-hit" x="${PAD.left - 12}" y="0" width="${inner.w + 24}" height="${height}"/>
    </svg>
    <div class="chart-tip" hidden></div>`;

  // The tooltip: the workout nearest the mouse or finger
  const svg = box.querySelector("svg");
  const cross = svg.querySelector(".chart-cross");
  const on = svg.querySelector(".chart-dot-on");
  const tip = box.querySelector(".chart-tip");
  const show = (event) => {
    const rect = svg.getBoundingClientRect();
    const mouseX = ((event.clientX - rect.left) / rect.width) * width;
    let nearest = 0;
    points.forEach((p, i) => {
      if (Math.abs(x(i) - mouseX) < Math.abs(x(nearest) - mouseX)) nearest = i;
    });
    const px = x(nearest);
    const py = y(points[nearest].value);
    cross.setAttribute("x1", px);
    cross.setAttribute("x2", px);
    on.setAttribute("cx", px);
    on.setAttribute("cy", py);
    cross.removeAttribute("hidden");
    on.removeAttribute("hidden");
    tip.innerHTML = `<span>${shortDate(points[nearest].date)}</span><strong>${format(points[nearest].value)}</strong>`;
    tip.hidden = false;
    // Keep the tooltip inside the chart
    const left = Math.min(Math.max((px / width) * rect.width, tip.offsetWidth / 2), rect.width - tip.offsetWidth / 2);
    tip.style.left = `${left}px`;
    tip.style.top = `${(py / height) * rect.height}px`;
  };
  const hide = () => {
    cross.setAttribute("hidden", "");
    on.setAttribute("hidden", "");
    tip.hidden = true;
  };
  const hit = svg.querySelector(".chart-hit");
  hit.addEventListener("pointermove", show);
  hit.addEventListener("pointerdown", show);
  hit.addEventListener("pointerleave", hide);
}
