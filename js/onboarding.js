// The first visit of a new account, on the Today page: two questions (the goal, and the days a week),
// then "Your plan is ready" with a button to start the first workout. It uses the same 8 plans as
// the Plan page (TrainingPlan.findPlan), so the answers can be changed there later.
import { TrainingPlan } from "./plans.js";
import { Exercise } from "./exercise.js";
import { escapeHtml, dayDate } from "./format.js";

// Set once it is finished or skipped, for each account on this device
const doneKey = (uid) => `gymtrack-onboarding-done-${uid}`;

export function onboardingDone(uid) {
  try {
    return localStorage.getItem(doneKey(uid)) === "yes";
  } catch (error) {
    return false; // no storage: it shows while the account is empty
  }
}

function markDone(uid) {
  try {
    localStorage.setItem(doneKey(uid), "yes");
  } catch (error) {
    // no storage
  }
}

const GOALS = [
  ["Build muscle", "Bigger muscles and a better shape"],
  ["Get stronger", "Lift heavier weights"]
];
const DAYS = [
  [3, "Monday, Wednesday and Friday"],
  [4, "Monday, Tuesday, Thursday and Friday"]
];

// card: the empty <section> to fill.
// options:
//   uid, today ("YYYY-MM-DD"), exercises (the user's exercises, so none is added twice)
//   onPlan(plan, added): the plan was saved, and these exercises were added
//   onFinish(start): the card is closed; start is true for "Start your first workout"
//   onDemo(button, answers): "fill this account with sample workouts" was pressed (answers: the choices so far)
//   onError(text): something could not be saved
export function showOnboarding(card, options) {
  const answers = { goal: null, level: "Beginner", days: null };
  card.hidden = false;
  stepGoal();

  function render(step, html) {
    card.innerHTML = `<p class="onboarding-step">Step ${step} of 3</p>${html}`;
    card.dataset.step = step;
    const skip = card.querySelector("[data-skip]");
    if (skip) skip.addEventListener("click", () => finish(false));
    const back = card.querySelector("[data-back]");
    if (back) back.addEventListener("click", stepGoal);
  }

  function stepGoal() {
    render(1, `
      <h1>Welcome to GymTrack</h1>
      <p class="onboarding-lead">Answer two quick questions, and GymTrack makes you a plan: what to do each day, and how much to lift.</p>
      <h2>What is your goal?</h2>
      <div class="choice-list">
        ${GOALS.map(([goal, text]) => `<button type="button" class="choice" data-goal="${goal}"><strong>${goal}</strong><span>${text}</span></button>`).join("")}
      </div>
      <p class="onboarding-foot">
        <button type="button" class="text-button" data-skip>Skip, I will set it up myself</button>
        <button type="button" class="text-button" data-demo>Just looking? Fill this account with sample workouts</button>
      </p>`);
    card.querySelectorAll("[data-goal]").forEach((button) => {
      button.addEventListener("click", () => {
        answers.goal = button.dataset.goal;
        stepDays();
      });
    });
    card.querySelector("[data-demo]").addEventListener("click", (event) => options.onDemo(event.target, {}));
    card.querySelector(".choice").focus();
  }

  function stepDays() {
    render(2, `
      <h2>How many days a week can you train?</h2>
      <div class="choice-list">
        ${DAYS.map(([days, text]) => `<button type="button" class="choice" data-days="${days}"><strong>${days} days a week</strong><span>${text}</span></button>`).join("")}
      </div>
      <label class="choice-check"><input type="checkbox" data-experienced${answers.level === "Intermediate" ? " checked" : ""}> I have trained regularly for 6 months or more</label>
      <p class="onboarding-foot">
        <button type="button" class="text-button" data-back>Back</button>
        <button type="button" class="text-button" data-skip>Skip, I will set it up myself</button>
      </p>`);
    card.querySelector("[data-experienced]").addEventListener("change", (event) => {
      answers.level = event.target.checked ? "Intermediate" : "Beginner";
    });
    card.querySelectorAll("[data-days]").forEach((button) => {
      button.addEventListener("click", () => {
        answers.days = Number(button.dataset.days);
        savePlan(button);
      });
    });
    card.querySelector(".choice").focus();
  }

  // Saves the plan and adds its exercises, like "Use this plan" on the Plan page
  async function savePlan(button) {
    const plan = TrainingPlan.findPlan(answers.goal, answers.level, answers.days);
    card.querySelectorAll("button").forEach((b) => { b.disabled = true; });
    button.querySelector("span").textContent = "Making your plan…";
    try {
      const added = await Exercise.addMissing(options.uid, plan.exerciseNames(), options.exercises);
      await plan.use(options.uid, options.today);
      options.onPlan(plan, added);
      stepReady(plan);
    } catch (error) {
      options.onError("Could not save your plan. Check your internet connection and try again.");
      stepDays();
    }
  }

  function stepReady(plan) {
    const today = plan.dayOn(options.today);
    const next = today || plan.nextDay(options.today);
    const names = next.exercises.map(([name]) => name).join(", ");
    render(3, `
      <h2>Your plan is ready: ${escapeHtml(plan.name)}</h2>
      <p class="onboarding-lead">${plan.howOften()}, ${escapeHtml(plan.level.toLowerCase())} level. Its exercises are in your list, and Today shows what to do each day.</p>
      <div class="onboarding-day">
        <p class="hero-date">${today ? "Today" : `First workout: ${dayDate(next.date)}`}</p>
        <p><strong>Day ${next.number} · ${escapeHtml(next.title)}</strong></p>
        <p class="muted">${escapeHtml(names)}</p>
      </div>
      <p class="muted onboarding-tip">${escapeHtml(plan.tip)}</p>
      <div class="onboarding-actions">
        ${today ? '<button type="button" data-start>Start your first workout</button><button type="button" class="secondary" data-later>Later</button>'
          : '<button type="button" data-later>Done</button>'}
      </div>
      <p class="onboarding-foot">
        <a href="plan.html">See the whole plan, or pick another one</a>
        <button type="button" class="text-button" data-demo>Just trying GymTrack? Add a sample history for this plan</button>
      </p>`);
    card.querySelector("[data-demo]").addEventListener("click", (event) =>
      options.onDemo(event.target, { goal: answers.goal, level: answers.level, days: answers.days }));
    const start = card.querySelector("[data-start]");
    if (start) start.addEventListener("click", () => finish(true));
    card.querySelector("[data-later]").addEventListener("click", () => finish(false));
    card.querySelector("[data-start], [data-later]").focus();
  }

  function finish(start) {
    markDone(options.uid);
    card.hidden = true;
    card.innerHTML = "";
    options.onFinish(start);
  }
}
