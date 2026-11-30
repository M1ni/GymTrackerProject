// The TrainingPlan class from our class diagram (F7).
// The plans are written here in the code. Firebase only saves which one you chose.
// 8 plans: 2 goals x 2 levels x 3 or 4 days a week.
import { Database } from "./database.js";
import { weekday, addDays } from "./format.js";

export class TrainingPlan {
  constructor(name, goal, level, daysPerWeek, tip, schedule) {
    this.name = name;
    this.goal = goal;
    this.level = level;
    this.daysPerWeek = daysPerWeek;
    this.tip = tip;
    // schedule: one entry per training day, e.g. { day: "Mon", title: "Push", exercises: [["Bench press", "3 × 10"], ...] }
    this.schedule = schedule;
  }

  // Finds the plan that matches the user's choices (FR9).
  static findPlan(goal, level, days) {
    return PLANS.find((plan) =>
      plan.goal === goal && plan.level === level && plan.daysPerWeek === Number(days)
    );
  }

  // A popular programme by its ID, e.g. "push-pull-legs", or undefined
  static programme(id) {
    return PROGRAMMES.find((plan) => plan.id === id);
  }

  // The plan this user chose with "Use this plan", or null if they have not chosen one.
  static async load(uid) {
    const saved = await Database.get(`users/${uid}/settings/plan`);
    if (!saved) {
      return null;
    }
    return (saved.id ? TrainingPlan.programme(saved.id) : TrainingPlan.findPlan(saved.goal, saved.level, saved.days)) || null;
  }

  // Remembers this plan for the user. The Log page then shows each day's exercises.
  // A popular programme is saved by its ID; our own plans by the three choices.
  async use(uid) {
    const data = this.id ? { id: this.id } : { goal: this.goal, level: this.level, days: this.daysPerWeek };
    await Database.set(`users/${uid}/settings/plan`, data);
  }

  // Forgets the user's plan.
  static async stop(uid) {
    await Database.delete(`users/${uid}/settings/plan`);
  }

  // The training day on a date ("YYYY-MM-DD"), e.g. { number: 2, day: "Wed", title: "Legs", exercises },
  // or null if it is a rest day.
  dayOn(date) {
    const index = this.schedule.findIndex((d) => d.day === weekday(date));
    return index === -1 ? null : { number: index + 1, date, ...this.schedule[index] };
  }

  // The first training day after a date (for rest days: "Next: Wed, Day 2")
  nextDay(date) {
    for (let i = 1; i <= 7; i++) {
      const day = this.dayOn(addDays(date, i));
      if (day) {
        return day;
      }
    }
    return null;
  }

  // Every exercise in the plan, once each
  exerciseNames() {
    return [...new Set(this.schedule.flatMap((d) => d.exercises.map(([name]) => name)))];
  }
}

const MUSCLE_TIP = "Pick a weight you can lift for every rep with good form. When every set feels easy, add 2.5 kg next time.";
const STRENGTH_TIP = "Rest 2 to 3 minutes between sets. When you finish every rep, add 2.5 kg next time (5 kg on squat and deadlift).";

