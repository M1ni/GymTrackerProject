// Code for the Training plan page (F7: personalised training plan).
// Your plan comes first. Choosing another one (three questions, or a programme) is folded away below it.
// Showing a plan needs no database, so that also works in preview mode.
// "Use this plan" saves your choice, and the Log page then shows each day's exercises.
// "My workouts" is the workout builder: make your own workout and save it (see saved-workout.js).
import { whenLoggedIn, showNotice } from "./page.js";
import { TrainingPlan, PROGRAMMES, LEGEND_PROGRAMMES } from "./plans.js";
import { downloadCalendar } from "./reminders.js";
import { Exercise } from "./exercise.js";
import { SavedWorkout, targetText, MAX_SETS, MAX_ITEMS } from "./saved-workout.js";
import { escapeHtml, addDays, weekday } from "./format.js";
import { hasHowTo } from "./library.js";
import { openHowTo } from "./howto.js";
import { openSheet } from "./notes-dialog.js";

const form = document.getElementById("plan-form");
const goal = document.getElementById("plan-goal");
const level = document.getElementById("plan-level");
const days = document.getElementById("plan-days");
const result = document.getElementById("plan-result");
const chooser = document.getElementById("plan-choose");

const WEEK = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

let uid = null;
let savedPlan = null; // the plan this user chose, if any
let shownPlan = null; // the plan on the page now (from the form, or a popular programme)
let exercises = []; // this user's exercises, A to Z
let saved = []; // this user's saved workouts, A to Z

// Today's date as "YYYY-MM-DD", using the computer's own time zone
function today() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

// The popular programmes, and the programmes of famous bodybuilders, as buttons
function showProgrammes() {
  fillProgrammeList(document.getElementById("programme-list"), PROGRAMMES);
  fillProgrammeList(document.getElementById("legend-list"), LEGEND_PROGRAMMES);
}

