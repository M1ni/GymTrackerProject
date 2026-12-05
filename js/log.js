// Code for the Today page (log.html, F3: log a workout).
// The main way to train is workout mode (session.js), started with the big button at the top.
// Logging sets by hand, and past workouts, is folded away below it. A new account is first
// asked two questions to get a plan (onboarding.js).
import { whenLoggedIn, showNotice } from "./page.js";
import { isConfigured } from "./firebase.js";
import { Exercise, COMMON_EXERCISES, kindOf, tidyName } from "./exercise.js";
import { Workout, WorkoutSet } from "./workout.js";
import { WorkoutHistory, bestOf, bestField } from "./history.js";
import { TrainingPlan } from "./plans.js";
import { SavedWorkout } from "./saved-workout.js";
import { hasHowTo } from "./library.js";
import { openHowTo } from "./howto.js";
import { openSheet, openImport, savedSummary } from "./notes-dialog.js";
import { drawBarbell, platesText, MAX_WEIGHT } from "./plates.js";
import { kg, dayDate, dayName, addDays, heaviest, volume, describeSets, groupByExercise, escapeHtml, setText, bestText, bestFigure, weekStart, parseTime, paceText } from "./format.js";
import { weekStreak, agoText } from "./activity.js";
import { suggestion } from "./coach.js";
import { openSession, sessionClock } from "./session.js";
import { recapToday } from "./recap.js";
import { addDemoData } from "./demo.js";
import { openDemoPicker } from "./demo-dialog.js";
import { showOnboarding, onboardingDone } from "./onboarding.js";

const MAX_REPS = 100;
const MAX_SECONDS = 3600;
const MAX_KM = 300;

const form = document.getElementById("workout-form");
const exerciseSelect = document.getElementById("workout-exercise");
const dateInput = document.getElementById("workout-date");
const setsBody = document.getElementById("sets-body");
const addSetButton = document.getElementById("add-set");
const summary = document.getElementById("set-summary");
const saveButton = form.querySelector('button[type="submit"]');
const weightHead = document.getElementById("weight-head");
const amountHead = document.getElementById("amount-head");
const platesHead = document.getElementById("plates-head");
const emptyStart = document.getElementById("empty-start");
const addCommonButton = document.getElementById("add-common");
const newButton = document.getElementById("new-exercise-button");
const howToButton = document.getElementById("howto-button");
const newRow = document.getElementById("new-exercise");
const newName = document.getElementById("new-exercise-name");
const newKind = document.getElementById("new-exercise-kind");
const newAdd = document.getElementById("new-exercise-add");
const newCancel = document.getElementById("new-exercise-cancel");
const todayCard = document.getElementById("today-card");
const todayTitle = document.getElementById("today-title");
const todayList = document.getElementById("today-list");
const todayTotal = document.getElementById("today-total");
const todayEdit = document.getElementById("today-edit");
const planCard = document.getElementById("plan-today");
const planTitle = document.getElementById("plan-title");
const planNote = document.getElementById("plan-note");
const planList = document.getElementById("plan-list");
const planWeek = document.getElementById("plan-week");
const sidePanels = document.getElementById("side-panels");
const savedCard = document.getElementById("saved-today");
const savedSelect = document.getElementById("saved-select");
const savedItems = document.getElementById("saved-items");
const onboardingCard = document.getElementById("onboarding");
const heroCard = document.getElementById("today-hero");
const quickLog = document.getElementById("quick-log");
const moreMenu = document.getElementById("more-menu");
const moreSaved = document.getElementById("more-saved");
const planSheetButton = document.getElementById("plan-sheet");
const hero = {
  date: document.getElementById("hero-date"),
  title: document.getElementById("hero-title"),
  note: document.getElementById("hero-note"),
  start: document.getElementById("hero-start"),
  progress: document.getElementById("hero-progress"),
  week: document.getElementById("hero-week"),
  stats: document.getElementById("hero-stats")
};

let uid = null;
let exercises = []; // this user's exercises, A to Z
let history = new WorkoutHistory([]);
let plan = null; // the training plan the user chose, if any
let savedWorkouts = []; // the workouts this user built and saved (workout builder)

// Today's date as "YYYY-MM-DD", using the computer's own time zone
function today() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
dateInput.value = today();

// The chosen exercise, and its kind: "weights", "bodyweight", "timed" or "distance"
function chosenExercise() {
  return exercises.find((e) => e.name === exerciseSelect.value);
}

function chosenKind() {
  const exercise = chosenExercise();
  return exercise ? exercise.kind : "weights";
}

// ---------- The exercise list ----------

function fillExerciseList(choose) {
  if (exercises.length === 0) {
    exerciseSelect.innerHTML = '<option value="">No exercises yet</option>';
  } else {
    exerciseSelect.innerHTML = exercises
      // value= keeps the name exactly as saved (without it the browser squashes double spaces)
      .map((e) => `<option value="${escapeHtml(e.name)}">${escapeHtml(e.name)}</option>`)
      .join("");
    if (choose) {
      exerciseSelect.value = choose;
    }
  }
  emptyStart.hidden = exercises.length > 0;
}

function addToList(exercise) {
  exercises.push(exercise);
  exercises.sort((a, b) => a.name.localeCompare(b.name));
}

// When another exercise is chosen, the table and the side panels change with it
function exerciseChanged() {
  updateColumns();
  updateSidePanels();
  updateHowTo();
  updateCoachTip();
}

// ---------- What to try today (see coach.js) ----------

