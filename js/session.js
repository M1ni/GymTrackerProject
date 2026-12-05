// Workout mode: the whole screen for one exercise at a time, set by set.
// The numbers are filled in from last time (see coach.js); − and + change them, ✓ saves the set
// at once and starts the rest timer. Warm-up sets can be added before the work sets; they are
// saved with the workout but left out of bests, progress and the coach's advice.
// At the end, a summary of the workout, which can be shared as a picture.
// The session is remembered in this browser, so closing the page or locking the phone loses nothing.
import { Database } from "./database.js";
import { Workout, WorkoutSet, fromPlain } from "./workout.js";
import { bestOf, bestField } from "./history.js";
import { suggestion, parseTarget, changeText } from "./coach.js";
import { kindOf as kindFromName } from "./exercise.js";
import { platesText, BAR } from "./plates.js";
import { shareSummary } from "./share-image.js";
import { timeText, parseTime, escapeHtml, bestText, setText, kg } from "./format.js";

const box = document.getElementById("session");
let s = null; // the session: see openSession()
let ctx = null; // uid, history, exercises, addExercise, onChange (from the Log page)
let drafts = {}; // the numbers for sets not done yet, per exercise: { warm: [...], work: [...] }
let ticker = null;
let restTimer = null;
let wakeLock = null;
let audio = null;
let restOverTimer = null;
let message = "";

const key = () => `gymtrack-session:${ctx.uid}`;
const NEXT = "→"; // in a plan's target: go straight to the next exercise, with no rest (a superset)

function store() {
  try {
    if (s) localStorage.setItem(key(), JSON.stringify(s));
    else localStorage.removeItem(key());
  } catch (error) {
    // Private mode or full storage: the session still works, it just is not remembered
  }
  restAlarm();
}

// The session saved in this browser for today, if there is one
export function savedSession(uid, today) {
  try {
    const saved = JSON.parse(localStorage.getItem(`gymtrack-session:${uid}`) || "null");
    return saved && saved.date === today && !saved.finished ? saved : null;
  } catch (error) {
    return null;
  }
}

// Is a workout going on today, and for how long (for the Log page's Resume button)
export function sessionClock(uid, today) {
  const saved = savedSession(uid, today);
  return saved ? timeText(Math.floor((Date.now() - saved.startedAt) / 1000)) : null;
}

// ---------- Starting and closing ----------

// items: [{ name, target }], e.g. the plan's day. A session already going today is picked up again.
export function openSession(context, title, items, today) {
  ctx = context;
  s = savedSession(ctx.uid, today);
  if (!s) {
    s = { date: today, title, items: items.map(({ name, target }) => ({ name, target: target || "" })), current: 0, startedAt: Date.now(), entries: {}, restEnds: null, restLength: 0 };
    // Start at the first exercise not done yet today
    const done = (name) => (ctx.history.onDate(today)?.sets || []).some((set) => set.exerciseName.toLowerCase() === name.toLowerCase());
    const first = s.items.findIndex((item) => !done(item.name));
    s.current = first === -1 ? 0 : first;
    store();
  }
  drafts = {};
  message = "";
  // Picked up again with the exercise finished: go on to the next one not done
  const item = s.items[s.current];
  if (item && workDone(item) >= plannedSets(item)) {
    const next = s.items.findIndex((it) => workDone(it) < plannedSets(it));
    if (next !== -1) s.current = next;
  }
  box.hidden = false;
  document.body.classList.add("session-open");
  render();
  clearInterval(ticker);
  ticker = setInterval(tick, 250);
  armRestTimer();
  keepScreenOn();
  box.querySelector(".session-title").focus();
}

function close() {
  clearInterval(ticker);
  clearTimeout(restTimer);
  box.hidden = true;
  document.body.classList.remove("session-open");
  if (wakeLock) wakeLock.release().catch(() => {});
  wakeLock = null;
  document.title = "Log a workout - GymTrack";
  ctx.onChange();
}

// Keeps the phone's screen on during the workout, where the browser allows it
async function keepScreenOn() {
  try {
    if ("wakeLock" in navigator && !box.hidden) wakeLock = await navigator.wakeLock.request("screen");
  } catch (error) {
    wakeLock = null;
  }
}
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible" && !box.hidden) keepScreenOn();
});

// ---------- The exercises and their sets ----------

