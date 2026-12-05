// Unit tests: the parts of GymTrack that do not need a browser.
// Run with: npm run test:unit   (from the tests folder)
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";

import * as format from "../js/format.js";
import * as plates from "../js/plates.js";
import { TrainingPlan } from "../js/plans.js";
import { WorkoutHistory, bestOf, bestField } from "../js/history.js";
import { Workout, WorkoutSet, fromPlain } from "../js/workout.js";
import { Exercise, kindOf, tidyName, COMMON_EXERCISES } from "../js/exercise.js";
import { Database } from "../js/database.js";
import { User, friendlyError } from "../js/user.js";
import { SavedWorkout, targetText } from "../js/saved-workout.js";
import { PLANS, PROGRAMMES } from "../js/plans.js";
import { LIBRARY_IDS, findEntry, searchLibrary, hasHowTo, animationHtml, GROUPS } from "../js/library.js";

// A workout from a date and [name, reps, weight] lists
let nextId = 1;
const workout = (date, ...sets) => new Workout(`w${nextId++}`, date, sets.map(([n, r, w]) => new WorkoutSet(n, r, w)));

// The stand-in database, with one logged-in user "u1"
const fakeState = () => JSON.parse(localStorage.getItem("fakeFirebase"));
beforeEach(async () => {
  await Database.reset(); // like opening a new page
  localStorage.clear(); // including the copy of the data kept in the "browser"
  localStorage.setItem("fakeFirebase", JSON.stringify({
    accounts: { "a@b.co": { uid: "u1", email: "a@b.co", password: "secret1" } },
    current: "u1", docs: {}, nextId: 1, calls: [], resetEmails: [], offline: false
  }));
});

// ---------- format.js ----------

test("dates are written the short and long way", () => {
  assert.equal(format.shortDate("2026-11-13"), "13 Nov");
  assert.equal(format.dayDate("2026-11-13"), "Fri 13 Nov");
  assert.equal(format.dayName("2026-11-13"), "Friday");
  assert.equal(format.shortDate("2026-01-01"), "1 Jan");
  assert.equal(format.dayName("2024-02-29"), "Thursday");
});

test("weekStart is the Monday, also across months, years and clock changes", () => {
  assert.equal(format.weekStart("2026-11-13"), "2026-11-09"); // Friday
  assert.equal(format.weekStart("2026-11-09"), "2026-11-09"); // Monday itself
  assert.equal(format.weekStart("2026-11-15"), "2026-11-09"); // Sunday
  assert.equal(format.weekStart("2026-11-01"), "2026-10-26"); // across a month
  assert.equal(format.weekStart("2027-01-02"), "2026-12-28"); // across a year
  assert.equal(format.weekStart("2026-03-29"), "2026-03-23"); // clocks go forward
  assert.equal(format.weekStart("2026-10-25"), "2026-10-19"); // clocks go back
  assert.equal(format.weekTitle("2026-11-09"), "Week of 9 November");
});

test("kg drops trailing zeros and rounds to 2 decimals", () => {
  assert.equal(format.kg(60), "60");
  assert.equal(format.kg(57.5), "57.5");
  assert.equal(format.kg(0.1 + 0.2), "0.3");
});

test("describeSets", () => {
  const sets = (...list) => list.map(([reps, weight]) => ({ reps, weight }));
  assert.equal(format.describeSets(sets([8, 57.5], [8, 57.5], [8, 57.5])), "3 × 8 at 57.5 kg");
  assert.equal(format.describeSets(sets([10, 50], [8, 55], [6, 60])), "10, 8, 6 reps at 50, 55, 60 kg");
  assert.equal(format.describeSets(sets([10, 50], [8, 50])), "10, 8 reps at 50 kg");
  assert.equal(format.describeSets(sets([5, 100])), "1 × 5 at 100 kg");
});

test("groupByExercise keeps the order the exercises were done in", () => {
  const groups = format.groupByExercise([{ exerciseName: "A" }, { exerciseName: "B" }, { exerciseName: "A" }]);
  assert.deepEqual(groups.map((g) => [g.name, g.sets.length]), [["A", 2], ["B", 1]]);
});

test("heaviest and volume (total weight lifted)", () => {
  assert.equal(format.heaviest([]), 0);
  assert.equal(format.heaviest([{ weight: 50 }, { weight: 82.5 }, { weight: 60 }]), 82.5);
  assert.equal(format.volume([]), "0");
  assert.equal(format.volume([{ reps: 5, weight: 100 }, { reps: 10, weight: 40 }]), "900");
  assert.equal(format.volume([{ reps: 3, weight: 62.5 }]), "188"); // 187.5 rounds up
  assert.equal(format.volume([{ reps: 10, weight: 435 }]), "4,350");
  assert.equal(format.volume([{ reps: 10, weight: 0 }]), "0"); // bodyweight exercises
});

test("escapeHtml makes names safe to show", () => {
  assert.equal(format.escapeHtml(`<img src=x onerror="a&b">`), "&lt;img src=x onerror=&quot;a&amp;b&quot;&gt;");
});

test("searchText has every way of writing the date, and the exercises", () => {
  const words = format.searchText(workout("2026-11-13", ["Bench press", 8, 60])).split(" ");
  for (const word of ["2026-11-13", "13", "nov", "friday", "november", "2026", "bench", "press"]) {
    assert.ok(words.includes(word), `"${word}" is missing`);
  }
});

// ---------- plates.js ----------

test("platesPerSide", () => {
  assert.deepEqual(plates.platesPerSide(20), []);
  assert.deepEqual(plates.platesPerSide(60), [20]);
  assert.deepEqual(plates.platesPerSide(100), [25, 15]);
  assert.deepEqual(plates.platesPerSide(57.5), [15, 2.5, 1.25]);
  assert.deepEqual(plates.platesPerSide(500), [...Array(9).fill(25), 15]);
});

test("the plates add up exactly for every weight from 20 to 500 kg (in 2.5 kg steps)", () => {
  for (let weight = 20; weight <= 500; weight += 2.5) {
    const side = plates.platesPerSide(weight).reduce((a, b) => a + b, 0);
    assert.equal(20 + 2 * side, weight, `${weight} kg`);
  }
});

test("platesText and drawBarbell", () => {
  assert.equal(plates.platesText(60), "20 each side");
  assert.equal(plates.platesText(20), "Just the bar");
  assert.equal(plates.platesText(15), "Less than the bar");
  assert.equal(plates.platesText(501), "Over 500 kg, please check");
  assert.match(plates.drawBarbell(0), /is-empty/);
  assert.match(plates.drawBarbell(600), /is-empty/);
  assert.match(plates.drawBarbell(57.5), /aria-label="15 \+ 2.5 \+ 1.25 kg each side"/);
});

// ---------- plans.js ----------