// The plan's target for an exercise today, e.g. "3 × 8–12", or "" if the plan does not have it
function targetFor(name) {
  const lists = [shownDay ? shownDay.exercises : []];
  const saved = savedWorkouts.find((w) => w.id === savedSelect.value);
  if (saved) lists.push(saved.items.map((item) => [item.name, item.target]));
  const found = lists.flat().find(([n]) => n.toLowerCase() === name.toLowerCase());
  return found ? found[1] : "";
}

function coachFor(name) {
  const exercise = exercises.find((e) => e.name === name);
  if (!exercise) return null;
  return suggestion(history.setsFor(exercise.name), exercise.kind, targetFor(exercise.name), dateInput.value || today());
}

function updateCoachTip() {
  const tip = document.getElementById("coach-tip");
  const advice = uid ? coachFor(exerciseSelect.value) : null;
  tip.hidden = !advice;
  if (advice) tip.textContent = advice.text;
}

// "How to" shows the animation and steps for the chosen exercise, if the library has it
function updateHowTo() {
  const exercise = chosenExercise();
  howToButton.hidden = !exercise || !hasHowTo(exercise.name, exercise.libraryId);
}

howToButton.addEventListener("click", () => {
  const exercise = chosenExercise();
  if (exercise) {
    openHowTo(exercise.name, exercise.libraryId);
  } else if (exerciseSelect.value) {
    openHowTo(exerciseSelect.value); // preview mode: the sample exercises
  }
});

exerciseSelect.addEventListener("change", () => {
  if (uid) exerciseChanged();
});

// ---------- The sets table ----------

// The table changes with the kind of exercise: timed ones (like a plank) count seconds,
// bodyweight ones only need a weight if you add some, and only weights show the plates.
// Distance ones (like a run) use the same two boxes for the km and the time, and show the pace.
function updateColumns() {
  const kind = chosenKind();
  const heads = {
    weights: ["Weight (kg)", "Reps", "Plates"],
    bodyweight: ["Extra kg", "Reps", ""],
    timed: ["Extra kg", "Seconds", ""],
    distance: ["Distance (km)", "Time (mm:ss)", "Pace"]
  }[kind] || ["Weight (kg)", "Reps", "Plates"];
  [weightHead.textContent, amountHead.textContent, platesHead.textContent] = heads;
  setsBody.querySelectorAll("tr").forEach((row, i) => {
    labelRow(row, i + 1);
    updateRow(row);
  });
  updateSummary();
}

// The labels screen readers read, and the highest number allowed, for one row
function labelRow(row, number) {
  const kind = chosenKind();
  const weight = row.querySelector(".weight");
  const amount = row.querySelector(".reps");
  if (kind === "distance") {
    // A time like 27:30 does not fit in a number box
    weight.setAttribute("aria-label", `Distance in km for set ${number}`);
    weight.placeholder = "5";
    weight.max = MAX_KM;
    if (amount.type !== "text") amount.type = "text";
    amount.setAttribute("aria-label", `Time for set ${number}, minutes:seconds`);
    amount.placeholder = "27:30";
    amount.removeAttribute("max");
    return;
  }
  if (amount.type !== "number") amount.type = "number";
  amount.placeholder = "";
  weight.max = MAX_WEIGHT;
  weight.setAttribute("aria-label", `${kind === "weights" ? "Weight in kg" : "Extra kg"} for set ${number}`);
  weight.placeholder = kind === "weights" ? "" : "0";
  amount.setAttribute("aria-label", `${kind === "timed" ? "Seconds" : "Reps"} for set ${number}`);
  amount.max = kind === "timed" ? MAX_SECONDS : MAX_REPS;
}

// Redraws the plates for one row of the table.
function updateRow(row) {
  const weight = Number(row.querySelector(".weight").value);
  if (chosenKind() === "distance") {
    // The pace, e.g. 5 km in 27:30 -> 5:30 /km
    row.querySelector(".plates").innerHTML = "";
    row.querySelector(".plates-text").textContent = paceText(weight, parseTime(row.querySelector(".reps").value));
    return;
  }
  const showPlates = chosenKind() === "weights";
  row.querySelector(".plates").innerHTML = showPlates ? drawBarbell(weight) : "";
  row.querySelector(".plates-text").textContent = showPlates && weight ? platesText(weight) : "";
}

// Shows "3 sets · 22 reps" (or "3 sets · 90 s") under the table.
function updateSummary() {
  const rows = setsBody.querySelectorAll("tr");
  let total = 0;
  if (chosenKind() === "distance") {
    rows.forEach((row) => {
      total = total + Number(row.querySelector(".weight").value || 0);
    });
    summary.textContent = `${rows.length} ${rows.length === 1 ? "set" : "sets"} · ${Math.round(total * 100) / 100} km`;
    return;
  }
  rows.forEach((row) => {
    total = total + Number(row.querySelector(".reps").value || 0);
  });
  summary.textContent = `${rows.length} ${rows.length === 1 ? "set" : "sets"} · ${total} ${chosenKind() === "timed" ? "s" : "reps"}`;
}

// Adds a row, copying the weight from the row above.
function addSet() {
  const last = setsBody.lastElementChild;
  const row = last.cloneNode(true);
  const number = setsBody.children.length + 1;
  row.querySelector(".set-number").textContent = number;
  row.querySelector(".weight").value = last.querySelector(".weight").value;
  row.querySelector(".reps").value = "";
  labelRow(row, number);
  setsBody.appendChild(row);
  updateRow(row);
  updateSummary();
  return row;
}

