// The SavedWorkout class: a workout the user builds and saves, e.g. "Push day" (the workout builder).
// It is a list of exercises, each with the sets and reps to aim for, written the same way as in
// the ready-made plans ("3 × 10"). So the Log page can fill in the sets for it, like for a plan.
import { Database } from "./database.js";
import { tidyName } from "./exercise.js";

export const MAX_SETS = 10;
export const MAX_ITEMS = 15; // exercises in one saved workout

// What to aim for, e.g. "3 × 10", "3 × 45 seconds" for a timed exercise like a plank,
// or "1 × 5 km" for a run
export function targetText(sets, amount, kind) {
  return `${sets} × ${amount}${{ timed: " seconds", distance: " km" }[kind] || ""}`;
}

export class SavedWorkout {
  constructor(id, name, items) {
    this.id = id;
    this.name = name;
    // items: one entry per exercise, e.g. { name: "Bench press", target: "3 × 10" }
    this.items = items;
  }

  // Loads this user's saved workouts, sorted A to Z.
  static async getAll(uid) {
    const rows = await Database.getAll(`users/${uid}/savedWorkouts`);
    return rows
      .map((row) => new SavedWorkout(row.id, row.name, row.items || []))
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  // Checks a new saved workout before it is saved. Returns a message for the user, or "" if it is fine.
  static problem(name, items, have) {
    if (!tidyName(name)) {
      return "Give your workout a name, for example Push day.";
    }
    if (have.some((w) => w.name.toLowerCase() === tidyName(name).toLowerCase())) {
      return `You already have a workout called ${tidyName(name)}.`;
    }
    if (items.length === 0) {
      return "Add at least one exercise to your workout.";
    }
    return "";
  }

  // Saves a new workout for this user.
  static async add(uid, name, items) {
    const data = { name: tidyName(name), items: items.map((i) => ({ name: i.name, target: i.target })) };
    const id = await Database.save(`users/${uid}/savedWorkouts`, data);
    return new SavedWorkout(id, data.name, data.items);
  }

  // A day from a ready-made plan as a saved workout, e.g. "Day 1 · Push"
  static fromPlanDay(day, number) {
    return {
      name: `Day ${number} · ${day.title}`,
      items: day.exercises.map(([name, target]) => ({ name, target }))
    };
  }

  // Deletes this saved workout. Workouts already logged with it stay.
  async delete(uid) {
    await Database.delete(`users/${uid}/savedWorkouts/${this.id}`);
  }
}
