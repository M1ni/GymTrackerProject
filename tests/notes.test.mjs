// Unit tests for js/notes.js: a workout as a sheet for the phone's Notes app, and reading a
// filled-in sheet back (pasted text, or the text read from a screenshot).
// Run from tests/:  node --test notes.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";

import { makeSheet, readSet, readSheet, matchExercise } from "../js/notes.js";

const EXERCISES = [
  { name: "Bench press", kind: "weights" },
  { name: "Deadlift", kind: "weights" },
  { name: "Pull-up", kind: "bodyweight" },
  { name: "Plank", kind: "timed" },
  { name: "Running", kind: "distance" },
];

test("N1. makeSheet writes the title, the hint and one numbered line per set", () => {
  const sheet = makeSheet("Day 3 · Pull", "2026-12-04", [
    { name: "Deadlift", target: "3 × 8", kind: "weights" },
    { name: "Plank", target: "2 × 45 seconds", kind: "timed" },
  ]);
  assert.equal(sheet, [
    "GymTrack · Day 3 · Pull · 2026-12-04",
    "After each set write kg x reps, e.g. 60 x 10",
    "",
    "Deadlift · 3 × 8",
    "1)",
    "2)",
    "3)",
    "",
    "Plank · 2 × 45 seconds · seconds",
    "1)",
    "2)",
    "",
  ].join("\n"));
});

test("N2. readSet understands the ways people write a set", () => {
  for (const text of ["60x10", "60 x 10", "60 × 10", "60*10", "60 kg 10", "60 10", "60 х 10"]) {
    assert.deepEqual(readSet(text, "weights"), { weight: 60, reps: 10, seconds: null, unsure: false }, text);
  }
  assert.equal(readSet("62,5 x 8", "weights").weight, 62.5);
  assert.deepEqual(readSet("bw 12", "weights"), { weight: 0, reps: 12, seconds: null, unsure: false });
  assert.deepEqual(readSet("12", "bodyweight"), { weight: 0, reps: 12, seconds: null, unsure: false });
  assert.deepEqual(readSet("45s", "timed"), { weight: 0, reps: null, seconds: 45, unsure: false });
  assert.deepEqual(readSet("5 km 27:30", "distance"), { weight: 0, reps: null, seconds: 1650, distance: 5, unsure: false });
  assert.equal(readSet("", "weights"), null, "an empty set line is not a set");
});

test("N3. readSet marks numbers it cannot be sure about", () => {
  assert.equal(readSet("625 x 8", "weights").unsure, true, "62.5 read as 625 from a screenshot");
  assert.equal(readSet("60 x 150", "weights").unsure, true, "too many reps");
  assert.deepEqual(readSet("8", "weights"), { weight: null, reps: 8, seconds: null, unsure: true },
    "one number for a lift with weights: kg or reps?");
});

test("N4. matchExercise forgives capitals, signs and a wrong letter, but not a different exercise", () => {
  assert.equal(matchExercise("BENCH  PRESS!", EXERCISES).name, "Bench press");
  assert.equal(matchExercise("Deadlitt", EXERCISES).name, "Deadlift");
  assert.equal(matchExercise("Pullup", EXERCISES).name, "Pull-up");
  assert.equal(matchExercise("Squat", EXERCISES), null);
  assert.equal(matchExercise("", EXERCISES), null);
});

test("N5. readSheet reads a filled-in note: the date, each exercise and its sets", () => {
  const note = [
    "< Notes",
    "GymTrack · Day 3 · Pull · 2026-12-04",
    "After each set write kg x reps, e.g. 60 x 10",
    "Deadlift · 3 × 8",
    "1) 100 x 8",
    "2) 100x8",
    "3)",
    "Pull-up · 3 × 8 · reps (or kg x reps)",
    "1) 8",
    "2) 7",
    "Plank · 2 × 45 seconds · seconds",
    "1) 45s",
  ].join("\n");
  const sheet = readSheet(note, EXERCISES);
  assert.equal(sheet.date, "2026-12-04");
  assert.deepEqual(sheet.groups.map((g) => [g.exercise.name, g.sets.length]),
    [["Deadlift", 2], ["Pull-up", 2], ["Plank", 1]], "the empty set 3) and the '< Notes' line are left out");
  assert.deepEqual(sheet.groups[0].sets[0], { weight: 100, reps: 8, seconds: null, unsure: false });
  assert.deepEqual(sheet.groups[1].sets[1], { weight: 0, reps: 7, seconds: null, unsure: false });
  assert.equal(sheet.groups[2].sets[0].seconds, 45);
});

test("N6. an exercise that is not in the list is kept with its sets, for the user to choose or skip", () => {
  const sheet = readSheet("Squat - 3 x 5\n1) 80 x 5\n2) 80 x 5", EXERCISES);
  assert.equal(sheet.date, null);
  assert.equal(sheet.groups.length, 1);
  assert.equal(sheet.groups[0].written, "Squat");
  assert.equal(sheet.groups[0].exercise, null);
  assert.equal(sheet.groups[0].sets.length, 2);
});

test("N7. a sheet made by GymTrack, filled in and read back, gives the same exercises", () => {
  const items = [
    { name: "Bench press", target: "3 × 10", kind: "weights" },
    { name: "Running", target: "1 × 5 km", kind: "distance" },
  ];
  const filled = makeSheet("Day 1 · Push", "2026-12-07", items)
    .replace("1)\n2)\n3)", "1) 60 x 10\n2) 60 x 9\n3) 57,5 x 10")
    .replace("Running · 1 × 5 km · km and time, e.g. 5 km 27:30\n1)", "Running · 1 × 5 km · km and time, e.g. 5 km 27:30\n1) 5 km 27:30");
  const sheet = readSheet(filled, EXERCISES);
  assert.equal(sheet.date, "2026-12-07");
  assert.deepEqual(sheet.groups[0].sets.map((s) => [s.weight, s.reps]), [[60, 10], [60, 9], [57.5, 10]]);
  assert.equal(sheet.groups[1].exercise.name, "Running");
  assert.deepEqual(sheet.groups[1].sets[0], { weight: 0, reps: null, seconds: 1650, distance: 5, unsure: false });
});
