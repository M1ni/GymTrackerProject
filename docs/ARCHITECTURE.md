# How GymTrack is built

This page is for whoever changes the code. It explains how the pieces fit together. To learn how to *use* GymTrack, see the [user guide](USER_GUIDE.md).

## The big picture

```
 Browser (or the installed app)
 ┌──────────────────────────────────────────────────────────┐
 │  log.html  history.html  exercises.html  bests.html  ... │  the pages
 │      │           │            │             │            │
 │  log.js   history-page.js  exercises-page.js  ...        │  one script per page
 │      └───────────┴──────┬─────┴─────────────┘            │
 │                         │                                │
 │   page.js (login check, shared top bar, install button)  │
 │   classes: Exercise, Workout, WorkoutHistory,            │
 │            TrainingPlan, SavedWorkout, User              │
 │                         │                                │
 │   database.js: the one place that talks to Firestore,    │
 │                and keeps a copy of the data in this      │
 │                browser (localStorage)                    │
 └─────────────────────────┬────────────────────────────────┘
                           │  sw.js (service worker): keeps a copy of the site's
                           │  files for offline use; shows rest timer notifications
                           ▼
          Firebase Authentication + Cloud Firestore (Lite)
```

- **No build step.** The files are plain ES modules that the browser loads directly. Firebase is imported from Google's CDN (`https://www.gstatic.com/firebasejs/13.1.0/...`).
- **One script per page.** Each page loads its own script, for example `log.html` → `js/log.js`. That script imports what it needs.
- **The classes hold the logic and know nothing about the page.** The page scripts turn the classes' results into HTML.
- **Logic files with no Firebase.** Several files take data in and give numbers or text out:
  - `format.js`, `history.js`, `coach.js`, `activity.js`, `recap.js`, `progress.js`, `plates.js`, `notes.js`, `reminders.js`.
  - That makes them easy to unit test.

## What happens when a page opens

1. The page's HTML already holds **sample data**, so the layout can be seen in preview mode. The CSS hides the page (and shows "Loading…") until the real data is in.
2. The page script imports `page.js` and calls `whenLoggedIn(callback)` with its loader.
3. **A copy of this user's data in the browser:** `page.js` runs the loader straight away from that copy. The page shows at once.
4. **The login check:** Firebase checks the login at the same time.
   - Not logged in: the user is sent to `index.html`.
   - A different user: the copy is cleared and the page reloads.
5. **Newer data:** `database.js` reads the data from Firestore. If it is newer than the copy, it calls the page's loader again, with `again = true`.
6. **Preview mode:** if `js/firebase-config.js` has no real settings, the loader never runs, and the sample data stays on the page.

## The data in Firestore

Everything belongs to one user and is kept under `users/{uid}/`. The rules (`firestore.rules`) allow a logged-in user to read and write only their own `users/{uid}/...`.

