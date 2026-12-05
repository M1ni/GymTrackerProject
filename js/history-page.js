// Code for the History page (F4: view, fix and delete past workouts, F5: search).
import { whenLoggedIn, showNotice } from "./page.js";
import { isConfigured } from "./firebase.js";
import { WorkoutHistory } from "./history.js";
import { WorkoutSet } from "./workout.js";
import { drawBarbell, MAX_WEIGHT } from "./plates.js";
import { kg, shortDate, dayName, weekStart, weekTitle, describeSets, groupByExercise, heaviest, volume, escapeHtml, timeText, parseTime } from "./format.js";
import { trainingDays, weekStreak, longestWeekStreak } from "./activity.js";
import { drawCalendar } from "./calendar.js";

const list = document.getElementById("workout-list");
const subtitle = document.getElementById("subtitle");
const searchBox = document.getElementById("search-box");
const calendarCard = document.getElementById("calendar");
const calendarBox = document.getElementById("calendar-box");
const calendarStreak = document.getElementById("calendar-streak");
const calendarSummary = document.getElementById("calendar-summary");

let uid = null;
let history = new WorkoutHistory([]);
let editing = null; // the workout being changed, if any

const plural = (count, word) => `${count} ${count === 1 ? word : word + "s"}`;

// For a workout without weights: the km run (or ridden, rowed…), if any
function distanceHtml(sets) {
  const total = sets.reduce((sum, s) => sum + (s.distance || 0), 0);
  return total ? `<span class="num">Distance <strong>${Math.round(total * 100) / 100} km</strong></span>` : '<span class="num">No weights</span>';
}

// The HTML for one workout
function workoutHtml(workout, index) {
  if (workout === editing) {
    return editHtml(workout, index);
  }
  const lifts = groupByExercise(workout.sets)
    .map((g) => `<li>${escapeHtml(g.name)} <span>${describeSets(g.sets)}</span></li>`)
    .join("");
  const top = heaviest(workout.sets);
  const topHtml = top
    ? `${drawBarbell(top)}<span class="num">Heaviest set <strong>${kg(top)} kg</strong></span>`
    : distanceHtml(workout.sets);
  return `<article class="workout" id="day-${workout.date}">
    <div class="workout-date"><strong>${shortDate(workout.date)}</strong><span>${dayName(workout.date)}</span></div>
    <ul class="workout-lifts">${lifts}</ul>
    <div class="workout-top">${topHtml}</div>
    <div class="workout-side">
      <span class="num">${plural(workout.sets.length, "set")}<br>${volume(workout.sets)} kg total</span>
      <span class="workout-actions">
        <button class="text-button" data-edit="${index}">Edit</button>
        <button class="text-button" data-delete="${index}">Delete</button>
      </span>
    </div>
  </article>`;
}

// The HTML for a workout being changed: every set gets its own weight and reps box
// (or seconds, for timed exercises like a plank).
function editHtml(workout, index) {
  const anyTimed = workout.sets.some((s) => s.seconds !== null);
  const anyDistance = workout.sets.some((s) => s.distance != null);
  const rows = groupByExercise(workout.sets).map((group) => group.sets.map((set, i) => {
    const label = `${escapeHtml(group.name)} set ${i + 1}`;
    const timed = set.seconds !== null;
    if (set.distance != null) {
      // A run: the km, and the time as minutes:seconds
      return `<tr data-set="${workout.sets.indexOf(set)}">
      <td class="edit-name">${i === 0 ? `<strong>${escapeHtml(group.name)}</strong>` : ""}<span>Set ${i + 1}</span></td>
      <td><input type="number" class="weight distance" min="0.01" max="300" step="any" value="${set.distance}" required aria-label="Distance in km for ${label}"></td>
      <td><input type="text" class="amount time" value="${set.seconds ? timeText(set.seconds) : ""}" placeholder="mm:ss" pattern="\\d+(:\\d{1,2}){0,2}" aria-label="Time for ${label}, minutes:seconds"></td>
      <td class="right"><button type="button" class="text-button" data-remove-set data-label="${label}" aria-label="Remove ${label}">Remove</button></td>
    </tr>`;
    }
    const amountBox = timed
      ? `<input type="number" class="amount seconds" min="1" max="3600" value="${set.seconds}" required aria-label="Seconds for ${label}">`
      : `<input type="number" class="amount reps" min="1" max="100" value="${set.reps}" required aria-label="Reps for ${label}">`;
    return `<tr data-set="${workout.sets.indexOf(set)}">
      <td class="edit-name">${i === 0 ? `<strong>${escapeHtml(group.name)}</strong>` : ""}<span>${set.warmup ? "Warm-up" : `Set ${i + 1}`}</span></td>
      <td><input type="number" class="weight" min="0" max="${MAX_WEIGHT}" step="any" value="${set.weight}" required aria-label="Weight in kg for ${label}"></td>
      <td>${amountBox}</td>
      <td class="right"><button type="button" class="text-button" data-remove-set data-label="${label}" aria-label="Remove ${label}">Remove</button></td>
    </tr>`;
  }).join("")).join("");

  return `<article class="workout editing">
    <div class="workout-date"><strong>${shortDate(workout.date)}</strong><span>${dayName(workout.date)}</span></div>
    <form class="edit-form" data-index="${index}">
      <table class="sets edit-sets">
        <thead><tr><th>Exercise</th><th>${anyDistance ? "Kg or km" : "Weight (kg)"}</th><th>${anyDistance ? "Amount or time" : anyTimed ? "Reps or seconds" : "Reps"}</th><th><span class="visually-hidden">Remove</span></th></tr></thead>
        <tbody>${rows}</tbody>
      </table>
      <div class="edit-foot">
        <button type="button" class="secondary" data-cancel>Cancel</button>
        <button type="submit">Save changes</button>
      </div>
    </form>
  </article>`;
}

