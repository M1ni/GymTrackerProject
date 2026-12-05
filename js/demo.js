// Sample workouts for an empty account, to try GymTrack or show it in a presentation.
// You pick a sample history (SAMPLES) or make your own (goal, level, days a week, how many weeks,
// and a weekly run). The workouts follow the chosen plan and look like a real person's:
// - each exercise gets stronger, quickly at first and then more slowly (beginners faster);
// - every 6th week is a lighter week (a deload) on the longer histories;
// - now and then a workout is missed, or a day is weaker and the last set falls short;
// - the first big lift of the day starts with warm-up sets;
// - a break (a holiday, or being ill) loses a little strength, which then comes back;
// - body weight is logged every Monday, and goes up slowly when the goal is to build muscle.
// The numbers come from a fixed seed, so the same choice always makes the same history.
// demoData() is plain data (easy to test); addDemoData() saves it for a user.
import { Database } from "./database.js";
import { Exercise, kindOf } from "./exercise.js";
import { TrainingPlan } from "./plans.js";
import { addDays, weekStart } from "./format.js";

export const DEMO_WEEKS = 12; // the length of the first sample

// The sample histories to choose from
export const SAMPLES = [
  {
    id: "first-months", name: "First 3 months",
    text: "A beginner building muscle, 3 days a week. Fast progress on every lift, and one missed week.",
    goal: "Build muscle", level: "Beginner", days: 3, weeks: 12, runs: false, breakAt: 7, breakWeeks: 1
  },
  {
    id: "strength-block", name: "Strength block",
    text: "Four months of heavy fives and triples, 4 days a week, with lighter weeks. New bests on all the big lifts.",
    goal: "Get stronger", level: "Intermediate", days: 4, weeks: 16, runs: false, breakAt: null, breakWeeks: 0
  },
  {
    id: "half-year", name: "Half a year",
    text: "Six months of building muscle, 4 days a week, and a run on Saturdays. A long history for the charts and the calendar.",
    goal: "Build muscle", level: "Intermediate", days: 4, weeks: 26, runs: true, breakAt: 15, breakWeeks: 2
  },
  {
    id: "comeback", name: "Back after a break",
    text: "A beginner getting stronger, 3 days a week, then three weeks off. Some strength is lost, and comes back fast.",
    goal: "Get stronger", level: "Beginner", days: 3, weeks: 14, runs: false, breakAt: 7, breakWeeks: 3
  }
];

// The strength each exercise starts with: an estimated one-rep max in kg (for a beginner).
// An intermediate starts at 1.6 times this.
const START = {
  "Squat": 70, "Front squat": 55, "Bench press": 55, "Deadlift": 90, "Romanian deadlift": 70,
  "Shoulder press": 35, "Barbell row": 50, "Incline dumbbell press": 22, "Lat pulldown": 50,
  "Leg press": 120, "Leg curls": 35, "Lateral raises": 8, "Triceps pushdowns": 25,
  "Biceps curls": 12, "Calf raises": 60, "Lunges": 20
};
// Reps (or seconds) a beginner can do at the start, for exercises without weights
const START_REPS = { "Pull-ups": 5, "Triceps dips": 8, "Plank": 40 };
const WEEK = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const BIG_LIFTS = ["Squat", "Front squat", "Bench press", "Deadlift", "Shoulder press"];
const DUMBBELLS = ["Incline dumbbell press", "Lateral raises", "Biceps curls", "Lunges"];