const entryOf = (name) => s.entries[name.toLowerCase()] || (s.entries[name.toLowerCase()] = { docId: null, savedAt: 0, sets: [] });
const workDone = (item) => entryOf(item.name).sets.filter((x) => !x.warmup).length;

function kindOf(name) {
  const exercise = ctx.exercises.find((e) => e.name.toLowerCase() === name.toLowerCase());
  return exercise ? exercise.kind : kindFromName(name);
}

// The exercise's name as the user saved it (the plan might write it in other capitals)
function nameIn(name) {
  const exercise = ctx.exercises.find((e) => e.name.toLowerCase() === name.toLowerCase());
  return exercise ? exercise.name : name;
}

// Exercises done with a barbell, where the plates on each side are worth showing
export function usesBarbell(name) {
  return /squat|bench press|deadlift|barbell|shoulder press|military|clean|good morning|hip thrust|bent over row/i.test(name)
    && !/dumbbell|machine|cable|hack|leg press|smith|goblet|bodyweight/i.test(name);
}

// How many work sets the exercise should have: the plan's number, or more if you added some
function plannedSets(item) {
  const goal = parseTarget(item.target);
  const done = workDone(item);
  return Math.max(goal ? goal.sets : 3, done + (item.extra || 0), done || 1);
}

// A superset: the plan says to go straight on to the next exercise, with no rest
const isSuperset = (item) => item.target.includes(NEXT);

// The numbers to fill in for the sets not done yet: last time's, moved on (coach.js), or the plan's
function draftFor(item) {
  const lower = item.name.toLowerCase();
  const kind = kindOf(item.name);
  const done = entryOf(item.name).sets.filter((x) => !x.warmup);
  const count = plannedSets(item) - done.length;
  if (!drafts[lower]) drafts[lower] = { warm: [], work: [] };
  const { warm, work } = drafts[lower];
  const advice = suggestion(ctx.history.setsFor(nameIn(item.name)), kind, item.target, s.date) || {};
  const goal = parseTarget(item.target) || {};
  while (work.length < count) {
    const previous = work[work.length - 1] || done[done.length - 1];
    if (previous) {
      work.push(kind === "distance" ? { distance: previous.distance, time: previous.time || "" } : { weight: previous.weight, reps: previous.reps, seconds: previous.seconds });
    } else if (kind === "distance") {
      work.push({ distance: advice.distance || goal.km || "", time: "" });
    } else if (kind === "timed") {
      work.push({ seconds: advice.seconds || goal.low || 30, weight: 0 });
    } else {
      work.push({ weight: kind === "weights" ? advice.weight || "" : 0, reps: advice.reps || goal.low || 10 });
    }
  }
  work.length = Math.max(count, 0);
  return { warm, work, advice, kind };
}

// Which draft a row is: the rows are the sets done, then the warm-ups to do, then the work sets
function draftAt(item, index) {
  const done = entryOf(item.name).sets.length;
  const { warm, work } = drafts[item.name.toLowerCase()];
  const j = index - done;
  return j < warm.length ? { list: warm, k: j, warmup: true } : { list: work, k: j - warm.length, warmup: false };
}

// How long to rest after a set: longer after heavy, low-rep sets
function restFor(kind, target, reps) {
  const goal = parseTarget(target);
  if (kind === "timed" || kind === "distance") return 60;
  if (kind === "bodyweight") return 90;
  if (goal && goal.high && goal.high <= 6) return 180;
  if (reps && reps <= 6) return 180; // a heavy set: longer rest
  if (goal && goal.sets === 1) return 180; // one all-out set (Heavy Duty)
  return 120;
}

// ---------- Drawing ----------

function stepper(field, value, by, label, unit) {
  return `<div class="stepper">
      <button type="button" class="step" data-field="${field}" data-by="${-by}" aria-label="${label} minus ${by}">−</button>
      <label><input type="number" inputmode="decimal" step="any" min="0" data-field="${field}" value="${value}" aria-label="${label}"><span>${unit}</span></label>
      <button type="button" class="step" data-field="${field}" data-by="${by}" aria-label="${label} plus ${by}">+</button>
    </div>`;
}

const platesLine = (weight) => (Number(weight) >= BAR ? platesText(Number(weight)) : "");

