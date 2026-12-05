// Browser tests: clicks through every page of GymTrack in Chromium, like a user would.
// Run with: npm run test:browser   (from the tests folder)
//
// Firebase is swapped for the stand-in in fake-firebase/, so these tests never touch
// our real accounts or data. The date is fixed to Friday 20 November 2026 (Athens time),
// so the results are the same whatever day they run.
// The steps run in order and build on each other, like one person using the site.
// Screenshots are saved in tests/screenshots/ (not uploaded to GitHub).
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFile, mkdir } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import * as playwright from "playwright";
import * as plates from "../js/plates.js";

const { chromium, devices } = playwright;

// Which browser to test in: chromium (default), firefox, or webkit (the engine of Safari).
// e.g. BROWSER=webkit npm run test:browser
const BROWSER = process.env.BROWSER || "chromium";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const FAKE = fileURLToPath(new URL("./fake-firebase/", import.meta.url));
const SCREENSHOTS = fileURLToPath(new URL("./screenshots/", import.meta.url));
const NOW = new Date("2026-11-20T10:00:00+02:00");
const TODAY = "2026-11-20";
const SAVE = '#workout-form button[type="submit"]';

let browser;
let server;
let base;
let page; // the main browser tab, used by most steps
const errors = []; // JavaScript errors seen on any page
const dialogs = []; // the questions asked with confirm()
let confirmAnswer = true; // what the "user" answers to them

// ---------- Setting up ----------

// A small web server for the website files (like Live Server)
function startServer() {
  const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".jpg": "image/jpeg", ".png": "image/png", ".svg": "image/svg+xml", ".webmanifest": "application/manifest+json" };
  const web = createServer(async (request, response) => {
    const path = decodeURIComponent(new URL(request.url, "http://localhost").pathname);
    const file = normalize(join(ROOT, path === "/" ? "index.html" : path));
    if (!file.startsWith(ROOT)) {
      response.writeHead(403).end();
      return;
    }
    try {
      const body = await readFile(file);
      response.writeHead(200, { "Content-Type": types[extname(file)] || "application/octet-stream" }).end(body);
    } catch {
      response.writeHead(404).end("Not found");
    }
  });
  return new Promise((resolve) => web.listen(0, "127.0.0.1", () => resolve(web)));
}

// A fresh browser window (its own logins and data).
// options.preview: no Firebase settings. options.slow: the Firebase files take this many ms to download.
async function newWindow(options = {}) {
  // No service worker (sw.js): it would answer requests itself, past the stand-ins below
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, timezoneId: "Europe/Athens", serviceWorkers: "block", ...options.size });
  await context.clock.setFixedTime(NOW);
  await context.route(/^https:\/\/www\.gstatic\.com\/firebasejs\/[^/]+\/[\w-]+\.js$/, async (route) => {
    if (options.slow) await new Promise((resolve) => setTimeout(resolve, options.slow));
    const file = route.request().url().split("/").pop();
    await route.fulfill({ path: join(FAKE, file), contentType: "text/javascript", headers: { "Access-Control-Allow-Origin": "*" } });
  });
  // The exercise library's photos (on free-exercise-db's GitHub): use one of our own images instead
  await context.route(/^https:\/\/raw\.githubusercontent\.com\//, (route) =>
    route.fulfill({ path: join(ROOT, "images", "login.jpg"), contentType: "image/jpeg", headers: { "Access-Control-Allow-Origin": "*" } })
  );
  await context.route(/^https:\/\/fonts\.(googleapis|gstatic)\.com\//, (route) =>
    route.fulfill({ body: "", contentType: "text/css", headers: { "Access-Control-Allow-Origin": "*" } })
  );
  if (options.preview) {
    await context.route(/\/js\/firebase-config\.js$/, (route) =>
      route.fulfill({ contentType: "text/javascript", body: 'export const firebaseConfig = { apiKey: "PASTE_HERE" };' })
    );
  }
  const tab = await context.newPage();
  tab.on("pageerror", (error) => errors.push(`${tab.url()}: ${error.message}`));
  tab.on("console", (message) => {
    if (message.type() === "error") errors.push(`${tab.url()}: ${message.text()}`);
  });
  tab.on("dialog", (dialog) => {
    dialogs.push(dialog.message());
    if (confirmAnswer) {
      dialog.accept();
    } else {
      dialog.dismiss();
    }
  });
  return tab;
}

before(async () => {
  await mkdir(SCREENSHOTS, { recursive: true });
  server = await startServer();
  base = `http://127.0.0.1:${server.address().port}/`;
  browser = await playwright[BROWSER].launch();
  page = await newWindow();
});

after(async () => {
  await browser?.close();
  server?.close();
});

// ---------- Helpers ----------

const clean = (text) => text.replace(/\s+/g, " ").trim();
const fakeData = (tab) => tab.evaluate(() => JSON.parse(localStorage.getItem("fakeFirebase")));
// The logged-in user's saved workout documents for one date
const workoutDocs = async (tab, date) => {
  const state = await fakeData(tab);
  return Object.entries(state.docs)
    .filter(([path, data]) => path.startsWith(`users/${state.current}/workouts/`) && data.date === date);
};

async function setOffline(tab, offline) {
  await tab.evaluate((value) => {
    const state = JSON.parse(localStorage.getItem("fakeFirebase"));
    state.offline = value;
    localStorage.setItem("fakeFirebase", JSON.stringify(state));
  }, offline);
}

// Copies the logins and data of the main window into another window
async function copyDataTo(tab) {
  const data = await page.evaluate(() => localStorage.getItem("fakeFirebase"));
  await tab.goto(base + "css/style.css"); // any file on the site, so localStorage is the site's
  await tab.evaluate((value) => localStorage.setItem("fakeFirebase", value), data);
}

// Waits until the page has shown the user's real data
const waitForReady = (tab) => tab.waitForFunction(() => document.querySelector(".app")?.classList.contains("is-ready"));

async function open(tab, file) {
  await tab.goto(base + file);
  await waitForReady(tab);
}

// Waits until the browser is on this page. Some actions move page twice, which cancels the first move.
async function arriveAt(tab, file) {
  for (let tries = 0; tries < 5; tries++) {
    try {
      await tab.waitForURL((url) => url.pathname.endsWith("/" + file), { timeout: 5000 });
      await tab.waitForLoadState("load");
      return;
    } catch (error) {
      if (!/ERR_ABORTED|NS_BINDING_ABORTED|detached|interrupted|canceled/.test(String(error))) throw error;
    }
  }
}

// Does something, then waits for the message at the top of the page
async function noticeAfter(tab, action) {
  await tab.evaluate(() => {
    const notice = document.getElementById("notice");
    notice.hidden = true;
    notice.textContent = "";
  });
  await action();
  await tab.waitForFunction(() => {
    const notice = document.getElementById("notice");
    return !notice.hidden && notice.textContent !== "";
  });
  return {
    text: await tab.locator("#notice").innerText(),
    good: (await tab.locator("#notice.good").count()) === 1
  };
}

// True if the action saved nothing to the database
async function nothingSavedAfter(tab, action) {
  const before = (await fakeData(tab)).calls.length;
  await action();
  await tab.waitForTimeout(300);
  return (await fakeData(tab)).calls.length === before;
}

// Answers Cancel to the next question (confirm)
async function cancelling(action) {
  confirmAnswer = false;
  try {
    await action();
    await page.waitForTimeout(200);
  } finally {
    confirmAnswer = true;
  }
}

// Log workout page
async function fillSet(tab, row, weight, reps) {
  const cells = tab.locator("#sets-body tr").nth(row);
  if (weight !== null) await cells.locator(".weight").fill(String(weight));
  if (reps !== null) await cells.locator(".reps").fill(String(reps));
}

// Logs one exercise. sets is a list of [weight, reps]. Returns the message shown.
async function logSets(tab, exercise, sets) {
  await tab.selectOption("#workout-exercise", exercise);
  for (let i = 0; i < sets.length; i++) {
    if (i > 0) await tab.click("#add-set");
    await fillSet(tab, i, sets[i][0], sets[i][1]);
  }
  return noticeAfter(tab, () => tab.click(SAVE));
}

async function setDate(tab, date) {
  await tab.fill("#workout-date", date);
  await tab.locator("#workout-date").dispatchEvent("change");
}

const todayNames = (tab) => tab.locator("#today-list li > span:first-child").allInnerTexts();
const todayTotal = (tab) => tab.locator("#today-total").innerText();

// Exercises page: the row of one exercise, by its exact name
const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const exerciseRow = (tab, name) => tab.locator("#exercise-list tr")
  .filter({ has: tab.locator(".exercise-name", { hasText: new RegExp(`^${escapeRegex(name)}$`) }) });

// History page: the card for one date, e.g. "2 Nov"
const card = (tab, date) => tab.locator("#workout-list .workout")
  .filter({ has: tab.locator(".workout-date strong", { hasText: new RegExp(`^${date}$`) }) });
const lifts = async (tab, date) => clean(await card(tab, date).locator(".workout-lifts").innerText());
const shownDates = (tab) => tab.locator(".workout-date strong").allInnerTexts();

// ---------- The steps ----------

test("1. preview mode (no Firebase settings) shows the sample pages", async () => {
  const preview = await newWindow({ preview: true });
  await preview.goto(base + "index.html");
  assert.match(await preview.locator("#notice").innerText(), /Preview mode/);
  await preview.fill("#email", "someone@example.com");
  await preview.click("#forgot-button");
  assert.match(await preview.locator("#notice").innerText(), /no email was sent/);

  await preview.fill("#password", "anything");
  await preview.click("#submit-button");
  await arriveAt(preview, "log.html");
  await waitForReady(preview);
  assert.equal(await preview.locator("#user-email").innerText(), "Preview mode");
  assert.equal(await preview.locator("#sets-body tr").count(), 3, "three example sets");
  assert.equal(await preview.locator("#today-list li").count(), 2, "the sample Today so far");

  await open(preview, "history.html");
  await preview.fill("#search-box", "squat");
  assert.equal(await preview.locator(".workout:not([hidden])").count(), 3);
  await preview.context().close();
});

test("2. log in page: wrong password, and forgot password", async () => {
  await page.goto(base + "index.html");
  await page.waitForTimeout(200);
  assert.equal(await page.locator("#notice").isVisible(), false, "no preview message");

  await page.fill("#email", "andrew@example.com");
  await page.fill("#password", "secret123");
  await page.click("#submit-button");
  await page.locator("#error").waitFor();
  assert.equal(await page.locator("#error").innerText(), "Wrong email or password.");

  // Forgot password needs the email first
  await page.fill("#email", "");
  await page.click("#forgot-button");
  assert.equal(await page.locator("#error").innerText(), "Type your email above first, then press Forgot password again.");

  await page.fill("#email", "andrew@example.com");
  await page.click("#forgot-button");
  await page.locator("#notice.good").waitFor();
  assert.match(await page.locator("#notice").innerText(), /^If there is an account for andrew@example.com, we have sent it an email/);
  assert.deepEqual((await fakeData(page)).resetEmails, ["andrew@example.com"]);
  assert.equal(await page.locator("#error").isVisible(), false);
  await page.screenshot({ path: join(SCREENSHOTS, "login-forgot-password.png") });
});