test("every choice on the Plan page has a plan with the right number of days", () => {
  for (const goal of ["Build muscle", "Get stronger"]) {
    for (const level of ["Beginner", "Intermediate"]) {
      for (const days of ["3", "4"]) {
        const plan = TrainingPlan.findPlan(goal, level, days);
        assert.ok(plan, `${goal} / ${level} / ${days}`);
        assert.equal(plan.schedule.length, Number(days));
        const dayNames = plan.schedule.map((d) => d.day);
        assert.equal(new Set(dayNames).size, dayNames.length, "no day is used twice");
      }
    }
  }
  assert.equal(TrainingPlan.findPlan("Lose weight", "Beginner", "3"), undefined);
});

// ---------- history.js: search, bests, one workout per day ----------

const sample = () => {
  const history = new WorkoutHistory([]);
  history.add(workout("2026-11-02", ["Bench press", 10, 60]));
  history.add(workout("2026-11-09", ["Bench press", 10, 50], ["Bench press", 6, 60], ["Squat", 8, 80]));
  history.add(workout("2026-11-11", ["Deadlift", 5, 100], ["Barbell row", 10, 40]));
  history.add(workout("2026-11-13", ["Bench press", 8, 57.5], ["Bench press", 8, 57.5]));
  history.add(workout("2026-11-13", ["Squat", 5, 85])); // saved later the same day
  return history;
};

test("add joins workouts from the same day and keeps the newest first", () => {
  const history = sample();
  assert.deepEqual(history.workouts.map((w) => w.date), ["2026-11-13", "2026-11-11", "2026-11-09", "2026-11-02"]);
  const friday = history.onDate("2026-11-13");
  assert.deepEqual(friday.sets.map((s) => s.exerciseName), ["Bench press", "Bench press", "Squat"]);
  assert.equal(friday.ids.length, 2);
  assert.equal(history.onDate("2026-11-14"), undefined);
  history.remove(friday);
  assert.equal(history.onDate("2026-11-13"), undefined);
});

test("setsFor is newest first", () => {
  assert.deepEqual(sample().setsFor("Bench press").map((s) => s.date),
    ["2026-11-13", "2026-11-13", "2026-11-09", "2026-11-09", "2026-11-02"]);
});

test("search by exercise, date, day, month, or several words", () => {
  const history = sample();
  const dates = (text) => history.search(text).map((w) => w.date);
  assert.deepEqual(dates("squat"), ["2026-11-13", "2026-11-09"]);
  assert.deepEqual(dates("dead"), ["2026-11-11"]);
  assert.deepEqual(dates("13 nov"), ["2026-11-13"]);
  assert.deepEqual(dates("Friday"), ["2026-11-13"]);
  assert.deepEqual(dates("bench squat"), ["2026-11-13", "2026-11-09"]); // both in one session
  assert.deepEqual(dates("11 nov"), ["2026-11-11"]); // not 2 Nov: numbers match whole words
  assert.deepEqual(dates("  squat   13 "), ["2026-11-13"]);
  assert.deepEqual(dates("13 nov"), ["2026-11-13"]); // a pasted non-breaking space
  assert.deepEqual(dates("yoga"), []);
});

test("getPersonalBests: heaviest for each exercise, the first day it was lifted, heaviest first", () => {
  assert.deepEqual(sample().getPersonalBests(), [
    { exerciseName: "Deadlift", weight: 100, date: "2026-11-11" },
    { exerciseName: "Squat", weight: 85, date: "2026-11-13" },
    { exerciseName: "Bench press", weight: 60, date: "2026-11-02" }, // not 9 Nov
    { exerciseName: "Barbell row", weight: 40, date: "2026-11-11" }
  ]);
  assert.deepEqual(new WorkoutHistory([]).getPersonalBests(), []);
});

// ---------- Saving, loading and changing workouts (with the stand-in database) ----------

const saveDoc = (date, savedAt, name, weight) => Database.save("users/u1/workouts", {
  date, ...(savedAt ? { savedAt } : {}), sets: [{ exerciseName: name, reps: 5, weight }]
});

test("load joins a day's saves into one workout, in the order they were saved", async () => {
  await saveDoc("2026-11-13", 300, "Squat", 100);         // saved 3rd
  await saveDoc("2026-11-13", 100, "Bench press", 60);    // saved 1st
  await saveDoc("2026-11-13", null, "Barbell row", 40);   // saved before savedAt existed
  await saveDoc("2026-11-13", 200, "Shoulder press", 40); // saved 2nd
  await saveDoc("2026-11-11", 50, "Deadlift", 140);
  const history = await WorkoutHistory.load("u1");
  assert.deepEqual(history.workouts.map((w) => w.date), ["2026-11-13", "2026-11-11"]);
  assert.deepEqual(history.workouts[0].sets.map((s) => s.exerciseName), ["Barbell row", "Bench press", "Shoulder press", "Squat"]);
  assert.equal(history.workouts[0].ids.length, 4);
});

test("a new workout is saved with savedAt, as plain data", async () => {
  const w = new Workout(null, "2026-11-20", [new WorkoutSet("Squat", 5, 60)]);
  await w.save("u1");
  assert.deepEqual(w.ids, [w.id]);
  const saved = fakeState().docs[`users/u1/workouts/${w.id}`];
  assert.deepEqual(Object.keys(saved).sort(), ["date", "savedAt", "sets"]);
  assert.deepEqual(saved.sets, [{ exerciseName: "Squat", reps: 5, weight: 60 }]);
});

test("saveChanges puts the day into its first document and deletes the others, in one go", async () => {
  await saveDoc("2026-11-13", 100, "Bench press", 60);
  await saveDoc("2026-11-13", 200, "Squat", 100);
  const day = (await WorkoutHistory.load("u1")).onDate("2026-11-13");
  const [first, second] = day.ids;

  // Fix the squat weight and remove the bench press
  await day.saveChanges("u1", [new WorkoutSet("Squat", 5, 102.5)]);
  assert.deepEqual(day.ids, [first]);
  const docs = fakeState().docs;
  assert.deepEqual(docs[`users/u1/workouts/${first}`].sets, [{ exerciseName: "Squat", reps: 5, weight: 102.5 }]);
  assert.equal(docs[`users/u1/workouts/${first}`].savedAt, 100, "keeps its place in the day");
  assert.equal(docs[`users/u1/workouts/${second}`], undefined);

  const again = (await WorkoutHistory.load("u1")).onDate("2026-11-13");
  assert.deepEqual(again.sets, [new WorkoutSet("Squat", 5, 102.5)]);
});

test("saveChanges saves nothing at all if the connection is lost", async () => {
  await saveDoc("2026-11-13", 100, "Bench press", 60);
  await saveDoc("2026-11-13", 200, "Squat", 100);
  const day = (await WorkoutHistory.load("u1")).onDate("2026-11-13");
  const before = JSON.stringify(fakeState().docs);

  const state = fakeState();
  state.offline = true;
  localStorage.setItem("fakeFirebase", JSON.stringify(state));
  await assert.rejects(day.saveChanges("u1", [new WorkoutSet("Squat", 5, 1)]));
  assert.equal(JSON.stringify(fakeState().docs), before, "no document changed");
  assert.equal(day.sets.length, 2, "the page still shows the old sets");
});

