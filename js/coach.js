// What to try today, from what you did last time ("double progression"):
// stay at a weight until you reach the top of the rep range in every set, then add 2.5 kg
// and start again at the bottom of the range. No Firebase here: history in, advice out.
import { kg, describeSets, km, timeText, paceText } from "./format.js";

export const STEP_KG = 2.5;

// "3 × 8–12" -> { sets: 3, low: 8, high: 12 }, "4 × 10" -> { sets: 4, low: 10, high: 10 },
// "3 × as many as you can" -> { sets: 3, low: null, high: null }, "3 × 45 seconds" -> { sets: 3, low: 45, high: 45 },
// "1 × 5 km" -> { sets: 1, km: 5 }. Anything else -> null.
export function parseTarget(target) {
  const match = String(target || "").match(/^(\d+)\s*×\s*(.*)$/);
  if (!match) return null;
  const sets = Number(match[1]);
  const rest = match[2];
  const kmMatch = rest.match(/^([\d.]+)\s*km/);
  if (kmMatch) return { sets, km: Number(kmMatch[1]) };
  const range = rest.match(/^(\d+)(?:\s*[–-]\s*(\d+))?/);
  if (!range) return { sets, low: null, high: null };
  return { sets, low: Number(range[1]), high: Number(range[2] || range[1]) };
}

// Rounds to the nearest 2.5 kg, the smallest pair of plates in most gyms
function roundKg(weight) {
  return Math.max(0, Math.round(weight / STEP_KG) * STEP_KG);
}

// The days an exercise was done before today, newest first: [{ date, sets }]
function pastDays(sets, today) {
  const days = [];
  sets.filter((s) => s.date < today).forEach((s) => {
    let day = days.find((d) => d.date === s.date);
    if (!day) {
      day = { date: s.date, sets: [] };
      days.push(day);
    }
    day.sets.push(s);
  });
  return days.sort((a, b) => b.date.localeCompare(a.date));
}

// The advice for one exercise. sets: from WorkoutHistory.setsFor(name). kind: "weights", "bodyweight",
// "timed" or "distance". target: the plan's "3 × 8–12", or "" if there is none.
// Returns { text, weight?, reps?, seconds?, distance? } (the numbers to fill in), or null if there is
// nothing to go on yet.
export function suggestion(sets, kind, target, today) {
  const goal = parseTarget(target);
  const days = pastDays(sets, today);
  if (days.length === 0) {
    if (kind === "weights") {
      const reps = goal && goal.low ? `${goal.low}${goal.high > goal.low ? `–${goal.high}` : ""}` : "8–12";
      return { text: `First time: pick a weight you can lift ${reps} times with good form, and stop 1–2 reps short of failing.` };
    }
    return null;
  }
  const last = days[0].sets;
  const lastText = `Last time ${describeSets(last)}.`;

  if (kind === "distance") {
    const best = last.find((s) => s.seconds) || last[0];
    const pace = paceText(best.distance, best.seconds);
    return {
      text: pace ? `Last time ${km(best.distance)} in ${timeText(best.seconds)} (${pace}). Beat that pace today.` : `${lastText} Go a little further today.`,
      distance: best.distance
    };
  }
  if (kind === "timed") {
    const longest = Math.max(...last.map((s) => s.seconds || 0));
    return { text: `${lastText} Try to hold ${longest + 5} s today.`, seconds: longest + 5 };
  }
  if (kind === "bodyweight") {
    const most = Math.max(...last.map((s) => s.reps || 0));
    const reps = goal && goal.high && most >= goal.high ? goal.high : most + 1;
    return { text: `${lastText} Aim for ${reps} reps in your first set.`, reps };
  }

  // Weights: the heaviest weight of last time, and the sets done with it
  const top = Math.max(...last.map((s) => s.weight || 0));
  if (!top) return { text: lastText };
  const topReps = last.filter((s) => s.weight === top).map((s) => s.reps || 0);
  const high = goal && goal.high ? goal.high : Math.max(...topReps);
  const low = goal && goal.low ? goal.low : high;
  const wanted = goal ? goal.sets : topReps.length;

  // Two hard workouts in a row at this weight, well short of the range: go lighter and build back up
  const before = days[1] && days[1].sets;
  const struggled = (daySets) => {
    const most = Math.max(...daySets.filter((s) => s.weight === top).map((s) => s.reps || 0));
    return most < low - 1;
  };
  if (goal && goal.low && before && Math.max(...before.map((s) => s.weight || 0)) === top && struggled(last) && struggled(before)) {
    const lighter = roundKg(top * 0.9);
    return { text: `${lastText} Two tough workouts in a row: drop to ${kg(lighter)} kg and build back up.`, weight: lighter, reps: low };
  }

  // Every set at the top of the range: time to add weight
  if (topReps.length >= Math.min(wanted, 3) && topReps.every((r) => r >= high)) {
    const heavier = top + STEP_KG;
    return { text: `${lastText} You did ${high} reps in every set: try ${kg(heavier)} kg × ${low} today.`, weight: heavier, reps: low };
  }

  // Not there yet: same weight, one more rep
  const aim = Math.min(high, Math.min(...topReps) + 1);
  return { text: `${lastText} Stay at ${kg(top)} kg and aim for ${aim} reps in every set.`, weight: top, reps: aim };
}

// How a finished workout compares with last time, per set (workout mode's summary).
// change: 0.08 for 8% more weight per set; null if there is nothing to compare with.
export function changeText(change) {
  if (change == null) return null;
  const percent = Math.round(Math.abs(change) * 100);
  if (percent < 3) return { kind: "same", text: "About as heavy per set as last time you did these exercises." };
  if (change > 0) return { kind: "up", text: `▲ ${percent}% more weight per set than last time you did these exercises.` };
  return { kind: "down", text: `A lighter day: ${percent}% less weight per set than last time. Easier days help you recover.` };
}