test("3. register a new account", async () => {
  await page.click("#switch-button");
  assert.equal(await page.locator("#form-title").innerText(), "Create your account");
  assert.equal(await page.locator("#forgot").isVisible(), false, "no Forgot password when registering");

  await page.fill("#password", "123");
  assert.equal(await page.$eval("#login-form", (form) => form.checkValidity()), false, "a 3-letter password is refused");
  await page.fill("#password", "secret123");
  await page.click("#submit-button");

  // A new account lands on Today, which asks two questions to make a plan. It can be skipped.
  await arriveAt(page, "log.html");
  await waitForReady(page);
  assert.equal(await page.locator("#user-email").innerText(), "andrew@example.com");
  assert.equal(await page.title(), "Today - GymTrack");
  assert.equal(await page.locator("#onboarding h1").innerText(), "Welcome to GymTrack");
  assert.equal(await page.locator("#today-hero").isVisible(), false, "only the questions show");
  await page.screenshot({ path: join(SCREENSHOTS, "welcome.png"), fullPage: true });
  await page.getByRole("button", { name: "Skip, I will set it up myself" }).click();
  assert.equal(await page.locator("#onboarding").isVisible(), false);
  assert.equal(await page.locator("#today-hero").isVisible(), true);

  // Skipped once, it does not come back
  await open(page, "log.html");
  assert.equal(await page.locator("#onboarding").isVisible(), false);

  // Already logged in: the log in page goes straight to Log workout
  await page.goto(base + "index.html");
  await arriveAt(page, "log.html");
  await waitForReady(page);
});

test("4. a new account is shown how to start", async () => {
  // Logging by hand is folded away under the Today card, and stays open once opened
  assert.equal(await page.locator("#workout-form").isVisible(), false);
  await page.click("#quick-log > summary");
  assert.equal(await page.locator("#workout-form").isVisible(), true);
  await page.waitForFunction(() => localStorage.getItem("gymtrack-quick-log") === "open"); // saved when the toggle event comes
  await open(page, "log.html");
  assert.equal(await page.locator("#workout-form").isVisible(), true, "still open after a reload");
  assert.deepEqual(await page.$eval("#workout-exercise", (select) => [...select.options].map((o) => o.text)), ["No exercises yet"]);
  assert.equal(await page.locator("#empty-start").isVisible(), true, "the No exercises yet box");
  assert.equal(await page.getByRole("button", { name: "Add the common exercises" }).isVisible(), true);
  assert.equal(await page.locator("#plan-today").isVisible(), false, "no plan chosen yet");
  assert.match((await page.locator("#today-list").innerText()), /Nothing logged yet/);
  assert.equal(await page.locator("#today-edit").isVisible(), false);

  await fillSet(page, 0, 60, 5);
  const message = await noticeAfter(page, () => page.click(SAVE));
  assert.equal(message.text, "Add an exercise first: press + New, or add the common exercises.");
});

test("5. exercises: add, refuse doubles, tidy spaces, delete", async () => {
  await open(page, "exercises.html");
  assert.equal(await page.locator("#subtitle").innerText(), "No exercises yet");
  for (const name of ["Squat", "Bench press", "Deadlift", "Dumbbell curl", "Lat   pulldown", "Leg press"]) {
    await page.fill("#exercise-name", name);
    await page.click("#exercise-form button");
    await page.waitForFunction(() => document.getElementById("exercise-name").value === "");
  }
  const names = () => page.locator("#exercise-list tr td:first-child").allInnerTexts();
  assert.deepEqual(await names(), ["Bench press", "Deadlift", "Dumbbell curl", "Lat pulldown", "Leg press", "Squat"]);
  const savedNames = Object.values((await fakeData(page)).docs).map((d) => d.name);
  assert.ok(savedNames.includes("Lat pulldown"), "extra spaces are taken out before saving");

  // The same name again, in other capitals
  await page.fill("#exercise-name", "  squat ");
  assert.equal((await noticeAfter(page, () => page.click("#exercise-form button"))).text, "squat is already in your list.");

  // Pressing Enter twice quickly adds it once
  await page.fill("#exercise-name", "Hip thrust");
  await page.evaluate(() => {
    const form = document.getElementById("exercise-form");
    form.requestSubmit();
    form.requestSubmit();
  });
  await page.waitForFunction(() => document.getElementById("exercise-name").value === "");
  await page.waitForTimeout(200);
  const row = (name) => page.locator("#exercise-list tr", { hasText: name });
  assert.equal(await row("Hip thrust").count(), 1);

  // Delete: Cancel keeps it, OK deletes it
  await cancelling(() => row("Hip thrust").getByRole("button", { name: "Delete" }).click());
  assert.equal(await row("Hip thrust").count(), 1);
  for (const name of ["Hip thrust", "Leg press"]) {
    await row(name).getByRole("button", { name: "Delete" }).click();
    await row(name).waitFor({ state: "detached" });
  }
  await page.reload();
  await waitForReady(page);
  assert.deepEqual(await names(), ["Bench press", "Deadlift", "Dumbbell curl", "Lat pulldown", "Squat"]);
});

test("6. log a workout: sets, plates, and the Today so far card", async () => {
  await open(page, "log.html");
  assert.equal(await page.inputValue("#workout-date"), TODAY);
  assert.equal(await page.locator("#sets-body tr").count(), 1);

  await page.selectOption("#workout-exercise", "Squat");
  await fillSet(page, 0, 60, 5);
  assert.equal(await page.locator("#sets-body .plates-text").first().innerText(), "20 each side");
  await page.click("#add-set");
  const second = page.locator("#sets-body tr").nth(1);
  assert.equal(await second.locator(".weight").inputValue(), "60", "Add set copies the weight");
  assert.equal(await second.locator(".reps").inputValue(), "");
  assert.ok(await second.locator(".reps").evaluate((box) => box === document.activeElement), "and puts the cursor in Reps");
  await fillSet(page, 1, null, 5);
  await page.click("#add-set");
  await fillSet(page, 2, 62.5, 3);
  assert.equal(await page.locator("#set-summary").innerText(), "3 sets · 13 reps");

  const message = await noticeAfter(page, () => page.click(SAVE));
  assert.equal(message.text, "Saved: 3 sets of Squat. Pick another exercise to keep going.", "no 'personal best' the first time");
  assert.ok(message.good, "shown in green");
  assert.equal(await page.locator("#sets-body tr").count(), 1, "the form starts again");
  assert.equal(await page.locator("#last-time-list li").count(), 3);
  assert.match(await page.locator("#best-figure").innerText(), /^62.5/);

  assert.equal(await page.locator("#today-title").innerText(), "Today so far");
  assert.equal(clean(await page.locator("#today-list").innerText()), "Squat 5, 5, 3 reps at 60, 60, 62.5 kg Remove");
  assert.equal(await todayTotal(page), "3 sets · 788 kg lifted");
  assert.equal(await page.locator("#today-edit").isVisible(), true);
});

test("7. a heavier set gets a personal best message", async () => {
  assert.equal((await logSets(page, "Squat", [[70, 3]])).text, "Saved: 1 set of Squat. New personal best: 70 kg, up from 62.5 kg!");
  await page.screenshot({ path: join(SCREENSHOTS, "log-personal-best.png") });
  assert.equal((await logSets(page, "Squat", [[50, 5]])).text, "Saved: 1 set of Squat. Pick another exercise to keep going.");
  assert.match(await page.locator("#best-figure").innerText(), /^70/);
  assert.equal(await todayTotal(page), "5 sets · 1,248 kg lifted");
  assert.deepEqual(await todayNames(page), ["Squat"], "all of today's squats in one line");
});

test("8. typing mistakes are refused, dumbbell weights are fine", async () => {
  await page.selectOption("#workout-exercise", "Deadlift");
  assert.ok(await nothingSavedAfter(page, async () => {
    await fillSet(page, 0, 600, 5);
    await page.click(SAVE);
  }), "600 kg is refused");
  assert.ok(await nothingSavedAfter(page, async () => {
    await fillSet(page, 0, 100, 150);
    await page.click(SAVE);
  }), "150 reps is refused");

  for (const weight of [7, 12, 14, 16, 22, 24, 61]) {
    await fillSet(page, 0, weight, 10);
    assert.ok(await page.locator("#sets-body .weight").evaluate((box) => box.checkValidity()), `${weight} kg can be typed`);
  }
  assert.equal((await logSets(page, "Dumbbell curl", [[12, 10]])).text, "Saved: 1 set of Dumbbell curl. Pick another exercise to keep going.");

  // A set with no reps is not saved
  await page.selectOption("#workout-exercise", "Bench press");
  await fillSet(page, 0, 50, 8);
  await page.click("#add-set");
  assert.equal((await noticeAfter(page, () => page.click(SAVE))).text, "Saved: 1 set of Bench press. Pick another exercise to keep going.");
});

test("9. Today so far: Remove takes out an exercise saved by mistake", async () => {
  assert.deepEqual(await todayNames(page), ["Squat", "Dumbbell curl", "Bench press"]);
  assert.equal((await workoutDocs(page, TODAY)).length, 5, "five saves today");
  const removeBench = () => page.locator("#today-list li", { hasText: "Bench press" }).getByRole("button", { name: "Remove" }).click();

  await cancelling(removeBench);
  assert.deepEqual(await todayNames(page), ["Squat", "Dumbbell curl", "Bench press"], "Cancel keeps it");

  assert.equal((await noticeAfter(page, removeBench)).text, "Removed Bench press from the workout.");
  assert.deepEqual(await todayNames(page), ["Squat", "Dumbbell curl"]);
  assert.equal(await todayTotal(page), "6 sets · 1,368 kg lifted");
  assert.equal((await workoutDocs(page, TODAY)).length, 1, "the day is now saved as one document");

  await page.reload();
  await waitForReady(page);
  assert.deepEqual(await todayNames(page), ["Squat", "Dumbbell curl"], "still removed after a reload");
});

test("10. logging other dates, and the side panels", async () => {
  await setDate(page, "2026-11-02");
  assert.equal(await page.locator("#today-title").innerText(), "Workout on Mon 2 Nov");
  assert.match(await page.locator("#today-list").innerText(), /Nothing logged yet/);
  assert.equal((await logSets(page, "Deadlift", [[100, 5]])).text, "Saved: 1 set of Deadlift. Pick another exercise to keep going.");
  assert.equal((await logSets(page, "Squat", [[80, 5]])).text, "Saved: 1 set of Squat. New personal best: 80 kg, up from 70 kg!");
  assert.deepEqual(await todayNames(page), ["Deadlift", "Squat"]);

  await setDate(page, "2026-11-09");
  assert.equal((await logSets(page, "Deadlift", [[110, 3]])).text, "Saved: 1 set of Deadlift. New personal best: 110 kg, up from 100 kg!");
  await setDate(page, "2026-10-30");
  await logSets(page, "Bench press", [[55, 8]]);

  await setDate(page, TODAY);
  assert.equal(await page.locator("#today-title").innerText(), "Today so far");
  assert.deepEqual(await todayNames(page), ["Squat", "Dumbbell curl"]);

  await page.selectOption("#workout-exercise", "Deadlift");
  assert.equal(await page.locator("#last-time-title").innerText(), "Deadlift on Mon 9 Nov", "the newest date, not the newest save");
  assert.match(await page.locator("#best-figure").innerText(), /^110/);
  assert.match(await page.locator("#best-date").innerText(), /^Lifted on Mon 9 Nov/);
  await page.screenshot({ path: join(SCREENSHOTS, "log.png"), fullPage: true });
});