// One row: a set done (its numbers as text), or a set to do (with − and + buttons)
function rowHtml(kind, set, i, { done, current, label, warmup, barbell }) {
  const what = warmup ? `warm-up set ${label}` : `set ${label}`;
  let fields;
  if (done) {
    const plain = fromPlain({ exerciseName: "", ...set });
    fields = `<span class="set-done-text">${escapeHtml(setText(plain))}</span>`;
  } else if (kind === "distance") {
    fields = `${stepper("distance", set.distance, 0.5, `Distance for ${what}, km`, "km")}
      <label class="time-box"><input type="text" inputmode="numeric" data-field="time" value="${escapeHtml(set.time || "")}" placeholder="27:30" aria-label="Time for ${what}, minutes:seconds"></label>`;
  } else if (kind === "timed") {
    fields = stepper("seconds", set.seconds, 5, `Seconds for ${what}`, "s");
  } else if (kind === "bodyweight") {
    fields = stepper("reps", set.reps, 1, `Reps for ${what}`, "reps");
  } else {
    fields = `<div class="weight-box">${stepper("weight", set.weight, 2.5, `Weight for ${what}, kg`, "kg")}
        ${barbell ? `<span class="set-plates" aria-live="polite">${platesLine(set.weight)}</span>` : ""}</div>
      ${stepper("reps", set.reps, 1, `Reps for ${what}`, "reps")}`;
  }
  return `<div class="set-row${done ? " done" : ""}${current ? " current" : ""}${warmup ? " warmup" : ""}" data-row="${i}">
      <span class="set-no" title="${warmup ? "Warm-up" : `Set ${label}`}">${warmup ? "W" : label}</span>
      <div class="set-fields">${fields}</div>
      <button type="button" class="set-check" data-check="${i}" aria-pressed="${done}" aria-label="${done ? `Undo ${what}` : `${what[0].toUpperCase()}${what.slice(1)} done`}">
        <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8.5l3.2 3L13 4.5"/></svg>
      </button>
    </div>`;
}

function render() {
  if (s.finished) {
    renderSummary();
    return;
  }
  const item = s.items[s.current];
  const chips = s.items.map((it, i) => {
    const done = workDone(it);
    const all = done >= plannedSets(it) && done > 0;
    return `<li><button type="button" class="chip${i === s.current ? " on" : ""}${all ? " all" : ""}" data-go="${i}" ${i === s.current ? 'aria-current="step"' : ""}>
      ${all ? '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8.5l3.2 3L13 4.5"/></svg>' : ""}${escapeHtml(it.name)}${done && !all ? ` <span>${done}/${plannedSets(it)}</span>` : ""}</button></li>`;
  }).join("");
  const options = ctx.exercises.filter((e) => !s.items.some((it) => it.name.toLowerCase() === e.name.toLowerCase()))
    .map((e) => `<option>${escapeHtml(e.name)}</option>`).join("");
  const picker = `<form class="session-add" data-add-form>
      <select aria-label="Exercise to add">${options || "<option disabled>Every exercise is in this workout</option>"}</select>
      <button type="submit" class="secondary">Add</button>
    </form>`;

  let main;
  if (!item) {
    main = `<section class="session-exercise"><h2>What are you training?</h2><p class="muted">Pick an exercise to start. You can add more as you go.</p>${picker}</section>`;
  } else {
    const { warm, work, advice, kind } = draftFor(item);
    const done = entryOf(item.name).sets;
    const barbell = kind === "weights" && usesBarbell(item.name);
    let number = 0;
    let first = true;
    const rows = [];
    done.forEach((set, i) => rows.push(rowHtml(kind, set, i, { done: true, warmup: set.warmup, label: set.warmup ? "W" : ++number })));
    warm.forEach((set, j) => {
      rows.push(rowHtml(kind, set, done.length + j, { current: first, warmup: true, label: j + 1, barbell }));
      first = false;
    });
    work.forEach((set, j) => {
      rows.push(rowHtml(kind, set, done.length + warm.length + j, { current: first, label: ++number, barbell }));
      first = false;
    });
    const allDone = work.length === 0 && warm.length === 0;
    const following = s.items[s.current + 1];
    const next = s.items.findIndex((it, i) => i !== s.current && workDone(it) < plannedSets(it));
    const nextButton = allDone
      ? next === -1
        ? '<button type="button" class="session-next" data-finish>Finish workout</button>'
        : `<button type="button" class="session-next" data-go="${next}">Next: ${escapeHtml(s.items[next].name)} →</button>`
      : "";
    const superset = isSuperset(item) && following
      ? `<p class="superset-note">→ Superset: no rest after this one, go straight to <strong>${escapeHtml(following.name)}</strong>.</p>`
      : "";
    main = `<section class="session-exercise">
        <p class="session-step">Exercise ${s.current + 1} of ${s.items.length}${item.target ? ` · ${escapeHtml(item.target.replace(NEXT, "").trim())}` : ""}</p>
        <h2>${escapeHtml(item.name)}</h2>
        ${superset}
        ${advice.text ? `<p class="coach-tip">${escapeHtml(advice.text)}</p>` : ""}
        ${message ? `<p class="session-message" role="alert">${escapeHtml(message)}</p>` : ""}
        <div class="session-sets">${rows.join("")}</div>
        <div class="session-actions">
          <button type="button" class="text-button" data-add-set>+ Add set</button>
          ${kind === "weights" ? '<button type="button" class="text-button" data-add-warmup>+ Warm-up set</button>' : ""}
        </div>
        ${nextButton}
      </section>
      <details class="session-more"><summary>Add an exercise</summary>${picker}</details>`;
  }

  box.innerHTML = `<div class="session-panel">
      <header class="session-bar">
        <button type="button" class="text-button session-close" data-close aria-label="Close workout mode (your workout is kept)">
          <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 6l4 4 4-4"/></svg>
        </button>
        <div class="session-heading">
          <h1 class="session-title" tabindex="-1">${escapeHtml(s.title)}</h1>
          <span class="session-clock"><span class="num" data-clock>${clockText()}</span> training</span>
        </div>
        <button type="button" class="secondary session-finish" data-finish>Finish</button>
      </header>
      <ol class="session-chips">${chips}</ol>
      ${main}
    </div>
    <div class="session-rest" role="timer" aria-live="off" hidden>
      <div class="rest-track"><span></span></div>
      <div class="rest-row">
        <button type="button" class="secondary" data-rest="-15">−15 s</button>
        <div class="rest-time"><small>Rest</small><strong class="num">0:00</strong></div>
        <button type="button" class="secondary" data-rest="15">+15 s</button>
      </div>
      <button type="button" class="text-button rest-skip" data-rest="skip">Skip rest</button>
    </div>`;
  tick();
}