// Goes back to one empty set (after saving).
function resetSets() {
  while (setsBody.children.length > 1) {
    setsBody.lastElementChild.remove();
  }
  const row = setsBody.firstElementChild;
  row.querySelector(".weight").value = "";
  row.querySelector(".reps").value = "";
  updateRow(row);
  updateSummary();
}

// True if something has been typed in the table and not saved yet
function hasTypedSets() {
  return [...setsBody.querySelectorAll("input")].some((input) => input.value !== "");
}

addSetButton.addEventListener("click", () => {
  addSet().querySelector(".reps").focus();
});

setsBody.addEventListener("input", (event) => {
  updateRow(event.target.closest("tr"));
  updateSummary();
});

// ---------- Adding an exercise without leaving the page ----------

let kindPicked = false; // true once the user picks the kind themselves

newButton.addEventListener("click", () => {
  newRow.hidden = !newRow.hidden;
  if (!newRow.hidden) {
    newName.value = "";
    newKind.value = "weights";
    kindPicked = false;
    newName.focus();
  }
});

newCancel.addEventListener("click", () => {
  newRow.hidden = true;
});

// Suggests the kind from the name, e.g. "Plank" is timed (until you pick one yourself)
newName.addEventListener("input", () => {
  if (!kindPicked) newKind.value = kindOf(newName.value);
});

newKind.addEventListener("change", () => {
  kindPicked = true;
});

// Enter in the name box adds the exercise (it does not save the workout)
newName.addEventListener("keydown", (event) => {
  if (event.key === "Enter") {
    event.preventDefault();
    addNewExercise();
  }
});

newAdd.addEventListener("click", addNewExercise);

async function addNewExercise() {
  const name = tidyName(newName.value);
  if (!name) {
    newName.focus();
    return;
  }
  if (!uid) {
    showNotice("Preview mode: Firebase is not set up yet, so nothing is saved.");
    return;
  }
  const same = exercises.find((e) => e.name.toLowerCase() === name.toLowerCase());
  if (same) {
    fillExerciseList(same.name);
    exerciseChanged();
    newRow.hidden = true;
    showNotice(`${same.name} is already in your list, so it is picked.`);
    return;
  }

  newAdd.disabled = true;
  try {
    const exercise = await Exercise.add(uid, name, newKind.value);
    addToList(exercise);
    fillExerciseList(exercise.name);
    exerciseChanged();
    newRow.hidden = true;
    showNotice(`Added ${name}. Fill in your sets below.`, "good");
  } catch (error) {
    showNotice("Could not add the exercise. Check your internet connection and try again.");
  }
  newAdd.disabled = false;
}

// A new account can add the common exercises in one click
addCommonButton.addEventListener("click", async () => {
  if (!uid) {
    showNotice("Preview mode: Firebase is not set up yet, so nothing is saved.");
    return;
  }
  addCommonButton.disabled = true;
  try {
    const added = await Exercise.addMissing(uid, COMMON_EXERCISES, exercises);
    added.forEach(addToList);
    fillExerciseList();
    exerciseChanged();
    showNotice(`Added ${added.length} common exercises. Pick one and log your first set.`, "good");
  } catch (error) {
    showNotice("Could not add the exercises. Check your internet connection and try again.");
  }
  addCommonButton.disabled = false;
});

// An empty account can be filled with sample workouts, to look around or to show GymTrack.
// answers: the choices from the first questions, if any, to start "make your own" from.
function addDemo(button, answers = {}) {
  if (!uid) {
    showNotice("Preview mode: Firebase is not set up yet, so nothing is saved.");
    return;
  }
  openDemoPicker(answers, async (options) => {
    button.disabled = true;
    showNotice("Adding the sample workouts…");
    try {
      await addDemoData(uid, today(), exercises, options);
      window.location.reload();
    } catch (error) {
      button.disabled = false;
      showNotice("Could not add the sample workouts. Check your internet connection and try again.");
    }
  });
}

document.getElementById("add-demo").addEventListener("click", (event) => addDemo(event.target));

// ---------- The side panels: last time and best ----------

function updateSidePanels() {
  const name = exerciseSelect.value;
  const lastTitle = document.getElementById("last-time-title");
  const lastList = document.getElementById("last-time-list");
  const sets = history.setsFor(name); // newest first

  if (sets.length === 0) {
    lastTitle.textContent = `You have not logged ${name || "this exercise"} yet.`;
    lastList.innerHTML = "";
    document.getElementById("best-title").textContent = "Best";
    document.getElementById("best-figure").innerHTML = '–';
    document.getElementById("best-barbell").innerHTML = drawBarbell(0);
    document.getElementById("best-date").textContent = "Your best shows here after your first workout.";
    document.getElementById("best-history").innerHTML = "";
    return;
  }

  // Last time: the sets from the most recent workout with this exercise
  const lastDate = sets[0].date;
  const lastSets = sets.filter((s) => s.date === lastDate);
  lastTitle.textContent = `${name} on ${dayDate(lastDate)}`;
  lastList.innerHTML = lastSets
    .map((s, i) => `<li><span>Set ${i + 1}</span><span>${setText(s)}</span></li>`)
    .join("");

  // Best: the best set ever (the heaviest, or the most reps or longest time
  // for exercises without weights), and the best of each of the last 3 workouts
  const best = bestOf(sets);
  const lifted = bestField(best) === "weight";
  document.getElementById("best-title").textContent = `Best ${name.toLowerCase()}`;
  document.getElementById("best-figure").innerHTML = bestFigure(best);
  document.getElementById("best-barbell").innerHTML = lifted ? drawBarbell(best.weight) : "";
  document.getElementById("best-date").textContent =
    `${lifted ? "Lifted" : "Done"} on ${dayDate(best.date)}. ${lifted ? "Heaviest" : "Best"} set of each recent workout:`;
  const dates = [...new Set(sets.map((s) => s.date))].slice(0, 3);
  document.getElementById("best-history").innerHTML = dates
    .map((date) => `<li><span>${dayDate(date)}</span><span>${bestText(bestOf(sets.filter((s) => s.date === date)))}</span></li>`)
    .join("");
}

