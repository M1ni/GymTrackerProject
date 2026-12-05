// The window for filling an empty account with sample workouts (see demo.js):
// pick one of the sample histories, or make your own from a goal, level, days a week and length.
import { SAMPLES, demoData } from "./demo.js";
import { escapeHtml } from "./format.js";

let dialog = null;

const LENGTHS = [[6, "6 weeks"], [12, "3 months"], [26, "6 months"]];

// Today's date as "YYYY-MM-DD", using the computer's own time zone
function today() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

// "12 weeks · 33 workouts · Push, legs, pull"
function summary(options) {
  const data = demoData(today(), options);
  return `${options.weeks} weeks · ${data.workouts.length} workouts · ${data.plan.name}`;
}

const option = (value, text, chosen) => `<option value="${value}"${String(value) === String(chosen) ? " selected" : ""}>${text}</option>`;

// answers: the user's own choices so far, e.g. { goal, level, days } from the first questions (optional).
// onPick(options): called with the chosen history, after the window closes.
export function openDemoPicker(answers, onPick) {
  if (!dialog) {
    dialog = document.createElement("dialog");
    dialog.id = "demo-picker";
    dialog.className = "notes-dialog demo-dialog";
    dialog.setAttribute("aria-labelledby", "demo-picker-title");
    document.body.appendChild(dialog);
    dialog.addEventListener("click", (event) => {
      if (event.target === dialog) dialog.close();
    });
  }
  const mine = { goal: "Build muscle", level: "Beginner", days: 3, weeks: 12, runs: false, ...answers };
  dialog.innerHTML = `
    <div class="howto-head">
      <h2 id="demo-picker-title">Fill with sample workouts</h2>
      <button type="button" class="text-button" data-close>Close</button>
    </div>
    <div class="notes-body">
      <p class="muted">For trying GymTrack, or showing it to someone. The samples are saved like real workouts, with a plan and body weight, so use an account made for it.</p>
      <div class="choice-list demo-samples">
        ${SAMPLES.map((s, i) => `<button type="button" class="choice" data-sample="${i}">
            <strong>${escapeHtml(s.name)}</strong>
            <span>${escapeHtml(s.text)}</span>
            <span class="demo-meta">${escapeHtml(summary(s))}</span>
          </button>`).join("")}
      </div>
      <form class="demo-own">
        <h3>Or make your own</h3>
        <div class="demo-fields">
          <label>Goal<select name="goal">${["Build muscle", "Get stronger"].map((g) => option(g, g, mine.goal)).join("")}</select></label>
          <label>Level<select name="level">${["Beginner", "Intermediate"].map((l) => option(l, l, mine.level)).join("")}</select></label>
          <label>Days a week<select name="days">${[3, 4].map((d) => option(d, d, mine.days)).join("")}</select></label>
          <label>How long<select name="weeks">${LENGTHS.map(([w, text]) => option(w, text, mine.weeks)).join("")}</select></label>
        </div>
        <label class="choice-check"><input type="checkbox" name="runs"${mine.runs ? " checked" : ""}> A run on Saturdays</label>
        <label class="choice-check"><input type="checkbox" name="pause"> Two weeks off in the middle</label>
        <p class="demo-meta" data-own-summary></p>
        <button type="submit">Make this history</button>
      </form>
    </div>`;

  const form = dialog.querySelector(".demo-own");
  const own = () => {
    const weeks = Number(form.weeks.value);
    return {
      goal: form.goal.value, level: form.level.value, days: Number(form.days.value), weeks,
      runs: form.runs.checked, breakAt: form.pause.checked ? Math.floor(weeks / 2) : null, breakWeeks: form.pause.checked ? 2 : 0
    };
  };
  const showOwn = () => { dialog.querySelector("[data-own-summary]").textContent = summary(own()); };
  form.addEventListener("change", showOwn);
  showOwn();

  const pick = (options) => {
    dialog.close();
    onPick(options);
  };
  dialog.querySelectorAll("[data-sample]").forEach((button) => {
    button.addEventListener("click", () => pick(SAMPLES[Number(button.dataset.sample)]));
  });
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    pick(own());
  });
  dialog.querySelector("[data-close]").addEventListener("click", () => dialog.close());
  dialog.showModal();
}
