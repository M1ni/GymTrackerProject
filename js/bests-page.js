// Code for the Progress and bests page (F6, and progress over time).
// The big question it answers: "am I getting stronger?"
import { whenLoggedIn, showNotice } from "./page.js";
import { isConfigured } from "./firebase.js";
import { WorkoutHistory } from "./history.js";
import { Workout, WorkoutSet } from "./workout.js";
import { drawBarbell, platesText, BAR } from "./plates.js";
import { shortDate, dayDate, escapeHtml, bestFigure, kg, timeText, addDays } from "./format.js";
import { METRICS, points, kindOfSets, strengthCheck, SAME, RECENT_DAYS } from "./progress.js";
import { drawLineChart } from "./chart.js";
import { BodyWeight } from "./bodyweight.js";

const top = document.getElementById("top-best");
const list = document.getElementById("bests-body");
const listCard = document.getElementById("other-bests");
const subtitle = document.getElementById("subtitle");

const strengthCard = document.getElementById("strength");
const strengthAnswer = document.getElementById("strength-answer");
const strengthList = document.getElementById("strength-list");

const progressCard = document.getElementById("progress");
const progressExercise = document.getElementById("progress-exercise");
const progressMetrics = document.getElementById("progress-metrics");
const progressAbout = document.getElementById("progress-about");
const progressChart = document.getElementById("progress-chart");
const progressSummary = document.getElementById("progress-summary");
const progressTable = document.getElementById("progress-table");

const weightForm = document.getElementById("body-weight-form");
const weightDate = document.getElementById("body-weight-date");
const weightKg = document.getElementById("body-weight-kg");
const weightLatest = document.getElementById("body-weight-latest");
const weightChart = document.getElementById("body-weight-chart");
const weightSummary = document.getElementById("body-weight-summary");
const weightList = document.getElementById("body-weight-list");

let uid = null;
let history = new WorkoutHistory([]);
let weighIns = []; // body weight, oldest first
let chosenMetric = {}; // the metric picked for each kind, e.g. { weights: "e1rm" }

// Today's date as "YYYY-MM-DD", using the computer's own time zone
function today() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
weightDate.value = today();

const percent = (change) => `${Math.round(Math.abs(change) * 100)}%`;

// A value as text, in the metric's unit: "117.5 kg", "12 reps", "45 s", "5:30 /km", "5.2 km"
function valueText(value, unit) {
  switch (unit) {
    case "kg": return value >= 1000 ? `${Math.round(value).toLocaleString("en-GB")} kg` : `${kg(Math.round(value * 2) / 2)} kg`;
    case "/km": return `${timeText(value)} /km`;
    case "km": return `${kg(value)} km`;
    case "s": return value >= 120 ? timeText(value) : `${Math.round(value)} s`;
    default: return `${Math.round(value)} ${unit}`;
  }
}

// The shorter text on the side of a chart: "120", "5:30", "1.2k"
function axisText(value, unit) {
  if (unit === "/km" || (unit === "s" && value >= 120)) return timeText(value);
  return value >= 10000 ? `${kg(value / 1000)}k` : kg(value);
}

// ---------- Long lists: the first few rows, and a button for the rest ----------

const showingAll = new Set(); // the lists opened with "Show all"

function limitRows(listEl, count, what) {
  const rows = [...listEl.children];
  let button = document.querySelector(`[data-more-for="${listEl.id}"]`);
  if (!button) {
    button = document.createElement("button");
    button.type = "button";
    button.className = "text-button show-more";
    button.dataset.moreFor = listEl.id;
    (listEl.closest("table") || listEl).after(button);
    button.addEventListener("click", () => {
      if (showingAll.has(listEl.id)) showingAll.delete(listEl.id);
      else showingAll.add(listEl.id);
      limitRows(listEl, count, what);
    });
  }
  const all = showingAll.has(listEl.id);
  rows.forEach((row, i) => { row.hidden = !all && i >= count; });
  button.hidden = rows.length <= count;
  button.textContent = all ? "Show fewer" : `Show all ${rows.length} ${what}`;
}

// ---------- Personal bests (the heaviest lift, and the best of every exercise) ----------

// The plates text, or nothing for lighter lifts such as dumbbells (12 kg is not "less than the bar")
// and for exercises without weights (their best is reps or seconds)
function platesFor(best) {
  return best.weight >= BAR ? platesText(best.weight) : "";
}

