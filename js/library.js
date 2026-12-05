// The exercise library: 736 exercises with photos and step-by-step instructions.
// They come from free-exercise-db (https://github.com/yuhonas/free-exercise-db), which is
// public domain. data/make-exercises.py makes data/exercises.json from it.
// The photos stay on free-exercise-db's GitHub, so our site stays small.
import { escapeHtml } from "./format.js";

const DATA = "data/exercises.json";
export const IMAGE_BASE = "https://raw.githubusercontent.com/yuhonas/free-exercise-db/main/exercises/";
export const GROUPS = ["Chest", "Back", "Shoulders", "Arms", "Legs", "Core"];
export const CREDIT = 'Photos and steps from <a href="https://github.com/yuhonas/free-exercise-db" target="_blank" rel="noopener">free-exercise-db</a> (public domain).';

// The exercises in our plans, matched to the library. Exercises added from the library
// remember their own library ID instead (Exercise.libraryId).
export const LIBRARY_IDS = {
  "squat": "Barbell_Squat",
  "incline bench press": "Barbell_Incline_Bench_Press_-_Medium_Grip",
  "close-grip bench press": "Close-Grip_Barbell_Bench_Press",
  "t-bar row": "T-Bar_Row_with_Handle",
  "hack squat": "Hack_Squat",
  "cable crossovers": "Cable_Crossover",
  "hanging leg raises": "Hanging_Leg_Raise",
  "sit-ups": "3_4_Sit-Up",
  "seated calf raises": "Seated_Calf_Raise",
  "concentration curls": "Concentration_Curls",
  "straight-arm pulldown": "Straight-Arm_Pulldown",
  "bench press": "Barbell_Bench_Press_-_Medium_Grip",
  "deadlift": "Barbell_Deadlift",
  "shoulder press": "Standing_Military_Press",
  "barbell row": "Bent_Over_Barbell_Row",
  "lat pulldown": "Wide-Grip_Lat_Pulldown",
  "biceps curls": "Barbell_Curl",
  "pull-ups": "Pullups",
  "chin-ups": "Chin-Up",
  "triceps dips": "Dips_-_Triceps_Version",
  "plank": "Plank",
  "calf raises": "Standing_Calf_Raises",
  "front squat": "Front_Squat_Clean_Grip",
  "incline dumbbell press": "Incline_Dumbbell_Press",
  "dumbbell bench press": "Dumbbell_Bench_Press",
  "dumbbell shoulder press": "Dumbbell_Shoulder_Press",
  "lateral raises": "Side_Lateral_Raise",
  "leg curls": "Lying_Leg_Curls",
  "leg press": "Leg_Press",
  "leg extensions": "Leg_Extensions",
  "lunges": "Dumbbell_Lunges",
  "walking lunges": "Bodyweight_Walking_Lunge",
  "romanian deadlift": "Romanian_Deadlift",
  "triceps pushdowns": "Triceps_Pushdown",
  "push-ups": "Pushups",
  "bodyweight squats": "Bodyweight_Squat",
  "inverted rows": "Inverted_Row",
  "crunches": "Crunches",
  "glute bridges": "Butt_Lift_Bridge",
  "mountain climbers": "Mountain_Climbers",
  "bench dips": "Bench_Dips",
  "dumbbell flyes": "Dumbbell_Flyes",
  "hammer curls": "Hammer_Curls",
  "face pulls": "Face_Pull",
  "seated cable rows": "Seated_Cable_Rows",
  "skull crushers": "EZ-Bar_Skullcrusher",
  "shrugs": "Barbell_Shrug",
  "dumbbell rows": "One-Arm_Dumbbell_Row",
  "hip thrusts": "Barbell_Hip_Thrust",
  "rear delt flyes": "Reverse_Flyes"
};

// Loads the library once per page (about 140 KB to download). Only pages that show it load it.
let loading = null;
export function loadLibrary() {
  if (!loading) {
    loading = fetch(DATA)
      .then((response) => {
        if (!response.ok) throw new Error("Could not load the exercise library");
        return response.json();
      })
      .catch((error) => {
        loading = null; // try again next time
        throw error;
      });
  }
  return loading;
}

// True if we know this exercise's library entry without loading the library
export function hasHowTo(name, libraryId) {
  return Boolean(libraryId || LIBRARY_IDS[name.trim().toLowerCase()]);
}

// The library entry for one of the user's exercises, or null
export function findEntry(library, name, libraryId) {
  const id = libraryId || LIBRARY_IDS[name.trim().toLowerCase()];
  if (id) {
    return library.find((e) => e.id === id) || null;
  }
  return library.find((e) => e.name.toLowerCase() === name.trim().toLowerCase()) || null;
}

// Library exercises matching the typed words (all of them, anywhere in the name) and the muscle group
export function searchLibrary(library, text, group) {
  const words = text.toLowerCase().split(/\s+/).filter(Boolean);
  return library.filter((e) =>
    (!group || e.group === group) &&
    words.every((word) => e.name.toLowerCase().includes(word))
  );
}

export function imageUrl(entry, number) {
  return IMAGE_BASE + entry.images[number];
}

// The two photos on top of each other. CSS fades between them, so it plays like a short animation.
export function animationHtml(entry, label) {
  return `<div class="howto-animation" role="img" aria-label="${escapeHtml(label || `How to do ${entry.name}`)}">
      <img src="${escapeHtml(imageUrl(entry, 0))}" alt="">
      <img src="${escapeHtml(imageUrl(entry, 1))}" alt="" class="second">
    </div>`;
}

// e.g. "Quadriceps, glutes, hamstrings"
export function muscleText(entry) {
  const text = entry.muscles.join(", ");
  return text.charAt(0).toUpperCase() + text.slice(1);
}

// e.g. "Barbell · beginner"
export function detailText(entry) {
  const equipment = entry.equipment === "body only" ? "No equipment" : entry.equipment;
  return `${equipment.charAt(0).toUpperCase() + equipment.slice(1)} · ${entry.level}`;
}
