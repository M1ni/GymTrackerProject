// "Last week in review" and "November in review" on the Log page: how much you trained,
// your new bests, and how it compares with the period before.
import { bestOf, bestField } from "./history.js";
import { addDays, weekStart, bestText } from "./format.js";

const LONG_MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

function totals(workouts) {
  const sets = workouts.flatMap((w) => w.sets).filter((s) => !s.warmup);
  return {
    workouts: workouts.length,
    sets: sets.length,
    kg: Math.round(sets.reduce((sum, s) => sum + (s.reps || 0) * (s.weight || 0), 0))
  };
}

// The numbers for the days from start to end (both "YYYY-MM-DD"), and for the same number of days before.
// history: a WorkoutHistory. Returns null if there was no workout in that time.
export function recapFor(history, start, end, label) {
  const inside = history.workouts.filter((w) => w.date >= start && w.date <= end);
  if (inside.length === 0) return null;
  const length = Math.round((Date.parse(end) - Date.parse(start)) / 86400000) + 1;
  const beforeStart = addDays(start, -length);
  const before = history.workouts.filter((w) => w.date >= beforeStart && w.date < start);

  // New bests: better than anything before this time (an exercise done for the first time does not count)
  const names = [...new Set(inside.flatMap((w) => w.sets.map((s) => s.exerciseName)))];
  const bests = [];
  names.forEach((name) => {
    const sets = history.setsFor(name);
    const older = sets.filter((s) => s.date < start);
    const now = sets.filter((s) => s.date >= start && s.date <= end);
    if (older.length === 0 || now.length === 0) return;
    const was = bestOf(older);
    const is = bestOf(now);
    const field = bestField(was);
    if (bestField(is) === field && is[field] > was[field]) bests.push({ name, text: bestText(is) });
  });

  return { label, start, end, now: totals(inside), before: before.length ? totals(before) : null, bests };
}

// Which recap to show today, if any: the month just finished during the first 3 days of a month,
// otherwise last week during the first 3 days of a week (Monday to Wednesday).
export function recapToday(history, today) {
  const day = Number(today.slice(8, 10));
  if (day <= 3) {
    const firstOfThisMonth = `${today.slice(0, 8)}01`;
    const end = addDays(firstOfThisMonth, -1);
    const start = `${end.slice(0, 8)}01`;
    const recap = recapFor(history, start, end, `${LONG_MONTHS[Number(end.slice(5, 7)) - 1]} in review`);
    if (recap) return recap;
  }
  const monday = weekStart(today);
  if (addDays(monday, 2) >= today) {
    return recapFor(history, addDays(monday, -7), addDays(monday, -1), "Last week in review");
  }
  return null;
}