function renderBests() {
  const bests = history.getPersonalBests();
  const count = history.workouts.length;
  subtitle.textContent = `Your best set for each exercise, from ${count} ${count === 1 ? "workout" : "workouts"}`;

  if (bests.length === 0) {
    top.innerHTML = '<div><h2>No personal bests yet</h2><p class="muted" style="margin-top:4px"><a href="log.html">Log a workout</a> and your heaviest lift for each exercise will show here.</p></div>';
    listCard.hidden = true;
    return;
  }

  // The heaviest lift of all gets the big card (or the first best, if nothing used weights)
  const first = bests.find((b) => b.weight) || bests[0];
  top.innerHTML = `<div>
      <h2>${first.weight ? "Heaviest lift" : "Best set"}</h2>
      <p class="muted" style="margin:4px 0 16px">${escapeHtml(first.exerciseName)} on ${dayDate(first.date)}</p>
      <span class="figure">${bestFigure(first)}</span>
      ${platesFor(first) ? `<p class="muted" style="margin-top:8px">${platesFor(first)} on a 20 kg bar</p>` : ""}
    </div>
    ${first.weight ? drawBarbell(first.weight) : ""}`;

  // Every other exercise goes in the list below
  const others = bests.filter((b) => b !== first);
  listCard.hidden = others.length === 0;
  list.innerHTML = others.map((b) => `<tr class="best">
      <td class="exercise"><strong>${escapeHtml(b.exerciseName)}</strong><span>${shortDate(b.date)}</span></td>
      <td class="barbell-cell">${b.weight ? drawBarbell(b.weight) : ""}</td>
      <td class="right"><span class="figure">${bestFigure(b)}</span><span class="plates-text">${platesFor(b)}</span></td>
    </tr>`).join("");
  limitRows(list, 6, "exercises");
}

// ---------- Am I getting stronger? ----------

