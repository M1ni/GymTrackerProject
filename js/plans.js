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
    // Most plans follow the days of the week. A rotation plan (e.g. Mike Mentzer's) does its workouts
    // in turn instead, one every few days: every is the number of days from one workout to the next,
    // and start is the date of its first workout (saved when you choose it).
    this.every = null;
    this.start = null;
  }

  // How often you train, e.g. "3 days a week", "Every 4 days" or "Once a week"
  howOften() {
    if (!this.every) return `${this.daysPerWeek} days a week`;
    return this.every === 7 ? "Once a week" : `Every ${this.every} days`;
  }

  // Finds the plan that matches the user's choices (FR9).
  static findPlan(goal, level, days) {
    return PLANS.find((plan) =>
      plan.goal === goal && plan.level === level && plan.daysPerWeek === Number(days)
    );
  }

  // A popular programme by its ID, e.g. "push-pull-legs", or undefined
  static programme(id) {
    return PROGRAMMES.concat(LEGEND_PROGRAMMES).find((plan) => plan.id === id);
  }

  // The plan this user chose with "Use this plan", or null if they have not chosen one.
  static async load(uid) {
    const saved = await Database.get(`users/${uid}/settings/plan`);
    if (!saved) {
      return null;
    }
    const plan = (saved.id ? TrainingPlan.programme(saved.id) : TrainingPlan.findPlan(saved.goal, saved.level, saved.days)) || null;
    if (plan && plan.every) plan.start = saved.start || null;
    return plan;
  }

  // Remembers this plan for the user. The Log page then shows each day's exercises.
  // A popular programme is saved by its ID; our own plans by the three choices.
  // A rotation plan starts on the day you choose it (today, unless another date is given).
  async use(uid, today) {
    const data = this.id ? { id: this.id } : { goal: this.goal, level: this.level, days: this.daysPerWeek };
    if (this.every) data.start = today;
    await Database.set(`users/${uid}/settings/plan`, data);
    if (this.every) this.start = today;
  }

  // Forgets the user's plan.
  static async stop(uid) {
    await Database.delete(`users/${uid}/settings/plan`);
  }

  // The training day on a date ("YYYY-MM-DD"), e.g. { number: 2, day: "Wed", title: "Legs", exercises },
  // or null if it is a rest day.
  dayOn(date) {
    if (this.every) {
      // A rotation: workout 1 on the start date, workout 2 "every" days later, and so on, round and round
      const start = this.start || date;
      const gap = Math.round((Date.parse(date) - Date.parse(start)) / 86400000);
      if (gap < 0 || gap % this.every !== 0) return null;
      const index = (gap / this.every) % this.schedule.length;
      return { number: index + 1, date, ...this.schedule[index] };
    }
    const index = this.schedule.findIndex((d) => d.day === weekday(date));
    return index === -1 ? null : { number: index + 1, date, ...this.schedule[index] };
  }

  // The first training day after a date (for rest days: "Next: Wed, Day 2")
  nextDay(date) {
    const start = this.every && this.start && date < this.start ? this.start : null;
    if (start) return this.dayOn(start);
    for (let i = 1; i <= (this.every || 7); i++) {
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

// ---------- Programmes of famous bodybuilders ----------
// Mike Mentzer's "Heavy Duty": one hard set per exercise, then a long rest, because muscles grow
// while you recover. Written out from his published routines (see the about text of each):
// the Ideal Routine is from Heavy Duty II: Mind and Body (1996), the Consolidated Routine from his
// articles and High-Intensity Training the Mike Mentzer Way (2003).
// Sources: mikementzer.org/heavy-duty-the-ideal-routine/, mikementzer.org/mike-mentzer-consolidated-program/

// A rotation plan: its workouts in turn, one every "every" days (see TrainingPlan.dayOn)
function rotation(id, name, goal, level, every, about, schedule) {
  const plan = programme(id, name, goal, level, about, schedule);
  plan.every = every;
  plan.daysPerWeek = Math.round((7 / every) * 10) / 10;
  return plan;
}

const NEXT = " →"; // go straight to the next exercise, with no rest

const GOLDEN_SIX = [["Squat", "4 × 10"], ["Bench press", "3 × 10"], ["Chin-ups", "3 × as many as you can"],
  ["Shoulder press", "4 × 10"], ["Biceps curls", "3 × 10"], ["Sit-ups", "3 × as many as you can"]];
const ARNOLD_CHEST_BACK = [["Bench press", "5 × 6–10"], ["Incline bench press", "5 × 6–10"], ["Dumbbell flyes", "5 × 6–10"],
  ["Chin-ups", "5 × as many as you can"], ["T-bar row", "5 × 6–10"], ["Seated cable rows", "5 × 6–10"]];
const ARNOLD_SHOULDERS_ARMS = [["Shoulder press", "5 × 6–10"], ["Lateral raises", "5 × 8–12"], ["Rear delt flyes", "4 × 8–12"],
  ["Biceps curls", "5 × 6–10"], ["Concentration curls", "4 × 8–10"], ["Close-grip bench press", "5 × 6–10"], ["Triceps pushdowns", "5 × 8–12"]];
const ARNOLD_LEGS = [["Squat", "5 × 8–12"], ["Leg press", "5 × 8–12"], ["Leg extensions", "5 × 12"], ["Leg curls", "5 × 10"],
  ["Romanian deadlift", "3 × 10"], ["Calf raises", "10 × 10"]];
const RONNIE_BACK = [["Deadlift", "4 × 6–12"], ["Barbell row", "4 × 10–12"], ["T-bar row", "3 × 10–12"], ["Dumbbell rows", "3 × 10–12"],
  ["Biceps curls", "4 × 12"], ["Shoulder press", "4 × 10–12"], ["Lateral raises", "3 × 12"]];
const RONNIE_LEGS = [["Squat", "5 × 2–12"], ["Leg press", "4 × 12"], ["Hack squat", "3 × 12"], ["Walking lunges", "2 × 20"],
  ["Leg curls", "4 × 12"], ["Romanian deadlift", "3 × 12"]];
const RONNIE_CHEST = [["Bench press", "4 × 6–12"], ["Incline bench press", "4 × 6–12"], ["Dumbbell flyes", "3 × 12"],
  ["Skull crushers", "4 × 12"], ["Triceps pushdowns", "3 × 12"], ["Calf raises", "4 × 12"], ["Seated calf raises", "4 × 12"]];
const LEVRONE_PUSH = [["Bench press", "4 × 6–8"], ["Incline bench press", "4 × 6–8"], ["Cable crossovers", "3 × 12–15"],
  ["Shoulder press", "4 × 6–8"], ["Lateral raises", "3 × 12–15"], ["Skull crushers", "4 × 6–8"]];
const LEVRONE_LEGS = [["Squat", "4 × 6–8"], ["Hack squat", "4 × 6–8"], ["Leg press", "3 × 8–10"], ["Leg curls", "4 × 8–10"],
  ["Calf raises", "4 × 10–12"], ["Hanging leg raises", "3 × 15"]];
const LEVRONE_PULL = [["Straight-arm pulldown", "3 × 12–15"], ["T-bar row", "4 × 6–8"], ["Dumbbell rows", "4 × 6–8"],
  ["Lat pulldown", "3 × 8–10"], ["Biceps curls", "4 × 6–8"], ["Hammer curls", "3 × 10–12"]];

export const LEGEND_PROGRAMMES = [
  programme("mentzer-beginner", "Mike Mentzer Heavy Duty: beginner", "Build muscle", "Beginner",
    "Mentzer's advice for beginners: the whole body three times a week, with only one or two sets per exercise. For the first weeks, stop each set one or two reps before you cannot do another, and learn the form. After a few months, move on to the Ideal Routine. (Built on his advice for beginners, not copied from one published workout.)", [
      { day: "Mon", title: "Whole body A", exercises: [["Squat", "2 × 8–12"], ["Bench press", "2 × 6–10"], ["Lat pulldown", "2 × 6–10"], ["Shoulder press", "1 × 6–10"], ["Biceps curls", "1 × 6–10"], ["Calf raises", "1 × 12–20"]] },
      { day: "Wed", title: "Whole body B", exercises: [["Leg press", "2 × 10–15"], ["Deadlift", "1 × 5–8"], ["Barbell row", "2 × 6–10"], ["Triceps dips", "1 × 6–10"], ["Calf raises", "1 × 12–20"]] },
      { day: "Fri", title: "Whole body A", exercises: [["Squat", "2 × 8–12"], ["Bench press", "2 × 6–10"], ["Lat pulldown", "2 × 6–10"], ["Shoulder press", "1 × 6–10"], ["Biceps curls", "1 × 6–10"], ["Calf raises", "1 × 12–20"]] }
    ]),
  rotation("mentzer-ideal", "Mike Mentzer Heavy Duty: the Ideal Routine", "Build muscle", "Intermediate", 4,
    "From his book Heavy Duty II (1996). Four workouts in turn, one every 4 days (rest longer, up to a week, if you stop getting stronger). One all-out set per exercise, to the point where you cannot do another rep. An arrow (→) means: go straight to the next exercise with no rest. The first tires the muscle, the second finishes it. For the lat pulldown, use a close, palms-up grip.", [
      { title: "Chest and back", exercises: [["Dumbbell flyes", `1 × 6–10${NEXT}`], ["Incline dumbbell press", "1 × 1–3"], ["Lat pulldown", "1 × 6–10"], ["Deadlift", "1 × 5–8"]] },
      { title: "Legs", exercises: [["Leg extensions", `1 × 8–15${NEXT}`], ["Leg press", "1 × 8–15"], ["Calf raises", "1 × 12–20"]] },
      { title: "Shoulders and arms", exercises: [["Lateral raises", "1 × 6–10"], ["Rear delt flyes", "1 × 6–10"], ["Biceps curls", "1 × 6–10"], ["Triceps pushdowns", `1 × 6–10${NEXT}`], ["Triceps dips", "1 × 3–5"]] },
      { title: "Legs again", exercises: [["Leg extensions", `1 × 8–15${NEXT}`], ["Squat", "1 × 8–15"], ["Calf raises", "1 × 12–20"]] }
    ]),
  rotation("mentzer-consolidated", "Mike Mentzer Heavy Duty: the Consolidated Routine", "Build muscle", "Advanced", 7,
    "Mentzer's shortest routine, for advanced lifters who have stopped gaining on more: two workouts of three big exercises, done in turn, with about a week of rest between them (5 to 7 days or more). One all-out set each. For the lat pulldown, use a close, palms-up grip. Mentzer pressed behind the neck; a normal shoulder press is safer for most people.", [
      { title: "Workout A", exercises: [["Squat", "1 × 8–15"], ["Lat pulldown", "1 × 6–10"], ["Triceps dips", "1 × 6–10"]] },
      { title: "Workout B", exercises: [["Deadlift", "1 × 5–8"], ["Shoulder press", "1 × 6–10"], ["Calf raises", "1 × 12–20"]] }
    ]),

  // Arnold Schwarzenegger. The Golden Six is the whole-body routine of his early years, as it is
  // usually told; the split is the six-day "Arnold split" from The New Encyclopedia of Modern
  // Bodybuilding (1985). Sets and reps differ a little between the sources that retell them.
  programme("arnold-golden-six", "Arnold Schwarzenegger: the Golden Six", "Build muscle", "Beginner",
    "The whole-body routine Arnold is said to have started with: the same six exercises three times a week, with a day of rest in between. Simple, and it works the whole body. Arnold pressed behind the neck and benched with a wide grip; a normal shoulder press and bench press are safer for most people. When you can do every set with good form, add weight.", [
      { day: "Mon", title: "Golden Six", exercises: GOLDEN_SIX },
      { day: "Wed", title: "Golden Six", exercises: GOLDEN_SIX },
      { day: "Fri", title: "Golden Six", exercises: GOLDEN_SIX }
    ]),
  programme("arnold-split", "Arnold Schwarzenegger: the Arnold split", "Build muscle", "Advanced",
    "Arnold's six-day split from his New Encyclopedia of Modern Bodybuilding (1985): chest and back, then shoulders and arms, then legs, and all of it again, so every muscle is trained twice a week. A lot of sets, so it is for lifters with a few years behind them. Rest on Sunday. Arnold did 10 sets for his calves, which were his weak point.", [
      { day: "Mon", title: "Chest and back", exercises: ARNOLD_CHEST_BACK },
      { day: "Tue", title: "Shoulders and arms", exercises: ARNOLD_SHOULDERS_ARMS },
      { day: "Wed", title: "Legs", exercises: ARNOLD_LEGS },
      { day: "Thu", title: "Chest and back", exercises: ARNOLD_CHEST_BACK },
      { day: "Fri", title: "Shoulders and arms", exercises: ARNOLD_SHOULDERS_ARMS },
      { day: "Sat", title: "Legs", exercises: ARNOLD_LEGS }
    ]),

  // Ronnie Coleman, 8 times Mr. Olympia (1998–2005): his best-known six-day split, as told by
  // Generation Iron and others. He lifted very heavy on the big exercises (squat and deadlift).
  programme("ronnie-coleman", "Ronnie Coleman: the 8× Mr. Olympia split", "Build muscle", "Advanced",
    "Ronnie Coleman won Mr. Olympia 8 times in a row (1998–2005). His best-known split: back, biceps and shoulders, then legs, then chest, triceps and calves, twice a week, with Sunday off. Heavy and a lot of volume: work up in weight over the sets (for example 12, 10, 8, 6 reps). For experienced lifters only, and not to be copied at his weights. \"Yeah buddy, light weight!\"", [
      { day: "Mon", title: "Back, biceps, shoulders", exercises: RONNIE_BACK },
      { day: "Tue", title: "Legs", exercises: RONNIE_LEGS },
      { day: "Wed", title: "Chest, triceps, calves", exercises: RONNIE_CHEST },
      { day: "Thu", title: "Back, biceps, shoulders", exercises: RONNIE_BACK },
      { day: "Fri", title: "Legs", exercises: RONNIE_LEGS },
      { day: "Sat", title: "Chest, triceps, calves", exercises: RONNIE_CHEST }
    ]),

  // Kevin Levrone, four times runner-up at Mr. Olympia: push, legs, pull, twice a week,
  // heavy with few reps (6–8) on the main exercises, as Generation Iron describes it.
  programme("kevin-levrone", "Kevin Levrone: heavy push, legs, pull", "Build muscle", "Advanced",
    "Kevin Levrone, \"the Maryland Muscle Machine\", grew by going heavy: 6–8 reps on the big exercises and 12–15 on machines and cables, straight sets only, the last set of each exercise to failure, and 1–2 minutes of rest. Push, legs, pull, twice a week, with Thursday off. \"Those lower reps always worked for me.\"", [
      { day: "Mon", title: "Push", exercises: LEVRONE_PUSH },
      { day: "Tue", title: "Legs", exercises: LEVRONE_LEGS },
      { day: "Wed", title: "Pull", exercises: LEVRONE_PULL },
      { day: "Fri", title: "Push", exercises: LEVRONE_PUSH },
      { day: "Sat", title: "Legs", exercises: LEVRONE_LEGS },
      { day: "Sun", title: "Pull", exercises: LEVRONE_PULL }
    ])
];