// ---------- Your plan for the day, and your saved workouts ----------

// Fills a list with exercises to tap, e.g. [["Squat", "3 × 5"], ...], with a tick on
// the ones already logged on that date. Tapping one fills in its sets.
function fillPickList(list, exercisesToDo, date) {
  const workout = history.onDate(date);
  const isDone = (name) => Boolean(workout && workout.sets.some((s) => s.exerciseName.toLowerCase() === name.toLowerCase()));
  list.innerHTML = exercisesToDo
    .map(([name, target], i) => `<li class="${isDone(name) ? "done" : ""}">
        <button type="button" class="text-button" data-pick="${i}">${escapeHtml(name)}</button>
        <span>${escapeHtml(target)}${isDone(name) ? " · done ✓" : ""}</span>
      </li>`)
    .join("");
  list.querySelectorAll("button[data-pick]").forEach((button) => {
    const [name, target] = exercisesToDo[Number(button.dataset.pick)];
    button.addEventListener("click", () => pickFromPlan(name, target));
  });
}

// Updates both cards: the plan's day and the saved workout
function updatePlanCard() {
  showPlanDay();
  updateSavedCard();
  updateHero();
  updateCoachTip();
}

// My workouts: pick a saved workout, then tap its exercises like the plan's
function updateSavedCard() {
  savedCard.hidden = savedWorkouts.length === 0;
  if (savedWorkouts.length === 0) {
    return;
  }
  const chosen = savedSelect.value;
  savedSelect.innerHTML = savedWorkouts.map((w) => `<option value="${escapeHtml(w.id)}">${escapeHtml(w.name)}</option>`).join("");
  if (savedWorkouts.some((w) => w.id === chosen)) savedSelect.value = chosen;
  const workout = savedWorkouts.find((w) => w.id === savedSelect.value);
  fillPickList(savedItems, workout.items.map((item) => [item.name, item.target]), dateInput.value || today());
}

savedSelect.addEventListener("change", updateSavedCard);

// ---------- Notes: a sheet to fill in on your phone, and reading it back ----------

// The plan's day (or the saved workout) as a sheet for the phone's Notes app
planSheetButton.addEventListener("click", () => {
  if (!shownDay) return;
  openSheet(`Day ${shownDay.number} · ${shownDay.title}`,
    shownDay.exercises.map(([name, target]) => ({ name, target })), exercises, dateInput.value || today());
});

document.getElementById("saved-sheet").addEventListener("click", () => {
  const workout = savedWorkouts.find((w) => w.id === savedSelect.value);
  if (workout) openSheet(workout.name, workout.items, exercises, dateInput.value || today());
});

// A filled-in sheet (pasted, or from a screenshot): each exercise is saved like "Save workout" does
document.getElementById("import-notes").addEventListener("click", () => {
  if (!uid) {
    showNotice("Preview mode: Firebase is not set up yet, so nothing is saved.");
    return;
  }
  openImport(exercises, async (date, found) => {
    const summary = savedSummary(found);
    for (const { sets } of found) {
      const workout = new Workout(null, date, [...sets]); // a copy: the day's list grows as more are added
      await workout.save(uid);
      history.add(workout);
    }
    dateInput.value = date;
    showNotice(`Imported ${summary} from your notes.`, "good");
    updateToday();
    updateSidePanels();
    updatePlanCard();
  });
});

let shownDay = null; // the plan's day shown in the card (for its notes sheet)

function showPlanDay() {
  planCard.hidden = !plan;
  if (!plan) {
    return;
  }
  const date = dateInput.value || today();
  let day = plan.dayOn(date);
  if (day) {
    planTitle.textContent = `${date === today() ? "Today" : dayDate(date)}: Day ${day.number} · ${day.title}`;
    planNote.textContent = "Tap an exercise to fill in its sets.";
  } else {
    day = plan.nextDay(date);
    planTitle.textContent = date === today() ? "Rest day today" : `${dayDate(date)} is a rest day`;
    planNote.textContent = `Next: ${dayDate(day.date)}, Day ${day.number} · ${day.title}. Training anyway? Tap an exercise.`;
  }

  // For today, the Today card at the top already says which day it is and how the week goes,
  // so the card's own title and week line are only kept for screen readers
  const isToday = date === today();
  const heading = document.getElementById("plan-heading");
  heading.hidden = !isToday;
  heading.textContent = plan.dayOn(date) ? "Today's exercises" : "Next workout";
  planTitle.classList.toggle("visually-hidden", isToday);
  planWeek.classList.toggle("visually-hidden", weekStart(date) === weekStart(today()));

  // A tick on the exercises already logged that day
  shownDay = day;
  fillPickList(planList, day.exercises, date);

  // Workouts this week, out of the plan's days per week
  const monday = weekStart(date);
  const count = history.workouts.filter((w) => weekStart(w.date) === monday).length;
  planWeek.textContent = plan.every
    ? `${plan.howOften()}: one workout, then rest. This week: ${count} ${count === 1 ? "workout" : "workouts"}.`
    : `This week: ${count} of ${plan.daysPerWeek} workouts`;
}