function clockText() {
  return timeText(Math.max(0, Math.floor((Date.now() - s.startedAt) / 1000)));
}

// Every quarter second: the clock, and the rest timer
function tick() {
  if (!s || s.finished) return;
  const clock = box.querySelector("[data-clock]");
  if (clock) clock.textContent = clockText();
  const rest = box.querySelector(".session-rest");
  if (!rest) return;
  if (!s.restEnds) {
    if (!rest.classList.contains("over")) rest.hidden = true;
    document.title = `${s.title} - GymTrack`;
    return;
  }
  const left = Math.ceil((s.restEnds - Date.now()) / 1000);
  rest.hidden = false;
  if (left <= 0) {
    restOver();
    return;
  }
  rest.classList.remove("over");
  rest.querySelector(".rest-time small").textContent = "Rest";
  rest.querySelector("strong").textContent = timeText(left);
  rest.querySelector(".rest-track span").style.width = `${Math.min(100, (left / s.restLength) * 100)}%`;
  document.title = `${timeText(left)} rest - GymTrack`;
}

// A timer for the exact end of the rest, besides the ticking, so the alert comes on time
// even when the browser slows the page down in the background
function armRestTimer() {
  clearTimeout(restTimer);
  if (s && s.restEnds) restTimer = setTimeout(tick, Math.max(0, s.restEnds - Date.now()) + 20);
}

