// Progress over time: the numbers behind the charts on the Bests page, and the answer to
// "am I getting stronger?". No Firebase here: workouts in, numbers out, so it is easy to check.
import { addDays } from "./format.js";

// How many days count as "now" when we compare: the last 4 weeks, against the 4 weeks before
export const RECENT_DAYS = 28;

// A guess of the most you could lift once (one-rep max), from a set of several reps.
// This is the Epley formula: weight × (1 + reps / 30). 100 kg × 5 -> about 117 kg.
// It is only a guess, and a poor one for long sets, so sets of more than 12 reps are not used.
export function estimatedMax(weight, reps) {
  if (!weight || !reps || reps > 12) return null;
  return reps === 1 ? weight : weight * (1 + reps / 30);
}

// The kind of an exercise, from how its sets were saved
export function kindOfSets(sets) {
  if (sets.some((s) => s.distance != null)) return "distance";
  if (sets.some((s) => s.seconds != null)) return "timed";
  if (sets.every((s) => !s.weight)) return "bodyweight";
  return "weights";
}

// What can be drawn for each kind of exercise. better: "up" if a higher number is better.
// value(sets) turns one day's sets into one number (or null if it cannot).
export const METRICS = {
  weights: [
    { id: "e1rm", name: "Est. 1RM", unit: "kg", better: "up", about: "The most you could lift once, worked out from your sets (Epley formula).",
      value: (sets) => best(sets.map((s) => estimatedMax(s.weight, s.reps))) },
    { id: "top", name: "Top weight", unit: "kg", better: "up", about: "The heaviest set of each workout.",
      value: (sets) => best(sets.map((s) => s.weight)) },
    { id: "volume", name: "Volume", unit: "kg", better: "up", about: "Weight × reps of every set, added up.",
      value: (sets) => sets.reduce((sum, s) => sum + (s.reps || 0) * (s.weight || 0), 0) || null }
  ],
  bodyweight: [
    { id: "reps", name: "Best set", unit: "reps", better: "up", about: "The most reps in one set.",
      value: (sets) => best(sets.map((s) => s.reps)) },
    { id: "total", name: "Total reps", unit: "reps", better: "up", about: "All the reps of the workout, added up.",
      value: (sets) => sets.reduce((sum, s) => sum + (s.reps || 0), 0) || null }
  ],
  timed: [
    { id: "longest", name: "Longest", unit: "s", better: "up", about: "The longest set of each workout.",
      value: (sets) => best(sets.map((s) => s.seconds)) },
    { id: "total", name: "Total time", unit: "s", better: "up", about: "All the seconds of the workout, added up.",
      value: (sets) => sets.reduce((sum, s) => sum + (s.seconds || 0), 0) || null }
  ],
  distance: [
    { id: "pace", name: "Pace", unit: "/km", better: "down", about: "Time per km over the whole workout. Lower is faster.",
      value: (sets) => {
        const timed = sets.filter((s) => s.distance > 0 && s.seconds);
        const km = timed.reduce((sum, s) => sum + s.distance, 0);
        return km ? timed.reduce((sum, s) => sum + s.seconds, 0) / km : null;
      } },
    { id: "distance", name: "Distance", unit: "km", better: "up", about: "All the km of the workout, added up.",
      value: (sets) => sets.reduce((sum, s) => sum + (s.distance || 0), 0) || null }
  ]
};

function best(numbers) {
  const real = numbers.filter((n) => n != null && n > 0);
  return real.length ? Math.max(...real) : null;
}

// The points of a chart: one per workout day, oldest first, e.g. [{ date: "2026-11-09", value: 117 }]
// sets: from WorkoutHistory.setsFor (each with its date)
export function points(sets, metric) {
  const days = new Map();
  sets.forEach((s) => {
    if (!days.has(s.date)) days.set(s.date, []);
    days.get(s.date).push(s);
  });
  return [...days]
    .map(([date, daySets]) => ({ date, value: metric.value(daySets) }))
    .filter((p) => p.value != null)
    .sort((a, b) => a.date.localeCompare(b.date));
}

// How the last 4 weeks compare with before, for one exercise.
// Returns null if the exercise was not done in the last 4 weeks, or there is nothing to compare with.
// Otherwise { now, before, change } where change is e.g. 0.05 for 5% better (minus if worse).
export function compare(chartPoints, better, today) {
  const recentFrom = addDays(today, -RECENT_DAYS + 1);
  const recent = chartPoints.filter((p) => p.date >= recentFrom && p.date <= today);
  const older = chartPoints.filter((p) => p.date < recentFrom);
  if (recent.length === 0 || older.length === 0) return null;
  // Before: the 4 weeks before that, or, after a break, the last time it was done
  const beforeFrom = addDays(recentFrom, -RECENT_DAYS);
  const window = older.filter((p) => p.date >= beforeFrom);
  const pick = better === "down" ? Math.min : Math.max;
  const now = pick(...recent.map((p) => p.value));
  const before = window.length ? pick(...window.map((p) => p.value)) : older[older.length - 1].value;
  const change = better === "down" ? (before - now) / before : (now - before) / before;
  return { now, before, change, since: window.length ? window[0].date : older[older.length - 1].date };
}

// Changes smaller than this (1%) count as "the same"
export const SAME = 0.01;

// "Am I getting stronger?" for every exercise: the main number of each kind
// (est. 1RM, most reps, longest time, pace), last 4 weeks against before.
// history: a WorkoutHistory. Returns { results: [{ name, metric, now, before, change }], stronger, weaker, same }
export function strengthCheck(history, today) {
  const names = [...new Set(history.workouts.flatMap((w) => w.sets.map((s) => s.exerciseName)))];
  const results = [];
  names.forEach((name) => {
    const sets = history.setsFor(name);
    const kind = kindOfSets(sets);
    // For weights, est. 1RM; if every set was over 12 reps, the top weight instead
    const choices = METRICS[kind];
    for (const metric of kind === "weights" ? choices.slice(0, 2) : choices.slice(0, 1)) {
      const result = compare(points(sets, metric), metric.better, today);
      if (result) {
        results.push({ name, metric, ...result });
        break;
      }
    }
  });
  results.sort((a, b) => b.change - a.change || a.name.localeCompare(b.name));
  return {
    results,
    stronger: results.filter((r) => r.change > SAME).length,
    weaker: results.filter((r) => r.change < -SAME).length,
    same: results.filter((r) => Math.abs(r.change) <= SAME).length
  };
}