// Picks an exercise from the plan (or a saved workout) and fills in its sets: "3 × 10" makes 3 rows of 10 reps,
// with the weight you lifted last time.
async function pickFromPlan(name, target) {
  if (hasTypedSets() && !confirm(`Start ${name}? The sets you typed are not saved yet.`)) {
    return;
  }
  let exercise = exercises.find((e) => e.name.toLowerCase() === name.toLowerCase());
  if (!exercise) {
    try {
      exercise = await Exercise.add(uid, name, kindOf(name));
      addToList(exercise);
    } catch (error) {
      showNotice("Could not add the exercise. Check your internet connection and try again.");
      return;
    }
  }
  fillExerciseList(exercise.name);
  exerciseChanged();

  const match = target.match(/^(\d+) × (\d+)?/);
  const count = match ? Number(match[1]) : 1;
  const amount = match && match[2] ? match[2] : "";
  const sets = history.setsFor(exercise.name);
  const lastWeight = sets.length ? heaviest(sets.filter((s) => s.date === sets[0].date)) : 0;

  resetSets();
  const first = setsBody.firstElementChild;
  if (exercise.kind === "distance") {
    // "1 × 5 km": the km go in the first box, and you write the time
    first.querySelector(".weight").value = amount;
    for (let i = 1; i < count; i++) addSet();
    setsBody.querySelectorAll("tr").forEach(updateRow);
    updateSummary();
    first.querySelector(amount ? ".reps" : ".weight").focus();
    return;
  }
  first.querySelector(".weight").value = lastWeight ? kg(lastWeight) : "";
  first.querySelector(".reps").value = amount;
  for (let i = 1; i < count; i++) {
    addSet().querySelector(".reps").value = amount;
  }
  setsBody.querySelectorAll("tr").forEach(updateRow);
  updateSummary();
  const needsWeight = exercise.kind === "weights" && !lastWeight;
  first.querySelector(needsWeight ? ".weight" : ".reps").focus();
}

// ---------- Today: what to do, and how the week is going ----------

const plural = (count, word) => `${count} ${count === 1 ? word : word + "s"}`;
let heroAction = null; // what the big button does now

function doneToday(name) {
  const workout = history.onDate(today());
  return Boolean(workout && workout.sets.some((s) => s.exerciseName.toLowerCase() === name.toLowerCase()));
}

function updateHero() {
  const now = today();
  const long = new Date(now + "T12:00:00");
  hero.date.textContent = `${dayName(now)} ${long.getDate()} ${long.toLocaleString("en-GB", { month: "long" })}`;
  const logged = history.onDate(now);
  const loggedNames = logged ? new Set(logged.sets.map((s) => s.exerciseName.toLowerCase())).size : 0;
  const planDay = plan ? plan.dayOn(now) : null;
  hero.progress.hidden = true;
  hero.start.hidden = false;
  hero.start.className = "";

  if (planDay) {
    // A training day: how far along you are, and the next exercise to do
    const total = planDay.exercises.length;
    const next = planDay.exercises.find(([name]) => !doneToday(name));
    const done = total - planDay.exercises.filter(([name]) => !doneToday(name)).length;
    hero.title.textContent = `Day ${planDay.number} · ${planDay.title}`;
    hero.progress.hidden = done === 0;
    hero.progress.setAttribute("aria-valuemax", total);
    hero.progress.setAttribute("aria-valuenow", done);
    hero.progress.firstElementChild.style.width = `${Math.round((done / total) * 100)}%`;
    if (!next) {
      hero.note.textContent = `All ${plural(total, "exercise")} done. Great work, rest well!`;
      hero.start.hidden = true;
    } else if (done === 0) {
      hero.note.textContent = `${plural(total, "exercise")} today: ${planDay.exercises.map(([name]) => name).join(", ")}.`;
      hero.start.textContent = "Start workout";
    } else {
      hero.note.textContent = `${done} of ${plural(total, "exercise")} done. Next: ${next[0]}.`;
      hero.start.textContent = "Continue workout";
    }
    heroAction = () => startSession(`Day ${planDay.number} · ${planDay.title}`, planDay.exercises);
  } else if (plan) {
    // A rest day in the plan
    const nextDay = plan.nextDay(now);
    hero.title.textContent = loggedNames ? "Rest day, but you trained" : "Rest day";
    hero.note.textContent = nextDay
      ? `Recovery is when you get stronger. Next: ${dayDate(nextDay.date)}, Day ${nextDay.number} · ${nextDay.title}.`
      : "Recovery is when you get stronger.";
    hero.start.textContent = "Train anyway";
    hero.start.className = "secondary";
    hero.start.hidden = exercises.length === 0;
    heroAction = () => startSession("Extra workout", []);
  } else {
    // No plan: just log what you do
    hero.title.textContent = loggedNames ? "Training today" : "Ready to train?";
    hero.note.textContent = loggedNames
      ? `${plural(loggedNames, "exercise")} and ${plural(logged.sets.length, "set")} so far.`
      : exercises.length
        ? "Start a workout and add exercises as you go. Or choose a plan, and GymTrack tells you what to do each day."
        : "Add some exercises first, or choose a plan: its exercises are added for you.";
    hero.start.textContent = loggedNames ? "Keep training" : "Start a workout";
    hero.start.hidden = exercises.length === 0;
    heroAction = () => startSession("Workout", []);
  }

  // A workout already going today (workout mode was closed, or the page reloaded): pick it up again
  const clock = uid ? sessionClock(uid, now) : null;
  if (clock) {
    hero.start.hidden = false;
    hero.start.className = "";
    hero.start.textContent = `Resume workout · ${clock}`;
    heroAction = () => startSession("Workout", []);
  }

  // This week, Monday to Sunday: the days you trained, and the days the plan has
  const monday = weekStart(now);
  hero.week.innerHTML = Array.from({ length: 7 }, (_, i) => {
    const date = addDays(monday, i);
    const trained = Boolean(history.onDate(date));
    const planned = Boolean(plan && plan.dayOn(date));
    const classes = [trained && "trained", planned && "planned", date === now && "today", date < now && "past"].filter(Boolean).join(" ");
    const state = trained ? "trained" : planned ? (date < now ? "planned, missed" : "planned") : "rest";
    return `<li class="${classes}" title="${dayDate(date)}: ${state}"><span aria-hidden="true">${dayName(date)[0]}</span><b aria-hidden="true">${Number(date.slice(8))}</b><span class="visually-hidden">${dayDate(date)}: ${state}</span></li>`;
  }).join("");

  // The numbers: this week, weeks in a row, and the last workout
  const dates = history.workouts.map((w) => w.date).filter((date) => date <= now);
  const count = dates.filter((date) => date >= monday).length;
  const lastDate = dates.sort().at(-1);
  const streak = weekStreak(dates, now);
  hero.stats.innerHTML = `
    <div><dt>This week</dt><dd>${plan && !plan.every ? `${count} of ${plan.daysPerWeek}` : plural(count, "workout")}</dd></div>
    <div><dt>Streak</dt><dd>${streak ? plural(streak, "week") : "—"}</dd></div>
    <div><dt>Last workout</dt><dd>${lastDate ? agoText(lastDate, now) : "None yet"}</dd></div>`;
  updateRecap();
  updateMoreMenu();
}

