// The two "notes" windows:
// 1. Notes sheet: a workout as text for the phone's Notes app (copy, share or download it).
// 2. Import from notes: paste the filled-in note or choose a screenshot of it, check what was read,
//    then save it as your workout.
// Screenshots are read in the browser with Tesseract.js, so the picture is never sent anywhere.
// It is only downloaded (about 4 MB, once) when someone chooses a screenshot.
import { makeSheet, readSheet } from "./notes.js";
import { kindOf } from "./exercise.js";
import { WorkoutSet } from "./workout.js";
import { MAX_WEIGHT } from "./plates.js";
import { escapeHtml, timeText, parseTime } from "./format.js";

const TESSERACT = "https://cdn.jsdelivr.net/npm/tesseract.js@7.0.0/dist/tesseract.esm.min.js";
const MAX_REPS = 100;
const MAX_SECONDS = 3600;
const MAX_KM = 300;

// Today's date as "YYYY-MM-DD", using the computer's own time zone
function today() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

// A window like the "How to" one, with a title and a Close button
function makeDialog(id, title) {
  const dialog = document.createElement("dialog");
  dialog.id = id;
  dialog.className = "notes-dialog";
  dialog.setAttribute("aria-labelledby", `${id}-title`);
  dialog.innerHTML = `
    <div class="howto-head">
      <h2 id="${id}-title">${title}</h2>
      <button type="button" class="text-button" data-close>Close</button>
    </div>
    <div class="notes-body"></div>`;
  document.body.appendChild(dialog);
  dialog.querySelector("[data-close]").addEventListener("click", () => dialog.close());
  // A click outside the window (on the dark background) closes it too
  dialog.addEventListener("click", (event) => {
    if (event.target === dialog) dialog.close();
  });
  return dialog;
}

// The kind of an exercise ("weights", "bodyweight", "timed" or "distance"): the user's own, or guessed from the name
function kindFor(name, exercises) {
  const mine = exercises.find((e) => e.name.toLowerCase() === name.toLowerCase());
  return mine ? mine.kind : kindOf(name);
}

// ---------- 1. Notes sheet ----------

let sheetDialog = null;

// items: [{ name, target }], e.g. a day of a plan or a saved workout
export function openSheet(title, items, exercises, date = today()) {
  const text = makeSheet(title, date, items.map((item) => ({ ...item, kind: kindFor(item.name, exercises) })));
  if (!sheetDialog) sheetDialog = makeDialog("notes-sheet", "Notes sheet");
  const body = sheetDialog.querySelector(".notes-body");
  body.innerHTML = `
    <p class="muted notes-intro">Put this in the Notes app on your phone. After each set, write what you did, e.g. <strong>60 x 10</strong>
      (just the reps for bodyweight exercises, the seconds for timed ones, and the km and time for a run, e.g. <strong>5 km 27:30</strong>). After the workout, take a screenshot and
      use <strong>Import from notes</strong> under More on the Today page.</p>
    <textarea class="sheet-text" readonly rows="${Math.min(18, text.split("\n").length)}" aria-label="The notes sheet">${escapeHtml(text)}</textarea>
    <div class="notes-actions">
      <button type="button" data-copy>Copy</button>
      ${navigator.share ? '<button type="button" class="secondary" data-share>Share</button>' : ""}
      <button type="button" class="secondary" data-download>Download .txt</button>
      <span class="muted notes-status" aria-live="polite"></span>
    </div>`;
  const status = body.querySelector(".notes-status");

  body.querySelector("[data-copy]").addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(text);
    } catch (error) {
      // Older browsers: select the text and copy it the old way
      const box = body.querySelector(".sheet-text");
      box.select();
      document.execCommand("copy");
    }
    status.textContent = "Copied. Now paste it into a new note.";
  });
  const share = body.querySelector("[data-share]");
  if (share) {
    share.addEventListener("click", () => {
      // On a phone this opens the share menu, where you can pick Notes
      navigator.share({ title: `GymTrack · ${title}`, text }).catch(() => {});
    });
  }
  body.querySelector("[data-download]").addEventListener("click", () => {
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([text], { type: "text/plain" }));
    link.download = `gymtrack-${title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}-${date}.txt`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    status.textContent = "Downloaded.";
  });

  if (!sheetDialog.open) sheetDialog.showModal();
}

// ---------- 2. Import from notes ----------

let importDialog = null;