test("11. the Edit link on Today so far opens that workout in History", async () => {
  await page.click("#today-edit");
  await arriveAt(page, "history.html");
  await waitForReady(page);
  const editing = page.locator(".workout.editing");
  assert.equal(await editing.count(), 1);
  assert.match(await editing.locator(".workout-date").innerText(), /20 Nov/);
  assert.equal(new URL(page.url()).hash, "", "the #edit-... is taken off the address");
  await page.screenshot({ path: join(SCREENSHOTS, "history-edit.png"), fullPage: true });
  await editing.getByRole("button", { name: "Cancel" }).click();
  assert.equal(await page.locator(".workout.editing").count(), 0);
});

test("12. History: one card per day, with sets and total weight", async () => {
  assert.equal(await page.locator("#subtitle").innerText(), "4 workouts");
  assert.deepEqual(await shownDates(page), ["20 Nov", "9 Nov", "2 Nov", "30 Oct"]);
  assert.deepEqual((await page.locator(".week-head").allInnerTexts()).map(clean), [
    "Week of 16 November 1 workout · 1,368 kg",
    "Week of 9 November 1 workout · 330 kg",
    "Week of 2 November 1 workout · 900 kg",
    "Week of 26 October 1 workout · 440 kg"
  ]);
  assert.deepEqual((await page.locator(".workout-side .num").allInnerTexts()).map(clean), [
    "6 sets 1,368 kg total", "1 set 330 kg total", "2 sets 900 kg total", "1 set 440 kg total"
  ]);
  assert.equal(await lifts(page, "20 Nov"), "Squat 5, 5, 3, 3, 5 reps at 60, 60, 62.5, 70, 50 kg Dumbbell curl 1 × 10 at 12 kg");
  assert.equal(await lifts(page, "2 Nov"), "Deadlift 1 × 5 at 100 kg Squat 1 × 5 at 80 kg");
  await page.screenshot({ path: join(SCREENSHOTS, "history.png"), fullPage: true });
});

test("13. History: search", async () => {
  const search = async (text) => {
    await page.fill("#search-box", text);
    return shownDates(page);
  };
  assert.deepEqual(await search("deadlift"), ["9 Nov", "2 Nov"]);
  assert.deepEqual(await search("dead"), ["9 Nov", "2 Nov"]);
  assert.deepEqual(await search("2 nov"), ["2 Nov"]);
  assert.deepEqual(await search("deadlift squat"), ["2 Nov"]);
  assert.deepEqual(await search("friday"), ["20 Nov", "30 Oct"]);
  assert.deepEqual(await search("squat nov"), ["20 Nov", "2 Nov"]);
  assert.deepEqual(await search("zumba"), []);
  assert.match(await page.locator("#workout-list").innerText(), /No workouts match/);
  assert.equal(await page.locator("#subtitle").innerText(), '0 of 4 workouts match "zumba"');
  await page.fill("#search-box", "");
});

test("14. History: Edit fixes a weight, Cancel changes nothing", async () => {
  await page.fill("#search-box", "2 nov");
  await card(page, "2 Nov").getByRole("button", { name: "Edit" }).click();
  assert.equal(await page.locator(".workout.editing tbody tr").count(), 2);
  assert.ok(await nothingSavedAfter(page, async () => {
    await page.getByLabel("Weight in kg for Squat set 1").fill("999");
    await page.getByRole("button", { name: "Cancel" }).click();
  }), "Cancel saves nothing");
  assert.equal(await lifts(page, "2 Nov"), "Deadlift 1 × 5 at 100 kg Squat 1 × 5 at 80 kg");

  await card(page, "2 Nov").getByRole("button", { name: "Edit" }).click();
  await page.getByLabel("Weight in kg for Squat set 1").fill("85");
  const message = await noticeAfter(page, () => page.getByRole("button", { name: "Save changes" }).click());
  assert.equal(message.text, "Saved your changes to 2 Nov.");
  assert.ok(message.good);
  assert.equal(await lifts(page, "2 Nov"), "Deadlift 1 × 5 at 100 kg Squat 1 × 5 at 85 kg");
  assert.equal((await workoutDocs(page, "2026-11-02")).length, 1, "the two saves are now one document");

  await page.reload();
  await waitForReady(page);
  await page.fill("#search-box", "2 nov");
  assert.equal(await lifts(page, "2 Nov"), "Deadlift 1 × 5 at 100 kg Squat 1 × 5 at 85 kg", "still changed after a reload");
});

test("15. History: Edit refuses impossible numbers; Remove and Undo", async () => {
  await card(page, "2 Nov").getByRole("button", { name: "Edit" }).click();
  await page.getByLabel("Reps for Squat set 1").fill("0");
  assert.ok(await nothingSavedAfter(page, () => page.getByRole("button", { name: "Save changes" }).click()), "0 reps is refused");
  await page.getByLabel("Reps for Squat set 1").fill("5");

  const deadliftRow = page.locator(".edit-sets tbody tr").first();
  await page.getByRole("button", { name: "Remove Deadlift set 1" }).click();
  assert.ok(await deadliftRow.evaluate((row) => row.classList.contains("removed")));
  assert.ok(await deadliftRow.locator(".weight").isDisabled());
  await page.getByRole("button", { name: "Undo removing Deadlift set 1" }).click();
  assert.ok(!(await deadliftRow.evaluate((row) => row.classList.contains("removed"))), "Undo keeps it");

  await page.getByRole("button", { name: "Remove Deadlift set 1" }).click();
  assert.equal((await noticeAfter(page, () => page.getByRole("button", { name: "Save changes" }).click())).text, "Saved your changes to 2 Nov.");
  assert.equal(await lifts(page, "2 Nov"), "Squat 1 × 5 at 85 kg");
  assert.equal(clean(await card(page, "2 Nov").locator(".workout-side .num").innerText()), "1 set 425 kg total");
});

test("16. History: removing every set deletes the workout; Delete asks first", async () => {
  await card(page, "2 Nov").getByRole("button", { name: "Edit" }).click();
  await page.getByRole("button", { name: "Remove Squat set 1" }).click();
  await cancelling(() => page.getByRole("button", { name: "Save changes" }).click());
  assert.match(dialogs.at(-1), /^Delete your workout from 2 Nov\?/);
  assert.equal(await page.locator(".workout.editing").count(), 1, "Cancel keeps it");
  await page.getByRole("button", { name: "Save changes" }).click();
  await card(page, "2 Nov").waitFor({ state: "detached" });
  assert.equal((await workoutDocs(page, "2026-11-02")).length, 0);

  // The Delete button
  await page.fill("#search-box", "30 oct");
  await cancelling(() => card(page, "30 Oct").getByRole("button", { name: "Delete" }).click());
  assert.equal(await card(page, "30 Oct").count(), 1, "Cancel keeps it");
  await card(page, "30 Oct").getByRole("button", { name: "Delete" }).click();
  await card(page, "30 Oct").waitFor({ state: "detached" });
  await page.fill("#search-box", "");
  assert.equal(await page.locator("#subtitle").innerText(), "2 workouts");

  await page.reload();
  await waitForReady(page);
  assert.deepEqual(await shownDates(page), ["20 Nov", "9 Nov"], "still deleted after a reload");
});

test("17. Personal bests", async () => {
  await open(page, "bests.html");
  assert.equal(await page.locator("#subtitle").innerText(), "Your best set for each exercise, from 2 workouts");
  const top = clean(await page.locator("#top-best").innerText());
  assert.match(top, /Deadlift on Mon 9 Nov/);
  assert.match(top, /110 ?kg/);
  assert.match(top, /25 \+ 20 each side on a 20 kg bar/);
  assert.deepEqual(await page.locator("#bests-body .exercise strong").allInnerTexts(), ["Squat", "Dumbbell curl"]);
  const curl = clean(await page.locator("#bests-body tr", { hasText: "Dumbbell curl" }).innerText());
  assert.doesNotMatch(curl, /Less than the bar/, "no plates text for a dumbbell");
  await page.screenshot({ path: join(SCREENSHOTS, "bests.png"), fullPage: true });
});

test("18. Exercises page: how often and how heavy", async () => {
  await open(page, "exercises.html");
  const rows = (await page.locator("#exercise-list tr").allInnerTexts()).map(clean);
  assert.match(rows[0], /^Deadlift 1 110 kg 9 Nov/);
  assert.match(rows[1], /^Dumbbell curl 1 12 kg 20 Nov/);
  assert.match(rows[2], /^Squat 1 70 kg 20 Nov/);
  assert.match(rows[3], /^Bench press 0 – –/);
});

test("19. Training plan: every choice shows the right plan", async () => {
  await open(page, "plan.html");
  for (const goal of ["Build muscle", "Get stronger"]) {
    for (const level of ["Beginner", "Intermediate"]) {
      for (const days of ["3", "4"]) {
        await page.selectOption("#plan-goal", goal);
        await page.selectOption("#plan-level", level);
        await page.selectOption("#plan-days", days);
        await page.click("#plan-form button");
        assert.equal(await page.locator("#plan-result h2").innerText(), `${goal}, ${level.toLowerCase()}, ${days} days a week`);
        assert.equal(await page.locator(".plan-day").count(), Number(days));
        assert.equal(await page.locator(".week-strip .day.train").count(), Number(days));
      }
    }
  }
});

test("20. with no connection: your saved copy, or friendly messages", async () => {
  try {
    // Pages you have opened before show your data from the copy, and say there is no connection
    await setOffline(page, true);
    for (const [file, where, data] of [
      ["history.html", "#workout-list", /20 Nov/],
      ["bests.html", "#top-best", /Deadlift/],
      ["exercises.html", "#exercise-list", /Squat/],
      ["log.html", "#today-list", /Squat/]
    ]) {
      await open(page, file);
      assert.match(await page.locator(where).innerText(), data, `${file} shows the copy`);
      await page.waitForFunction(() => !document.getElementById("notice").hidden);
      assert.match(await page.locator("#notice").innerText(), /^No connection right now, so this shows your data from your last visit/, file);
    }

    // Without a copy, each page says it could not load
    await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith("gymtrack-copy:")).forEach((k) => localStorage.removeItem(k)));
    for (const [file, where, message] of [
      ["history.html", "#workout-list", /Could not load your workouts/],
      ["bests.html", "#top-best", /Could not load your personal bests/],
      ["exercises.html", "#exercise-list", /Could not load your exercises/],
      ["log.html", "#notice", /Could not load your exercises/]
    ]) {
      await open(page, file);
      assert.match(await page.locator(where).innerText(), message, file);
    }
    await setOffline(page, false);

    // Saving with no connection fails straight away, with a message (and nothing is lost on screen)
    await open(page, "history.html");
    await card(page, "20 Nov").getByRole("button", { name: "Edit" }).click();
    await setOffline(page, true);
    const failed = await noticeAfter(page, () => page.getByRole("button", { name: "Save changes" }).click());
    assert.equal(failed.text, "Could not save your changes. Check your internet connection and try again.");
    assert.equal(await page.locator(".workout.editing").count(), 1, "the changes stay on screen to try again");
    assert.ok(await page.getByRole("button", { name: "Save changes" }).isEnabled());
    await setOffline(page, false);

    await open(page, "log.html");
    await setOffline(page, true);
    const removeCurl = () => page.locator("#today-list li", { hasText: "Dumbbell curl" }).getByRole("button", { name: "Remove" }).click();
    assert.equal((await noticeAfter(page, removeCurl)).text, "Could not remove it. Check your internet connection and try again.");
    assert.deepEqual(await todayNames(page), ["Squat", "Dumbbell curl"]);
    assert.equal((await logSets(page, "Squat", [[60, 5]])).text, "Could not save the workout. Check your internet connection and try again.");
  } finally {
    await setOffline(page, false);
  }
});