| Path | One document per | Fields |
|---|---|---|
| `users/{uid}/exercises/{id}` | exercise in your list | `name`, `kind` (`"weights"`, `"bodyweight"`, `"timed"` or `"distance"`), `libraryId` (if added from the library) |
| `users/{uid}/workouts/{id}` | save (one exercise's sets, or one form save) | `date` (`"YYYY-MM-DD"`), `savedAt` (milliseconds, for the order), `sets` (see below) |
| `users/{uid}/settings/plan` | — (one document) | a programme: `{ id, start? }`; or one of our plans: `{ goal, level, days }` |
| `users/{uid}/savedWorkouts/{id}` | workout you built (My workouts) | `name`, `items: [{ name, target }]`, for example `{ name: "Bench press", target: "3 × 10" }` |
| `users/{uid}/bodyweight/{date}` | day you weighed yourself | `date`, `kg` |

A **set** in `sets` is one of:

```js
{ exerciseName: "Squat", reps: 5, weight: 100 }               // weights or bodyweight (weight 0)
{ exerciseName: "Plank", seconds: 60, weight: 0 }             // timed
{ exerciseName: "Running", distance: 5, seconds: 1650, weight: 0 }  // cardio
// any of them can have  warmup: true  (a warm-up set from workout mode)
```

**One gym session can be several documents.** Every save creates a document, and workout mode saves one document per exercise. `WorkoutHistory.add` joins the documents of the same date into one `Workout`, and its `ids` lists all of them. When you change a past workout (`Workout.changesFor`), all of that day's sets go into its first document and the others are deleted.

**Warm-up sets** are stored with the workout, but these all leave them out:
- `WorkoutHistory.setsFor` (and so bests, progress and the coach);
- `volume`, `trainingDays` and the recaps.

## What is kept in the browser

| Where | Key | What |
|---|---|---|
| localStorage | `gymtrack-copy:<path>` | the copy of the Firestore data (see above), deleted when you log out |
| localStorage | `gymtrack-session:<uid>` | the workout in progress in workout mode, so a reload or a closed tab loses nothing |
| localStorage | `gymtrack-theme` | Auto, Dark or Light |
| localStorage | `gymtrack-recap-hidden` | the last week or month recap you closed |
| localStorage | `gymtrack-onboarding-done-<uid>` | the first questions of a new account were answered or skipped |
| localStorage | `gymtrack-quick-log` | whether *Log sets by hand* on the Today page was left open |
| Cache Storage | `gymtrack-v6` | the site's files and the Firebase SDK files, saved by the service worker |

## Workout mode (`js/session.js`)

`openSession(context, title, items, today)` opens a full-screen dialog (`#session` on `log.html`). `items` are the exercises with their targets from the plan, for example `{ name: "Deadlift", target: "3 × 8" }`.

- **The state** is kept in localStorage (`gymtrack-session:<uid>`) after every change. It holds:
  - the exercises;
  - the one open now;
  - the time it started;
  - the saved sets of each exercise, with the document each is saved in;
  - when the current rest ends.
- **Each tick saves at once.** All of one exercise's sets go into one workout document, which is updated with each new set. Undoing a set updates the document again, and deletes it if no sets are left.
- **The numbers to fill in** come from the progression tip (`coach.js`), or else from last time.
- **The rest timer**:
  - The page keeps a 250 ms tick and a timer for the exact end of the rest.
  - It also sends the end time to the service worker (`postMessage({ type: "rest-alarm", at })`). The service worker shows the notification if GymTrack is not on the screen at that moment.
  - A new message replaces the alarm, and `{ at: null }` cancels it.
  - Supersets: a target with "→" means no rest after the last set of that exercise.
- **The summary** counts work sets only. It compares today with last time per set (`changeText` in `coach.js`), so a day with fewer sets is not called "less". `share-image.js` draws it on a 1080 × 1350 canvas, to share or save.

## The service worker (`sw.js`) and the app

- **Installing:** it saves every file in `FILES` (the pages, `css/style.css`, every `js/*.js`, the manifest and icons). A unit test checks that the list is complete, so **add a new JS file or page to `FILES`**.
- **Requests to GymTrack's own files:** it tries the network first, so a new version shows straight away. If the network takes more than 3 seconds, or there is none, it uses the saved copy.
- **Firebase SDK files** have their version in the address, so once saved they are used from the cache. Other requests to other sites (Firebase's servers, fonts) are not touched.
- **When it starts:** it deletes caches with other names. Change `CACHE` to clear everyone's copy.
- **Install button:** `js/pwa.js` registers the service worker and adds the **Install app** button:
  - Chrome, Edge and Samsung Internet: it opens the browser's install offer;
  - iPhone and Firefox on Android: it shows instructions.
- **The app's details:** `manifest.webmanifest` has the name, icons, colours and `start_url` (`log.html`).

## Styling

`css/style.css` styles every page.
- Colours are CSS variables on `:root` (light). They are redefined for dark mode twice: under `@media (prefers-color-scheme: dark)` (Auto) and under `:root[data-theme="dark"]` (the switch).
- A small inline script at the top of each page applies the saved theme before the page is drawn, so a dark page never flashes white.
- **Menu:** four tabs, Today (`log.html`), History, Progress (`bests.html`) and Plan. `exercises.html` is a part of Plan: its tab is marked, and a switch at the top (`.sub-nav`) goes between My plan and Exercises.
- **Phone layout:** below 760 px the sidebar becomes a bottom tab bar, and below 600 px tables such as My exercises become cards.
- **Safe areas:** pages use `viewport-fit=cover`, with `env(safe-area-inset-*)` padding for the iPhone's notch and home indicator.

## The JavaScript files

| File | What it does |
|---|---|
| `firebase-config.js` | the Firebase project settings (the placeholder `PASTE_HERE` means preview mode) |
| `firebase.js` | starts Firebase; `isConfigured` |
| `database.js` | `Database`: `getAll`, `get`, `save`, `saveMany`, `set`, `delete`, `saveAll` (several changes at once); the copy in the browser; offline messages |
| `user.js` | `User`: register, log in, log out, reset password; friendly error messages |
| `page.js` | shared code for the pages after logging in: the login check, the email, log out, notices, the install button |
| `login.js` | the log in and register page |
| `exercise.js` | `Exercise`, the kinds of exercise, the common exercises, tidying names |
| `workout.js` | `Workout` and `WorkoutSet`, saving and changing workouts |
| `history.js` | `WorkoutHistory`: all workouts, sets per exercise, personal bests |
| `plans.js` | `TrainingPlan`: our 8 plans, the popular and famous programmes, the user's chosen plan |
| `saved-workout.js` | `SavedWorkout`: workouts you build (My workouts) |
| `format.js` | dates, weights, times and sets as text, for example "3 × 8 at 57.5 kg" |
| `plates.js` | which plates go on each side of a 20 kg bar, and the barbell drawings |
| `coach.js` | the progression tip: what to try today |
| `activity.js` | training days, week streaks, "3 days ago", calendar shading |
| `calendar.js` | draws the training calendar (SVG) |
| `recap.js` | the week and month in review |
| `progress.js`, `chart.js` | progress over time (estimated one-rep max, volume, pace), and the line charts |
| `bodyweight.js` | body weight entries |
| `session.js` | workout mode |
| `share-image.js` | the summary picture |
| `reminders.js` | the calendar file (.ics) with the training days |
| `onboarding.js` | the first questions of a new account on the Today page: goal, days a week, then its plan (`TrainingPlan.findPlan`) |
| `demo.js`, `demo-dialog.js` | realistic sample histories for an empty account (for trying GymTrack or a presentation), and the window to pick one or make your own |
| `notes.js`, `notes-dialog.js` | a workout as a Notes sheet, and reading one back (text or screenshot) |
| `library.js`, `howto.js` | the exercise library and the How to window |
| `theme.js` | the theme button |
| `pwa.js` | the service worker and the Install app button |
| `log.js`, `history-page.js`, `exercises-page.js`, `bests-page.js`, `plan-page.js` | one per page |

## The exercise library

`data/exercises.json` is made by `data/make-exercises.py` from [free-exercise-db](https://github.com/yuhonas/free-exercise-db) (public domain). It keeps only what GymTrack uses, and leaves out stretches and cardio. The photos are loaded from free-exercise-db's GitHub. Instructions for updating it are at the top of the script.
