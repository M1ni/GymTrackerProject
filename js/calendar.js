// The training calendar on the History page: one square per day, a column per week,
// darker on days with more sets (like the activity grid on GitHub).
// As many weeks as fit on the screen, up to a year. Colours come from the CSS (.heat-0 to .heat-4).
import { addDays, weekStart, dayDate } from "./format.js";
import { levels } from "./activity.js";

const CELL = 13;
const STEP = 16; // a square and the gap after it
const LEFT = 30; // room for Mon, Wed, Fri
const TOP = 18; // room for the months
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

const plural = (count, word) => `${count} ${count === 1 ? word : word + "s"}`;

// days: from trainingDays(). onPick(date) runs when a day with a workout is clicked.
// Returns the first date shown and the number of weeks, so the page can say "in the last N weeks".
export function drawCalendar(box, days, today, onPick) {
  const width = Math.max(260, Math.round(box.clientWidth || 600));
  const weeks = Math.max(8, Math.min(53, Math.floor((width - LEFT) / STEP)));
  const first = addDays(weekStart(today), -(weeks - 1) * 7);
  const level = levels(days);
  const height = TOP + 7 * STEP;

  const cells = [];
  const months = [];
  let lastLabel = -3;
  for (let week = 0; week < weeks; week++) {
    const monday = addDays(first, week * 7);
    // The month's name above the first week that starts in it
    const month = Number(monday.slice(5, 7)) - 1;
    const before = week > 0 ? Number(addDays(monday, -7).slice(5, 7)) - 1 : -1;
    if (month !== before && week - lastLabel >= 3 && week < weeks - 1) {
      months.push(`<text class="cal-label" x="${LEFT + week * STEP}" y="11">${MONTHS[month]}</text>`);
      lastLabel = week;
    }
    for (let d = 0; d < 7; d++) {
      const date = addDays(monday, d);
      if (date > today) break;
      const day = days.get(date);
      const classes = [`heat-${day ? level(day.sets) : 0}`];
      if (date === today) classes.push("cal-today");
      cells.push(`<rect class="${classes.join(" ")}" x="${LEFT + week * STEP}" y="${TOP + d * STEP}" width="${CELL}" height="${CELL}" rx="3" data-date="${date}"/>`);
    }
  }
  const dayLabels = [["Mon", 0], ["Wed", 2], ["Fri", 4]]
    .map(([name, d]) => `<text class="cal-label" x="0" y="${TOP + d * STEP + CELL - 2}">${name}</text>`).join("");

  const shown = [...days.keys()].filter((date) => date >= first && date <= today).length;
  box.innerHTML = `<svg class="calendar" viewBox="0 0 ${LEFT + weeks * STEP} ${height}" width="${LEFT + weeks * STEP}" height="${height}"
      role="img" aria-label="Training calendar: ${plural(shown, "workout")} in the last ${weeks} weeks. The list below has every workout.">
      ${months.join("")}${dayLabels}${cells.join("")}
    </svg>
    <div class="chart-tip" hidden></div>`;

  // The tooltip, and a click on a workout day
  const svg = box.querySelector("svg");
  const tip = box.querySelector(".chart-tip");
  svg.addEventListener("pointermove", (event) => {
    const cell = event.target.closest("rect[data-date]");
    if (!cell) {
      tip.hidden = true;
      return;
    }
    const date = cell.dataset.date;
    const day = days.get(date);
    tip.innerHTML = `<span>${dayDate(date)}</span><strong>${day ? `${plural(day.exercises, "exercise")} · ${plural(day.sets, "set")}` : "No workout"}</strong>`;
    tip.hidden = false;
    const boxRect = box.getBoundingClientRect();
    const cellRect = cell.getBoundingClientRect();
    const half = tip.offsetWidth / 2;
    const middle = cellRect.left - boxRect.left + cellRect.width / 2;
    tip.style.left = `${Math.min(Math.max(middle, half), boxRect.width - half)}px`;
    tip.style.top = `${cellRect.top - boxRect.top}px`;
    svg.style.cursor = day ? "pointer" : "default";
  });
  svg.addEventListener("pointerleave", () => { tip.hidden = true; });
  svg.addEventListener("click", (event) => {
    const cell = event.target.closest("rect[data-date]");
    if (cell && days.has(cell.dataset.date)) onPick(cell.dataset.date);
  });
  return { first, weeks };
}