test("21. while a page loads, nobody sees the made-up sample workouts", async () => {
  const slow = await newWindow({ slow: 1000 });
  await copyDataTo(slow);
  for (const [file, sample] of [["history.html", /13 Nov/], ["bests.html", /Wed 11 Nov/], ["log.html", /Bench press on Fri 13 Nov/]]) {
    await slow.goto(base + file, { waitUntil: "commit" });
    await slow.waitForTimeout(500);
    const visibleText = await slow.evaluate(() => [...document.querySelectorAll("main *")]
      .filter((el) => el.children.length === 0 && getComputedStyle(el).visibility === "visible")
      .map((el) => el.textContent).join(" "));
    assert.doesNotMatch(visibleText, sample, `${file} shows sample data while loading`);
    assert.match(await slow.locator("main").evaluate((el) => getComputedStyle(el, "::before").content), /Loading/);
    await waitForReady(slow);
    assert.equal(await slow.locator("h1").evaluate((el) => getComputedStyle(el).visibility), "visible", `${file} appears once loaded`);
  }
  await slow.context().close();
});

test("21b. a page you have opened before shows at once, even on a slow connection", async (t) => {
  const setFake = (change) => page.evaluate((code) => {
    const state = JSON.parse(localStorage.getItem("fakeFirebase"));
    new Function("s", code)(state);
    localStorage.setItem("fakeFirebase", JSON.stringify(state));
  }, change);
  const timeToShow = async (file) => {
    const start = Date.now();
    await open(page, file);
    return Date.now() - start;
  };
  try {
    await open(page, "history.html"); // makes sure there is a copy
    await setFake("s.delay = 1500"); // every request to Firebase now takes 1.5 seconds
    const withCopy = await timeToShow("history.html");
    assert.ok(withCopy < 1000, `History took ${withCopy} ms even though it has a copy`);
    assert.match(await page.locator("#workout-list").innerText(), /20 Nov/);

    // Without the copy it has to wait for Firebase, like before
    await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith("gymtrack-copy:")).forEach((k) => localStorage.removeItem(k)));
    const withoutCopy = await timeToShow("history.html");
    assert.ok(withoutCopy > 1500, `without a copy it took ${withoutCopy} ms`);
    t.diagnostic(`History on a slow connection: ${withCopy} ms with the copy, ${withoutCopy} ms without`);

    // With a copy, the page does not even wait for the login check
    await setFake("s.delay = 20; s.authDelay = 1500");
    await open(page, "history.html");
    const withSlowLogin = await timeToShow("history.html");
    assert.ok(withSlowLogin < 1000, `History waited for a slow login check (${withSlowLogin} ms)`);
    t.diagnostic(`History with a 1.5 s login check: ${withSlowLogin} ms`);
    await setFake("s.authDelay = 50");

    // A copy that belongs to someone else is thrown away, and the page shows your own data
    await page.evaluate(() => localStorage.setItem("gymtrack-copy:owner", JSON.stringify({ uid: "someone-else", email: "x@y.co" })));
    await page.goto(base + "history.html");
    await page.waitForFunction(() => JSON.parse(localStorage.getItem("gymtrack-copy:owner") || "{}").uid !== "someone-else");
    await waitForReady(page);
    assert.match(await page.locator("#workout-list").innerText(), /20 Nov/);
    assert.equal(await page.locator("#user-email").innerText(), "andrew@example.com");

    // A workout saved on another device appears by itself after the background check
    await setFake(`s.delay = 300; s.docs["users/" + s.current + "/workouts/phone1"] =
      { date: "2026-11-18", savedAt: 1, sets: [{ exerciseName: "Squat", reps: 3, weight: 65 }] };`);
    await open(page, "history.html");
    assert.deepEqual(await shownDates(page), ["20 Nov", "9 Nov"], "first the copy");
    await card(page, "18 Nov").waitFor();
    assert.deepEqual(await shownDates(page), ["20 Nov", "18 Nov", "9 Nov"], "then the new workout");
  } finally {
    // Back to normal for the next steps
    await setFake(`s.delay = 20; s.authDelay = 50; delete s.docs["users/" + s.current + "/workouts/phone1"];`);
    await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith("gymtrack-copy:")).forEach((k) => localStorage.removeItem(k)));
  }
});

test("22. phone size: nothing sticks out sideways, including Edit", async () => {
  const phone = await newWindow({ size: { viewport: { width: 375, height: 812 } } });
  await copyDataTo(phone);
  const tooWide = () => phone.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  for (const file of ["log.html", "history.html", "exercises.html", "bests.html", "plan.html"]) {
    await open(phone, file);
    assert.ok(await tooWide() <= 0, `${file} is ${await tooWide()}px too wide`);
    await phone.screenshot({ path: join(SCREENSHOTS, `phone-${file.replace(".html", "")}.png`), fullPage: true });
  }
  await open(phone, "history.html");
  await card(phone, "20 Nov").getByRole("button", { name: "Edit" }).click();
  assert.ok(await tooWide() <= 0, `History in Edit is ${await tooWide()}px too wide`);
  await phone.screenshot({ path: join(SCREENSHOTS, "phone-history-edit.png"), fullPage: true });

  await phone.click("#logout-button-phone");
  await arriveAt(phone, "index.html");
  assert.ok(await tooWide() <= 0, "the log in page fits");
  await phone.context().close();
});

test("23. log out, and every page then needs you to log in", async () => {
  await open(page, "log.html");
  await page.click("#logout-button");
  await arriveAt(page, "index.html");
  // Logging out deletes the copy of your data in this browser
  await page.waitForFunction(() => !Object.keys(localStorage).some((k) => k.startsWith("gymtrack-copy:")), null, { timeout: 3000 });
  for (const file of ["log.html", "history.html", "exercises.html", "bests.html", "plan.html"]) {
    await page.goto(base + file);
    await arriveAt(page, "index.html");
  }
});

test("24. a second user sees none of the first user's data, and names are never run as code", async () => {
  await page.click("#switch-button");
  await page.fill("#email", "ANDREW@example.com");
  await page.fill("#password", "another1");
  await page.click("#submit-button");
  await page.locator("#error").waitFor();
  assert.equal(await page.locator("#error").innerText(), "An account with this email already exists. Try logging in.");

  await page.fill("#email", "bogdan@example.com");
  await page.click("#submit-button");
  await arriveAt(page, "log.html");
  await open(page, "history.html");
  assert.equal(await page.locator("#subtitle").innerText(), "0 workouts");

  // An exercise name with HTML in it must show as text
  const trick = '<img src=x onerror="window.hacked=1">';
  await open(page, "exercises.html");
  await page.fill("#exercise-name", trick);
  await page.click("#exercise-form button");
  await page.waitForFunction(() => document.getElementById("exercise-name").value === "");
  await open(page, "log.html");
  await logSets(page, trick, [[20, 1]]);
  for (const file of ["log.html", "history.html", "bests.html", "exercises.html"]) {
    await open(page, file);
    if (file === "history.html") {
      await card(page, "20 Nov").getByRole("button", { name: "Edit" }).click();
    }
    assert.ok((await page.locator("main").innerText()).includes(trick), `${file} shows the name as text`);
    if (file === "exercises.html") {
      await exerciseRow(page, trick).getByRole("button", { name: "Edit" }).click();
      assert.equal(await page.inputValue(".edit-name-box"), trick, "the edit box has the name as text");
    }
    assert.equal(await page.evaluate(() => window.hacked), undefined, `${file} did not run it`);
  }

  // Back to the first user (email typed in capitals): their data is still there
  await page.click("#logout-button");
  await arriveAt(page, "index.html");
  await page.fill("#email", "ANDREW@Example.com");
  await page.fill("#password", "secret123");
  await page.click("#submit-button");
  await arriveAt(page, "log.html");
  await open(page, "history.html");
  assert.equal(await page.locator("#subtitle").innerText(), "2 workouts");
});

// ---------- The MVP gaps ----------

const workoutAdds = async (tab) => (await fakeData(tab)).calls.filter(([op, path]) => op === "add" && path.endsWith("/workouts")).length;

test("25. Log page: + New adds an exercise without leaving the page, and suggests its kind", async () => {
  await open(page, "log.html");
  const workoutsBefore = await workoutAdds(page);
  await page.click("#new-exercise-button");
  assert.equal(await page.locator("#new-exercise").isVisible(), true);
  await page.fill("#new-exercise-name", "Push-ups");
  assert.equal(await page.inputValue("#new-exercise-kind"), "bodyweight", "the kind is suggested from the name");
  const added = await noticeAfter(page, () => page.press("#new-exercise-name", "Enter"));
  assert.equal(added.text, "Added Push-ups. Fill in your sets below.");
  assert.equal(await page.inputValue("#workout-exercise"), "Push-ups", "and it is picked");
  assert.equal(await page.locator("#new-exercise").isVisible(), false);
  assert.equal(await workoutAdds(page), workoutsBefore, "Enter in the box did not save a workout");

  // The same name again just picks it
  await page.selectOption("#workout-exercise", "Squat");
  await page.click("#new-exercise-button");
  await page.fill("#new-exercise-name", "push-UPS");
  assert.equal((await noticeAfter(page, () => page.click("#new-exercise-add"))).text, "Push-ups is already in your list, so it is picked.");
  assert.equal(await page.inputValue("#workout-exercise"), "Push-ups");

  // Cancel closes it
  await page.click("#new-exercise-button");
  await page.click("#new-exercise-cancel");
  assert.equal(await page.locator("#new-exercise").isVisible(), false);
});