// Workout mode (session.js): one exercise at a time, set by set, with a rest timer
function startSession(title, list) {
  if (!uid) {
    showNotice("Preview mode: Firebase is not set up yet, so nothing is saved.");
    return;
  }
  openSession({
    uid,
    history,
    exercises,
    async addExercise(name, kind) {
      const exercise = await Exercise.add(uid, name, kind);
      addToList(exercise);
      fillExerciseList(exerciseSelect.value);
      return exercise;
    },
    onChange() {
      updateSidePanels();
      updateToday();
      updatePlanCard();
    }
  }, title, list.map(([name, target]) => ({ name, target })), today());
}

document.getElementById("saved-start").addEventListener("click", () => {
  const workout = savedWorkouts.find((w) => w.id === savedSelect.value);
  if (workout) startSession(workout.name, workout.items.map((item) => [item.name, item.target]));
});

// ---------- Last week (or month) in review ----------

function updateRecap() {
  const card = document.getElementById("recap");
  const recap = uid ? recapToday(history, today()) : null;
  let hidden = "";
  try {
    hidden = localStorage.getItem("gymtrack-recap-hidden") || "";
  } catch (error) {
    // no storage: the card just shows
  }
  card.hidden = !recap || hidden === `${recap.start}:${recap.end}`;
  if (card.hidden) return;
  const change = (now, before) => {
    if (!before) return "";
    const diff = before ? Math.round(((now - before) / before) * 100) : 0;
    if (!diff) return '<span class="change same">same as before</span>';
    return `<span class="change ${diff > 0 ? "up" : "down"}">${diff > 0 ? "▲" : "▼"} ${Math.abs(diff)}%</span>`;
  };
  const { now, before } = recap;
  document.getElementById("recap-title").textContent = recap.label;
  document.getElementById("recap-numbers").innerHTML = `
    <div><dt>Workouts</dt><dd>${now.workouts} ${change(now.workouts, before && before.workouts)}</dd></div>
    <div><dt>Sets</dt><dd>${now.sets} ${change(now.sets, before && before.sets)}</dd></div>
    <div><dt>Lifted</dt><dd>${now.kg.toLocaleString("en-GB")} kg ${change(now.kg, before && before.kg)}</dd></div>`;
  document.getElementById("recap-bests").innerHTML = recap.bests.length
    ? `🏆 ${recap.bests.length === 1 ? "A new best" : `${recap.bests.length} new bests`}: ${recap.bests.map((b) => `${escapeHtml(b.name)} ${escapeHtml(b.text)}`).join(", ")}`
    : before ? "No new bests this time. Keep going, they come in waves." : "";
  document.getElementById("recap-close").onclick = () => {
    try {
      localStorage.setItem("gymtrack-recap-hidden", `${recap.start}:${recap.end}`);
    } catch (error) {
      // no storage
    }
    card.hidden = true;
  };
}

hero.start.addEventListener("click", async () => {
  if (!heroAction) return;
  if (dateInput.value !== today()) {
    dateInput.value = today();
    dateInput.dispatchEvent(new Event("change"));
  }
  await heroAction();
});

// ---------- More: everything besides the big button ----------