// The rest is over: a buzz and a beep, "Go!" for a moment, and a notification if the page is hidden
function restOver() {
  s.restEnds = null;
  alarmSent = null; // the rest ended by itself: leave the service worker's alarm to go off (it shows nothing if you are looking)
  store();
  const rest = box.querySelector(".session-rest");
  rest.classList.add("over");
  rest.querySelector(".rest-time small").textContent = "Rest over";
  rest.querySelector("strong").textContent = "Go!";
  rest.querySelector(".rest-track span").style.width = "0";
  try {
    if (navigator.vibrate) navigator.vibrate([300, 120, 300]);
    if (audio) {
      [0, 0.25].forEach((delay) => {
        const tone = audio.createOscillator();
        const gain = audio.createGain();
        tone.frequency.value = 880;
        gain.gain.setValueAtTime(0.2, audio.currentTime + delay);
        gain.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + delay + 0.2);
        tone.connect(gain).connect(audio.destination);
        tone.start(audio.currentTime + delay);
        tone.stop(audio.currentTime + delay + 0.2);
      });
    }
  } catch (error) {
    // No sound or buzz: the screen still says Go!
  }
  // With a service worker it has already shown the notification (see restAlarm); this is for browsers without one
  if (document.visibilityState === "hidden" && !navigator.serviceWorker?.controller) notify();
  clearTimeout(restOverTimer);
  restOverTimer = setTimeout(() => {
    const now = box.querySelector(".session-rest");
    if (now && !s?.restEnds) {
      now.classList.remove("over");
      now.hidden = true;
    }
  }, 4000);
  document.title = "Go! - GymTrack";
}

// A notification for the end of the rest (if you allowed them), shown by the service worker
// so it also works on Android with the browser in the background
async function notify() {
  try {
    if (!("Notification" in window) || Notification.permission !== "granted") return;
    const item = s.items[s.current];
    const body = item ? `Next: ${item.name}, set ${Math.min(workDone(item) + 1, plannedSets(item))}` : "Time for your next set";
    const options = { body, tag: "gymtrack-rest", renotify: true, vibrate: [300, 120, 300], icon: "images/icon-192.png", badge: "images/icon-192.png" };
    const registration = "serviceWorker" in navigator ? await navigator.serviceWorker.getRegistration() : null;
    if (registration) await registration.showNotification("Rest over: go!", options);
    else new Notification("Rest over: go!", options);
  } catch (error) {
    // Notifications are a bonus: the timer on the screen still works
  }
}

// The service worker keeps its own timer for the end of the rest and shows the notification
// if GymTrack is not on the screen then. On Android this works with the screen off, when the
// browser has stopped the page's own timers. Sent again whenever the end of the rest changes.
let alarmSent = null;
function restAlarm() {
  const at = (s && !s.finished && s.restEnds) || null;
  if (at === alarmSent) return;
  alarmSent = at;
  try {
    const worker = navigator.serviceWorker && navigator.serviceWorker.controller;
    if (!worker) return;
    const item = at && s.items[s.current];
    const body = item ? `Next: ${item.name}` : "Time for your next set";
    worker.postMessage({ type: "rest-alarm", at, title: "Rest over: go!", body });
  } catch (error) {
    // No service worker: the page's own timer still shows "Go!"
  }
}

// Asked once, when you tick your first set: browsers (above all Safari on the iPhone)
// only ask straight after a tap, before anything else has to wait for the internet
function askForNotifications() {
  try {
    if ("Notification" in window && Notification.permission === "default") Notification.requestPermission().catch(() => {});
  } catch (error) {
    // Older browsers: no notifications
  }
}

function startRest(seconds) {
  s.restLength = seconds;
  s.restEnds = Date.now() + seconds * 1000;
  store();
  armRestTimer();
  askForNotifications();
  tick();
}

// ---------- Saving one set ----------

// Reads the boxes of a row into a set, or returns a message if something is wrong
function readRow(kind, values, name) {
  if (kind === "distance") {
    const distance = Number(values.distance);
    const seconds = values.time ? parseTime(values.time) : null;
    if (!(distance > 0) || distance > 300) return "The distance must be more than 0 and at most 300 km.";
    if (values.time && !seconds) return "Write the time as minutes:seconds, e.g. 27:30.";
    return new WorkoutSet(name, null, 0, seconds, distance);
  }
  if (kind === "timed") {
    const seconds = Math.round(Number(values.seconds));
    if (!(seconds >= 1 && seconds <= 3600)) return "The time must be between 1 and 3600 seconds.";
    return new WorkoutSet(name, null, 0, seconds);
  }
  const reps = Math.round(Number(values.reps));
  if (!(reps >= 1 && reps <= 100)) return "Reps must be between 1 and 100.";
  const weight = kind === "weights" ? Number(values.weight) : 0;
  if (kind === "weights" && !(weight > 0 && weight <= 500)) return "Fill in the weight (up to 500 kg).";
  return new WorkoutSet(name, reps, weight);
}