test("delete removes every document of the day", async () => {
  await saveDoc("2026-11-13", 100, "Bench press", 60);
  await saveDoc("2026-11-13", 200, "Squat", 100);
  await saveDoc("2026-11-11", 50, "Deadlift", 140);
  const history = await WorkoutHistory.load("u1");
  await history.onDate("2026-11-13").delete("u1");
  assert.deepEqual((await WorkoutHistory.load("u1")).workouts.map((w) => w.date), ["2026-11-11"]);
});

// ---------- user.js ----------

test("forgot password asks Firebase to send the reset email", async () => {
  await User.resetPassword("andrew@example.com");
  assert.deepEqual(fakeState().resetEmails, ["andrew@example.com"]);
  await assert.rejects(User.resetPassword("not-an-email"), { code: "auth/invalid-email" });
});

test("friendlyError turns Firebase codes into plain messages", () => {
  assert.equal(friendlyError({ code: "auth/invalid-credential" }), "Wrong email or password.");
  assert.equal(friendlyError({ code: "auth/missing-email" }), "Please enter your email address.");
  assert.equal(friendlyError({ code: "auth/something-new" }), "Something went wrong. Please try again.");
});

// ---------- Dates for the plan, bodyweight and timed exercises ----------

test("weekday and addDays", () => {
  assert.equal(format.weekday("2026-11-20"), "Fri");
  assert.equal(format.weekday("2026-11-23"), "Mon");
  assert.equal(format.addDays("2026-11-20", 3), "2026-11-23");
  assert.equal(format.addDays("2026-12-30", 3), "2027-01-02");
  assert.equal(format.addDays("2026-03-01", -1), "2026-02-28");
  assert.equal(format.addDays("2026-03-28", 2), "2026-03-30"); // over the clock change
});

test("bodyweight and timed sets as text", () => {
  assert.equal(format.weightText(57.5), "57.5 kg");
  assert.equal(format.weightText(0), "bodyweight");
  assert.equal(format.setText({ reps: 8, weight: 57.5, seconds: null }), "8 reps at 57.5 kg");
  assert.equal(format.setText({ reps: 12, weight: 0, seconds: null }), "12 reps at bodyweight");
  assert.equal(format.setText({ reps: null, weight: 0, seconds: 45 }), "45 s");
  assert.equal(format.setText({ reps: null, weight: 10, seconds: 30 }), "30 s with 10 kg");
  const sets = (...list) => list.map(([reps, weight, seconds = null]) => ({ reps, weight, seconds }));
  assert.equal(format.describeSets(sets([12, 0], [12, 0], [12, 0])), "3 × 12 at bodyweight");
  assert.equal(format.describeSets(sets([15, 0], [12, 0])), "15, 12 reps at bodyweight");
  assert.equal(format.describeSets(sets([10, 0], [8, 10])), "10, 8 reps at bodyweight, 10 kg");
  assert.equal(format.describeSets(sets([null, 0, 45], [null, 0, 45], [null, 0, 45])), "3 × 45 s");
  assert.equal(format.describeSets(sets([null, 0, 45], [null, 0, 60])), "45, 60 s");
  assert.equal(format.describeSets(sets([null, 10, 30], [null, 10, 30])), "2 × 30 s with 10 kg");
  assert.equal(format.volume(sets([null, 0, 45], [10, 50])), "500", "timed sets add no kg");
});

test("bestOf: the heaviest weight, most reps or longest time, and the first day it was done", () => {
  assert.deepEqual(bestOf([
    { date: "2026-11-09", reps: 5, weight: 100 }, { date: "2026-11-02", reps: 3, weight: 100 }, { date: "2026-11-13", reps: 8, weight: 90 }
  ]), { weight: 100, date: "2026-11-02" });
  assert.deepEqual(bestOf([
    { date: "2026-11-09", reps: 12, weight: 0 }, { date: "2026-11-13", reps: 15, weight: 0 }
  ]), { reps: 15, date: "2026-11-13" });
  assert.deepEqual(bestOf([
    { date: "2026-11-09", reps: null, weight: 0, seconds: 60 }, { date: "2026-11-13", reps: null, weight: 0, seconds: 45 }
  ]), { seconds: 60, date: "2026-11-09" });
  assert.deepEqual([bestField({ weight: 1 }), bestField({ reps: 1 }), bestField({ seconds: 1 })], ["weight", "reps", "seconds"]);
  assert.equal(format.bestText({ weight: 102.5 }), "102.5 kg");
  assert.equal(format.bestText({ reps: 15 }), "15 reps");
  assert.equal(format.bestFigure({ seconds: 60 }), "60<small>s</small>");
});

test("getPersonalBests: weights first, then the most reps, then the longest times", () => {
  const history = new WorkoutHistory([]);
  history.add(workout("2026-11-13", ["Squat", 5, 100], ["Pull-ups", 12, 0], ["Bench press", 5, 80]));
  history.add(new Workout("p1", "2026-11-13", [new WorkoutSet("Plank", null, 0, 60)]));
  history.add(workout("2026-11-11", ["Push-ups", 20, 0]));
  assert.deepEqual(history.getPersonalBests().map((b) => [b.exerciseName, format.bestText(b)]), [
    ["Squat", "100 kg"], ["Bench press", "80 kg"], ["Push-ups", "20 reps"], ["Pull-ups", "12 reps"], ["Plank", "60 s"]
  ]);
});

test("a timed set is saved with seconds instead of reps, and read back", async () => {
  const plank = new Workout(null, "2026-11-20", [new WorkoutSet("Plank", null, 0, 45)]);
  await plank.save("u1");
  assert.deepEqual(fakeState().docs[`users/u1/workouts/${plank.id}`].sets, [{ exerciseName: "Plank", seconds: 45, weight: 0 }]);
  assert.deepEqual((await WorkoutHistory.load("u1")).onDate("2026-11-20").sets, [new WorkoutSet("Plank", null, 0, 45)]);
  assert.deepEqual(fromPlain({ exerciseName: "Squat", reps: 5, weight: 100 }), new WorkoutSet("Squat", 5, 100));
});

// ---------- exercise.js ----------

test("kindOf and tidyName", () => {
  assert.equal(kindOf("Plank"), "timed");
  assert.equal(kindOf("  pull-ups "), "bodyweight");
  assert.equal(kindOf("Squat"), "weights");
  assert.equal(tidyName("  Lat   pulldown "), "Lat pulldown");
});

test("exercises are saved with their kind; old ones without a kind count as weights", async () => {
  await Exercise.add("u1", "Plank", "timed");
  await Database.save("users/u1/exercises", { name: "Squat" }); // saved before kinds existed
  assert.deepEqual((await Exercise.getAll("u1")).map((e) => [e.name, e.kind]), [["Plank", "timed"], ["Squat", "weights"]]);
});