// Your saved workouts (to start one), and the notes sheet of the plan's day
function updateMoreMenu() {
  moreSaved.hidden = savedWorkouts.length === 0;
  moreSaved.innerHTML = savedWorkouts
    .map((w, i) => `<button type="button" data-start-saved="${i}">Start “${escapeHtml(w.name)}”</button>`)
    .join("");
  moreSaved.querySelectorAll("button[data-start-saved]").forEach((button) => {
    const workout = savedWorkouts[Number(button.dataset.startSaved)];
    button.addEventListener("click", () => startSession(workout.name, workout.items.map((item) => [item.name, item.target])));
  });
  planSheetButton.hidden = !shownDay;
  if (shownDay) {
    const isToday = plan && plan.dayOn(dateInput.value || today());
    planSheetButton.textContent = `${isToday ? "Today's" : "Next"} workout as a notes sheet`;
  }
}

// The menu closes after a choice, and when you tap anywhere else
moreMenu.addEventListener("click", (event) => {
  if (event.target.closest(".more-list button, .more-list a")) moreMenu.open = false;
});
document.addEventListener("click", (event) => {
  if (moreMenu.open && !moreMenu.contains(event.target)) moreMenu.open = false;
});
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && moreMenu.open) {
    moreMenu.open = false;
    moreMenu.querySelector("summary").focus();
  }
});

// ---------- Logging by hand: folded away, and open next time once you open it ----------

const QUICK_LOG = "gymtrack-quick-log";
try {
  quickLog.open = localStorage.getItem(QUICK_LOG) === "open";
} catch (error) {
  // no storage: it starts folded
}
quickLog.addEventListener("toggle", () => {
  try {
    localStorage.setItem(QUICK_LOG, quickLog.open ? "open" : "closed");
  } catch (error) {
    // no storage
  }
});

document.getElementById("log-past").addEventListener("click", () => {
  quickLog.open = true;
  form.scrollIntoView({ behavior: "smooth", block: "start" });
  dateInput.focus({ preventScroll: true });
});

// ---------- A new account: two questions to get a plan ----------

// Which parts of the page show: the questions for a new account, or the usual Today page
function updateLayout() {
  const asking = !onboardingCard.hidden;
  heroCard.hidden = asking;
  quickLog.hidden = asking;
  emptyStart.hidden = asking || exercises.length > 0;
  if (asking) document.getElementById("recap").hidden = true;
}

function startOnboarding() {
  showOnboarding(onboardingCard, {
    uid,
    today: today(),
    exercises,
    onPlan(chosen, added) {
      plan = chosen;
      added.forEach(addToList);
      fillExerciseList();
      exerciseChanged();
    },
    onFinish(start) {
      updateLayout();
      updateToday();
      updatePlanCard();
      if (start) hero.start.click();
    },
    onDemo: addDemo,
    onError: (text) => showNotice(text)
  });
  updateLayout();
}

// ---------- Today so far ----------

// Shows everything logged on the chosen date, so you can see the whole session.
function updateToday() {
  updateHero();
  const date = dateInput.value;
  const workout = date ? history.onDate(date) : undefined;
  todayTitle.textContent = !date || date === today() ? "Today so far" : `Workout on ${dayDate(date)}`;
  todayEdit.hidden = !workout;
  if (!workout) {
    todayList.innerHTML = '<li class="muted">Nothing logged yet. Each exercise you save shows here.</li>';
    todayTotal.textContent = "";
    return;
  }

  // The Edit link opens this workout in History, ready to fix a set
  todayEdit.href = `history.html#edit-${date}`;
  const groups = groupByExercise(workout.sets);
  todayList.innerHTML = groups
    .map((g, i) => `<li>
        <span>${escapeHtml(g.name)}</span>
        <span>${describeSets(g.sets)} <button type="button" class="text-button" data-remove="${i}">Remove</button></span>
      </li>`)
    .join("");
  const count = workout.sets.length;
  todayTotal.textContent = `${count} ${count === 1 ? "set" : "sets"} · ${volume(workout.sets)} kg lifted`;

  todayList.querySelectorAll("button[data-remove]").forEach((button) => {
    const name = groups[Number(button.dataset.remove)].name;
    button.addEventListener("click", () => removeExercise(workout, name));
  });
}

// Takes one exercise out of the workout, e.g. when it was saved by mistake.
async function removeExercise(workout, name) {
  if (!confirm(`Remove ${name} from this workout? This cannot be undone.`)) {
    return;
  }
  const left = workout.sets.filter((s) => s.exerciseName !== name);
  try {
    if (left.length === 0) {
      await workout.delete(uid);
      history.remove(workout);
    } else {
      await workout.saveChanges(uid, left);
    }
    showNotice(`Removed ${name} from the workout.`);
    updateToday();
    updateSidePanels();
    updatePlanCard();
  } catch (error) {
    showNotice("Could not remove it. Check your internet connection and try again.");
  }
}

dateInput.addEventListener("change", () => {
  if (uid) {
    updateToday();
    updatePlanCard();
  }
});

// ---------- Saving ----------