const plainOf = (set) => {
  const plain = { exerciseName: set.exerciseName, weight: set.weight || 0 };
  if (set.distance != null) {
    plain.distance = set.distance;
    if (set.seconds) plain.seconds = set.seconds;
  } else if (set.seconds != null) {
    plain.seconds = set.seconds;
  } else {
    plain.reps = set.reps;
  }
  if (set.warmup) plain.warmup = true;
  return plain;
};

// Saves the exercise's sets of this session as one document (the first set makes it)
async function saveEntry(entry) {
  const path = `users/${ctx.uid}/workouts`;
  const data = { date: s.date, savedAt: entry.savedAt || Date.now(), sets: entry.sets };
  if (entry.sets.length === 0) {
    if (entry.docId) await Database.delete(`${path}/${entry.docId}`);
    return null;
  }
  if (!entry.docId) {
    entry.savedAt = data.savedAt;
    return Database.save(path, data);
  }
  await Database.set(`${path}/${entry.docId}`, data);
  return entry.docId;
}

// The sound needs a tap to be allowed, so it is made ready when a set is ticked
function readySound() {
  try {
    if (!audio && (window.AudioContext || window.webkitAudioContext)) audio = new (window.AudioContext || window.webkitAudioContext)();
    if (audio && audio.state === "suspended") audio.resume().catch(() => {}); // Firefox refuses it if the page is left first
  } catch (error) {
    audio = null;
  }
}

async function checkSet(index) {
  const item = s.items[s.current];
  const entry = entryOf(item.name);
  const kind = kindOf(item.name);
  readySound();
  askForNotifications();

  if (index < entry.sets.length) {
    await undoSet(item, entry, index);
    return;
  }

  // An exercise of the plan that is not in your list yet is added to it first
  if (!ctx.exercises.some((e) => e.name.toLowerCase() === item.name.toLowerCase())) {
    try {
      await ctx.addExercise(item.name, kind);
    } catch (error) {
      message = "Could not add the exercise. Check your internet connection and try again.";
      render();
      return;
    }
  }
  const name = nameIn(item.name);
  const at = draftAt(item, index);
  const set = readRow(kind, at.list[at.k], name);
  if (typeof set === "string") {
    message = set;
    render();
    return;
  }
  set.warmup = at.warmup;
  entry.sets.push(plainOf(set));
  const button = box.querySelector(`[data-check="${index}"]`);
  if (button) button.disabled = true;
  try {
    const before = entry.docId;
    entry.docId = await saveEntry(entry);
    remember(set, entry, before);
    at.list.splice(at.k, 1);
    message = "";
    const finishedHere = !at.warmup && workDone(item) >= plannedSets(item);
    const left = s.items.some((it) => workDone(it) < plannedSets(it));
    if (finishedHere && isSuperset(item) && s.items[s.current + 1]) {
      // A superset: straight on to the next exercise, no rest
      s.current += 1;
      s.restEnds = null;
    } else if (at.warmup) {
      startRest(60);
    } else if (left) {
      startRest(restFor(kind, item.target, set.reps));
    }
  } catch (error) {
    entry.sets.pop();
    message = "Could not save the set. Check your internet connection and try again.";
  }
  store();
  render();
}

// A set already done, ticked again: take it out (it goes back to the sets to do)
async function undoSet(item, entry, index) {
  const [removed] = entry.sets.splice(index, 1);
  try {
    const id = await saveEntry(entry);
    forget(removed, entry, id);
    const lists = drafts[item.name.toLowerCase()] || { warm: [], work: [] };
    const back = { ...removed, time: removed.seconds && removed.distance != null ? timeText(removed.seconds) : "" };
    (removed.warmup ? lists.warm : lists.work).unshift(back);
    drafts[item.name.toLowerCase()] = lists;
    message = "";
  } catch (error) {
    entry.sets.splice(index, 0, removed);
    message = "Could not change it. Check your internet connection and try again.";
  }
  store();
  render();
}

// Keeps the Log page's history the same as what was saved
function remember(set, entry, oldId) {
  const day = ctx.history.onDate(s.date);
  if (!day) {
    ctx.history.add(new Workout(entry.docId, s.date, [set]));
    return;
  }
  day.sets.push(set);
  if (!oldId) day.ids.push(entry.docId);
}