test("addMissing adds only the exercises you do not have, in one go, with their kinds", async () => {
  const have = [await Exercise.add("u1", "squat")];
  const added = await Exercise.addMissing("u1", COMMON_EXERCISES, have);
  assert.equal(added.length, COMMON_EXERCISES.length - 1, "squat was already there");
  const saved = await Exercise.getAll("u1");
  assert.equal(saved.length, COMMON_EXERCISES.length);
  assert.equal(saved.find((e) => e.name === "Pull-ups").kind, "bodyweight");
  assert.equal(saved.find((e) => e.name === "Plank").kind, "timed");
  assert.deepEqual(await Exercise.addMissing("u1", ["Squat", "Plank"], saved), [], "nothing new to add");
});

test("update renames the exercise in every past workout, in one go", async () => {
  const curl = await Exercise.add("u1", "Dumbbell curl");
  await saveDoc("2026-11-13", 100, "Dumbbell curl", 12);
  await saveDoc("2026-11-13", 200, "Squat", 100);
  await saveDoc("2026-11-11", 50, "Dumbbell curl", 10);
  await saveDoc("2026-11-09", 40, "Squat", 90);
  const history = await WorkoutHistory.load("u1");
  const callsBefore = fakeState().calls.length;

  await curl.update("u1", "Dumbbell curls", "weights", history.workouts);
  assert.equal(curl.name, "Dumbbell curls");
  assert.deepEqual(history.setsFor("Dumbbell curls").map((s) => s.date), ["2026-11-13", "2026-11-11"], "the page's copy changed too");
  const again = await WorkoutHistory.load("u1");
  assert.deepEqual(again.setsFor("Dumbbell curls").map((s) => s.date), ["2026-11-13", "2026-11-11"]);
  assert.deepEqual(again.setsFor("Dumbbell curl"), []);
  assert.equal(again.onDate("2026-11-13").ids.length, 1, "13 Nov is one document now");
  assert.deepEqual(again.onDate("2026-11-13").sets.map((s) => s.exerciseName), ["Dumbbell curls", "Squat"]);
  const changes = fakeState().calls.slice(callsBefore).map(([op]) => op).sort();
  assert.deepEqual(changes, ["delete", "update", "update", "update"], "the exercise, 13 Nov and 11 Nov; 9 Nov is not touched");
  assert.equal((await Exercise.getAll("u1"))[0].name, "Dumbbell curls");
});

test("update saves nothing if the connection is lost; changing only the kind leaves workouts alone", async () => {
  const curl = await Exercise.add("u1", "Curl");
  await saveDoc("2026-11-13", 100, "Curl", 12);
  const history = await WorkoutHistory.load("u1");
  const before = JSON.stringify(fakeState().docs);
  const offline = fakeState();
  offline.offline = true;
  localStorage.setItem("fakeFirebase", JSON.stringify(offline));
  await assert.rejects(curl.update("u1", "Curls", "weights", history.workouts));
  assert.equal(curl.name, "Curl");
  assert.equal(JSON.stringify(fakeState().docs), before, "no document changed");

  const online = fakeState();
  online.offline = false;
  localStorage.setItem("fakeFirebase", JSON.stringify(online));
  const callsBefore = fakeState().calls.length;
  await curl.update("u1", "Curl", "bodyweight", history.workouts);
  assert.deepEqual(fakeState().calls.slice(callsBefore), [["update", `users/u1/exercises/${curl.id}`]]);
});

// ---------- plans.js: following a plan ----------

test("dayOn and nextDay follow the plan's week", () => {
  const plan = TrainingPlan.findPlan("Build muscle", "Beginner", "3"); // Mon, Wed, Fri
  const friday = plan.dayOn("2026-11-20");
  assert.deepEqual([friday.number, friday.title], [3, "Pull"]);
  assert.equal(plan.dayOn("2026-11-21"), null, "Saturday is a rest day");
  const next = plan.nextDay("2026-11-21");
  assert.deepEqual([next.date, next.number, next.title], ["2026-11-23", 1, "Push"]);
  const afterMonday = plan.nextDay("2026-11-23");
  assert.deepEqual([afterMonday.date, afterMonday.title], ["2026-11-25", "Legs"]);
});

test("exerciseNames lists each exercise of a plan once", () => {
  const names = TrainingPlan.findPlan("Get stronger", "Beginner", "3").exerciseNames(); // squats every day
  assert.deepEqual(names, ["Squat", "Bench press", "Barbell row", "Shoulder press", "Deadlift"]);
});

test("a chosen plan is saved, loaded back and forgotten", async () => {
  assert.equal(await TrainingPlan.load("u1"), null);
  const plan = TrainingPlan.findPlan("Get stronger", "Intermediate", "4");
  await plan.use("u1");
  assert.deepEqual(fakeState().docs["users/u1/settings/plan"], { goal: "Get stronger", level: "Intermediate", days: 4 });
  assert.equal(await TrainingPlan.load("u1"), plan);
  await TrainingPlan.stop("u1");
  assert.equal(await TrainingPlan.load("u1"), null);
});

// ---------- The copy of your data in the browser (so pages open at once) ----------

const setFake = (change) => {
  const state = fakeState();
  change(state);
  localStorage.setItem("fakeFirebase", JSON.stringify(state));
};
const timed = async (work) => {
  const start = Date.now();
  const result = await work();
  return [result, Date.now() - start];
};

test("a page opened again gets the copy at once, even on a slow connection", async () => {
  await saveDoc("2026-11-13", 1, "Squat", 100);
  await Database.reset(); // a new page: the first load asks Firebase
  setFake((s) => { s.delay = 300; });
  const [first, slow] = await timed(() => Database.getAll("users/u1/workouts"));
  assert.ok(slow >= 280, `the first time waits for Firebase (${slow} ms)`);

  await Database.reset(); // the next page
  const [second, fast] = await timed(() => Database.getAll("users/u1/workouts"));
  assert.ok(fast < 50, `the next time uses the copy (${fast} ms)`);
  assert.deepEqual(second, first);
});

test("the background check updates the copy, and only says so when something really changed", async () => {
  await saveDoc("2026-11-13", 1, "Squat", 100);
  await Exercise.add("u1", "Squat", "weights");
  await Database.getAll("users/u1/workouts");
  await Database.getAll("users/u1/exercises");

  // Same data from Firebase (even if fields come back in another order): nothing to do
  await Database.reset();
  const told = [];
  Database.whenNewData((path) => told.push(path));
  setFake((s) => {
    for (const path of Object.keys(s.docs)) {
      s.docs[path] = Object.fromEntries(Object.entries(s.docs[path]).reverse());
    }
  });
  await Database.getAll("users/u1/workouts");
  await Database.getAll("users/u1/exercises");
  await Database.settled();
  assert.deepEqual(told, []);

  // Something saved on another device: the page is told, and the copy is updated
  await Database.reset();
  Database.whenNewData((path) => told.push(path));
  setFake((s) => { s.docs["users/u1/workouts/phone1"] = { date: "2026-11-14", savedAt: 9, sets: [{ exerciseName: "Squat", reps: 3, weight: 110 }] }; });
  const shown = await Database.getAll("users/u1/workouts");
  assert.equal(shown.length, 1, "the copy is shown first");
  await Database.settled();
  assert.deepEqual(told, ["users/u1/workouts"]);
  await Database.reset();
  assert.equal((await Database.getAll("users/u1/workouts")).length, 2, "the copy now has it");
});