// "Saved: 3 sets of Squat." and, when it beats your best, "New personal best: 100 kg, up from 97.5 kg!"
function savedMessage(name, sets, before) {
  const saved = `Saved: ${sets.length} ${sets.length === 1 ? "set" : "sets"} of ${name}.`;
  if (before.length > 0) {
    const oldBest = bestOf(before);
    const newBest = bestOf([...before, ...sets.map((s) => ({ ...s, date: dateInput.value }))]);
    const field = bestField(newBest);
    if (field === bestField(oldBest) && newBest[field] > oldBest[field]) {
      return `${saved} New personal best: ${bestText(newBest)}, up from ${bestText(oldBest)}!`;
    }
  }
  return `${saved} Pick another exercise to keep going.`;
}

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!uid) {
    showNotice("Preview mode: Firebase is not set up yet, so this workout was not saved.");
    return;
  }
  if (!exerciseSelect.value) {
    showNotice("Add an exercise first: press + New, or add the common exercises.");
    return;
  }

  const kind = chosenKind();
  if (kind === "distance") {
    await saveDistance();
    return;
  }

  // Stop typing mistakes such as 9085 kg or 600 reps from being saved
  const maxAmount = kind === "timed" ? MAX_SECONDS : MAX_REPS;
  const rows = [...setsBody.querySelectorAll("tr")];
  const tooBig = rows.some((row) =>
    Number(row.querySelector(".weight").value) > MAX_WEIGHT || Number(row.querySelector(".reps").value) > maxAmount
  );
  if (tooBig) {
    showNotice(`Please check your sets: the weight must be ${MAX_WEIGHT} kg or less, and ${kind === "timed" ? `the time ${MAX_SECONDS} seconds` : `reps ${MAX_REPS}`} or less.`);
    return;
  }

  // A set needs reps (or seconds). For exercises with weights it also needs a weight;
  // for bodyweight and timed ones an empty weight means no extra weight.
  const name = exerciseSelect.value;
  const sets = [];
  rows.forEach((row) => {
    const weightText = row.querySelector(".weight").value;
    const weight = Number(weightText);
    const amount = Number(row.querySelector(".reps").value);
    if (amount > 0 && weight >= 0 && (weightText !== "" || kind !== "weights")) {
      sets.push(kind === "timed" ? new WorkoutSet(name, null, weight, amount) : new WorkoutSet(name, amount, weight));
    }
  });
  if (sets.length === 0) {
    showNotice(kind === "weights"
      ? "Fill in the weight and reps for at least one set."
      : `Fill in the ${kind === "timed" ? "seconds" : "reps"} for at least one set.`);
    return;
  }

  await saveSets(name, sets);
});

// A run, a ride or a row: the km, and the time if one was written (e.g. 27:30)
async function saveDistance() {
  const name = exerciseSelect.value;
  const sets = [];
  let problem = "";
  [...setsBody.querySelectorAll("tr")].forEach((row, i) => {
    const distanceText = row.querySelector(".weight").value;
    const timeText = row.querySelector(".reps").value.trim();
    if (distanceText === "" && timeText === "") return; // an empty row is left out
    const distance = Number(distanceText);
    const seconds = timeText ? parseTime(timeText) : null;
    if (!(distance > 0) || distance > MAX_KM) {
      problem = problem || `Set ${i + 1}: the distance must be more than 0 and at most ${MAX_KM} km.`;
    } else if (timeText && !seconds) {
      problem = problem || `Set ${i + 1}: write the time as minutes:seconds, e.g. 27:30 (or 1:05:00).`;
    } else {
      sets.push(new WorkoutSet(name, null, 0, seconds, distance));
    }
  });
  if (!problem && sets.length === 0) problem = "Fill in the distance (and the time, if you like) for at least one set.";
  if (problem) {
    showNotice(problem);
    return;
  }
  await saveSets(name, sets);
}

// Saves the sets of one exercise, and says if they beat your best
async function saveSets(name, sets) {
  // The sets before this workout, to see if it is a new personal best
  const before = history.setsFor(name);

  saveButton.disabled = true;
  try {
    const workout = new Workout(null, dateInput.value, sets);
    await workout.save(uid);
    history.add(workout);
    showNotice(savedMessage(name, sets, before), "good");
    resetSets();
    updateSidePanels();
    updateToday();
    updatePlanCard();
  } catch (error) {
    showNotice("Could not save the workout. Check your internet connection and try again.");
  }
  saveButton.disabled = false;
}

// ---------- Start ----------

// again is true when the page is shown again with newer data: keep what was typed
whenLoggedIn(async (user, again) => {
  uid = user.uid;
  if (!again) resetSets();
  try {
    [exercises, history, plan, savedWorkouts] = await Promise.all([
      Exercise.getAll(uid),
      WorkoutHistory.load(uid),
      TrainingPlan.load(uid),
      SavedWorkout.getAll(uid)
    ]);
    fillExerciseList(again ? exerciseSelect.value : undefined);
    exerciseChanged();
    updateToday();
    updatePlanCard();
    // A new account (nothing saved yet) is asked two questions first
    if (!again && !plan && exercises.length === 0 && history.workouts.length === 0 && !onboardingDone(uid)) {
      startOnboarding();
    }
  } catch (error) {
    // Hide the sample data in the page, and say what happened
    planCard.hidden = true;
    savedCard.hidden = true;
    hero.title.textContent = "Today";
    hero.note.textContent = "";
    [hero.start, hero.progress, hero.week, hero.stats].forEach((part) => { part.hidden = true; });
    todayCard.hidden = true;
    sidePanels.hidden = true;
    exerciseSelect.innerHTML = '<option value="">Could not load your exercises</option>';
    showNotice("Could not load your exercises. Refresh the page to try again.");
  }
});

// In preview mode, fill in three example sets so the page can be seen working.
if (!isConfigured) {
  const first = setsBody.querySelector("tr");
  first.querySelector(".weight").value = 60;
  first.querySelector(".reps").value = 8;
  addSet().querySelector(".reps").value = 8;
  addSet().querySelector(".reps").value = 6;
}

setsBody.querySelectorAll("tr").forEach(updateRow);
updateSummary();