export const PLANS = [
  new TrainingPlan("Push, legs, pull", "Build muscle", "Beginner", 3, MUSCLE_TIP, [
    { day: "Mon", title: "Push", exercises: [["Bench press", "3 × 10"], ["Shoulder press", "3 × 10"], ["Triceps dips", "3 × 12"]] },
    { day: "Wed", title: "Legs", exercises: [["Squat", "3 × 10"], ["Lunges", "3 × 10 each leg"], ["Calf raises", "3 × 15"]] },
    { day: "Fri", title: "Pull", exercises: [["Deadlift", "3 × 8"], ["Barbell row", "3 × 10"], ["Biceps curls", "3 × 12"]] }
  ]),
  new TrainingPlan("Upper and lower", "Build muscle", "Beginner", 4, MUSCLE_TIP, [
    { day: "Mon", title: "Upper", exercises: [["Bench press", "3 × 10"], ["Barbell row", "3 × 10"], ["Shoulder press", "3 × 10"], ["Biceps curls", "3 × 12"]] },
    { day: "Tue", title: "Lower", exercises: [["Squat", "3 × 10"], ["Romanian deadlift", "3 × 10"], ["Lunges", "3 × 10 each leg"], ["Calf raises", "3 × 15"]] },
    { day: "Thu", title: "Upper", exercises: [["Incline dumbbell press", "3 × 10"], ["Lat pulldown", "3 × 10"], ["Lateral raises", "3 × 12"], ["Triceps pushdowns", "3 × 12"]] },
    { day: "Fri", title: "Lower", exercises: [["Deadlift", "3 × 8"], ["Leg press", "3 × 12"], ["Leg curls", "3 × 12"], ["Plank", "3 × 30 seconds"]] }
  ]),
  new TrainingPlan("Push, legs, pull", "Build muscle", "Intermediate", 3, MUSCLE_TIP, [
    { day: "Mon", title: "Push", exercises: [["Bench press", "4 × 8"], ["Incline dumbbell press", "3 × 10"], ["Shoulder press", "3 × 10"], ["Triceps dips", "3 × 12"]] },
    { day: "Wed", title: "Legs", exercises: [["Squat", "4 × 8"], ["Romanian deadlift", "3 × 10"], ["Leg press", "3 × 12"], ["Calf raises", "4 × 15"]] },
    { day: "Fri", title: "Pull", exercises: [["Deadlift", "3 × 6"], ["Barbell row", "4 × 8"], ["Lat pulldown", "3 × 10"], ["Biceps curls", "3 × 12"]] }
  ]),
  new TrainingPlan("Upper and lower", "Build muscle", "Intermediate", 4, MUSCLE_TIP, [
    { day: "Mon", title: "Upper", exercises: [["Bench press", "4 × 8"], ["Barbell row", "4 × 8"], ["Shoulder press", "3 × 10"], ["Biceps curls", "3 × 12"]] },
    { day: "Tue", title: "Lower", exercises: [["Squat", "4 × 8"], ["Romanian deadlift", "3 × 10"], ["Leg press", "3 × 12"], ["Calf raises", "4 × 15"]] },
    { day: "Thu", title: "Upper", exercises: [["Incline dumbbell press", "4 × 10"], ["Lat pulldown", "4 × 10"], ["Lateral raises", "3 × 15"], ["Triceps pushdowns", "3 × 12"]] },
    { day: "Fri", title: "Lower", exercises: [["Deadlift", "3 × 6"], ["Front squat", "3 × 8"], ["Leg curls", "3 × 12"], ["Plank", "3 × 45 seconds"]] }
  ]),
  new TrainingPlan("Full body", "Get stronger", "Beginner", 3, STRENGTH_TIP, [
    { day: "Mon", title: "Full body A", exercises: [["Squat", "3 × 5"], ["Bench press", "3 × 5"], ["Barbell row", "3 × 5"]] },
    { day: "Wed", title: "Full body B", exercises: [["Squat", "3 × 5"], ["Shoulder press", "3 × 5"], ["Deadlift", "1 × 5"]] },
    { day: "Fri", title: "Full body A", exercises: [["Squat", "3 × 5"], ["Bench press", "3 × 5"], ["Barbell row", "3 × 5"]] }
  ]),
  new TrainingPlan("Upper and lower", "Get stronger", "Beginner", 4, STRENGTH_TIP, [
    { day: "Mon", title: "Upper", exercises: [["Bench press", "3 × 5"], ["Barbell row", "3 × 5"], ["Shoulder press", "3 × 8"]] },
    { day: "Tue", title: "Lower", exercises: [["Squat", "3 × 5"], ["Romanian deadlift", "3 × 8"], ["Calf raises", "3 × 12"]] },
    { day: "Thu", title: "Upper", exercises: [["Shoulder press", "3 × 5"], ["Pull-ups", "3 × as many as you can"], ["Bench press", "3 × 8"]] },
    { day: "Fri", title: "Lower", exercises: [["Deadlift", "3 × 5"], ["Front squat", "3 × 5"], ["Plank", "3 × 30 seconds"]] }
  ]),
  new TrainingPlan("Five by five", "Get stronger", "Intermediate", 3, STRENGTH_TIP, [
    { day: "Mon", title: "Heavy", exercises: [["Squat", "5 × 5"], ["Bench press", "5 × 5"], ["Barbell row", "5 × 5"]] },
    { day: "Wed", title: "Light", exercises: [["Deadlift", "3 × 3"], ["Shoulder press", "5 × 5"], ["Pull-ups", "3 × 8"]] },
    { day: "Fri", title: "Medium", exercises: [["Front squat", "3 × 5"], ["Bench press", "3 × 3"], ["Barbell row", "3 × 8"]] }
  ]),
  new TrainingPlan("One lift a day", "Get stronger", "Intermediate", 4, STRENGTH_TIP, [
    { day: "Mon", title: "Squat", exercises: [["Squat", "5 × 3"], ["Romanian deadlift", "3 × 6"], ["Plank", "3 × 45 seconds"]] },
    { day: "Tue", title: "Bench", exercises: [["Bench press", "5 × 3"], ["Barbell row", "4 × 6"], ["Triceps dips", "3 × 8"]] },
    { day: "Thu", title: "Deadlift", exercises: [["Deadlift", "4 × 3"], ["Front squat", "3 × 5"], ["Calf raises", "3 × 12"]] },
    { day: "Fri", title: "Press", exercises: [["Shoulder press", "5 × 3"], ["Pull-ups", "4 × 6"], ["Bench press", "3 × 8"]] }
  ])
];