// Today's date as "YYYY-MM-DD", using the computer's own time zone
function today() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

// ---------- The training calendar ----------

function drawTrainingCalendar(workouts) {
  calendarCard.hidden = workouts.length === 0;
  if (workouts.length === 0) return;
  const days = trainingDays(workouts);
  const now = today();
  const { first, weeks } = drawCalendar(calendarBox, days, now, showDay);
  const dates = [...days.keys()];
  const shown = dates.filter((date) => date >= first).length;
  calendarSummary.textContent = `${plural(shown, "workout")} in the last ${weeks} weeks`;
  const streak = weekStreak(dates, now);
  const longest = longestWeekStreak(dates);
  calendarStreak.textContent = streak
    ? `${plural(streak, "week")} in a row${longest > streak ? ` · best ${longest}` : ""}`
    : `Best: ${plural(longest, "week")} in a row`;
}

// A click on a day in the calendar: show that workout in the list
function showDay(date) {
  if (searchBox.value || editing) {
    searchBox.value = "";
    editing = null;
    render();
  }
  const article = document.getElementById(`day-${date}`);
  if (!article) return;
  article.scrollIntoView({ behavior: "smooth", block: "center" });
  article.classList.remove("flash");
  void article.offsetWidth; // starts the highlight again if the same day is clicked twice
  article.classList.add("flash");
}

let lastWidth = 0;
window.addEventListener("resize", () => {
  if (calendarBox.clientWidth === lastWidth) return;
  lastWidth = calendarBox.clientWidth;
  if (isConfigured) drawTrainingCalendar(history.workouts);
  else drawSampleCalendar();
});

function render() {
  drawTrainingCalendar(history.workouts);
  const query = searchBox.value.trim();
  const workouts = query ? history.search(query) : history.workouts;
  const total = history.workouts.length;

  if (query) {
    subtitle.textContent = `${workouts.length} of ${total} workouts match "${query}"`;
  } else {
    subtitle.textContent = plural(total, "workout");
  }

  if (total === 0) {
    list.innerHTML = '<section class="card"><p class="muted">No workouts yet. <a href="log.html">Log your first workout</a> and it will show here.</p></section>';
    return;
  }
  if (workouts.length === 0) {
    list.innerHTML = '<section class="card"><p class="muted">No workouts match your search. Try an exercise name, a day such as "friday", or a date such as "13 nov".</p></section>';
    return;
  }

  // Group the workouts by week (newest week first)
  const weeks = [];
  workouts.forEach((workout, index) => {
    const monday = weekStart(workout.date);
    let week = weeks.find((w) => w.monday === monday);
    if (!week) {
      week = { monday: monday, workouts: [], html: [] };
      weeks.push(week);
    }
    week.workouts.push(workout);
    week.html.push(workoutHtml(workout, index));
  });

  list.innerHTML = weeks.map((week) => `<section class="card week">
    <div class="week-head">
      <h2>${weekTitle(week.monday)}</h2>
      <span class="num">${plural(week.workouts.length, "workout")} · ${volume(week.workouts.flatMap((w) => w.sets))} kg</span>
    </div>
    ${week.html.join("")}
  </section>`).join("");

  list.querySelectorAll("button[data-delete]").forEach((button) => {
    const workout = workouts[Number(button.dataset.delete)];
    button.addEventListener("click", () => deleteWorkout(workout));
  });
  list.querySelectorAll("button[data-edit]").forEach((button) => {
    const workout = workouts[Number(button.dataset.edit)];
    button.addEventListener("click", () => startEditing(workout));
  });
  list.querySelectorAll(".edit-form").forEach((editForm) => {
    setUpEditForm(editForm, workouts[Number(editForm.dataset.index)]);
  });
}

async function deleteWorkout(workout) {
  if (!confirm(`Delete your workout from ${shortDate(workout.date)}? This cannot be undone.`)) {
    return false;
  }
  try {
    await workout.delete(uid);
    history.remove(workout);
    if (editing === workout) editing = null;
    render();
    return true;
  } catch (error) {
    showNotice("Could not delete the workout. Check your internet connection and try again.");
    return false;
  }
}