test("saving keeps the copy up to date", async () => {
  const exercise = await Exercise.add("u1", "Squat");
  await Database.getAll("users/u1/exercises");
  await Database.getAll("users/u1/workouts");
  await TrainingPlan.load("u1");
  await Exercise.add("u1", "Plank", "timed");
  await Exercise.addMissing("u1", ["Pull-ups"], []);
  await exercise.update("u1", "Back squat", "weights", []);
  await new Workout(null, "2026-11-13", [new WorkoutSet("Back squat", 5, 100)]).save("u1");
  await TrainingPlan.findPlan("Build muscle", "Beginner", "3").use("u1");

  // Read again from the copy only: Firebase is switched off
  await Database.reset();
  setFake((s) => { s.offline = true; });
  assert.deepEqual((await Exercise.getAll("u1")).map((e) => e.name), ["Back squat", "Plank", "Pull-ups"]);
  assert.equal((await WorkoutHistory.load("u1")).workouts.length, 1);
  assert.equal((await TrainingPlan.load("u1")).name, "Push, legs, pull");

  setFake((s) => { s.offline = false; });
  const history = await WorkoutHistory.load("u1");
  await history.workouts[0].delete("u1");
  await TrainingPlan.stop("u1");
  await Database.reset();
  setFake((s) => { s.offline = true; });
  assert.equal((await WorkoutHistory.load("u1")).workouts.length, 0, "deleted from the copy too");
  assert.equal(await TrainingPlan.load("u1"), null);
});

test("a check that finishes after something was saved does not undo it", async () => {
  await Database.getAll("users/u1/exercises");
  await Database.reset();
  setFake((s) => { s.delay = 200; });
  const told = [];
  Database.whenNewData((path) => told.push(path));
  await Database.getAll("users/u1/exercises"); // from the copy; the check is still running
  setFake((s) => { s.delay = 0; });
  await Exercise.add("u1", "Squat"); // saved while the check runs
  await Database.settled();
  assert.deepEqual(told, []);
  await Database.reset();
  setFake((s) => { s.offline = true; });
  assert.deepEqual((await Exercise.getAll("u1")).map((e) => e.name), ["Squat"]);
});

test("with no connection, the copy is shown and the page is told", async () => {
  await Database.getAll("users/u1/exercises");
  await Database.reset();
  let noConnection = false;
  Database.whenNoConnection(() => { noConnection = true; });
  setFake((s) => { s.offline = true; });
  assert.deepEqual(await Database.getAll("users/u1/exercises"), []);
  await Database.settled();
  assert.ok(noConnection);
});

test("logging out deletes the copy", async () => {
  await Exercise.add("u1", "Squat");
  await Database.getAll("users/u1/exercises");
  const copies = () => [...Array(localStorage.length).keys()].map((i) => localStorage.key(i)).filter((k) => k.startsWith("gymtrack-copy:"));
  assert.ok(copies().length > 0);
  await User.logOut();
  assert.deepEqual(copies(), []);
});

// ---------- Fast pages: each page lists every script it uses ----------

test("each page preloads exactly the scripts it uses (so they load all at once)", async () => {
  const { readFile } = await import("node:fs/promises");
  const { join, dirname, normalize } = await import("node:path");
  const { fileURLToPath } = await import("node:url");
  const root = fileURLToPath(new URL("..", import.meta.url)); // works with spaces in the folder name too
  const scriptsOf = async (file, found = new Set()) => {
    if (found.has(file)) return found;
    found.add(file);
    if (file.startsWith("https://")) return found;
    const code = await readFile(join(root, file), "utf8");
    for (const [, dep] of code.matchAll(/(?:import|from)\s*["']([^"']+)["']/g)) {
      await scriptsOf(dep.startsWith("https://") ? dep : normalize(join(dirname(file), dep)), found);
    }
    return found;
  };
  for (const page of ["index.html", "log.html", "history.html", "exercises.html", "bests.html", "plan.html"]) {
    const html = await readFile(join(root, page), "utf8");
    const entry = html.match(/<script type="module" src="([^"]+)"/)[1];
    const used = [...await scriptsOf(entry)].sort();
    const preloaded = [...html.matchAll(/<link rel="modulepreload" href="([^"]+)">/g)].map((m) => m[1]).sort();
    assert.deepEqual(preloaded, used, `${page}: the modulepreload list is out of date`);
  }
});

// ---------- saved-workout.js (the workout builder) ----------

test("a saved workout's target is written like the plans", () => {
  assert.equal(targetText(3, 10, "weights"), "3 × 10");
  assert.equal(targetText(4, 8, "bodyweight"), "4 × 8");
  assert.equal(targetText(3, 45, "timed"), "3 × 45 seconds");
});

test("a saved workout needs a new name and at least one exercise", () => {
  const have = [new SavedWorkout("s1", "Push day", [])];
  const one = [{ name: "Squat", target: "3 × 5" }];
  assert.equal(SavedWorkout.problem("   ", one, have), "Give your workout a name, for example Push day.");
  assert.equal(SavedWorkout.problem(" push  DAY ", one, have), "You already have a workout called push DAY.");
  assert.equal(SavedWorkout.problem("Leg day", [], have), "Add at least one exercise to your workout.");
  assert.equal(SavedWorkout.problem("Leg day", one, have), "");
});

test("a day of a plan becomes a saved workout", () => {
  const plan = TrainingPlan.findPlan("Get stronger", "Beginner", 3);
  assert.deepEqual(SavedWorkout.fromPlanDay(plan.schedule[1], 2), {
    name: "Day 2 · Full body B",
    items: [{ name: "Squat", target: "3 × 5" }, { name: "Shoulder press", target: "3 × 5" }, { name: "Deadlift", target: "1 × 5" }]
  });
});

test("saved workouts are saved, loaded A to Z and deleted", async () => {
  await SavedWorkout.add("u1", "  Push   day ", [{ name: "Bench press", target: "3 × 10" }]);
  const legs = await SavedWorkout.add("u1", "Leg day", [{ name: "Squat", target: "5 × 5" }]);
  assert.equal(legs.name, "Leg day");
  const all = await SavedWorkout.getAll("u1");
  assert.deepEqual(all.map((w) => w.name), ["Leg day", "Push day"]);
  assert.deepEqual(all[1].items, [{ name: "Bench press", target: "3 × 10" }]);
  await legs.delete("u1");
  await Database.reset();
  localStorage.removeItem("gymtrack-copy:users/u1/savedWorkouts");
  assert.deepEqual((await SavedWorkout.getAll("u1")).map((w) => w.name), ["Push day"]);
});

// ---------- library.js (the exercise library) and the popular programmes ----------

const libraryData = async () => {
  const { readFile } = await import("node:fs/promises");
  return JSON.parse(await readFile(new URL("../data/exercises.json", import.meta.url), "utf8"));
};