function fillProgrammeList(list, programmes) {
  if (!list) return;
  list.innerHTML = programmes.map((p, i) => `<li>
      <button type="button" class="programme${p === shownPlan ? " chosen" : ""}" data-programme="${i}" aria-pressed="${p === shownPlan}">
        <strong>${escapeHtml(p.name)}</strong>
        <span>${p.howOften()} · ${escapeHtml(p.level)} · ${escapeHtml(p.goal)}</span>
        ${p === savedPlan ? '<span class="plan-saved">✓ Your plan</span>' : ""}
      </button>
    </li>`).join("");
  list.querySelectorAll("button[data-programme]").forEach((button) => {
    button.addEventListener("click", () => {
      showPlan(programmes[Number(button.dataset.programme)]);
      result.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  });
}

// The week strip of a rotation plan: the next two weeks, from its start (or from today)
function rotationStrip(plan) {
  const from = plan.start && plan.start > today() ? plan.start : today();
  const shown = plan.start ? plan : Object.assign(Object.create(TrainingPlan.prototype), plan, { start: from });
  return Array.from({ length: 14 }, (_, i) => {
    const date = addDays(from, i);
    const day = shown.dayOn(date);
    const name = `${weekday(date)} ${Number(date.slice(8))}`;
    return day
      ? `<div class="day train"><strong>${name}</strong>Day ${day.number}<span class="day-title"> · ${day.title}</span></div>`
      : `<div class="day"><strong>${name}</strong>Rest</div>`;
  }).join("");
}

// Shows a plan: the one chosen in the form, unless a programme is given
function showPlan(chosen) {
  const plan = chosen || TrainingPlan.findPlan(goal.value, level.value, days.value);
  shownPlan = plan;
  showProgrammes();
  if (!plan) {
    result.innerHTML = '<p class="muted">No plan matches these choices.</p>';
    return;
  }

  // The week strip: training days in black, rest days in grey
  const strip = plan.every ? rotationStrip(plan) : WEEK.map((day) => {
    const index = plan.schedule.findIndex((d) => d.day === day);
    if (index === -1) {
      return `<div class="day"><strong>${day}</strong>Rest</div>`;
    }
    return `<div class="day train"><strong>${day}</strong>Day ${index + 1} · ${plan.schedule[index].title}</div>`;
  }).join("");

  // One box per training day with its exercises
  const dayBoxes = plan.schedule.map((d, i) => {
    const items = d.exercises
      .map(([name, sets]) => `<li>${hasHowTo(name)
        ? `<button type="button" class="text-button plan-howto" data-howto="${escapeHtml(name)}" aria-label="How to do ${escapeHtml(name)}">${escapeHtml(name)}</button>`
        : `<span>${escapeHtml(name)}</span>`}<span>${sets}</span></li>`)
      .join("");
    const saveDay = uid ? `<button type="button" class="text-button save-day" data-day="${i}">Save as my workout</button>` : "";
    const sheet = `<button type="button" class="text-button sheet-day" data-sheet="${i}">Notes sheet</button>`;
    return `<div class="plan-day"><h3>Day ${i + 1} · ${d.title}</h3><ul class="mini-list">${items}</ul><div class="day-actions">${saveDay}${sheet}</div></div>`;
  }).join("");

  // Use this plan, or (if it is already yours) stop using it
  const useBox = plan === savedPlan
    ? `<div class="plan-use"><p class="plan-saved">✓ This is your plan. Today shows each day's workout.</p>
        <button type="button" id="stop-plan" class="text-button">Stop using it</button></div>
      <div class="plan-remind">
        <label>Remind me at <input type="time" id="remind-time" value="18:00"></label>
        <button type="button" id="remind-plan" class="secondary">Add training days to my calendar</button>
        <p class="muted">A reminder 30 minutes before each workout.</p>
      </div>`
    : `<div class="plan-use"><button type="button" id="use-plan">Use this plan</button>
        <p class="muted">Its exercises are added to your list.</p></div>`;

  const heading = plan.id
    ? `${escapeHtml(plan.name)}`
    : `${plan.goal}, ${plan.level.toLowerCase()}, ${plan.daysPerWeek} days a week`;
  const about = plan.id
    ? `${plan.howOften()} · ${plan.level} · ${plan.goal}. ${plan.tip}`
    : `${plan.name}. ${plan.tip}`;
  result.innerHTML = `
    <p class="plan-label">${plan === savedPlan ? "Your plan" : "Preview"}</p>
    <h2>${heading}</h2>
    <p class="muted" style="margin-top:4px">${escapeHtml(about)}</p>
    <div class="week-strip">${strip}</div>
    <div class="plan-days">${dayBoxes}</div>
    ${useBox}
    <p class="muted" style="margin-top:16px;font-size:13px">Start light. Injured or unwell? Ask a doctor first.</p>`;

  const useButton = document.getElementById("use-plan");
  if (useButton) useButton.addEventListener("click", () => usePlan(plan, useButton));
  result.querySelectorAll("button[data-howto]").forEach((button) => {
    button.addEventListener("click", () => openHowTo(button.dataset.howto));
  });
  const stopButton = document.getElementById("stop-plan");
  if (stopButton) stopButton.addEventListener("click", stopPlan);
  const remindButton = document.getElementById("remind-plan");
  if (remindButton) {
    remindButton.addEventListener("click", () => {
      downloadCalendar(plan, document.getElementById("remind-time").value || "18:00", today());
      showNotice("Saved your training days as a calendar file. Open it to add them to your calendar.", "good");
    });
  }
  result.querySelectorAll("button[data-sheet]").forEach((button) => {
    const i = Number(button.dataset.sheet);
    const day = plan.schedule[i];
    button.addEventListener("click", () =>
      openSheet(`Day ${i + 1} · ${day.title}`, day.exercises.map(([name, target]) => ({ name, target })), exercises));
  });
  result.querySelectorAll("button.save-day").forEach((button) => {
    const number = Number(button.dataset.day) + 1;
    button.addEventListener("click", () => saveDay(plan.schedule[number - 1], number, button));
  });
}

async function usePlan(plan, button) {
  if (!uid) {
    showNotice("Preview mode: Firebase is not set up yet, so nothing is saved.");
    return;
  }
  button.disabled = true;
  try {
    const have = await Exercise.getAll(uid);
    const added = await Exercise.addMissing(uid, plan.exerciseNames(), have);
    await plan.use(uid, today());
    savedPlan = plan;
    updateChooser(chooser.open);
    showPlan(plan);
    const addedText = added.length ? ` ${added.length} of its exercises were added to your list.` : "";
    showNotice(`This is now your plan.${addedText} Today shows each day's workout.`, "good");
  } catch (error) {
    button.disabled = false;
    showNotice("Could not save your plan. Check your internet connection and try again.");
  }
}

async function stopPlan() {
  if (!confirm("Stop using this plan? Your workouts and exercises stay.")) {
    return;
  }
  try {
    await TrainingPlan.stop(uid);
    savedPlan = null;
    updateChooser();
    showPlan(shownPlan);
    showNotice("You are not following a plan now.");
  } catch (error) {
    showNotice("Could not change your plan. Check your internet connection and try again.");
  }
}

form.addEventListener("submit", (event) => {
  event.preventDefault();
  showPlan();
  result.scrollIntoView({ behavior: "smooth", block: "start" });
});

// With a plan, choosing another one is folded away; without one, it is open
function updateChooser(open = !savedPlan) {
  chooser.open = open;
  chooser.querySelector("summary").textContent = savedPlan ? "Choose another plan" : "Choose a plan";
  document.getElementById("subtitle").textContent = savedPlan
    ? `You train ${savedPlan.howOften().toLowerCase()}.`
    : "Answer three questions, or pick a programme.";
}

// ---------- My workouts (the workout builder) ----------

const savedList = document.getElementById("saved-list");
const builderForm = document.getElementById("builder-form");
const builderName = document.getElementById("builder-name");
const builderRows = document.getElementById("builder-rows");
const builderAdd = document.getElementById("builder-add");
const builderEmpty = document.getElementById("builder-empty");
const amountHead = document.getElementById("builder-amount-head");

// The saved workouts, each with its exercises and a Delete button
function showSaved() {
  if (saved.length === 0) {
    savedList.innerHTML = '<li class="muted">No saved workouts yet. Build one below, or save a day from the plan above.</li>';
    return;
  }
  savedList.innerHTML = saved
    .map((w, i) => `<li>
        <div><strong>${escapeHtml(w.name)}</strong>
          <span class="muted">${w.items.map((item) => `${escapeHtml(item.name)} ${escapeHtml(item.target)}`).join(" · ")}</span></div>
        <span class="row-actions">
          <button type="button" class="text-button icon-button" data-sheet="${i}" aria-label="Notes sheet for ${escapeHtml(w.name)}" title="Notes sheet"><svg viewBox="0 0 16 16" aria-hidden="true"><rect x="3" y="2" width="10" height="12" rx="1.5"/><path d="M5.5 5.5h5M5.5 8h5M5.5 10.5h3"/></svg></button>
          <button type="button" class="text-button" data-delete="${i}" aria-label="Delete ${escapeHtml(w.name)}">Delete</button>
        </span>
      </li>`)
    .join("");
  savedList.querySelectorAll("button[data-sheet]").forEach((button) => {
    const workout = saved[Number(button.dataset.sheet)];
    button.addEventListener("click", () => openSheet(workout.name, workout.items, exercises));
  });
  savedList.querySelectorAll("button[data-delete]").forEach((button) => {
    button.addEventListener("click", () => deleteSaved(saved[Number(button.dataset.delete)]));
  });
}

function kindOfChoice(select) {
  const exercise = exercises.find((e) => e.name === select.value);
  return exercise ? exercise.kind : "weights";
}

// What the second number of a row counts: reps, seconds (a plank) or km (a run)
const AMOUNTS = {
  timed: { name: "Seconds", most: 3600, start: 30 },
  distance: { name: "Km", most: 100, start: 5 }
};
const amountFor = (kind) => AMOUNTS[kind] || { name: "Reps", most: 100, start: 10 };

// Numbers the rows again and sets the labels (a timed exercise counts seconds, not reps)
function updateBuilder() {
  const rows = [...builderRows.querySelectorAll("tr")];
  let anyTimed = false;
  let anyDistance = false;
  rows.forEach((row, i) => {
    const kind = kindOfChoice(row.querySelector(".builder-exercise"));
    anyTimed = anyTimed || kind === "timed";
    anyDistance = anyDistance || kind === "distance";
    row.querySelector(".builder-exercise").setAttribute("aria-label", `Exercise ${i + 1}`);
    row.querySelector(".builder-sets").setAttribute("aria-label", `Sets for exercise ${i + 1}`);
    const amount = row.querySelector(".builder-amount");
    amount.setAttribute("aria-label", `${amountFor(kind).name} for exercise ${i + 1}`);
    amount.max = amountFor(kind).most;
  });
  amountHead.textContent = anyDistance ? "Reps, seconds or km" : anyTimed ? "Reps or seconds" : "Reps";
  builderAdd.disabled = rows.length >= MAX_ITEMS || exercises.length === 0;
}

// Adds one exercise row. It starts on the first exercise not in the workout yet.
function addBuilderRow() {
  const used = [...builderRows.querySelectorAll(".builder-exercise")].map((s) => s.value);
  const first = exercises.find((e) => !used.includes(e.name)) || exercises[0];
  const row = document.createElement("tr");
  row.innerHTML = `
    <td><select class="builder-exercise">${exercises
      .map((e) => `<option${e === first ? " selected" : ""}>${escapeHtml(e.name)}</option>`).join("")}</select></td>
    <td><input type="number" class="builder-sets" min="1" max="${MAX_SETS}" value="${first && first.kind === "distance" ? 1 : 3}"></td>
    <td><input type="number" class="builder-amount" min="1" max="100" value="${amountFor(first && first.kind).start}"></td>
    <td><button type="button" class="text-button builder-remove">Remove</button></td>`;
  row.querySelector(".builder-exercise").addEventListener("change", (event) => {
    const amount = row.querySelector(".builder-amount");
    const kind = kindOfChoice(event.target);
    amount.value = amountFor(kind).start;
    if (kind === "distance") row.querySelector(".builder-sets").value = 1;
    updateBuilder();
  });
  row.querySelector(".builder-remove").addEventListener("click", () => {
    row.remove();
    updateBuilder();
  });
  builderRows.appendChild(row);
  updateBuilder();
  return row;
}

function resetBuilder() {
  builderName.value = "";
  builderRows.innerHTML = "";
  builderEmpty.hidden = exercises.length > 0;
  builderForm.querySelector("table").hidden = exercises.length === 0;
  if (exercises.length > 0) addBuilderRow();
  updateBuilder();
}

// The exercises in the builder, or a message if a number is wrong
function builderItems() {
  const items = [];
  for (const [i, row] of [...builderRows.querySelectorAll("tr")].entries()) {
    const name = row.querySelector(".builder-exercise").value;
    const kind = kindOfChoice(row.querySelector(".builder-exercise"));
    const sets = Number(row.querySelector(".builder-sets").value);
    const amount = Number(row.querySelector(".builder-amount").value);
    const most = amountFor(kind).most;
    if (!Number.isInteger(sets) || sets < 1 || sets > MAX_SETS) {
      return { error: `Exercise ${i + 1}: sets must be a whole number from 1 to ${MAX_SETS}.` };
    }
    if (!Number.isInteger(amount) || amount < 1 || amount > most) {
      return { error: `Exercise ${i + 1}: ${amountFor(kind).name.toLowerCase()} must be a whole number from 1 to ${most}.` };
    }
    if (items.some((item) => item.name === name)) {
      return { error: `${name} is in this workout twice.` };
    }
    items.push({ name, target: targetText(sets, amount, kind) });
  }
  return { items };
}

builderAdd.addEventListener("click", () => addBuilderRow().querySelector(".builder-exercise").focus());

builderForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!uid) {
    showNotice("Preview mode: Firebase is not set up yet, so nothing is saved.");
    return;
  }
  const { items, error } = builderItems();
  const problem = error || SavedWorkout.problem(builderName.value, items, saved);
  if (problem) {
    showNotice(problem);
    return;
  }
  const button = builderForm.querySelector('button[type="submit"]');
  button.disabled = true;
  try {
    const workout = await SavedWorkout.add(uid, builderName.value, items);
    saved = [...saved, workout].sort((a, b) => a.name.localeCompare(b.name));
    showSaved();
    resetBuilder();
    showNotice(`Saved ${workout.name}. Start it from More on the Today page.`, "good");
  } catch (err) {
    showNotice("Could not save your workout. Check your internet connection and try again.");
  }
  button.disabled = false;
});