// ---------- Fixing a mistake ----------

function startEditing(workout) {
  editing = workout;
  render();
  const firstBox = list.querySelector(".editing input");
  if (firstBox) firstBox.focus();
}

function setUpEditForm(editForm, workout) {
  // Remove marks a set to be taken out when you save. Press Undo to keep it after all.
  editForm.querySelectorAll("button[data-remove-set]").forEach((button) => {
    button.addEventListener("click", () => {
      const row = button.closest("tr");
      const removed = row.classList.toggle("removed");
      row.querySelectorAll("input").forEach((input) => { input.disabled = removed; });
      button.textContent = removed ? "Undo" : "Remove";
      // Screen readers read the label, so it changes too
      button.setAttribute("aria-label", `${removed ? "Undo removing" : "Remove"} ${button.dataset.label}`);
    });
  });

  editForm.querySelector("button[data-cancel]").addEventListener("click", () => {
    editing = null;
    render();
  });

  // The browser checks the boxes first (weight 0 to 500, reps 1 to 100), like on the Log page
  editForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    const sets = [...editForm.querySelectorAll("tbody tr:not(.removed)")].map((row) => {
      const original = workout.sets[Number(row.dataset.set)];
      const warm = Boolean(original.warmup); // a warm-up stays a warm-up
      if (original.distance != null) {
        const time = row.querySelector(".amount").value.trim();
        return new WorkoutSet(original.exerciseName, null, 0, time ? parseTime(time) : null, Number(row.querySelector(".weight").value), warm);
      }
      const weight = Number(row.querySelector(".weight").value);
      const amount = Number(row.querySelector(".amount").value);
      return original.seconds !== null
        ? new WorkoutSet(original.exerciseName, null, weight, amount, null, warm)
        : new WorkoutSet(original.exerciseName, amount, weight, null, null, warm);
    });

    // Every set removed: that is the same as deleting the workout
    if (sets.length === 0) {
      await deleteWorkout(workout);
      return;
    }

    const saveButton = editForm.querySelector('button[type="submit"]');
    saveButton.disabled = true;
    try {
      await workout.saveChanges(uid, sets);
      editing = null;
      render();
      showNotice(`Saved your changes to ${shortDate(workout.date)}.`, "good");
    } catch (error) {
      saveButton.disabled = false;
      showNotice("Could not save your changes. Check your internet connection and try again.");
    }
  });
}

// F5: search as you type
searchBox.addEventListener("input", () => {
  if (isConfigured) {
    render();
  } else {
    filterSample();
  }
});

// Preview mode: search the sample workouts already on the page
function filterSample() {
  const words = searchBox.value.toLowerCase().split(/\s+/).filter((w) => w !== "");
  let shown = 0;
  list.querySelectorAll(".week").forEach((week) => {
    let shownInWeek = 0;
    week.querySelectorAll(".workout").forEach((article) => {
      const match = words.every((word) => article.textContent.toLowerCase().includes(word));
      article.hidden = !match;
      if (match) shownInWeek++;
    });
    week.hidden = shownInWeek === 0;
    shown = shown + shownInWeek;
  });
  subtitle.textContent = words.length ? `${shown} of 5 sample workouts match "${searchBox.value.trim()}"` : "5 workouts in the last two weeks";
}

// Preview mode: the calendar of the sample workouts on the page
function drawSampleCalendar() {
  const sample = [["2026-11-02", 6], ["2026-11-04", 6], ["2026-11-06", 6], ["2026-11-09", 6], ["2026-11-11", 6], ["2026-11-13", 9]];
  drawTrainingCalendar(sample.map(([date, count]) => ({ date, sets: Array.from({ length: count }, (_, i) => ({ exerciseName: `Lift ${i % 3}`, reps: 8, weight: 50 })) })));
}
if (!isConfigured) drawSampleCalendar();

// again is true when the page is shown again with newer data
whenLoggedIn(async (user, again) => {
  uid = user.uid;
  if (!again) {
    list.innerHTML = '<section class="card"><p class="muted">Loading your workouts…</p></section>';
    calendarCard.hidden = true;
  }
  try {
    history = await WorkoutHistory.load(uid);
    // The Edit link on the Log page opens a workout ready to change, e.g. history.html#edit-2026-11-13
    const link = location.hash.match(/^#edit-(\d{4}-\d{2}-\d{2})$/);
    if (again && editing) {
      editing = history.onDate(editing.date) || null; // keep the same workout open
    } else if (link) {
      editing = history.onDate(link[1]) || null;
      window.history.replaceState(null, "", "history.html");
    }
    render();
    if (editing) {
      list.querySelector(".editing").scrollIntoView({ block: "center" });
    }
  } catch (error) {
    list.innerHTML = '<section class="card"><p class="muted">Could not load your workouts. Refresh the page to try again.</p></section>';
    calendarCard.hidden = true;
  }
});