function renderStrength() {
  strengthCard.hidden = history.workouts.length === 0;
  if (history.workouts.length === 0) return;
  const check = strengthCheck(history, today());
  const total = check.results.length;

  if (total === 0) {
    const recent = history.workouts.some((w) => w.date >= addDays(today(), -RECENT_DAYS + 1));
    strengthAnswer.innerHTML = recent
      ? "<strong>Too early to tell.</strong> Keep logging: this compares your last 4 weeks with the 4 before."
      : "<strong>Not sure:</strong> no workouts in the last 4 weeks.";
    strengthList.innerHTML = "";
    return;
  }

  const { stronger, weaker, same } = check;
  let answer;
  if (stronger === total) {
    answer = `<strong>Yes!</strong> You are stronger in ${total === 1 ? "the exercise" : `all ${total} exercises`} you did in the last 4 weeks.`;
  } else if (stronger > weaker) {
    answer = `<strong>Yes.</strong> You are stronger in ${stronger} of ${total} exercises.`;
  } else if (weaker > stronger) {
    answer = `<strong>Not right now.</strong> You are weaker in ${weaker} of ${total} exercises. A hard week or a break does this; it comes back.`;
  } else {
    answer = `<strong>About the same.</strong> ${stronger} stronger, ${weaker} weaker, ${same} the same.`;
  }
  strengthAnswer.innerHTML = answer;

  strengthList.innerHTML = check.results.map((r) => {
    const way = r.change > SAME ? "up" : r.change < -SAME ? "down" : "same";
    const words = { up: `${r.metric.better === "down" ? "faster" : "up"} ${percent(r.change)}`, down: `${r.metric.better === "down" ? "slower" : "down"} ${percent(r.change)}`, same: "the same" }[way];
    const arrow = { up: "▲", down: "▼", same: "●" }[way];
    return `<li>
        <button type="button" class="text-button" data-show="${escapeHtml(r.name)}">${escapeHtml(r.name)}</button>
        <span class="num"><span class="muted">${r.metric.name} ${valueText(r.before, r.metric.unit)} → ${valueText(r.now, r.metric.unit)}</span>
        <span class="change ${way}"><span aria-hidden="true">${arrow}</span> ${words}</span></span>
      </li>`;
  }).join("");
  limitRows(strengthList, 3, "exercises");
  strengthList.querySelectorAll("button[data-show]").forEach((button) => {
    button.addEventListener("click", () => {
      progressExercise.value = button.dataset.show;
      renderProgress();
      progressCard.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  });
}

// ---------- Progress of one exercise, as a chart ----------

// The exercises done, the most often done first (that is the one people want to see)
function exercisesDone() {
  const days = new Map();
  history.workouts.forEach((w) => {
    new Set(w.sets.map((s) => s.exerciseName)).forEach((name) => days.set(name, (days.get(name) || 0) + 1));
  });
  return [...days].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([name]) => name);
}

function fillProgressExercises() {
  const names = exercisesDone();
  progressCard.hidden = names.length === 0;
  const chosen = progressExercise.value;
  progressExercise.innerHTML = names.map((n) => `<option value="${escapeHtml(n)}">${escapeHtml(n)}</option>`).join("");
  if (names.includes(chosen)) progressExercise.value = chosen;
}

function renderProgress() {
  const name = progressExercise.value;
  if (!name) return;
  const sets = history.setsFor(name);
  const kind = kindOfSets(sets);
  const metrics = METRICS[kind];
  const metric = metrics.find((m) => m.id === chosenMetric[kind]) || metrics[0];

  progressMetrics.innerHTML = metrics.map((m) =>
    `<button type="button" data-metric="${m.id}" aria-pressed="${m === metric}">${m.name}</button>`).join("");
  progressMetrics.querySelectorAll("button").forEach((button) => {
    button.addEventListener("click", () => {
      chosenMetric[kind] = button.dataset.metric;
      renderProgress();
    });
  });
  progressAbout.textContent = metric.about;

  const chartPoints = points(sets, metric);
  const text = (v) => valueText(v, metric.unit);
  if (chartPoints.length === 0) {
    progressChart.innerHTML = `<p class="muted chart-empty">${kind === "distance" ? "Write a time with your runs to see your pace." : "Nothing to show for this yet."}</p>`;
    progressSummary.textContent = "";
    progressTable.innerHTML = "";
    return;
  }
  drawLineChart(progressChart, chartPoints, {
    format: text,
    axis: (v) => axisText(v, metric.unit),
    label: `${metric.name} of ${name}, ${chartPoints.length} workouts`
  });

  const first = chartPoints[0];
  const last = chartPoints[chartPoints.length - 1];
  if (chartPoints.length < 2) {
    progressSummary.textContent = `One workout so far (${text(first.value)}). Do ${name} on another day to see a line.`;
  } else {
    const change = (last.value - first.value) / first.value;
    const better = metric.better === "down" ? change < -SAME : change > SAME;
    const worse = metric.better === "down" ? change > SAME : change < -SAME;
    const word = better ? "better" : worse ? "worse" : "about the same";
    progressSummary.innerHTML = `${metric.name}: ${text(first.value)} on ${shortDate(first.date)} → <strong>${text(last.value)}</strong> on ${shortDate(last.date)}
      <span class="change ${better ? "up" : worse ? "down" : "same"}">${word === "about the same" ? word : `${percent(change)} ${word}`}</span>`;
  }
  progressTable.innerHTML = chartPoints.slice().reverse()
    .map((p) => `<tr><td>${dayDate(p.date)}</td><td class="right num">${text(p.value)}</td></tr>`).join("");
}

progressExercise.addEventListener("change", renderProgress);

// ---------- Body weight ----------

function renderBodyWeight() {
  if (weighIns.length === 0) {
    weightLatest.textContent = "";
    weightChart.innerHTML = '<p class="muted chart-empty">Weigh yourself (best in the morning) and save it here. After a few days you will see a line.</p>';
    weightSummary.textContent = "";
    weightList.innerHTML = "";
    return;
  }
  const last = weighIns[weighIns.length - 1];
  weightLatest.textContent = `${kg(last.kg)} kg on ${dayDate(last.date)}`;
  const chartPoints = weighIns.map((w) => ({ date: w.date, value: w.kg }));
  drawLineChart(weightChart, chartPoints, {
    format: (v) => `${kg(v)} kg`,
    axis: (v) => kg(v),
    label: `Body weight, ${weighIns.length} weigh-ins`
  });

  // The change over about a month (or since the first weigh-in)
  const monthAgo = addDays(last.date, -30);
  const before = weighIns.filter((w) => w.date <= monthAgo).pop() || weighIns[0];
  if (before === last) {
    weightSummary.textContent = "Save your weight again on another day to see the change.";
  } else {
    const change = Math.round((last.kg - before.kg) * 10) / 10;
    weightSummary.innerHTML = `${change === 0 ? "No change" : `<strong>${change > 0 ? "+" : "−"}${kg(Math.abs(change))} kg</strong>`} since ${dayDate(before.date)}`;
  }
  weightList.innerHTML = weighIns.slice().reverse().map((w) => `<li>
      <span>${dayDate(w.date)}</span>
      <span class="num">${kg(w.kg)} kg <button type="button" class="text-button" data-delete="${w.date}" aria-label="Delete ${dayDate(w.date)}">Delete</button></span>
    </li>`).join("");
  weightList.querySelectorAll("button[data-delete]").forEach((button) => {
    button.addEventListener("click", () => deleteWeighIn(weighIns.find((w) => w.date === button.dataset.delete)));
  });
}

weightForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!uid) {
    showNotice("Preview mode: Firebase is not set up yet, so nothing is saved.");
    return;
  }
  const date = weightDate.value;
  const number = Number(weightKg.value);
  const problem = BodyWeight.problem(date, number);
  if (problem) {
    showNotice(problem);
    return;
  }
  const button = weightForm.querySelector("button");
  button.disabled = true;
  try {
    const saved = await BodyWeight.save(uid, date, number);
    weighIns = weighIns.filter((w) => w.date !== date).concat(saved).sort((a, b) => a.date.localeCompare(b.date));
    weightKg.value = "";
    renderBodyWeight();
    showNotice(`Saved your weight: ${kg(number)} kg on ${dayDate(date)}.`, "good");
  } catch (error) {
    showNotice("Could not save your weight. Check your internet connection and try again.");
  }
  button.disabled = false;
});