// ---------- Popular programmes ----------
// Well-known ways to train, written out day by day like our own plans.
// Each has an ID, so it can be saved and shown on its own (they are not part of findPlan).

function programme(id, name, goal, level, about, schedule) {
  const plan = new TrainingPlan(name, goal, level, schedule.length, about, schedule);
  plan.id = id;
  return plan;
}

export const PROGRAMMES = [
  programme("push-pull-legs", "Push, pull, legs, twice a week", "Build muscle", "Intermediate",
    "A favourite split for building muscle: push, pull and legs, then all three again, so each muscle is trained twice a week. Rest on Sunday.", [
      { day: "Mon", title: "Push", exercises: [["Bench press", "4 × 8"], ["Shoulder press", "3 × 10"], ["Incline dumbbell press", "3 × 10"], ["Lateral raises", "3 × 15"], ["Triceps pushdowns", "3 × 12"]] },
      { day: "Tue", title: "Pull", exercises: [["Deadlift", "3 × 5"], ["Pull-ups", "3 × 8"], ["Barbell row", "3 × 10"], ["Face pulls", "3 × 15"], ["Biceps curls", "3 × 12"]] },
      { day: "Wed", title: "Legs", exercises: [["Squat", "4 × 8"], ["Romanian deadlift", "3 × 10"], ["Leg press", "3 × 12"], ["Leg curls", "3 × 12"], ["Calf raises", "4 × 15"]] },
      { day: "Thu", title: "Push", exercises: [["Shoulder press", "4 × 8"], ["Dumbbell bench press", "3 × 10"], ["Dumbbell flyes", "3 × 12"], ["Lateral raises", "3 × 15"], ["Skull crushers", "3 × 12"]] },
      { day: "Fri", title: "Pull", exercises: [["Barbell row", "4 × 8"], ["Lat pulldown", "3 × 10"], ["Seated cable rows", "3 × 12"], ["Rear delt flyes", "3 × 15"], ["Hammer curls", "3 × 12"]] },
      { day: "Sat", title: "Legs", exercises: [["Front squat", "3 × 8"], ["Lunges", "3 × 10 each leg"], ["Leg extensions", "3 × 12"], ["Hip thrusts", "3 × 10"], ["Calf raises", "4 × 15"]] }
    ]),
  programme("phul", "Power and size, upper and lower (PHUL)", "Get stronger", "Intermediate",
    "Two heavy days for strength (few reps) and two lighter days for muscle size (more reps). Rest on the other three days.", [
      { day: "Mon", title: "Upper power", exercises: [["Bench press", "4 × 5"], ["Barbell row", "4 × 5"], ["Shoulder press", "3 × 8"], ["Lat pulldown", "3 × 10"], ["Biceps curls", "3 × 10"]] },
      { day: "Tue", title: "Lower power", exercises: [["Squat", "4 × 5"], ["Deadlift", "3 × 5"], ["Leg press", "3 × 12"], ["Leg curls", "3 × 10"], ["Calf raises", "4 × 8"]] },
      { day: "Thu", title: "Upper size", exercises: [["Incline dumbbell press", "4 × 10"], ["Dumbbell flyes", "3 × 12"], ["Seated cable rows", "4 × 10"], ["Dumbbell rows", "3 × 12"], ["Lateral raises", "3 × 15"], ["Triceps pushdowns", "3 × 12"]] },
      { day: "Fri", title: "Lower size", exercises: [["Front squat", "4 × 10"], ["Lunges", "3 × 12 each leg"], ["Leg extensions", "3 × 15"], ["Leg curls", "3 × 15"], ["Calf raises", "4 × 15"]] }
    ]),
  programme("body-part-split", "One muscle group a day", "Build muscle", "Intermediate",
    "The classic gym split: chest, back, legs, shoulders and arms, one a day from Monday to Friday. Lots of sets for each muscle, then a week to recover.", [
      { day: "Mon", title: "Chest", exercises: [["Bench press", "4 × 8"], ["Incline dumbbell press", "3 × 10"], ["Dumbbell flyes", "3 × 12"], ["Triceps dips", "3 × 10"]] },
      { day: "Tue", title: "Back", exercises: [["Deadlift", "3 × 5"], ["Pull-ups", "3 × 8"], ["Barbell row", "3 × 10"], ["Seated cable rows", "3 × 12"]] },
      { day: "Wed", title: "Legs", exercises: [["Squat", "4 × 8"], ["Leg press", "3 × 12"], ["Leg curls", "3 × 12"], ["Calf raises", "4 × 15"]] },
      { day: "Thu", title: "Shoulders", exercises: [["Shoulder press", "4 × 8"], ["Lateral raises", "4 × 15"], ["Rear delt flyes", "3 × 15"], ["Shrugs", "3 × 12"]] },
      { day: "Fri", title: "Arms", exercises: [["Biceps curls", "3 × 10"], ["Skull crushers", "3 × 10"], ["Hammer curls", "3 × 12"], ["Triceps pushdowns", "3 × 12"], ["Plank", "3 × 45 seconds"]] }
    ]),
  programme("home-bodyweight", "Bodyweight at home", "Get fit at home", "Beginner",
    "No gym needed: three full-body days with your own bodyweight. For inverted rows, lie under a sturdy table and pull your chest up to it. Make it harder by adding reps.", [
      { day: "Mon", title: "Full body A", exercises: [["Push-ups", "3 × 10"], ["Bodyweight squats", "3 × 15"], ["Inverted rows", "3 × 8"], ["Plank", "3 × 30 seconds"]] },
      { day: "Wed", title: "Full body B", exercises: [["Walking lunges", "3 × 10 each leg"], ["Bench dips", "3 × 10"], ["Glute bridges", "3 × 15"], ["Crunches", "3 × 15"]] },
      { day: "Fri", title: "Full body C", exercises: [["Push-ups", "3 × 12"], ["Bodyweight squats", "3 × 20"], ["Mountain climbers", "3 × 20"], ["Plank", "3 × 40 seconds"]] }
    ])
];