test("the library has the exercises, each with two photos, steps and a muscle group", async () => {
  const library = await libraryData();
  assert.ok(library.length > 700);
  for (const entry of library) {
    assert.equal(entry.images.length, 2, entry.id);
    assert.ok(GROUPS.includes(entry.group) || entry.group === "Other", entry.id);
    assert.ok(["weights", "bodyweight", "timed"].includes(entry.kind), entry.id);
  }
  assert.equal(new Set(library.map((e) => e.id)).size, library.length, "no ID twice");
});

test("every exercise in our plans, programmes and common list has a How to in the library", async () => {
  const library = await libraryData();
  const names = new Set([...COMMON_EXERCISES, ...[...PLANS, ...PROGRAMMES].flatMap((plan) => plan.exerciseNames())]);
  for (const name of names) {
    assert.ok(hasHowTo(name), `${name} has no library ID`);
    assert.ok(findEntry(library, name), `${name}: ${LIBRARY_IDS[name.toLowerCase()]} is not in the library`);
  }
  assert.equal(findEntry(library, "Squat").name, "Barbell Squat");
  assert.equal(findEntry(library, "  PLANK ").id, "Plank");
  assert.equal(findEntry(library, "Some exercise of my own"), null);
  assert.equal(findEntry(library, "Zercher Squats").id, "Zercher_Squats", "an exact library name also works");
  assert.equal(findEntry(library, "Squat", "Zercher_Squats").id, "Zercher_Squats", "a saved library ID wins");
});

test("searching the library by words and muscle group", async () => {
  const library = await libraryData();
  const curls = searchLibrary(library, "hammer CURL", "");
  assert.ok(curls.length >= 2);
  assert.ok(curls.every((e) => /hammer/i.test(e.name) && /curl/i.test(e.name)));
  const chest = searchLibrary(library, "", "Chest");
  assert.ok(chest.length > 50 && chest.every((e) => e.group === "Chest"));
  assert.deepEqual(searchLibrary(library, "nothing like this", ""), []);
});

test("the animation is the two photos, and names are made safe", () => {
  const html = animationHtml({ name: 'A <b>"x"</b>', images: ["A/0.jpg", "A/1.jpg"] });
  assert.match(html, /exercises\/A\/0\.jpg/);
  assert.match(html, /class="second"/);
  assert.doesNotMatch(html, /<b>/);
});

test("popular programmes: their days, IDs, and saving one", async () => {
  assert.deepEqual(PROGRAMMES.map((p) => [p.id, p.daysPerWeek]), [
    ["push-pull-legs", 6], ["phul", 4], ["body-part-split", 5], ["home-bodyweight", 3]
  ]);
  for (const plan of PROGRAMMES) {
    assert.equal(TrainingPlan.programme(plan.id), plan);
    assert.equal(new Set(plan.schedule.map((d) => d.day)).size, plan.daysPerWeek, `${plan.id}: one entry per day`);
    for (const day of plan.schedule) {
      for (const [, target] of day.exercises) assert.match(target, /^\d+ × \d+/, `${plan.id}: ${target}`);
    }
  }
  // Programmes are not found by the three questions, so those still give one plan each
  assert.equal(TrainingPlan.findPlan("Build muscle", "Intermediate", 4).name, "Upper and lower");
  // A programme is saved by its ID, and loads again
  await TrainingPlan.programme("phul").use("u1");
  assert.deepEqual(fakeState().docs["users/u1/settings/plan"], { id: "phul" });
  assert.equal((await TrainingPlan.load("u1")).id, "phul");
  // Saturday is a training day in push, pull, legs
  assert.equal(TrainingPlan.programme("push-pull-legs").dayOn("2026-11-21").title, "Legs");
});

test("an exercise added from the library remembers its library ID", async () => {
  const exercise = await Exercise.add("u1", "Zercher Squats", "weights", "Zercher_Squats");
  assert.equal(exercise.libraryId, "Zercher_Squats");
  assert.deepEqual(fakeState().docs[`users/u1/exercises/${exercise.id}`], { name: "Zercher Squats", kind: "weights", libraryId: "Zercher_Squats" });
  const plain = await Exercise.add("u1", "My own lift");
  assert.deepEqual(fakeState().docs[`users/u1/exercises/${plain.id}`], { name: "My own lift", kind: "weights" });
  const all = await Exercise.getAll("u1");
  assert.equal(all.find((e) => e.name === "Zercher Squats").libraryId, "Zercher_Squats");
  assert.equal(all.find((e) => e.name === "My own lift").libraryId, null);
});

// ---------- coach.js (the progression tip) ----------

import { parseTarget, suggestion, STEP_KG } from "../js/coach.js";
import { trainingDays, weekStreak, longestWeekStreak, daysBetween, agoText, levels } from "../js/activity.js";
import { recapFor, recapToday } from "../js/recap.js";
import { calendarFile } from "../js/reminders.js";
import { readFileSync, readdirSync } from "node:fs";

// Sets as setsFor gives them: [date, reps, weight]
const done = (...rows) => rows.map(([date, reps, weight]) => ({ date, reps, weight, seconds: null, distance: null }));

test("plan targets are read as sets and a rep range", () => {
  assert.deepEqual(parseTarget("3 × 8–12"), { sets: 3, low: 8, high: 12 });
  assert.deepEqual(parseTarget("4 × 10"), { sets: 4, low: 10, high: 10 });
  assert.deepEqual(parseTarget("1 × 6–10 → straight to the next"), { sets: 1, low: 6, high: 10 });
  assert.deepEqual(parseTarget("3 × as many as you can"), { sets: 3, low: null, high: null });
  assert.deepEqual(parseTarget("1 × 5 km"), { sets: 1, km: 5 });
  assert.equal(parseTarget(""), null);
  assert.equal(parseTarget("whatever"), null);
});

test("the coach adds weight only when every set reached the top of the range", () => {
  const today = "2026-11-20";
  // All three sets at 12: add 2.5 kg and go back to 8 reps
  let tip = suggestion(done(["2026-11-17", 12, 60], ["2026-11-17", 12, 60], ["2026-11-17", 12, 60]), "weights", "3 × 8–12", today);
  assert.equal(STEP_KG, 2.5);
  assert.deepEqual([tip.weight, tip.reps], [62.5, 8]);
  assert.match(tip.text, /^Last time 3 × 12 at 60 kg\. You did 12 reps in every set: try 62\.5 kg × 8 today\.$/);
  // Not there yet: same weight, one more rep than the weakest set
  tip = suggestion(done(["2026-11-17", 12, 60], ["2026-11-17", 10, 60], ["2026-11-17", 9, 60]), "weights", "3 × 8–12", today);
  assert.deepEqual([tip.weight, tip.reps], [60, 10]);
  // Two hard workouts in a row at the same weight: 10% lighter, rounded to 2.5 kg
  tip = suggestion(done(["2026-11-17", 5, 100], ["2026-11-14", 5, 100]), "weights", "3 × 8–12", today);
  assert.deepEqual([tip.weight, tip.reps], [90, 8]);
  // Today's own sets are not "last time"
  assert.match(suggestion(done(["2026-11-20", 12, 60]), "weights", "3 × 8–12", today).text, /^First time/);
  // Bodyweight: one more rep; timed: 5 seconds longer; nothing to go on: no tip
  assert.equal(suggestion(done(["2026-11-17", 9, 0]), "bodyweight", "3 × 8–12", today).reps, 10);
  const plank = [{ date: "2026-11-17", reps: null, weight: 0, seconds: 40, distance: null }];
  assert.equal(suggestion(plank, "timed", "", today).seconds, 45);
  assert.equal(suggestion([], "timed", "", today), null);
});