function forget(removed, entry, id) {
  const day = ctx.history.onDate(s.date);
  if (!day) return;
  const same = (a) => a.exerciseName === removed.exerciseName && (a.reps ?? null) === (removed.reps ?? null)
    && (a.weight || 0) === (removed.weight || 0) && (a.seconds ?? null) === (removed.seconds ?? null)
    && (a.distance ?? null) === (removed.distance ?? null) && Boolean(a.warmup) === Boolean(removed.warmup);
  for (let i = day.sets.length - 1; i >= 0; i--) {
    if (same(day.sets[i])) {
      day.sets.splice(i, 1);
      break;
    }
  }
  if (!id && entry.docId) {
    day.ids = day.ids.filter((x) => x !== entry.docId);
    entry.docId = null;
    entry.savedAt = 0;
  }
  if (day.sets.length === 0) ctx.history.remove(day);
}

// A warm-up before the work sets: half the work weight for 10, then three quarters for 5
function addWarmup(item) {
  const { warm, work } = draftFor(item);
  const done = entryOf(item.name).sets.filter((x) => !x.warmup);
  const target = Number((work[0] || done[0] || {}).weight) || 0;
  const share = warm.length === 0 ? 0.5 : warm.length === 1 ? 0.75 : 0.9;
  const weight = target ? Math.max(BAR, Math.round((target * share) / 2.5) * 2.5) : "";
  warm.push({ weight: weight === "" ? "" : Number(kg(weight)), reps: warm.length === 0 ? 10 : warm.length === 1 ? 5 : 2 });
}

// ---------- The summary at the end ----------

function changeHtml(change) {
  const result = changeText(change);
  return result ? `<p class="summary-change ${result.kind}">${escapeHtml(result.text)}</p>` : "";
}

function renderSummary() {
  const r = s.summary;
  const bests = r.bests.map((b) => `<li><span>${escapeHtml(b.name)}</span><strong>${escapeHtml(b.text)}</strong></li>`).join("");
  box.innerHTML = `<div class="session-panel session-summary">
      <p class="session-step">${escapeHtml(s.title)}</p>
      <h1 class="session-title" tabindex="-1">${r.sets ? "Workout done. Well done!" : "Workout closed"}</h1>
      <dl class="summary-tiles">
        <div><dt>Time</dt><dd class="num">${timeText(r.seconds)}</dd></div>
        <div><dt>Exercises</dt><dd class="num">${r.exercises}</dd></div>
        <div><dt>Sets</dt><dd class="num">${r.sets}</dd></div>
        <div><dt>Lifted</dt><dd class="num">${r.kg.toLocaleString("en-GB")} kg</dd></div>
      </dl>
      ${changeHtml(r.change)}
      ${bests ? `<h2>New personal bests</h2><ul class="mini-list summary-bests">${bests}</ul>` : ""}
      ${r.sets ? '<button type="button" class="secondary session-share" data-share>Share as a picture</button>' : ""}
      <button type="button" class="session-next" data-done>Done</button>
    </div>`;
}

function finish() {
  const doneItems = s.items.filter((it) => workDone(it) > 0);
  if (doneItems.length < s.items.length && doneItems.length > 0 && !confirm("Finish the workout? Some exercises are not done yet.")) return;
  const work = (list) => list.filter((x) => !x.warmup);
  const sets = doneItems.flatMap((it) => work(entryOf(it.name).sets));
  const volumeOf = (list) => list.reduce((sum, x) => sum + (x.reps || 0) * (x.weight || 0), 0);
  // Last time: the most recent earlier day of each exercise (warm-ups are not counted).
  // Compared per set, so a day with fewer sets is not called "less" when each set was as heavy.
  let then = 0;
  let now = 0;
  let thenSets = 0;
  let nowSets = 0;
  const bests = [];
  doneItems.forEach((it) => {
    const name = nameIn(it.name);
    const past = ctx.history.setsFor(name).filter((x) => x.date < s.date);
    const mine = work(entryOf(it.name).sets);
    if (past.length) {
      const lastDate = past[0].date;
      const lastVolume = volumeOf(past.filter((x) => x.date === lastDate));
      if (lastVolume && volumeOf(mine)) {
        then += lastVolume;
        now += volumeOf(mine);
        thenSets += past.filter((x) => x.date === lastDate).length;
        nowSets += mine.length;
      }
      const was = bestOf(past);
      const is = bestOf(mine.map((x) => ({ ...fromPlain(x), date: s.date })));
      const field = bestField(was);
      if (bestField(is) === field && is[field] > was[field]) bests.push({ name, text: bestText(is), weight: field === "weight" ? is.weight : 0 });
    }
  });
  s.summary = {
    seconds: Math.floor((Date.now() - s.startedAt) / 1000),
    exercises: doneItems.length,
    sets: sets.length,
    kg: Math.round(volumeOf(sets)),
    change: then ? (now / nowSets) / (then / thenSets) - 1 : null,
    bests,
    names: doneItems.map((it) => nameIn(it.name))
  };
  s.finished = true;
  s.restEnds = null;
  clearTimeout(restTimer);
  store();
  render();
  box.querySelector(".session-title").focus();
}

