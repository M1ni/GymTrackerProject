// The "How to" window: shows how to do an exercise, with its animation and steps.
// Used on the Log, Exercises and Training plan pages.
import { loadLibrary, findEntry, animationHtml, muscleText, detailText, CREDIT } from "./library.js";
import { escapeHtml } from "./format.js";

let dialog = null;

function makeDialog() {
  dialog = document.createElement("dialog");
  dialog.id = "howto";
  dialog.className = "howto";
  dialog.setAttribute("aria-labelledby", "howto-title");
  dialog.innerHTML = `
    <div class="howto-head">
      <h2 id="howto-title">How to</h2>
      <button type="button" class="text-button" id="howto-close">Close</button>
    </div>
    <div id="howto-body"></div>`;
  document.body.appendChild(dialog);
  dialog.querySelector("#howto-close").addEventListener("click", () => dialog.close());
  // A click outside the window (on the dark background) closes it too
  dialog.addEventListener("click", (event) => {
    if (event.target === dialog) dialog.close();
  });
}

// The inside of the window for one library exercise
export function howToHtml(entry) {
  return `
    ${animationHtml(entry)}
    <p class="howto-meta"><strong>${escapeHtml(entry.name)}</strong>
      <span class="muted">${escapeHtml(muscleText(entry))} · ${escapeHtml(detailText(entry))}</span></p>
    <ol class="howto-steps">${entry.steps.map((step) => `<li>${escapeHtml(step)}</li>`).join("")}</ol>
    <p class="muted howto-credit">${CREDIT}</p>`;
}

// Opens the window for one of the user's exercises (by name, or by its library ID)
export async function openHowTo(name, libraryId) {
  if (!dialog) makeDialog();
  const body = dialog.querySelector("#howto-body");
  dialog.querySelector("#howto-title").textContent = `How to: ${name}`;
  body.innerHTML = '<p class="muted">Loading…</p>';
  if (!dialog.open) dialog.showModal();
  try {
    const entry = findEntry(await loadLibrary(), name, libraryId);
    body.innerHTML = entry
      ? howToHtml(entry)
      : '<p class="muted">We do not have instructions for this exercise yet.</p>';
  } catch (error) {
    body.innerHTML = '<p class="muted">Could not load the instructions. Check your internet connection and try again.</p>';
  }
}