// ---------- activity.js (streaks and the calendar) ----------

test("training days skip warm-ups, and the week streak counts weeks in a row", () => {
  const w = new Workout("a", "2026-11-16", [new WorkoutSet("Squat", 10, 40, null, null, true), new WorkoutSet("Squat", 5, 100), new WorkoutSet("Plank", null, 0, 60)]);
  const days = trainingDays([w, new Workout("b", "2026-11-18", [])]);
  assert.deepEqual([...days.entries()], [["2026-11-16", { sets: 2, exercises: 2, kg: 500 }]]);

  // Weeks of 2 Nov, 9 Nov and 16 Nov, then a gap before
  const dates = ["2026-10-19", "2026-11-03", "2026-11-12", "2026-11-16"];
  assert.equal(weekStreak(dates, "2026-11-20"), 3);
  assert.equal(weekStreak(dates, "2026-11-24"), 3, "this week is not over yet");
  assert.equal(weekStreak(dates, "2026-12-01"), 0);
  assert.equal(longestWeekStreak(dates), 3);
  assert.equal(longestWeekStreak([]), 0);
  assert.equal(daysBetween("2026-11-28", "2026-12-02"), 4);
  assert.deepEqual(["2026-11-20", "2026-11-19", "2026-11-15"].map((d) => agoText(d, "2026-11-20")), ["today", "yesterday", "5 days ago"]);

  // Four shades, a quarter of your training days in each
  const shade = levels(new Map([[1, { sets: 4 }], [2, { sets: 8 }], [3, { sets: 12 }], [4, { sets: 20 }]]));
  assert.deepEqual([0, 4, 8, 12, 20, 30].map(shade), [0, 1, 1, 2, 3, 4]);
});

// ---------- recap.js (week and month in review) ----------

test("the recap compares with the time before and finds new bests", () => {
  const history = new WorkoutHistory([]);
  history.add(workout("2026-11-04", ["Squat", 5, 100], ["Bench press", 8, 60]));
  history.add(workout("2026-11-10", ["Squat", 5, 105], ["Squat", 5, 105]));
  history.add(new Workout("w-warm", "2026-11-12", [new WorkoutSet("Bench press", 10, 70, null, null, true), new WorkoutSet("Bench press", 8, 60)]));
  const recap = recapFor(history, "2026-11-09", "2026-11-15", "Last week in review");
  assert.deepEqual(recap.now, { workouts: 2, sets: 3, kg: 1530 }, "the warm-up is not counted");
  assert.deepEqual(recap.before, { workouts: 1, sets: 2, kg: 980 });
  assert.deepEqual(recap.bests, [{ name: "Squat", text: "105 kg" }], "a heavier warm-up is no best");
  assert.equal(recapFor(history, "2026-11-16", "2026-11-22", "x"), null);

  // Monday to Wednesday: last week; the first 3 days of a month: last month
  assert.equal(recapToday(history, "2026-11-17").label, "Last week in review");
  assert.equal(recapToday(history, "2026-11-19"), null);
  assert.equal(recapToday(history, "2026-12-02").label, "November in review");
});

// ---------- reminders.js (calendar file) ----------

test("the calendar file repeats each training day, with an alert 30 minutes before", () => {
  const plan = TrainingPlan.programme("arnold-golden-six");
  const file = calendarFile(plan, "18:30", "2026-11-20");
  assert.match(file, /^BEGIN:VCALENDAR\r\n/);
  assert.match(file, /END:VCALENDAR\r\n$/);
  assert.equal(file.match(/BEGIN:VEVENT/g).length, 3);
  assert.deepEqual(file.match(/RRULE:[^\r]+/g), ["RRULE:FREQ=WEEKLY;BYDAY=MO", "RRULE:FREQ=WEEKLY;BYDAY=WE", "RRULE:FREQ=WEEKLY;BYDAY=FR"]);
  assert.deepEqual(file.match(/DTSTART:[^\r]+/g), ["DTSTART:20261123T183000", "DTSTART:20261125T183000", "DTSTART:20261120T183000"]);
  assert.equal(file.match(/TRIGGER:-PT30M/g).length, 3);
  assert.ok(file.split("\r\n").every((line) => line.length <= 75), "long lines are folded");

  // A rotation: every 4 days in turn, so each workout repeats every 16 days
  const ideal = TrainingPlan.programme("mentzer-ideal");
  ideal.start = "2026-11-20";
  const rotation = calendarFile(ideal, "07:00", "2026-11-20");
  assert.deepEqual(rotation.match(/DTSTART:[^\r]+/g), ["DTSTART:20261120T070000", "DTSTART:20261124T070000", "DTSTART:20261128T070000", "DTSTART:20261202T070000"]);
  assert.ok(rotation.includes("RRULE:FREQ=DAILY;INTERVAL=16"));
});

// ---------- Warm-up sets (workout mode) ----------

test("warm-up sets are kept, but only counted beside the real sets", async () => {
  const sets = [new WorkoutSet("Squat", 10, 40, null, null, true), new WorkoutSet("Squat", 5, 60, null, null, true), new WorkoutSet("Squat", 5, 100), new WorkoutSet("Squat", 5, 100)];
  assert.equal(format.describeSets(sets), "2 × 5 at 100 kg (+2 warm-ups)");
  assert.equal(format.describeSets(sets.slice(0, 1)), "1 warm-up");
  assert.equal(format.volume(sets), "1,000");

  await new Workout(null, "2026-11-20", sets).save("u1");
  const saved = Object.values(fakeState().docs).find((d) => d.date === "2026-11-20");
  assert.deepEqual(saved.sets.map((s) => s.warmup === true), [true, true, false, false]);
  assert.ok(!("warmup" in saved.sets[2]), "real sets are saved as before");
  assert.deepEqual(saved.sets.map(fromPlain).map((s) => s.warmup), [true, true, false, false]);

  const history = new WorkoutHistory([new Workout("w-s", "2026-11-20", sets)]);
  assert.deepEqual(history.setsFor("Squat").map((s) => s.weight), [100, 100]);
  assert.deepEqual(history.getPersonalBests().map((b) => b.weight), [100]);
});

// ---------- The app on the phone (PWA) ----------