// A small random number maker with a seed (mulberry32), so a history is the same every time
function randomFrom(text) {
  let seed = 0;
  for (const char of text) seed = (Math.imul(seed, 31) + char.charCodeAt(0)) | 0;
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const roundTo = (kg, step) => Math.max(step, Math.round(kg / step) * step);

// The weight to use for some reps, leaving a rep or two in reserve (Epley's formula, backwards)
function weightFor(oneRepMax, reps, name) {
  const reserve = reps <= 6 ? 0.96 : 0.92; // heavy sets are closer to the limit
  return roundTo((oneRepMax / (1 + reps / 30)) * reserve, DUMBBELLS.includes(name) ? 1 : 2.5);
}

// How many reps can be done with a weight, from the one-rep max (Epley's formula)
const repsWith = (oneRepMax, weight) => 30 * (oneRepMax / weight - 1);

// options: { goal, level, days, weeks, runs, breakAt (a week number, or null), breakWeeks }, or a sample's id.
// today: "YYYY-MM-DD". Returns { plan, options, exercises: [names], workouts: [{ date, savedAt, sets }], bodyweight: [{ date, kg }] }
export function demoData(today, options = SAMPLES[0]) {
  if (typeof options === "string") options = SAMPLES.find((s) => s.id === options) || SAMPLES[0];
  const { goal, level, days, weeks, runs } = options;
  const breakAt = options.breakAt ?? null;
  const breakWeeks = options.breakWeeks || 0;
  const plan = TrainingPlan.findPlan(goal, level, days);
  const random = randomFrom(`${goal}|${level}|${days}|${weeks}|${runs}|${breakAt}|${breakWeeks}`);
  const beginner = level === "Beginner";
  const strength = goal === "Get stronger";

  // Each exercise's strength now: a one-rep max in kg, or the reps (seconds) it can do
  const power = {};
  plan.exerciseNames().forEach((name) => {
    const kind = kindOf(name);
    power[name] = kind === "weights"
      ? (START[name] || 40) * (beginner ? 1 : 1.6)
      : (START_REPS[name] || 10) * (beginner ? 1 : 1.8);
  });

  const firstMonday = addDays(weekStart(today), -7 * (weeks - 1));
  const workouts = [];
  const bodyweight = [];
  let kg = beginner ? 76 : 80;
  let savedAt = 1;
  let trained = 0; // weeks trained so far (progress slows down with it)
  let pace = beginner ? 390 : 330; // seconds per km for the run

  for (let week = 0; week < weeks; week++) {
    const monday = addDays(firstMonday, week * 7);
    const onBreak = breakAt !== null && week >= breakAt && week < breakAt + breakWeeks;
    const deload = weeks > 12 && week % 6 === 5 && !onBreak;

    // Body weight every Monday: slowly up when building muscle, with the usual ups and downs
    kg += (strength ? 0.05 : 0.12) + (onBreak ? -0.1 : 0);
    if (monday <= today) bodyweight.push({ date: monday, kg: Math.round((kg + (random() - 0.5) * 0.6) * 10) / 10 });

    if (onBreak) {
      // A week off: a little strength is lost
      Object.keys(power).forEach((name) => { power[name] *= 0.97; });
      continue;
    }

    // Getting stronger: quickly at first, then more slowly. Faster for beginners, and just after a break.
    const comingBack = breakAt !== null && week >= breakAt + breakWeeks && week < breakAt + breakWeeks + 2;
    const rate = (beginner ? 0.028 : 0.013) * Math.pow(beginner ? 0.95 : 0.97, trained) * (comingBack ? 2.5 : 1) * (deload ? 0 : 1);
    trained += 1;
    Object.keys(power).forEach((name) => {
      const kind = kindOf(name);
      if (kind === "weights") power[name] *= 1 + rate * (strength && BIG_LIFTS.includes(name) ? 1.2 : BIG_LIFTS.includes(name) ? 1 : 0.7);
      else power[name] += (beginner ? 0.35 : 0.15) * (kind === "timed" ? 4 : 1) * (deload ? 0 : 1);
    });

    plan.schedule.forEach((day) => {
      const date = addDays(monday, WEEK.indexOf(day.day));
      if (date >= today) return; // only days already gone
      if (random() < 0.06) return; // a missed workout
      const dayForm = random() < 0.12 ? 0.95 : 1 + (random() - 0.5) * 0.04; // now and then a weak day
      const sets = [];
      day.exercises.forEach(([name, target], index) => {
        const kind = kindOf(name);
        let count = Number(target.split(" ")[0]);
        if (deload) count = Math.max(1, count - 1);
        const goalReps = parseInt(target.split("× ")[1], 10); // "3 × 10 each leg" -> 10, "3 × as many as you can" -> NaN
        if (kind === "weights") {
          const max = power[name] * dayForm;
          const weight = weightFor(power[name] * (deload ? 0.85 : 1), goalReps, name);
          if (index === 0 && BIG_LIFTS.includes(name) && weight >= 40) {
            // Warm-ups before the first big lift
            sets.push({ exerciseName: name, reps: 8, weight: roundTo(weight * 0.5, 2.5), warmup: true });
            sets.push({ exerciseName: name, reps: 3, weight: roundTo(weight * 0.75, 2.5), warmup: true });
          }
          for (let i = 0; i < count; i++) {
            const can = repsWith(max, weight) - 0.7 * i; // each set a little harder
            let reps = Math.max(1, Math.min(goalReps, Math.round(can)));
            if (i === count - 1 && can > goalReps + 1.5) reps = goalReps + 1; // a good day: one more on the last set
            sets.push({ exerciseName: name, reps, weight });
          }
        } else if (kind === "timed") {
          const seconds = Math.min(Math.round(power[name] * dayForm / 5) * 5, (goalReps || 30) + 30);
          for (let i = 0; i < count; i++) sets.push({ exerciseName: name, seconds: Math.max(10, seconds - i * 5), weight: 0 });
        } else {
          const can = power[name] * dayForm;
          for (let i = 0; i < count; i++) {
            const reps = Math.max(1, Math.round(Number.isNaN(goalReps) ? can - i : Math.min(goalReps, can - i * 0.7)));
            sets.push({ exerciseName: name, reps, weight: 0 });
          }
        }
      });
      workouts.push({ date, savedAt: savedAt++, sets });
    });

    // A run on Saturdays: mostly 5 km, a longer one every fourth week, a little faster over time
    const saturday = addDays(monday, 5);
    if (runs && saturday < today && random() > 0.1) {
      pace -= beginner ? 2 : 0.8;
      const distance = week % 4 === 3 ? 8 : 5;
      const seconds = Math.round(distance * (pace + (distance > 5 ? 15 : 0)) * (1 + (random() - 0.5) * 0.03));
      workouts.push({ date: saturday, savedAt: savedAt++, sets: [{ exerciseName: "Running", distance, seconds, weight: 0 }] });
    }
  }
  const exercises = [...plan.exerciseNames(), ...(runs ? ["Running"] : [])];
  return { plan, options, exercises, workouts, bodyweight };
}

// Saves the sample data for this user, and makes the plan theirs.
// have: the user's exercises, so none is added twice.
export async function addDemoData(uid, today, have, options = SAMPLES[0]) {
  const data = demoData(today, options);
  await Exercise.addMissing(uid, data.exercises, have);
  await Database.saveMany(`users/${uid}/workouts`, data.workouts);
  await Promise.all(data.bodyweight.map((entry) => Database.set(`users/${uid}/bodyweight/${entry.date}`, entry)));
  await data.plan.use(uid, today);
  return data;
}