test("26. bodyweight and timed exercises", async () => {
  // Push-ups (bodyweight): reps, and the weight is only for extra weight
  await page.selectOption("#workout-exercise", "Push-ups");
  assert.equal(await page.locator("#weight-head").innerText(), "Extra kg");
  assert.equal(await page.locator("#amount-head").innerText(), "Reps");
  assert.equal(await page.locator("#plates-head").innerText(), "");
  assert.equal((await logSets(page, "Push-ups", [["", 15], ["", 12], ["", 10]])).text, "Saved: 3 sets of Push-ups. Pick another exercise to keep going.");
  assert.match(clean(await page.locator("#today-list").innerText()), /Push-ups 15, 12, 10 reps at bodyweight/);
  assert.equal(await todayTotal(page), "9 sets · 1,368 kg lifted", "bodyweight adds no kg");
  assert.equal(await page.locator("#best-figure").innerText(), "15reps");
  assert.match(await page.locator("#best-date").innerText(), /^Done on Fri 20 Nov\. Best set of each recent workout:/);
  assert.equal((await logSets(page, "Push-ups", [["", 20]])).text, "Saved: 1 set of Push-ups. New personal best: 20 reps, up from 15 reps!");

  // Plank (timed): seconds instead of reps
  await page.click("#new-exercise-button");
  await page.fill("#new-exercise-name", "Plank");
  assert.equal(await page.inputValue("#new-exercise-kind"), "timed");
  await noticeAfter(page, () => page.click("#new-exercise-add"));
  assert.equal(await page.locator("#amount-head").innerText(), "Seconds");
  await fillSet(page, 0, "", 45);
  await page.click("#add-set");
  await fillSet(page, 1, null, 45);
  await page.click("#add-set");
  await fillSet(page, 2, null, 45);
  assert.equal(await page.locator("#set-summary").innerText(), "3 sets · 135 s");
  assert.equal((await noticeAfter(page, () => page.click(SAVE))).text, "Saved: 3 sets of Plank. Pick another exercise to keep going.");
  assert.match(clean(await page.locator("#today-list").innerText()), /Plank 3 × 45 s/);
  assert.ok(await nothingSavedAfter(page, async () => {
    await fillSet(page, 0, "", 4000);
    await page.click(SAVE);
  }), "over an hour is refused");
  assert.equal((await logSets(page, "Plank", [["", 60]])).text, "Saved: 1 set of Plank. New personal best: 60 s, up from 45 s!");
  const saved = Object.values((await fakeData(page)).docs).flatMap((d) => d.sets || []).filter((set) => set.exerciseName === "Plank");
  assert.deepEqual(saved.at(-1), { exerciseName: "Plank", seconds: 60, weight: 0 }, "a timed set is saved with seconds");

  // History shows them, and Edit can change the seconds
  await open(page, "history.html");
  assert.match(await lifts(page, "20 Nov"), /Push-ups 15, 12, 10, 20 reps at bodyweight/);
  assert.match(await lifts(page, "20 Nov"), /Plank 45, 45, 45, 60 s/);
  await card(page, "20 Nov").getByRole("button", { name: "Edit" }).click();
  await page.getByLabel("Seconds for Plank set 4").fill("75");
  assert.equal((await noticeAfter(page, () => page.getByRole("button", { name: "Save changes" }).click())).text, "Saved your changes to 20 Nov.");
  assert.match(await lifts(page, "20 Nov"), /Plank 45, 45, 45, 75 s/);

  // Bests and Exercises show reps and seconds, with no plates
  await open(page, "bests.html");
  assert.match(clean(await page.locator("#bests-body tr", { hasText: "Push-ups" }).innerText()), /^Push-ups 20 Nov 20reps$/);
  assert.match(clean(await page.locator("#bests-body tr", { hasText: "Plank" }).innerText()), /^Plank 20 Nov 75s$/);
  await open(page, "exercises.html");
  assert.match(clean(await exerciseRow(page, "Push-ups").innerText()), /^Push-ups Bodyweight 1 20 reps 20 Nov/);
  assert.match(clean(await exerciseRow(page, "Plank").innerText()), /^Plank Timed \(seconds\) 1 75 s 20 Nov/);
});

test("27. Use this plan saves it and adds its exercises", async () => {
  await open(page, "plan.html");
  assert.equal(await page.locator(".plan-saved").count(), 0, "no plan chosen yet");
  await page.selectOption("#plan-goal", "Build muscle");
  await page.selectOption("#plan-level", "Beginner");
  await page.selectOption("#plan-days", "3");
  await page.click("#plan-form button");
  const message = await noticeAfter(page, () => page.getByRole("button", { name: "Use this plan" }).click());
  assert.equal(message.text, "This is now your plan. 6 of its exercises were added to your list. Today shows each day's workout.");
  await page.screenshot({ path: join(SCREENSHOTS, "plan-saved.png"), fullPage: true });
  assert.match(await page.locator(".plan-saved").innerText(), /This is your plan/);
  const settings = Object.entries((await fakeData(page)).docs).find(([path]) => path.endsWith("/settings/plan"));
  assert.deepEqual(settings[1], { goal: "Build muscle", level: "Beginner", days: 3 });

  // Next time, the page opens on your plan
  await page.reload();
  await waitForReady(page);
  assert.deepEqual([await page.inputValue("#plan-goal"), await page.inputValue("#plan-level"), await page.inputValue("#plan-days")], ["Build muscle", "Beginner", "3"]);
  assert.equal(await page.locator(".plan-saved").count(), 1);
  await open(page, "exercises.html");
  assert.match(clean(await exerciseRow(page, "Triceps dips").innerText()), /^Triceps dips Bodyweight/, "added with the right kind");
});

test("28. the Log page follows the plan", async () => {
  await open(page, "log.html");
  // Friday 20 Nov is Day 3 of this plan
  assert.equal(await page.locator("#plan-title").innerText(), "Today: Day 3 · Pull");
  assert.deepEqual((await page.locator("#plan-list li").allInnerTexts()).map(clean), ["Deadlift 3 × 8", "Barbell row 3 × 10", "Biceps curls 3 × 12"]);
  assert.equal(await page.locator("#plan-week").innerText(), "This week: 1 of 3 workouts");

  // Tapping Deadlift fills in 3 sets of 8, with last time's weight (110 kg on 9 Nov)
  await page.locator("#plan-list").getByRole("button", { name: "Deadlift" }).click();
  assert.equal(await page.inputValue("#workout-exercise"), "Deadlift");
  assert.deepEqual(await page.locator("#sets-body .weight").evaluateAll((boxes) => boxes.map((b) => b.value)), ["110", "110", "110"]);
  assert.deepEqual(await page.locator("#sets-body .reps").evaluateAll((boxes) => boxes.map((b) => b.value)), ["8", "8", "8"]);
  assert.equal((await noticeAfter(page, () => page.click(SAVE))).text, "Saved: 3 sets of Deadlift. Pick another exercise to keep going.");
  assert.equal(clean(await page.locator("#plan-list li").first().innerText()), "Deadlift 3 × 8 · done ✓");
  await page.screenshot({ path: join(SCREENSHOTS, "log-plan.png"), fullPage: true });

  // Barbell row was never done: no weight yet, and the cursor waits in it
  await page.locator("#plan-list").getByRole("button", { name: "Barbell row" }).click();
  assert.deepEqual(await page.locator("#sets-body .weight").evaluateAll((boxes) => boxes.map((b) => b.value)), ["", "", ""]);
  assert.deepEqual(await page.locator("#sets-body .reps").evaluateAll((boxes) => boxes.map((b) => b.value)), ["10", "10", "10"]);
  assert.ok(await page.locator("#sets-body .weight").first().evaluate((box) => box === document.activeElement));

  // Sets you typed are not thrown away without asking
  await fillSet(page, 0, 40, null);
  await cancelling(() => page.locator("#plan-list").getByRole("button", { name: "Biceps curls" }).click());
  assert.match(dialogs.at(-1), /^Start Biceps curls\? The sets you typed are not saved yet\./);
  assert.equal(await page.inputValue("#workout-exercise"), "Barbell row");
  assert.equal(await page.locator("#sets-body .weight").first().inputValue(), "40");

  // Saturday is a rest day: it shows the next training day
  await setDate(page, "2026-11-21");
  assert.equal(await page.locator("#plan-title").innerText(), "Sat 21 Nov is a rest day");
  assert.match(await page.locator("#plan-note").innerText(), /^Next: Mon 23 Nov, Day 1 · Push\./);
  assert.deepEqual((await page.locator("#plan-list li").allInnerTexts()).map((t) => clean(t).split(" 3 ×")[0]), ["Bench press", "Shoulder press", "Triceps dips"]);
  await setDate(page, TODAY);
});

test("29. Exercises: rename (also in past workouts) and change the kind", async () => {
  await open(page, "exercises.html");
  await exerciseRow(page, "Dumbbell curl").getByRole("button", { name: "Edit" }).click();
  assert.equal(await page.inputValue(".edit-name-box"), "Dumbbell curl");

  // A name you already have is refused
  await page.fill(".edit-name-box", "squat");
  assert.equal((await noticeAfter(page, () => page.getByRole("button", { name: "Save", exact: true }).click())).text, "squat is already in your list.");

  await page.fill(".edit-name-box", "  Dumbbell   curls ");
  const renamed = await noticeAfter(page, () => page.getByRole("button", { name: "Save", exact: true }).click());
  assert.equal(renamed.text, "Renamed Dumbbell curl to Dumbbell curls, in your past workouts too.");
  assert.match(clean(await exerciseRow(page, "Dumbbell curls").innerText()), /^Dumbbell curls 1 12 kg 20 Nov/, "its history came along");
  assert.equal(await exerciseRow(page, "Dumbbell curl").count(), 0);
  assert.equal((await workoutDocs(page, TODAY)).length, 1, "the day was saved as one document");

  await open(page, "history.html");
  assert.match(await lifts(page, "20 Nov"), /Dumbbell curls 1 × 10 at 12 kg/);
  await open(page, "bests.html");
  assert.ok((await page.locator("#bests-body .exercise strong").allInnerTexts()).includes("Dumbbell curls"));

  // Change only the kind
  await open(page, "exercises.html");
  await exerciseRow(page, "Lunges").getByRole("button", { name: "Edit" }).click();
  await page.screenshot({ path: join(SCREENSHOTS, "exercises-edit.png"), fullPage: true });
  await page.selectOption(".edit-kind", "bodyweight");
  assert.equal((await noticeAfter(page, () => page.getByRole("button", { name: "Save", exact: true }).click())).text, "Saved Lunges.");
  assert.match(clean(await exerciseRow(page, "Lunges").innerText()), /^Lunges Bodyweight/);

  // Cancel changes nothing
  await exerciseRow(page, "Squat").getByRole("button", { name: "Edit" }).click();
  assert.ok(await nothingSavedAfter(page, async () => {
    await page.fill(".edit-name-box", "Back squat");
    await page.getByRole("button", { name: "Cancel" }).click();
  }));
  assert.equal(await exerciseRow(page, "Squat").count(), 1);
});

test("30. phone size: the new parts fit too, also on small phones", async () => {
  const phone = await newWindow({ size: { viewport: { width: 375, height: 812 } } });
  await copyDataTo(phone);
  const tooWide = () => phone.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  await open(phone, "log.html");
  await phone.click("#quick-log > summary");
  await phone.click("#new-exercise-button");
  assert.ok(await phone.locator("#plan-today").isVisible());
  assert.ok(await tooWide() <= 0, `Log page with the plan and + New is ${await tooWide()}px too wide`);
  await phone.screenshot({ path: join(SCREENSHOTS, "phone-log-plan.png"), fullPage: true });

  await open(phone, "exercises.html");
  await exerciseRow(phone, "Plank").getByRole("button", { name: "Edit" }).click();
  assert.ok(await tooWide() <= 0, `Exercises in Edit is ${await tooWide()}px too wide`);
  await phone.screenshot({ path: join(SCREENSHOTS, "phone-exercises-edit.png"), fullPage: true });

  await open(phone, "plan.html");
  assert.ok(await tooWide() <= 0, `Plan page is ${await tooWide()}px too wide`);

  // Smaller phones too (360px is common on Android, 320px is the smallest)
  for (const width of [360, 320]) {
    await phone.setViewportSize({ width, height: 740 });
    for (const file of ["log.html", "history.html", "exercises.html", "bests.html", "plan.html"]) {
      await open(phone, file);
      assert.ok(await tooWide() <= 0, `${file} is ${await tooWide()}px too wide at ${width}px`);
    }
    // The More menu on Today stays on the screen
    await open(phone, "log.html");
    await phone.click("#more-menu > summary");
    const menu = await phone.locator(".more-list").boundingBox();
    assert.ok(menu.x >= 0 && menu.x + menu.width <= width, `the More menu sticks out at ${width}px`);
  }
  await phone.context().close();
});