// Saves one day of a ready-made plan as a workout, and adds its exercises to the user's list
async function saveDay(day, number, button) {
  const { name, items } = SavedWorkout.fromPlanDay(day, number);
  const problem = SavedWorkout.problem(name, items, saved);
  if (problem) {
    showNotice(problem);
    return;
  }
  button.disabled = true;
  try {
    const added = await Exercise.addMissing(uid, items.map((i) => i.name), exercises);
    exercises = [...exercises, ...added].sort((a, b) => a.name.localeCompare(b.name));
    const workout = await SavedWorkout.add(uid, name, items);
    saved = [...saved, workout].sort((a, b) => a.name.localeCompare(b.name));
    showSaved();
    if (added.length) resetBuilder();
    showNotice(`Saved ${workout.name} to My workouts. Start it from More on the Today page.`, "good");
  } catch (err) {
    showNotice("Could not save your workout. Check your internet connection and try again.");
  }
  button.disabled = false;
}

async function deleteSaved(workout) {
  if (!confirm(`Delete ${workout.name}? The workouts you logged with it stay in your history.`)) {
    return;
  }
  try {
    await workout.delete(uid);
    saved = saved.filter((w) => w !== workout);
    showSaved();
    showNotice(`Deleted ${workout.name}.`);
  } catch (err) {
    showNotice("Could not delete your workout. Check your internet connection and try again.");
  }
}

showPlan();

// Once we know who is logged in, show their plan if they chose one
// again is true when the page is shown again with newer data: keep the user's choices
whenLoggedIn(async (user, again) => {
  uid = user.uid;
  try {
    [savedPlan, exercises, saved] = await Promise.all([
      TrainingPlan.load(uid),
      Exercise.getAll(uid),
      SavedWorkout.getAll(uid)
    ]);
    showSaved();
    if (!again || builderRows.querySelectorAll("tr").length === 0) resetBuilder();
    if (savedPlan && !savedPlan.id && !again) {
      goal.value = savedPlan.goal;
      level.value = savedPlan.level;
      days.value = String(savedPlan.daysPerWeek);
    }
  } catch (error) {
    document.getElementById("my-workouts").hidden = true; // do not show the sample workout
    showNotice("Could not load your plan. Refresh the page to try again.");
  }
  // Show your own plan, or (when the page is shown again) the one you were looking at
  if (!again) updateChooser();
  showPlan(again ? shownPlan : (savedPlan && savedPlan.id ? savedPlan : undefined));
});