// ---------- Taps and typing ----------

box.addEventListener("click", async (event) => {
  const target = event.target.closest("button");
  if (!target || !s) return;
  if (target.matches("[data-close]")) return close();
  if (target.matches("[data-done]")) {
    s = null;
    store();
    return close();
  }
  if (target.matches("[data-share]")) {
    target.disabled = true;
    const result = await shareSummary(s.title, s.date, s.summary);
    target.disabled = false;
    target.textContent = result === "saved" ? "Picture saved" : result === "shared" ? "Shared" : "Share as a picture";
    return;
  }
  if (target.matches("[data-finish]")) return finish();
  if (target.dataset.go != null) {
    s.current = Number(target.dataset.go);
    message = "";
    store();
    render();
    box.querySelector(".session-exercise h2")?.scrollIntoView({ block: "nearest" });
    return;
  }
  if (target.dataset.check != null) return checkSet(Number(target.dataset.check));
  if (target.matches("[data-add-set]")) {
    const item = s.items[s.current];
    item.extra = (item.extra || 0) + 1;
    store();
    render();
    return;
  }
  if (target.matches("[data-add-warmup]")) {
    addWarmup(s.items[s.current]);
    render();
    return;
  }
  if (target.dataset.rest) {
    if (target.dataset.rest === "skip") {
      s.restEnds = null;
      const rest = box.querySelector(".session-rest");
      rest.classList.remove("over");
      rest.hidden = true;
    } else if (s.restEnds) {
      s.restEnds = Math.max(Date.now() + 1000, s.restEnds + Number(target.dataset.rest) * 1000);
      s.restLength = Math.max(s.restLength, Math.ceil((s.restEnds - Date.now()) / 1000));
    }
    store();
    armRestTimer();
    tick();
    return;
  }
  if (target.classList.contains("step")) {
    const row = target.closest(".set-row");
    const input = row.querySelector(`input[data-field="${target.dataset.field}"]`);
    const by = Number(target.dataset.by);
    const value = Math.max(0, Math.round(((Number(input.value) || 0) + by) * 100) / 100);
    input.value = value;
    updateDraft(row, input);
  }
});

// A changed number is kept, and the sets after it of the same sort (warm-up or work) follow it
function updateDraft(row, input) {
  const item = s.items[s.current];
  const index = Number(row.dataset.row);
  const at = draftAt(item, index);
  if (!at.list[at.k]) return;
  const field = input.dataset.field;
  at.list[at.k][field] = field === "time" ? input.value.trim() : input.value;
  const showPlates = (r, value) => {
    const plates = r && r.querySelector(".set-plates");
    if (plates) plates.textContent = platesLine(value);
  };
  if (field === "weight") showPlates(row, input.value);
  for (let k = at.k + 1; k < at.list.length; k++) {
    at.list[k][field] = at.list[at.k][field];
    const later = box.querySelector(`[data-row="${index + (k - at.k)}"]`);
    const box2 = later && later.querySelector(`input[data-field="${field}"]`);
    if (box2) box2.value = at.list[k][field];
    if (field === "weight") showPlates(later, at.list[k][field]);
  }
}

box.addEventListener("input", (event) => {
  const input = event.target.closest("input[data-field]");
  if (input) updateDraft(input.closest(".set-row"), input);
});

box.addEventListener("submit", (event) => {
  if (!event.target.matches("[data-add-form]")) return;
  event.preventDefault();
  const name = event.target.querySelector("select").value;
  if (!name || s.items.some((it) => it.name.toLowerCase() === name.toLowerCase())) return;
  s.items.push({ name, target: "" });
  s.current = s.items.length - 1;
  store();
  render();
});

box.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && s && !s.finished) close();
});