test("31. Stop using the plan", async () => {
  await open(page, "plan.html");
  await cancelling(() => page.getByRole("button", { name: "Stop using it" }).click());
  assert.equal(await page.locator(".plan-saved").count(), 1, "Cancel keeps it");
  assert.equal((await noticeAfter(page, () => page.getByRole("button", { name: "Stop using it" }).click())).text, "You are not following a plan now.");
  assert.equal(await page.getByRole("button", { name: "Use this plan" }).count(), 1);
  await open(page, "log.html");
  assert.equal(await page.locator("#plan-today").isVisible(), false);
});

test("32. a new account adds the common exercises in one click", async () => {
  await page.click("#logout-button");
  await arriveAt(page, "index.html");
  await page.click("#switch-button");
  await page.fill("#email", "chris@example.com");
  await page.fill("#password", "secret123");
  await page.click("#submit-button");
  await arriveAt(page, "log.html");
  await waitForReady(page);
  await page.getByRole("button", { name: "Skip, I will set it up myself" }).click();

  const added = await noticeAfter(page, () => page.getByRole("button", { name: "Add the common exercises" }).click());
  assert.equal(added.text, "Added 10 common exercises. Pick one and log your first set.");
  assert.equal(await page.locator("#empty-start").isVisible(), false);
  assert.equal(await page.locator("#workout-exercise option").count(), 10);
  await page.selectOption("#workout-exercise", "Pull-ups");
  assert.equal(await page.locator("#weight-head").innerText(), "Extra kg", "Pull-ups is bodyweight");

  // The Exercises page has the same button for a new account
  await page.click("#logout-button");
  await arriveAt(page, "index.html");
  await page.click("#switch-button");
  await page.fill("#email", "dana@example.com");
  await page.fill("#password", "secret123");
  await page.click("#submit-button");
  await arriveAt(page, "log.html");
  await open(page, "exercises.html");
  await page.getByRole("button", { name: "add the 10 common ones" }).click();
  await page.locator("#exercise-list tr").nth(9).waitFor();
  assert.equal(await page.locator("#subtitle").innerText(), "10 exercises, from your most to least logged");
  assert.match(clean(await exerciseRow(page, "Plank").innerText()), /^Plank Timed \(seconds\)/);
});

test("32b. My workouts: build one, save a plan day, use it on the Log page, delete it", async () => {
  await open(page, "plan.html");
  assert.match(await page.locator("#saved-list").innerText(), /No saved workouts yet/);
  const save = '#builder-form button[type="submit"]';
  const row = (n) => `#builder-rows tr:nth-child(${n})`;

  // Mistakes are refused, and nothing is saved
  assert.equal((await noticeAfter(page, () => page.click(save))).text, "Give your workout a name, for example Push day.");
  await page.fill("#builder-name", "  Push   day ");
  await page.selectOption(`${row(1)} .builder-exercise`, "Bench press");
  await page.click("#builder-add");
  await page.selectOption(`${row(2)} .builder-exercise`, "Plank");
  assert.equal(await page.inputValue(`${row(2)} .builder-amount`), "30", "a timed exercise starts at 30 seconds");
  assert.equal(await page.locator("#builder-amount-head").innerText(), "Reps or seconds");
  await page.fill(`${row(1)} .builder-sets`, "11");
  assert.equal((await noticeAfter(page, () => page.click(save))).text, "Exercise 1: sets must be a whole number from 1 to 10.");
  await page.fill(`${row(1)} .builder-sets`, "4");
  await page.click("#builder-add");
  await page.selectOption(`${row(3)} .builder-exercise`, "Bench press");
  assert.equal((await noticeAfter(page, () => page.click(save))).text, "Bench press is in this workout twice.");
  await page.click(`${row(3)} .builder-remove`);
  assert.equal(Object.keys((await fakeData(page)).docs).filter((path) => path.includes("/savedWorkouts/")).length, 0);

  // Saving it
  const saved = await noticeAfter(page, () => page.click(save));
  assert.deepEqual(saved, { text: "Saved Push day. Start it from More on the Today page.", good: true });
  assert.equal(clean(await page.locator("#saved-list li").first().innerText()), "Push day Bench press 4 × 10 · Plank 3 × 30 seconds Delete");
  assert.equal(await page.inputValue("#builder-name"), "", "the builder starts again");
  const doc = Object.entries((await fakeData(page)).docs).find(([path]) => path.includes("/savedWorkouts/"))[1];
  assert.deepEqual(doc, { name: "Push day", items: [{ name: "Bench press", target: "4 × 10" }, { name: "Plank", target: "3 × 30 seconds" }] });

  // The same name again is refused
  await page.fill("#builder-name", "push day");
  assert.equal((await noticeAfter(page, () => page.click(save))).text, "You already have a workout called push day.");
  await page.fill("#builder-name", "");

  // A day from a ready-made plan, in one click
  await page.selectOption("#plan-goal", "Get stronger");
  await page.selectOption("#plan-level", "Beginner");
  await page.selectOption("#plan-days", "3");
  await page.click("#plan-form button");
  const day = await noticeAfter(page, () => page.getByRole("button", { name: "Save as my workout" }).first().click());
  assert.equal(day.text, "Saved Day 1 · Full body A to My workouts. Start it from More on the Today page.");
  assert.deepEqual(await page.locator("#saved-list strong").allInnerTexts(), ["Day 1 · Full body A", "Push day"]);
  await page.screenshot({ path: join(SCREENSHOTS, "my-workouts.png"), fullPage: true });

  // The Log page: pick the workout, tap an exercise, its sets are filled in
  await open(page, "log.html");
  assert.equal(await page.locator("#saved-today").isVisible(), true);
  await page.selectOption("#saved-select", { label: "Push day" });
  assert.deepEqual((await page.locator("#saved-items li").allInnerTexts()).map(clean), ["Bench press 4 × 10", "Plank 3 × 30 seconds"]);
  await page.locator("#saved-items").getByRole("button", { name: "Bench press" }).click();
  assert.equal(await page.inputValue("#workout-exercise"), "Bench press");
  assert.deepEqual(await page.locator("#sets-body .reps").evaluateAll((boxes) => boxes.map((b) => b.value)), ["10", "10", "10", "10"]);
  for (let i = 0; i < 4; i++) await fillSet(page, i, 50, null);
  assert.equal((await noticeAfter(page, () => page.click(SAVE))).text, "Saved: 4 sets of Bench press. Pick another exercise to keep going.");
  assert.equal(clean(await page.locator("#saved-items li").first().innerText()), "Bench press 4 × 10 · done ✓");
  await page.locator("#saved-items").getByRole("button", { name: "Plank" }).click();
  assert.equal(await page.inputValue("#workout-exercise"), "Plank");
  assert.deepEqual(await page.locator("#sets-body .reps").evaluateAll((boxes) => boxes.map((b) => b.value)), ["30", "30", "30"]);
  await page.screenshot({ path: join(SCREENSHOTS, "log-my-workout.png"), fullPage: true });

  // Phone size: the builder fits
  await page.setViewportSize({ width: 360, height: 780 });
  await open(page, "plan.html");
  const wide = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  assert.equal(wide, false, "nothing sticks out sideways");
  await page.screenshot({ path: join(SCREENSHOTS, "my-workouts-phone.png"), fullPage: true });
  await page.setViewportSize({ width: 1280, height: 900 });

  // Delete asks first
  await open(page, "plan.html");
  await cancelling(() => page.getByRole("button", { name: "Delete Push day" }).click());
  assert.equal(await page.locator("#saved-list strong").count(), 2, "Cancel keeps it");
  assert.equal((await noticeAfter(page, () => page.getByRole("button", { name: "Delete Push day" }).click())).text, "Deleted Push day.");
  await open(page, "log.html");
  assert.deepEqual(await page.locator("#saved-select option").allInnerTexts(), ["Day 1 · Full body A"]);
});

test("32c. the exercise library, How to, and popular programmes", async () => {
  // Exercises page: the library
  await open(page, "exercises.html");
  await page.locator("#library-list li img").first().waitFor();
  assert.match(await page.locator("#library-count").innerText(), /^\d{3} exercises$/);
  assert.equal(await page.locator("#library-list li").count(), 20, "20 at a time");
  await page.click("#library-more");
  assert.equal(await page.locator("#library-list li").count(), 40);
  await page.selectOption("#library-group", "Chest");
  assert.match(await page.locator("#library-list li").first().innerText(), /Chest ·/);
  await page.selectOption("#library-group", "");
  await page.fill("#library-search", "zercher");
  assert.equal(await page.locator("#library-list li").count(), 1);
  const added = await noticeAfter(page, () => page.getByRole("button", { name: "Add Zercher Squats" }).click());
  assert.deepEqual(added, { text: "Added Zercher Squats to your exercises.", good: true });
  assert.match(await page.locator("#library-list li").first().innerText(), /In your list ✓/);
  assert.equal(await exerciseRow(page, "Zercher Squats").count(), 1);
  const saved = Object.values((await fakeData(page)).docs).find((d) => d.name === "Zercher Squats");
  assert.deepEqual(saved, { name: "Zercher Squats", kind: "weights", libraryId: "Zercher_Squats" });
  await page.fill("#library-search", "no such exercise at all");
  assert.match(await page.locator("#library-list").innerText(), /No exercises match/);

  // How to, from my own list: the animation (two photos) and the steps
  await exerciseRow(page, "Squat").getByRole("button", { name: "How to do Squat" }).click();
  await page.locator("#howto .howto-steps li").first().waitFor();
  assert.equal(await page.locator("#howto-title").innerText(), "How to: Squat");
  assert.match(await page.locator("#howto-body").innerText(), /Barbell Squat/);
  assert.deepEqual(await page.locator("#howto .howto-animation img").evaluateAll((imgs) => imgs.map((i) => i.src.split("/exercises/")[1])),
    ["Barbell_Squat/0.jpg", "Barbell_Squat/1.jpg"]);
  assert.equal(await page.locator("#howto .howto-animation img.second").evaluate((img) => getComputedStyle(img).animationName), "howto-move");
  await page.screenshot({ path: join(SCREENSHOTS, "howto.png") });
  await page.click("#howto-close");
  assert.equal(await page.locator("#howto").isVisible(), false);

  // An exercise of your own has no How to
  await page.fill("#exercise-name", "Sled push");
  await page.click("#exercise-form button");
  await exerciseRow(page, "Sled push").waitFor();
  assert.equal(await exerciseRow(page, "Sled push").getByRole("button", { name: /How to/ }).count(), 0);
  await page.screenshot({ path: join(SCREENSHOTS, "library.png"), fullPage: true });

  // Log page: How to for the chosen exercise
  await open(page, "log.html");
  await page.selectOption("#workout-exercise", "Zercher Squats");
  assert.equal(await page.locator("#howto-button").isVisible(), true);
  await page.click("#howto-button");
  await page.locator("#howto .howto-steps li").first().waitFor();
  assert.equal(await page.locator("#howto-title").innerText(), "How to: Zercher Squats");
  await page.keyboard.press("Escape");
  await page.selectOption("#workout-exercise", "Sled push");
  assert.equal(await page.locator("#howto-button").isVisible(), false);

  // Plan page: popular programmes
  await open(page, "plan.html");
  assert.equal(await page.locator("#programme-list li").count(), 4);
  await page.getByRole("button", { name: /Push, pull, legs, twice a week/ }).click();
  assert.equal(await page.locator("#plan-result h2").innerText(), "Push, pull, legs, twice a week");
  assert.equal(await page.locator("#plan-result .plan-day").count(), 6);
  assert.equal(await page.locator("#plan-result .day.train").count(), 6, "Monday to Saturday");
  await page.getByRole("button", { name: "How to do Face pulls" }).click();
  await page.locator("#howto .howto-steps li").first().waitFor();
  assert.match(await page.locator("#howto-body").innerText(), /Face Pull/);
  await page.click("#howto-close");
  const used = await noticeAfter(page, () => page.getByRole("button", { name: "Use this plan" }).click());
  assert.match(used.text, /^This is now your plan\. \d+ of its exercises were added to your list\./);
  const settings = Object.entries((await fakeData(page)).docs).find(([path]) => path.endsWith("/settings/plan"))[1];
  assert.deepEqual(settings, { id: "push-pull-legs" });
  await page.screenshot({ path: join(SCREENSHOTS, "programme.png"), fullPage: true });

  // Next time the page opens on the programme, and the Log page follows it
  await page.reload();
  await waitForReady(page);
  assert.equal(await page.locator("#plan-result h2").innerText(), "Push, pull, legs, twice a week");
  assert.equal(await page.locator("#plan-result .plan-label").innerText(), "YOUR PLAN", "your plan comes first");
  assert.equal(await page.locator("#subtitle").innerText(), "You train 6 days a week.");
  assert.equal(await page.locator("#programme-list").isVisible(), false, "choosing another plan is folded away");
  await page.click("#plan-choose > summary");
  assert.match(await page.locator("#programme-list li").first().innerText(), /✓ Your plan/);
  await open(page, "log.html");
  assert.equal(await page.locator("#plan-title").innerText(), "Today: Day 5 · Pull");

  // Phone size: the library and programmes fit
  await page.setViewportSize({ width: 360, height: 780 });
  for (const file of ["exercises.html", "plan.html"]) {
    await open(page, file);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth), false, `${file} sticks out sideways`);
  }
  await page.screenshot({ path: join(SCREENSHOTS, "programmes-phone.png"), fullPage: true });
  await page.setViewportSize({ width: 1280, height: 900 });
});