// exercises: the user's exercises. onSave(date, [{ exercise, sets }]) saves them (and may throw).
export function openImport(exercises, onSave) {
  if (!importDialog) importDialog = makeDialog("import-window", "Import from notes");
  const body = importDialog.querySelector(".notes-body");
  body.innerHTML = `
    <p class="muted notes-intro">Paste your filled-in note below, or choose a screenshot of it.
      Before anything is saved, you can check and fix what was read.</p>
    <div class="notes-actions">
      <label class="button secondary file-button">Choose screenshot
        <input type="file" accept="image/*" class="visually-hidden" data-file>
      </label>
      <span class="muted notes-status" aria-live="polite"></span>
    </div>
    <textarea class="import-text" rows="8" aria-label="Your filled-in note"
      placeholder="GymTrack · Day 1 · Push · 2026-12-04&#10;Bench press · 3 × 10&#10;1) 60 x 10&#10;2) 60 x 10"></textarea>
    <div class="notes-actions"><button type="button" data-read>Read the note</button></div>
    <div class="import-review" hidden></div>`;
  const text = body.querySelector(".import-text");
  const status = body.querySelector(".notes-status");
  const reviewBox = body.querySelector(".import-review");

  const read = () => {
    if (!text.value.trim()) {
      status.textContent = "Paste your note first, or choose a screenshot.";
      return;
    }
    status.textContent = "";
    showReview(reviewBox, readSheet(text.value, exercises), exercises, onSave);
  };
  body.querySelector("[data-read]").addEventListener("click", read);

  body.querySelector("[data-file]").addEventListener("change", async (event) => {
    const file = event.target.files[0];
    if (!file) return;
    status.textContent = "Reading the screenshot… (the first time, this downloads about 4 MB)";
    try {
      const { default: Tesseract } = await import(TESSERACT);
      const { data } = await Tesseract.recognize(file, "eng", {
        logger: (m) => {
          if (m.status === "recognizing text") status.textContent = `Reading the screenshot… ${Math.round(m.progress * 100)}%`;
        }
      });
      // The text goes in the box, so mistakes can be fixed before reading it
      text.value = data.text.trim();
      status.textContent = "Done. Check the text if you like, then check the workout below.";
      read();
    } catch (error) {
      status.textContent = "Could not read the screenshot. Check your internet connection, or paste the note's text instead.";
    }
    event.target.value = "";
  });

  if (!importDialog.open) importDialog.showModal();
  text.focus();
}

