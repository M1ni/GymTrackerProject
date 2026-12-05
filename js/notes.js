// A workout as a sheet for the phone's Notes app, and reading a filled-in sheet back.
// No Firebase here: just text in, text out, so it is easy to check.
//
// A sheet looks like this:
//
//   GymTrack · Day 3 · Pull · 2026-12-04
//   After each set write kg x reps, e.g. 60 x 10
//
//   Deadlift · 3 × 8
//   1) 100 x 8
//   2) 100 x 8
//   3)
//
// People type in many ways, and reading a screenshot makes mistakes, so readSheet forgives a lot:
// "60x10", "60 × 10", "60*10", "60 kg 10", "60 10", "bw 12", "45s", "5 km 27:30", and names with a few wrong letters.

const HINTS = {
  weights: "",
  bodyweight: " · reps (or kg x reps)",
  timed: " · seconds",
  distance: " · km and time, e.g. 5 km 27:30"
};

// The text of a sheet. items: [{ name, target, kind }], e.g. { name: "Plank", target: "3 × 45 seconds", kind: "timed" }
export function makeSheet(title, date, items) {
  const lines = [`GymTrack · ${title} · ${date}`, "After each set write kg x reps, e.g. 60 x 10", ""];
  items.forEach((item) => {
    const sets = Math.max(1, Math.min(10, Number((item.target.match(/^(\d+)/) || [])[1]) || 3));
    lines.push(`${item.name} · ${item.target}${HINTS[item.kind] || ""}`);
    for (let i = 1; i <= sets; i++) {
      lines.push(`${i})`);
    }
    lines.push("");
  });
  return lines.join("\n").trim() + "\n";
}

// "Bench  Press!" -> "benchpress": to compare names without spaces, capitals or signs
function simple(name) {
  return name.toLowerCase().replace(/[^a-z0-9а-яё]/g, "");
}

// How many letters must change to turn a into b (to forgive reading mistakes, e.g. "Deadlitt")
function distance(a, b) {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) {
      next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    row = next;
  }
  return row[b.length];
}

// The user's exercise that a written name means, or null
export function matchExercise(written, exercises) {
  const goal = simple(written);
  if (!goal) return null;
  const exact = exercises.find((e) => simple(e.name) === goal);
  if (exact) return exact;
  let best = null;
  let bestDistance = Infinity;
  exercises.forEach((e) => {
    const d = distance(goal, simple(e.name));
    if (d < bestDistance) {
      best = e;
      bestDistance = d;
    }
  });
  // Allow about one wrong letter in five
  return bestDistance <= Math.max(1, Math.floor(goal.length / 5)) ? best : null;
}

// Typing and reading mistakes made alike: "×", Cyrillic "х", "*" -> "x"; "62,5" -> "62.5"
function tidyLine(line) {
  return line
    .replace(/[×хХX*✕]/g, "x")
    .replace(/(\d),(\d)/g, "$1.$2")
    .replace(/\s+/g, " ")
    .trim();
}

const SET_LINE = /^(\d{1,2})\s*[).:|\]}»-]\s*(.*)$/;

// Numbers too big to be right, e.g. "62.5" read as "625" from a screenshot: shown as "check"
function tooBig(set) {
  if (set.distance != null) return set.distance > 300 || set.seconds > 86400;
  return set.weight > 500 || set.reps > 100 || set.seconds > 3600;
}

// What was written for one set, e.g. "100 x 8" -> { weight: 100, reps: 8 }. null if nothing was written.
export function readSet(text, kind) {
  const set = readNumbers(text, kind);
  if (set && tooBig(set)) set.unsure = true;
  return set;
}

function readNumbers(text, kind) {
  const t = tidyLine(text).toLowerCase();
  if (!/\d/.test(t)) return null;
  const bodyweight = /\b(bw|body ?weight|св)\b/.test(t);
  if (kind === "distance") return readDistance(t);
  const pair = t.match(/(\d+(?:\.\d+)?)\s*(?:kg|кг)?\s*x\s*(\d+(?:\.\d+)?)/);
  const numbers = (t.match(/\d+(?:\.\d+)?/g) || []).map(Number);

  if (kind === "timed") {
    // "45", "45s", "45 sec"; with extra weight: "10 x 45"
    if (pair) return { weight: Number(pair[1]), reps: null, seconds: Math.round(Number(pair[2])), unsure: false };
    return { weight: 0, reps: null, seconds: Math.round(numbers[numbers.length - 1]), unsure: numbers.length > 1 };
  }
  if (pair) return { weight: Number(pair[1]), reps: Math.round(Number(pair[2])), seconds: null, unsure: false };
  if (numbers.length >= 2) return { weight: numbers[0], reps: Math.round(numbers[1]), seconds: null, unsure: numbers.length > 2 };
  if (bodyweight || kind === "bodyweight") return { weight: 0, reps: Math.round(numbers[0]), seconds: null, unsure: false };
  // One number for an exercise with weights: we cannot tell if it is the kg or the reps
  return { weight: null, reps: Math.round(numbers[0]), seconds: null, unsure: true };
}

// A run: "5 km 27:30", "5 27:30", "5.2km 1:02:10", or just "5 km". A time is minutes:seconds.
function readDistance(t) {
  const time = t.match(/(\d{1,2}):(\d\d)(?::(\d\d))?/);
  let seconds = null;
  if (time) {
    seconds = time[3] != null
      ? Number(time[1]) * 3600 + Number(time[2]) * 60 + Number(time[3])
      : Number(time[1]) * 60 + Number(time[2]);
  }
  const rest = time ? t.replace(time[0], " ") : t;
  const distance = (rest.match(/\d+(?:\.\d+)?/) || [])[0];
  if (distance == null) return seconds ? { weight: 0, reps: null, seconds, distance: null, unsure: true } : null;
  return { weight: 0, reps: null, seconds, distance: Number(distance), unsure: false };
}

// Reads a filled-in sheet. exercises: the user's exercises ({ name, kind }).
// Returns { date, groups: [{ written, exercise, sets }] }; exercise is null when no match was found.
export function readSheet(text, exercises) {
  const result = { date: null, groups: [] };
  let group = null;
  text.split(/\r?\n/).forEach((raw) => {
    const line = tidyLine(raw);
    if (!line) return;
    const date = line.match(/\b(20\d\d)-(\d\d)-(\d\d)\b/);
    if (/^gymtrack\b/i.test(line)) {
      if (date) result.date = date[0];
      return;
    }
    if (/^after each set/i.test(line)) return;

    const setLine = line.match(SET_LINE);
    if (setLine && group) {
      const set = readSet(setLine[2], group.exercise ? group.exercise.kind : "weights");
      if (set) group.sets.push(set);
      return;
    }
    if (/[a-zа-яё]{2}/i.test(line)) {
      // An exercise: its name is before " · " (a screenshot may read it as " - "), or before the target ("3 x 8")
      const written = line.split(/\s[·•\-–—]\s/)[0].replace(/\s*[-–(·]?\s*\d+\s*x\s*\d+.*$/, "").replace(/[-–·\s]+$/, "").trim();
      group = { written, exercise: matchExercise(written, exercises), sets: [] };
      result.groups.push(group);
    }
  });
  // Lines that are not one of your exercises and have no sets (e.g. "< Notes" at the top of a screenshot) are left out
  result.groups = result.groups.filter((g) => g.exercise || g.sets.length);
  return result;
}