// A window with its own account, already set up: a few exercises, one past workout and a plan
async function seededWindow(docs) {
  const tab = await newWindow({ size: { viewport: { width: 390, height: 844 } } });
  const state = {
    accounts: { "coach@example.com": { uid: "c1", email: "coach@example.com", password: "secret1" } },
    current: "c1", docs, nextId: 100, calls: [], resetEmails: [], offline: false
  };
  await tab.goto(base + "css/style.css");
  await tab.evaluate((value) => localStorage.setItem("fakeFirebase", JSON.stringify(value)), state);
  return tab;
}
const sessionWeights = (tab) => tab.locator('.session input[data-field="weight"]').evaluateAll((boxes) => boxes.map((b) => b.value));

test("32d. workout mode: supersets, warm-ups, plates, the rest timer, resume and the summary", async () => {
  const docs = {
    "users/c1/exercises/e1": { name: "Squat", kind: "weights" },
    "users/c1/exercises/e2": { name: "Dumbbell flyes", kind: "weights" },
    "users/c1/exercises/e3": { name: "Incline dumbbell press", kind: "weights" },
    "users/c1/workouts/w1": { date: "2026-11-17", savedAt: 1, sets: [1, 2, 3].map(() => ({ exerciseName: "Squat", reps: 5, weight: 100 })) },
    // Mike Mentzer's Ideal Routine, started today: Day 1 starts with a superset (flyes → incline press)
    "users/c1/settings/plan": { id: "mentzer-ideal", start: TODAY }
  };
  const tab = await seededWindow(docs);
  await open(tab, "log.html");
  assert.equal(await tab.locator("#hero-title").innerText(), "Day 1 · Chest and back");
  assert.equal(await tab.locator("#hero-start").innerText(), "Start workout");
  await tab.click("#hero-start");
  await tab.locator("#session .session-exercise").waitFor();
  assert.equal(await tab.locator(".session-exercise h2").innerText(), "Dumbbell flyes");
  assert.match(await tab.locator(".session-clock").innerText(), /^\d+:\d\d training$/);
  assert.equal(await tab.locator(".session-chips li").count(), 4);
  assert.match(await tab.locator(".superset-note").innerText(), /no rest after this one, go straight to Incline dumbbell press/);

  // Superset: after the flyes, straight on to the press, with no rest
  await tab.fill('.set-row.current input[data-field="weight"]', "14");
  await tab.click('[data-check="0"]');
  await tab.waitForFunction(() => document.querySelector(".session-exercise h2").textContent === "Incline dumbbell press");
  assert.equal(await tab.locator(".session-rest").isHidden(), true);
  const flyes = (await workoutDocs(tab, TODAY)).map(([, d]) => d.sets);
  assert.deepEqual(flyes.map((sets) => sets.map((s) => [s.exerciseName, s.weight])), [[["Dumbbell flyes", 14]]]);

  // Add Squat: the coach's weight (3 × 5 at 100 kg last time, so 2.5 kg more), its plates, and warm-ups worked out from it
  await tab.locator(".session-more summary").click();
  await tab.selectOption(".session-more select", "Squat");
  await tab.click(".session-more button");
  await tab.waitForFunction(() => document.querySelector(".session-exercise h2").textContent === "Squat");
  assert.equal(await tab.locator(".session-chips li").count(), 5);
  assert.equal((await sessionWeights(tab))[0], "102.5");
  assert.match(await tab.locator(".session .coach-tip").innerText(), /try 102\.5 kg × 5 today/);
  assert.equal(await tab.locator(".set-row.current .set-plates").innerText(), plates.platesText(102.5));
  await tab.click('.set-row.current .step[data-field="weight"][data-by="-2.5"]');
  assert.deepEqual(await sessionWeights(tab), ["100", "100", "100"], "the change goes to the sets below too");
  assert.equal(await tab.locator(".set-row.current .set-plates").innerText(), plates.platesText(100));
  await tab.click("[data-add-warmup]");
  await tab.click("[data-add-warmup]");
  assert.equal(await tab.locator(".set-row.warmup").count(), 2);
  assert.deepEqual((await sessionWeights(tab)).slice(0, 3), ["50", "75", "100"]);
  assert.equal(await tab.locator(".set-row.warmup .set-no").first().innerText(), "W");

  // A warm-up rests 1 minute; a heavy set of 5 rests 3 minutes; ±15 s and Skip
  await tab.click('[data-check="0"]');
  await tab.locator(".session-rest:not([hidden])").waitFor();
  assert.equal(await tab.locator(".rest-time strong").innerText(), "1:00");
  await tab.click('[data-rest="skip"]');
  assert.equal(await tab.locator(".session-rest").isHidden(), true);
  await tab.click('[data-check="1"]');
  await tab.click('[data-rest="skip"]');
  await tab.click('[data-check="2"]');
  await tab.locator(".session-rest:not([hidden])").waitFor();
  assert.equal(await tab.locator(".rest-time strong").innerText(), "3:00");
  await tab.click('[data-rest="15"]');
  assert.equal(await tab.locator(".rest-time strong").innerText(), "3:15");
  await tab.click('[data-rest="-15"]');
  await tab.click('[data-rest="-15"]');
  assert.equal(await tab.locator(".rest-time strong").innerText(), "2:45");
  await tab.click('[data-rest="skip"]');
  assert.equal(await tab.locator(".set-row.done").count(), 3);

  // Undo the work set: it is taken out of the saved workout too
  await tab.click('[data-check="2"]');
  await tab.waitForFunction(() => document.querySelectorAll(".set-row.done").length === 2);
  let squat = (await workoutDocs(tab, TODAY)).map(([, d]) => d.sets).find((sets) => sets[0].exerciseName === "Squat");
  assert.deepEqual(squat.map((s) => [s.weight, s.reps, s.warmup === true]), [[50, 10, true], [75, 5, true]]);
  await tab.click('[data-check="2"]');
  await tab.click('[data-rest="skip"]');
  await tab.screenshot({ path: join(SCREENSHOTS, "workout-mode.png") });

  // Reloading the page keeps the workout: Resume opens it where it was
  await tab.reload();
  await waitForReady(tab);
  assert.match(await tab.locator("#hero-start").innerText(), /^Resume workout · \d+:\d\d$/);
  await tab.click("#hero-start");
  await tab.locator("#session .session-exercise").waitFor();
  assert.equal(await tab.locator(".session-chips li").count(), 5);
  await tab.locator(".session-chips").getByRole("button", { name: /Squat/ }).click();
  assert.equal(await tab.locator(".set-row.done").count(), 3);

  // History shows the warm-ups only as a count; bests and totals ignore them
  squat = (await workoutDocs(tab, TODAY)).map(([, d]) => d.sets).find((sets) => sets[0].exerciseName === "Squat");
  assert.deepEqual(squat.map((s) => s.warmup === true), [true, true, false]);

  // Finish: some exercises are not done, so it asks first. Then the summary, without the warm-ups
  await tab.click(".session-finish");
  assert.equal(dialogs.at(-1), "Finish the workout? Some exercises are not done yet.");
  await tab.locator(".session-summary").waitFor();
  assert.equal(await tab.locator(".session-summary h1").innerText(), "Workout done. Well done!");
  // Squat: 500 kg per set last time (3 × 5 at 100 kg) and today (1 × 5 at 100 kg), so not "less"
  assert.equal(await tab.locator(".summary-change").innerText(), "About as heavy per set as last time you did these exercises.");
  const tiles = await tab.locator(".summary-tiles dd").allInnerTexts();
  assert.deepEqual(tiles.slice(1), ["2", "2", `${(14 * Number(flyesReps(flyes)) + 500).toLocaleString("en-GB")} kg`]);
  // Like a computer with no share menu (the test Safari has one, and it would wait for a choice), so it saves
  await tab.evaluate(() => { navigator.canShare = undefined; });
  const download = tab.waitForEvent("download");
  await tab.click("[data-share]");
  assert.equal((await download).suggestedFilename(), `gymtrack-${TODAY}.png`);
  assert.equal(await tab.locator("[data-share]").innerText(), "Picture saved");
  await tab.screenshot({ path: join(SCREENSHOTS, "workout-summary.png") });
  await tab.click("[data-done]");
  assert.equal(await tab.locator("#session").isHidden(), true);
  assert.equal(await tab.locator("#hero-start").innerText(), "Continue workout", "two of the plan's exercises are still to do");

  await open(tab, "history.html");
  assert.match(clean(await tab.locator(`#day-${TODAY}`).innerText()), /Squat 1 × 5 at 100 kg \(\+2 warm-ups\)/);
  await tab.context().close();
});
const flyesReps = (sets) => sets[0][0].reps;