async function deleteWeighIn(weighIn) {
  if (!weighIn || !confirm(`Delete your weight on ${dayDate(weighIn.date)}?`)) return;
  try {
    await weighIn.delete(uid);
    weighIns = weighIns.filter((w) => w !== weighIn);
    renderBodyWeight();
  } catch (error) {
    showNotice("Could not delete it. Check your internet connection and try again.");
  }
}

// ---------- Start ----------

function renderAll() {
  renderBests();
  renderStrength();
  fillProgressExercises();
  renderProgress();
}

// The charts fit the width of the screen, so they are drawn again when it changes
let resizing = null;
let lastWidth = window.innerWidth;
window.addEventListener("resize", () => {
  if (window.innerWidth === lastWidth) return; // phones fire this when the address bar hides
  lastWidth = window.innerWidth;
  clearTimeout(resizing);
  resizing = setTimeout(() => {
    renderProgress();
    renderBodyWeight();
  }, 150);
});

// again is true when the page is shown again with newer data
whenLoggedIn(async (user, again) => {
  uid = user.uid;
  if (!again) {
    top.innerHTML = '<p class="muted">Loading your personal bests…</p>';
    listCard.hidden = true;
    strengthCard.hidden = true;
    progressCard.hidden = true;
  }
  // Body weight is loaded on its own, so the bests still show if it cannot be loaded
  const weights = BodyWeight.getAll(uid);
  // Handled below; this stops Safari reporting it as an error while the workouts are still loading
  weights.catch(() => {});
  try {
    history = await WorkoutHistory.load(uid);
    renderAll();
  } catch (error) {
    top.innerHTML = '<p class="muted">Could not load your personal bests. Refresh the page to try again.</p>';
  }
  try {
    weighIns = await weights;
    renderBodyWeight();
  } catch (error) {
    weightChart.innerHTML = '<p class="muted chart-empty">Could not load your body weight. Refresh the page to try again.</p>';
  }
});

// Preview mode: made-up workouts over the last 10 weeks, so the charts can be seen
if (!isConfigured) {
  const day = (n) => addDays(today(), -n);
  const workouts = [];
  for (let week = 0; week < 10; week++) {
    const squat = 80 + week * 2.5;
    workouts.push(new Workout(null, day(70 - week * 7), [
      new WorkoutSet("Squat", 5, squat), new WorkoutSet("Squat", 5, squat), new WorkoutSet("Squat", 5, squat),
      new WorkoutSet("Bench press", 8, 55 + Math.floor(week / 2) * 2.5), new WorkoutSet("Bench press", 8, 55 + Math.floor(week / 2) * 2.5)
    ]));
    workouts.push(new Workout(null, day(67 - week * 7), [
      new WorkoutSet("Deadlift", 5, 100 + week * 5),
      new WorkoutSet("Pull-ups", 6 + Math.floor(week / 3), 0),
      new WorkoutSet("Running", null, 0, Math.round(5 * (340 - week * 4)), 5)
    ]));
  }
  history = new WorkoutHistory([]);
  workouts.forEach((w) => history.add(w));
  weighIns = Array.from({ length: 10 }, (_, i) => new BodyWeight(day(63 - i * 7), Math.round((84 - i * 0.35 + (i % 3) * 0.2) * 10) / 10));
  renderStrength();
  fillProgressExercises();
  renderProgress();
  renderBodyWeight();
}
