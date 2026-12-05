// How often you train: the numbers behind the Today card (Log page) and the calendar (History page).
// No Firebase here: workouts in, numbers out.
import { addDays, weekStart } from "./format.js";

// One entry per day you trained: date -> { sets, exercises, kg }
export function trainingDays(workouts) {
  const days = new Map();
  workouts.forEach((workout) => {
    if (workout.sets.length === 0) return;
    const day = days.get(workout.date) || { sets: 0, names: new Set(), kg: 0 };
    workout.sets.filter((s) => !s.warmup).forEach((s) => {
      day.sets++;
      day.names.add(s.exerciseName.toLowerCase());
      day.kg += (s.reps || 0) * (s.weight || 0);
    });
    days.set(workout.date, day);
  });
  const result = new Map();
  days.forEach((day, date) => result.set(date, { sets: day.sets, exercises: day.names.size, kg: day.kg }));
  return result;
}

// Weeks in a row (Monday to Sunday) with at least one workout, up to this week.
// A week with no workout yet does not break the streak until it is over.
export function weekStreak(dates, today) {
  const weeks = new Set(dates.map(weekStart));
  let monday = weekStart(today);
  if (!weeks.has(monday)) monday = addDays(monday, -7);
  let count = 0;
  while (weeks.has(monday)) {
    count++;
    monday = addDays(monday, -7);
  }
  return count;
}

// The most weeks in a row there has ever been
export function longestWeekStreak(dates) {
  const weeks = [...new Set(dates.map(weekStart))].sort();
  let best = 0;
  let run = 0;
  weeks.forEach((monday, i) => {
    run = i > 0 && addDays(weeks[i - 1], 7) === monday ? run + 1 : 1;
    best = Math.max(best, run);
  });
  return best;
}

// Whole days from one date to another, e.g. ("2026-12-01", "2026-12-04") -> 3
export function daysBetween(from, to) {
  const day = (text) => Date.UTC(Number(text.slice(0, 4)), Number(text.slice(5, 7)) - 1, Number(text.slice(8, 10)));
  return Math.round((day(to) - day(from)) / 86400000);
}

// "today", "yesterday", "3 days ago"
export function agoText(date, today) {
  const days = daysBetween(date, today);
  if (days <= 0) return "today";
  if (days === 1) return "yesterday";
  return `${days} days ago`;
}

// How dark a calendar square is, 0 (no workout) to 4, from the number of sets that day.
// The steps follow your own training (a quarter of your days in each), so a light
// trainer and a heavy one both see the whole range.
export function levels(days) {
  const counts = [...days.values()].map((d) => d.sets).sort((a, b) => a - b);
  const at = (share) => counts[Math.min(counts.length - 1, Math.floor(counts.length * share))];
  const steps = counts.length ? [at(0.25), at(0.5), at(0.75)] : [];
  return (sets) => {
    if (!sets) return 0;
    if (sets <= steps[0]) return 1;
    if (sets <= steps[1]) return 2;
    if (sets <= steps[2]) return 3;
    return 4;
  };
}