test("32e. the week recap on Mondays, and the training calendar on History", async () => {
  const docs = { "users/c1/exercises/e1": { name: "Squat", kind: "weights" } };
  [["2026-11-03", 95], ["2026-11-10", 97.5], ["2026-11-17", 100], ["2026-11-19", 102.5]].forEach(([date, weight], i) => {
    docs[`users/c1/workouts/r${i}`] = { date, savedAt: i, sets: [{ exerciseName: "Squat", reps: 5, weight }, { exerciseName: "Squat", reps: 5, weight }] };
  });
  const tab = await seededWindow(docs);
  // Friday: no recap
  await open(tab, "log.html");
  assert.equal(await tab.locator("#recap").isHidden(), true);
  // Monday 23 Nov: last week in review, with the new best
  await tab.context().clock.setFixedTime(new Date("2026-11-23T10:00:00+02:00"));
  await open(tab, "log.html");
  assert.equal(await tab.locator("#recap").isVisible(), true);
  assert.equal(await tab.locator("#recap-title").innerText(), "Last week in review");
  assert.match(clean(await tab.locator("#recap-bests").innerText()), /Squat 102\.5 kg/);
  await tab.click("#recap-close");
  await open(tab, "log.html");
  assert.equal(await tab.locator("#recap").isHidden(), true, "hidden until the next recap");

  // History: one square per day, darker for more sets; clicking one shows that workout
  await open(tab, "history.html");
  assert.equal(await tab.locator('#calendar-box rect[data-date]:not(.heat-0)').count(), 4);
  assert.match(await tab.locator("#calendar-streak").innerText(), /\d+ weeks? in a row/);
  await tab.locator('#calendar-box rect[data-date="2026-11-10"]').click();
  await tab.waitForFunction(() => document.getElementById("day-2026-11-10").classList.contains("flash"));
  await tab.context().close();
});

test("32f. phone size: the Exercises page shows each exercise as a card", async () => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, "exercises.html");
  assert.equal(await page.locator("table:has(#exercise-list) thead").isHidden(), true);
  const row = page.locator("#exercise-list tr").first();
  assert.equal(await row.evaluate((tr) => getComputedStyle(tr).display), "grid");
  assert.equal(await row.locator("td[data-label]").count(), 2);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth), false);
  await page.screenshot({ path: join(SCREENSHOTS, "exercises-cards.png"), fullPage: true });
  await page.setViewportSize({ width: 1280, height: 900 });
});

// Installing, offline and notifications are checked with Chrome's own tools, so only in chromium
test("32g. the app on the phone: it can be installed, opens offline, and the rest alarm comes from the service worker", { skip: BROWSER !== "chromium" && "needs Chrome's own tools" }, async () => {
  // A browser of its own, with the service worker on (the other tests turn it off), and notifications allowed.
  // The "chromium" channel is needed for notifications without a screen.
  const appBrowser = await chromium.launch({ channel: "chromium" });
  try {
    const context = await appBrowser.newContext({ viewport: { width: 390, height: 844 } });
    await context.grantPermissions(["notifications"], { origin: base.slice(0, -1) });
    await context.route(/^https:\/\/www\.gstatic\.com\/firebasejs\/[^/]+\/[\w-]+\.js$/, (route) =>
      route.fulfill({ path: join(FAKE, route.request().url().split("/").pop()), contentType: "text/javascript", headers: { "Access-Control-Allow-Origin": "*" } }));
    await context.route(/^https:\/\/fonts\.(googleapis|gstatic)\.com\//, (route) => route.fulfill({ body: "", contentType: "text/css" }));
    const tab = await context.newPage();
    tab.on("pageerror", (error) => errors.push(`${tab.url()}: ${error.message}`));
    await tab.goto(base + "index.html");
    await tab.evaluate(() => navigator.serviceWorker.ready);
    await tab.reload();
    await tab.waitForFunction(() => navigator.serviceWorker.controller);

    // Chrome's own check: nothing stops installing (the test window is private, which only it minds)
    const cdp = await context.newCDPSession(tab);
    const { installabilityErrors } = await cdp.send("Page.getInstallabilityErrors");
    assert.deepEqual(installabilityErrors.filter((e) => e.errorId !== "in-incognito"), []);
    assert.deepEqual((await cdp.send("Page.getAppManifest")).errors, []);

    // Every page was saved for offline
    const saved = await tab.evaluate(async () => (await caches.keys()).length && (await (await caches.open((await caches.keys())[0])).keys()).map((r) => new URL(r.url).pathname));
    for (const file of ["/log.html", "/history.html", "/js/session.js", "/css/style.css"]) assert.ok(saved.includes(file), `${file} not saved`);

    // The rest alarm: nothing while you are looking at GymTrack, cancelled by a new message,
    // and a notification when GymTrack is not on the screen
    const alarm = (at) => tab.evaluate((ms) => navigator.serviceWorker.controller.postMessage({ type: "rest-alarm", at: ms && Date.now() + ms, title: "Rest over: go!", body: "Next: Squat" }), at);
    const shown = (t) => t.evaluate(async () => (await (await navigator.serviceWorker.ready).getNotifications()).map((n) => `${n.title} ${n.body}`));
    await alarm(300);
    await tab.waitForTimeout(800);
    assert.deepEqual(await shown(tab), []);
    await alarm(300);
    await alarm(null);
    await tab.waitForTimeout(800);
    assert.deepEqual(await shown(tab), []);
    await alarm(1000);
    await tab.close();
    await new Promise((resolve) => setTimeout(resolve, 1800));
    const later = await context.newPage();
    await later.goto(base + "css/style.css");
    assert.deepEqual(await shown(later), ["Rest over: go! Next: Squat"]);

    // No connection: the app still opens
    await context.setOffline(true);
    await later.goto(base + "log.html");
    assert.equal(await later.title(), "Today - GymTrack");
    await context.close();
  } finally {
    await appBrowser.close();
  }

  // The Install app button: on an iPhone it says how (Share, Add to Home Screen),
  // on Android browsers that never offer it, where it is in the menu
  for (const [device, hint] of [["iPhone 13", /Share button .* “Add to Home Screen”/], ["Pixel 7", /browser menu \(⋮\) .* “Install app”/]]) {
    const tab = await newWindow({ preview: true, size: devices[device] });
    await tab.goto(base + "log.html");
    const button = tab.locator(".phone-bar .install-button");
    await button.waitFor({ timeout: 8000 });
    await button.click();
    assert.match(await tab.locator("#notice").innerText(), hint);
    await tab.context().close();
  }
});

test("32h. an empty account can be filled with sample workouts, for trying GymTrack", async () => {
  const tab = await seededWindow({});
  await open(tab, "log.html");
  assert.equal(await tab.locator("#onboarding").isVisible(), true, "an empty account is asked about a plan first");
  await tab.getByRole("button", { name: "Just looking? Fill this account with sample workouts" }).click();

  // A window with sample histories to choose from, and "make your own"
  const picker = tab.locator("#demo-picker");
  await picker.waitFor();
  assert.deepEqual(await picker.locator(".demo-samples strong").allInnerTexts(), ["First 3 months", "Strength block", "Half a year", "Back after a break"]);
  assert.match(await picker.locator(".demo-samples .demo-meta").first().innerText(), /^12 weeks · 3\d workouts · Push, legs, pull$/);
  await picker.locator("select[name=weeks]").selectOption("26");
  await picker.locator("input[name=runs]").check();
  assert.match(await picker.locator("[data-own-summary]").innerText(), /^26 weeks · \d+ workouts · Push, legs, pull$/);
  await tab.screenshot({ path: join(SCREENSHOTS, "sample-picker.png") });
  await picker.getByRole("button", { name: /^First 3 months/ }).click();
  await tab.waitForFunction(() => document.getElementById("hero-title")?.textContent === "Day 3 · Pull");
  await waitForReady(tab);
  assert.equal(await tab.locator("#empty-start").isVisible(), false);
  assert.match(await tab.locator("#hero-stats").innerText(), /weeks?/);
  await open(tab, "history.html");
  assert.match(await tab.locator("#subtitle").innerText(), /^3\d workouts$/);
  assert.ok(await tab.locator("#calendar-box rect[data-date]:not(.heat-0)").count() >= 30);
  await open(tab, "bests.html");
  await tab.screenshot({ path: join(SCREENSHOTS, "sample-account.png"), fullPage: true });

  // Long lists show the first few, and a button for the rest
  assert.equal(await tab.locator("#strength-list li:visible").count(), 3);
  assert.equal(await tab.locator("#bests-body tr:visible").count(), 6);
  const more = tab.locator('[data-more-for="bests-body"]');
  assert.match(await more.innerText(), /^Show all \d+ exercises$/);
  const all = await tab.locator("#bests-body tr").count();
  await more.click();
  assert.equal(await tab.locator("#bests-body tr:visible").count(), all);
  assert.equal(await more.innerText(), "Show fewer");
  await tab.context().close();
});

test("32i. a new account answers two questions, gets its plan and starts its first workout", async () => {
  const tab = await seededWindow({});
  await open(tab, "log.html");
  assert.equal(await tab.locator("#onboarding .onboarding-step").innerText(), "STEP 1 OF 3");
  await tab.getByRole("button", { name: /^Get stronger/ }).click();
  assert.equal(await tab.locator("#onboarding h2").innerText(), "How many days a week can you train?");
  // Back goes to the goal again
  await tab.getByRole("button", { name: "Back" }).click();
  await tab.getByRole("button", { name: /^Build muscle/ }).click();
  await tab.getByLabel("I have trained regularly for 6 months or more").check();
  await tab.getByRole("button", { name: /^3 days a week/ }).click();
  await tab.locator("#onboarding[data-step='3']").waitFor();
  assert.equal(await tab.locator("#onboarding h2").innerText(), "Your plan is ready: Push, legs, pull");
  assert.match(await tab.locator("#onboarding").innerText(), /3 days a week, intermediate level/);
  assert.match(await tab.locator(".onboarding-day").innerText(), /Today\s+Day 3 · Pull\s+Deadlift, Barbell row, Lat pulldown, Biceps curls/i);
  const state = await fakeData(tab);
  assert.deepEqual(state.docs["users/c1/settings/plan"], { goal: "Build muscle", level: "Intermediate", days: 3 });
  const names = Object.entries(state.docs).filter(([path]) => path.startsWith("users/c1/exercises/")).map(([, e]) => e.name);
  assert.equal(names.length, 12, "the plan's exercises were added");
  await tab.screenshot({ path: join(SCREENSHOTS, "plan-ready.png"), fullPage: true });

  // Start: workout mode opens on today's first exercise
  await tab.getByRole("button", { name: "Start your first workout" }).click();
  await tab.waitForSelector("#session:not([hidden]) .session-exercise");
  assert.match(await tab.locator("#session").innerText(), /Deadlift/);
  await tab.click(".session-close");

  // Next time: the usual Today page, with the plan's day
  await open(tab, "log.html");
  assert.equal(await tab.locator("#onboarding").isVisible(), false);
  assert.equal(await tab.locator("#hero-title").innerText(), "Day 3 · Pull");

  // More: the other ways to start, in a small menu that closes after a choice
  assert.equal(await tab.locator(".more-list").isVisible(), false);
  await tab.click("#more-menu > summary");
  assert.deepEqual(await tab.locator(".more-list > :is(button, a):visible").allInnerTexts(),
    ["Log sets by hand, or a past workout", "Today's workout as a notes sheet", "Import from notes", "Change your plan"]);
  await tab.getByRole("button", { name: "Log sets by hand, or a past workout" }).click();
  assert.equal(await tab.locator(".more-list").isVisible(), false);
  assert.equal(await tab.locator("#workout-form").isVisible(), true, "it opens the form");
  await tab.context().close();
});

test("33. no JavaScript errors on any page", () => {
  assert.deepEqual(errors, []);
});