// The second step: every exercise found, with its sets in boxes to check and fix
function showReview(box, sheet, exercises, onSave) {
  if (sheet.groups.length === 0) {
    box.hidden = false;
    box.innerHTML = '<p class="notes-problem">No exercises found. Each exercise needs its own line, with its sets below it, e.g. "1) 60 x 10".</p>';
    return;
  }
  const options = (chosen) => ['<option value="">Skip this one</option>']
    .concat(exercises.map((e, i) => `<option value="${i}"${e === chosen ? " selected" : ""}>${escapeHtml(e.name)}</option>`))
    .join("");
  // A run shows its km in the first box and its time (27:30) in the second
  const setRow = (set, i) => `<li class="import-set${set.unsure ? " unsure" : ""}">
      <span class="muted">Set ${i + 1}</span>
      <input type="number" class="import-weight" min="0" step="any" value="${set.distance ?? set.weight ?? ""}" aria-label="kg or km for set ${i + 1}">
      <span class="muted import-first-unit">kg ×</span>
      <input type="${set.distance != null ? "text" : "number"}" class="import-amount" value="${set.distance != null ? (set.seconds ? timeText(set.seconds) : "") : set.seconds ?? set.reps ?? ""}" aria-label="reps, seconds or time for set ${i + 1}">
      <span class="muted import-unit"></span>
      ${set.unsure ? '<span class="import-check">check</span>' : ""}
    </li>`;

  box.hidden = false;
  box.innerHTML = `
    <h3>Check your workout</h3>
    <label class="import-date">Date <input type="date" value="${sheet.date || today()}" data-date required></label>
    ${sheet.groups.map((g, gi) => `
      <section class="import-group" data-group="${gi}">
        <div class="import-group-head">
          <span>Written: <strong>${escapeHtml(g.written)}</strong></span>
          <select data-exercise aria-label="Which of your exercises is ${escapeHtml(g.written)}?">${options(g.exercise)}</select>
        </div>
        ${g.exercise ? "" : '<p class="notes-problem">Not one of your exercises: pick the right one, or skip it.</p>'}
        ${g.sets.length ? `<ol class="import-sets">${g.sets.map(setRow).join("")}</ol>` : '<p class="muted">No sets written for this one.</p>'}
      </section>`).join("")}
    <p class="notes-problem" data-problem hidden></p>
    <div class="notes-actions"><button type="button" data-save>Save workout</button></div>`;

  // The unit after each set ("reps" or "seconds") follows the exercise picked
  box.querySelectorAll(".import-group").forEach((section) => {
    const select = section.querySelector("[data-exercise]");
    const showUnit = () => {
      const exercise = exercises[Number(select.value)];
      const kind = exercise ? exercise.kind : "weights";
      const unit = { timed: "seconds", distance: "time" }[kind] || "reps";
      section.querySelectorAll(".import-unit").forEach((u) => { u.textContent = unit; });
      section.querySelectorAll(".import-first-unit").forEach((u) => { u.textContent = kind === "distance" ? "km," : "kg ×"; });
      section.querySelectorAll(".import-amount").forEach((box) => {
        box.type = kind === "distance" ? "text" : "number";
        box.placeholder = kind === "distance" ? "27:30" : "";
      });
      section.classList.toggle("skipped", select.value === "");
    };
    select.addEventListener("change", showUnit);
    showUnit();
  });

  box.querySelector("[data-save]").addEventListener("click", async () => {
    const problem = box.querySelector("[data-problem]");
    const date = box.querySelector("[data-date]").value;
    const found = [];
    let message = date ? "" : "Pick the date of the workout.";
    box.querySelectorAll(".import-group").forEach((section) => {
      const exercise = exercises[Number(section.querySelector("[data-exercise]").value)];
      if (!exercise || section.querySelector("[data-exercise]").value === "") return;
      const sets = [];
      section.querySelectorAll(".import-set").forEach((row, i) => {
        if (exercise.kind === "distance") {
          const distanceText = row.querySelector(".import-weight").value;
          const time = row.querySelector(".import-amount").value.trim();
          if (distanceText === "" && time === "") return; // an empty set is left out
          const distance = Number(distanceText);
          const seconds = time ? parseTime(time) : null;
          if (!(distance > 0) || distance > MAX_KM) {
            message = message || `Check ${exercise.name}, set ${i + 1}: the distance must be more than 0 and at most ${MAX_KM} km.`;
          } else if (time && !seconds) {
            message = message || `Check ${exercise.name}, set ${i + 1}: write the time as minutes:seconds, e.g. 27:30.`;
          } else {
            sets.push(new WorkoutSet(exercise.name, null, 0, seconds, distance));
          }
          return;
        }
        const weightText = row.querySelector(".import-weight").value;
        const weight = Number(weightText);
        const amount = Number(row.querySelector(".import-amount").value);
        if (!amount) return; // an empty set is left out
        const max = exercise.kind === "timed" ? MAX_SECONDS : MAX_REPS;
        if (weightText === "" && exercise.kind === "weights") {
          message = message || `Fill in the kg for ${exercise.name}, set ${i + 1}.`;
        } else if (weight < 0 || weight > MAX_WEIGHT || amount < 1 || amount > max) {
          message = message || `Check ${exercise.name}, set ${i + 1}: the kg must be 0 to ${MAX_WEIGHT}, and the ${exercise.kind === "timed" ? "seconds" : "reps"} 1 to ${max}.`;
        } else {
          sets.push(exercise.kind === "timed"
            ? new WorkoutSet(exercise.name, null, weight, Math.round(amount))
            : new WorkoutSet(exercise.name, Math.round(amount), weight));
        }
      });
      if (sets.length) found.push({ exercise, sets });
    });
    if (!message && found.length === 0) message = "Nothing to save: pick at least one exercise with its sets.";
    problem.hidden = !message;
    problem.textContent = message;
    if (message) return;

    const button = box.querySelector("[data-save]");
    button.disabled = true;
    try {
      await onSave(date, found);
      importDialog.close();
    } catch (error) {
      problem.hidden = false;
      problem.textContent = "Could not save. Check your internet connection and try again.";
      button.disabled = false;
    }
  });
}

// What was saved, e.g. "3 exercises (9 sets)", for the message after importing
export function savedSummary(found) {
  const sets = found.reduce((sum, f) => sum + f.sets.length, 0);
  return `${found.length} ${found.length === 1 ? "exercise" : "exercises"} (${sets} ${sets === 1 ? "set" : "sets"})`;
}