test("the service worker saves every page and script, and the manifest is complete", () => {
  const root = new URL("../", import.meta.url);
  const sw = readFileSync(new URL("sw.js", root), "utf8");
  const listed = JSON.parse(sw.match(/const FILES = (\[[\s\S]*?\]);/)[1]);
  const pages = readdirSync(root).filter((f) => f.endsWith(".html"));
  const scripts = readdirSync(new URL("js/", root)).filter((f) => f.endsWith(".js")).map((f) => `js/${f}`);
  [...pages, ...scripts, "css/style.css", "manifest.webmanifest"].forEach((file) => assert.ok(listed.includes(file), `${file} is not in sw.js`));
  listed.filter((f) => f !== "./").forEach((file) => assert.ok(readdirSync(new URL(file.replace(/[^/]+$/, "") || ".", root)).includes(file.split("/").pop()), `${file} does not exist`));

  const manifest = JSON.parse(readFileSync(new URL("manifest.webmanifest", root), "utf8"));
  assert.equal(manifest.display, "standalone");
  assert.equal(manifest.start_url, "./log.html");
  assert.ok(manifest.icons.some((i) => i.sizes === "512x512" && i.purpose === "maskable"));
  manifest.icons.forEach((icon) => assert.ok(readdirSync(new URL("images/", root)).includes(icon.src.split("/").pop())));
  pages.forEach((page) => {
    const html = readFileSync(new URL(page, root), "utf8");
    assert.ok(html.includes('<link rel="manifest" href="manifest.webmanifest">'), `${page} has no manifest link`);
    assert.ok(html.includes('rel="apple-touch-icon"'), `${page} has no iPhone icon`);
  });
});

// ---------- The workout summary's comparison, and the sample data ----------

import { changeText } from "../js/coach.js";
import { demoData, addDemoData, DEMO_WEEKS, SAMPLES } from "../js/demo.js";

test("the summary compares weight per set, and is kind about a lighter day", () => {
  assert.equal(changeText(null), null);
  assert.deepEqual(changeText(0.02), { kind: "same", text: "About as heavy per set as last time you did these exercises." });
  assert.deepEqual(changeText(0.124), { kind: "up", text: "▲ 12% more weight per set than last time you did these exercises." });
  assert.equal(changeText(-0.3).kind, "down");
  assert.match(changeText(-0.3).text, /^A lighter day: 30% less weight per set/);
});

test("sample data: 12 weeks of the beginner plan, getting stronger, saved for the user", async () => {
  const today = "2026-11-20"; // a Friday
  const data = demoData(today);
  assert.equal(data.plan.name, "Push, legs, pull");
  assert.ok(data.workouts.every((w) => w.date < today), "nothing today or later");
  const days = new Set(data.workouts.map((w) => format.weekday(w.date)));
  assert.deepEqual([...days].sort(), ["Fri", "Mon", "Wed"]);
  assert.equal(data.bodyweight.length, DEMO_WEEKS);
  const sets = data.workouts.flatMap((w) => w.sets);
  assert.ok(sets.every((s) => Number.isFinite(s.reps ?? s.distance) && s.weight >= 0), "every set has numbers");
  const bench = sets.filter((s) => s.exerciseName === "Bench press").map((s) => s.weight);
  assert.ok(bench.at(-1) > bench[0], "heavier at the end");

  // Saved for the user: exercises, workouts, body weight and the plan
  const docs = () => Object.entries(fakeState().docs);
  await addDemoData("u1", today, []);
  assert.equal(docs().filter(([path]) => path.startsWith("users/u1/workouts/")).length, data.workouts.length);
  assert.equal(docs().filter(([path]) => path.startsWith("users/u1/exercises/")).length, data.exercises.length);
  assert.equal(docs().filter(([path]) => path.startsWith("users/u1/bodyweight/")).length, DEMO_WEEKS);
  assert.deepEqual(docs().find(([path]) => path === "users/u1/settings/plan")[1], { goal: "Build muscle", level: "Beginner", days: 3 });
  const history = await WorkoutHistory.load("u1");
  assert.equal(history.workouts.length, data.workouts.length);
});

test("sample histories look like a real person's: stronger over time, warm-ups, breaks and lighter weeks", () => {
  const today = "2026-11-20";
  const heaviest = (workouts, name) => workouts.map((w) => Math.max(0, ...w.sets.filter((x) => x.exerciseName === name && !x.warmup).map((x) => x.weight)));
  for (const sample of SAMPLES) {
    const data = demoData(today, sample.id);
    assert.equal(data.plan, TrainingPlan.findPlan(sample.goal, sample.level, sample.days), sample.name);
    assert.equal(data.bodyweight.length, sample.weeks, `${sample.name}: body weight every Monday`);
    assert.ok(data.workouts.every((w) => w.date < today && w.sets.length > 0));
    assert.deepEqual(demoData(today, sample.id).workouts, data.workouts, "the same choice makes the same history");

    // Every big lift is heavier at the end than at the start
    for (const name of ["Squat", "Bench press", "Deadlift"].filter((n) => data.exercises.includes(n))) {
      const tops = heaviest(data.workouts, name).filter(Boolean);
      assert.ok(tops.at(-1) > tops[0], `${sample.name}: ${name} ${tops[0]} -> ${tops.at(-1)}`);
    }
    // Warm-ups come first, and are lighter than the work sets
    const day = data.workouts.find((w) => w.sets[0].warmup);
    assert.ok(day, `${sample.name} has warm-ups`);
    const work = day.sets.find((x) => !x.warmup && x.exerciseName === day.sets[0].exerciseName);
    assert.ok(day.sets.filter((x) => x.warmup).every((x) => x.weight < work.weight));
    // Not every set is perfect: some fall short of the plan's reps
    const reps = data.workouts.flatMap((w) => w.sets).filter((x) => x.reps && !x.warmup);
    assert.ok(reps.some((x, i) => i > 0 && x.reps < reps[i - 1].reps && x.exerciseName === reps[i - 1].exerciseName), `${sample.name}: a set falls short`);
  }

  // A break: no workouts in those weeks
  const comeback = SAMPLES.find((s) => s.id === "comeback");
  const data = demoData(today, comeback);
  const first = data.bodyweight[0].date;
  const offStart = format.addDays(first, comeback.breakAt * 7);
  const offEnd = format.addDays(offStart, comeback.breakWeeks * 7);
  assert.equal(data.workouts.filter((w) => w.date >= offStart && w.date < offEnd).length, 0);
  assert.ok(data.workouts.some((w) => w.date >= offEnd), "and training again after it");

  // Your own: a weekly run on Saturdays, getting faster
  const own = demoData(today, { goal: "Get stronger", level: "Beginner", days: 4, weeks: 6, runs: true, breakAt: null, breakWeeks: 0 });
  assert.equal(own.plan.name, "Upper and lower");
  const runs = own.workouts.filter((w) => w.sets[0].exerciseName === "Running");
  assert.ok(runs.length >= 4 && runs.every((w) => format.weekday(w.date) === "Sat"));
  assert.ok(own.exercises.includes("Running"));
  const pace = (w) => w.sets[0].seconds / w.sets[0].distance;
  assert.ok(pace(runs.at(-1)) < pace(runs[0]), "faster at the end");
});
