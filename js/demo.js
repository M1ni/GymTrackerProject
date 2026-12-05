// Sample workouts for an empty account, to try GymTrack or show it in a presentation:
// 12 weeks of the beginner plan "Push, legs, pull" (Monday, Wednesday, Friday), slowly getting
// stronger, with a missed week, a run on some Saturdays, and body weight every Monday.
// demoData() is plain data (easy to test); addDemoData() saves it for a user.
import { Database } from "./database.js";
import { Exercise, kindOf } from "./exercise.js";
import { TrainingPlan } from "./plans.js";
import { addDays, weekStart } from "./format.js";

export const DEMO_WEEKS = 12;

// Where each exercise starts 12 weeks ago, and how much it goes up every two weeks.
// Bodyweight exercises start at a number of reps instead.
const START = {
  "Bench press": [50, 2.5],
  "Shoulder press": [30, 1.25],
  "Squat": [60, 5],
  "Lunges": [16, 2],
  "Calf raises": [40, 5],
  "Deadlift": [80, 5],
  "Barbell row": [45, 2.5],
  "Biceps curls": [10, 1],
  "Triceps dips": [8, 0]
};

const round = (kg) => Math.round(kg * 4) / 4;

// today: "YYYY-MM-DD". Returns { plan, exercises: [names], workouts: [{ date, savedAt, sets }], bodyweight: [{ date, kg }] }
export function demoData(today) {
  const plan = TrainingPlan.findPlan("Build muscle", "Beginner", 3);
  const firstMonday = addDays(weekStart(today), -7 * (DEMO_WEEKS - 1));
  const workouts = [];
  const bodyweight = [];
  let savedAt = 1;
  for (let week = 0; week < DEMO_WEEKS; week++) {
    const monday = addDays(firstMonday, week * 7);
    const step = Math.floor(week / 2); // a little heavier every two weeks
    if (monday <= today) bodyweight.push({ date: monday, kg: round(81.6 - week * 0.15 + (week % 3) * 0.2) });
    if (week === 7) continue; // one missed week (a holiday)
    plan.schedule.forEach((day, d) => {
      const date = addDays(monday, d * 2); // Mon, Wed, Fri
      if (date >= today) return; // only days already gone
      const sets = [];
      day.exercises.forEach(([name, target]) => {
        const count = Number(target.split(" ")[0]);
        const goal = parseInt(target.split("× ")[1], 10); // "3 × 10 each leg" -> 10
        const [start, up] = START[name];
        for (let i = 0; i < count; i++) {
          if (kindOf(name) === "bodyweight") {
            sets.push({ exerciseName: name, reps: start + step - i, weight: 0 });
          } else {
            // The last set of the day is a rep or two short, as it often is
            sets.push({ exerciseName: name, reps: i === count - 1 ? goal - (week % 2) - 1 : goal, weight: start + step * up });
          }
        }
      });
      workouts.push({ date, savedAt: savedAt++, sets });
    });
    // A 5 km run on every other Saturday, a little faster each time
    const saturday = addDays(monday, 5);
    if (week % 2 === 1 && saturday < today) {
      workouts.push({ date: saturday, savedAt: savedAt++, sets: [{ exerciseName: "Running", distance: 5, seconds: 1800 - week * 25, weight: 0 }] });
    }
  }
  const exercises = [...new Set(plan.schedule.flatMap((day) => day.exercises.map(([name]) => name))), "Running"];
  return { plan, exercises, workouts, bodyweight };
}

// Saves the sample data for this user, and makes the beginner plan theirs (starting 12 weeks ago).
// have: the user's exercises, so none is added twice.
export async function addDemoData(uid, today, have) {
  const data = demoData(today);
  await Exercise.addMissing(uid, data.exercises, have);
  await Database.saveMany(`users/${uid}/workouts`, data.workouts);
  await Promise.all(data.bodyweight.map((entry) => Database.set(`users/${uid}/bodyweight/${entry.date}`, entry)));
  await data.plan.use(uid, today);
  return data;
}
