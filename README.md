# GymTrack

[![Tests](https://github.com/M1ni/GymTrackerProject/actions/workflows/tests.yml/badge.svg?branch=main)](https://github.com/M1ni/GymTrackerProject/actions/workflows/tests.yml)

A gym workout tracker for the web and the phone: log your sets, follow a training plan, and see yourself get stronger.

**Live site:** https://m1ni.github.io/GymTrackerProject/

Built for the ITC 2205 team project at Deree (Fall 2026).
**Team:** Andrew Apazidis, Bogdan Zhakun (X AE A-Xii, Group 4)

<p>
  <img src="docs/images/today.jpg" width="190" alt="The Today page on a phone: today's plan day, the week so far and the streak">
  <img src="docs/images/workout-mode.jpg" width="190" alt="Workout mode: warm-up sets, plus and minus buttons for weight and reps, and the plates for each side">
  <img src="docs/images/rest-timer.jpg" width="190" alt="The rest timer at the bottom of workout mode">
  <img src="docs/images/history.jpg" width="190" alt="The History page with the training calendar">
</p>

## Contents

- [Features](#features)
- [Installing it on a phone](#installing-it-on-a-phone)
- [Showing GymTrack to someone](#showing-gymtrack-to-someone)
- [How it is built](#how-it-is-built)
- [Project files](#project-files)
- [Running it on your computer](#running-it-on-your-computer)
- [Setting up Firebase](#setting-up-firebase)
- [Testing](#testing)
- [Publishing](#publishing)
- [More documentation](#more-documentation)
- [Credits](#credits)

## Features

### The course requirements

| | Requirement | Where |
|---|---|---|
| F1 | Register and log in (and reset a forgotten password) | `index.html` |
| F2 | Add exercises | Plan → Exercises |
| F3 | Log a workout | Today page |
| F4 | View workout history | History page |
| F5 | Search workouts | History page |
| F6 | See personal bests | Progress page |
| F7 | Get a personalised training plan (by goal, level and days per week) | Plan page |

### Training

- **Four tabs:** Today, History, Progress and Plan (Exercises is a part of Plan).
- **A simple start:** a new account answers two questions (the goal, and the days a week) and gets its plan, with a button to start the first workout.
- **Today:** one big **Start workout** button. Everything else is under **More**, and logging sets by hand (or a past workout) is folded away under the Today card.
- **Workout mode:** **Start workout** opens a full-screen view that takes you through the day one set at a time. Weight and reps are filled in, − and + change them, and the tick saves the set at once. It shows the plates to put on each side of the bar.
- **Rest timer:** starts after each set. It is longer after heavy sets, and there is none inside a superset (→). It has −15 s, +15 s and Skip. When the rest is over it beeps, vibrates and shows a notification.
- **Warm-up sets:** at 50%, 75% and 90% of the work weight. They are kept with the workout, but left out of bests, totals and advice.
- **Progression tip:** says what to try today, from what you did last time. Add 2.5 kg once every set reaches the top of the rep range; otherwise aim for one more rep. After two hard workouts in a row, go 10% lighter.
- **Workout summary:** time, sets, weight lifted, new bests and the change from last time. **Share as a picture** shares it or saves it.
- **Kinds of exercises:**
  - with weights;
  - bodyweight (like pull-ups);
  - timed (like a plank);
  - cardio (distance and time, with the pace).

### Plans and programmes

- 8 ready-made plans, chosen by goal, level and days per week.
- Popular programmes: push, pull, legs; PHUL; one muscle group a day; bodyweight at home.
- Programmes of famous bodybuilders:
  - Mike Mentzer's Heavy Duty: beginner, the Ideal Routine and the Consolidated Routine;
  - Arnold Schwarzenegger's Golden Six and his 6-day split;
  - Ronnie Coleman's split;
  - Kevin Levrone's split.
- **Use this plan:** the Today page then shows each day's exercises.
- **My workouts:** build your own workout (for example *Push day*) from your exercises.
- **Reminders:** download your training days as a calendar file, with an alert 30 minutes before each workout.

### Seeing progress

- **Today card** on the Today page: today's plan day or a rest day, the week so far, your streak of weeks in a row, and the last workout.
- **Week and month in review:** on the first days of a week or month (workouts, sets, weight lifted, new bests, compared with the time before).
- **Training calendar** on the History page: one square per day for the last year, darker on days with more sets.
- **Progress charts** for each exercise (estimated one-rep max, top weight, volume) and for body weight. Plus an *Am I getting stronger?* card.
- **Personal bests,** and a message when you beat one.

### Everything else

- An exercise library of 736 exercises. You can search it by name or muscle, and each exercise has a **How to** window with an animation and the steps.
- Fixing a workout afterwards. Renaming an exercise also renames it in your past workouts.
- Notes: a workout as a sheet for the phone's Notes app, and reading a filled-in sheet back, also from a screenshot.
- Dark theme: it follows the phone, and there is a switch.
- Fast pages: your data is kept in the browser, so a page you have opened before shows at once. The copy is deleted when you log out.
- Works as an app on the phone (see below).
- Sample workouts for trying it: a new, empty account can be filled with a realistic sample history (pick one of four, or make your own), with body weight and a plan (see [Showing GymTrack to someone](#showing-gymtrack-to-someone)).

## Installing it on a phone

GymTrack is a web app (PWA), so it installs from the browser, without an app store.

- **Android** (Chrome, Edge, Samsung Internet): tap **Install app** in the top bar, or the browser's own *Install* offer. In Firefox: menu (⋮), then *Install* or *Add to Home screen*.
- **iPhone and iPad** (iOS 16.4 or newer): in Safari (or Chrome), tap *Share*, then **Add to Home Screen**. The installed app has its own login, so log in once more there.

Once installed:
- it opens full screen from its own icon;
- it opens even with no connection, showing your data from your last visit;
- the rest timer in workout mode can show a notification.

The service worker keeps the rest timer, so on Android the notification also comes with the screen off.

On an iPhone, iOS pauses web apps soon after you leave them. So the notification only comes while GymTrack is open or was just left. A notification for a fully closed app would need a push server, which GymTrack does not have. iPhones also do not vibrate for web apps; the beep and the notification still work.

## Showing GymTrack to someone

For a presentation or a quick look, use an account made for it, so your own data stays clean:

1. Register a new account (for example `demo@yourname.com`).
2. On the first screen, tap **Just looking? Fill this account with sample workouts**, and pick a history:

| Sample | What it shows |
|---|---|
| First 3 months | a beginner building muscle, 3 days a week: fast progress, one missed week |
| Strength block | 4 months of heavy fives and triples, 4 days a week, with lighter weeks and new bests |
| Half a year | 6 months of building muscle, 4 days a week, a run on Saturdays and a two-week holiday |
| Back after a break | a beginner getting stronger, then three weeks off: strength drops a little and comes back |

Or **make your own** from a goal, level, days a week, length (6 weeks to 6 months), a weekly run and a break. After answering the first two questions, *Add a sample history for this plan* starts from your answers.

The workouts follow the plan and look like a real person's: each lift gets heavier (quickly at first, then more slowly), the first big lift starts with warm-up sets, some days are weaker and the last set falls short, a workout is missed now and then, and longer histories have a lighter week every 6 weeks. Body weight is logged every Monday.

Every page has something to show: the Today card, the calendar, progress charts, bests and workout mode.

The button is only shown on an account with no exercises yet (if you skipped the questions, it is under the *No exercises yet* box). The samples are saved like real workouts.

## How it is built

- **HTML, CSS and JavaScript modules, with no build step.** The files in this repository are exactly what the browser loads.
- **Firebase Authentication** for accounts, and **Cloud Firestore (Firestore Lite)** for the data. Each user's data is kept under `users/{uid}/`. The rules in `firestore.rules` allow you to read and change only your own data.
- **GitHub Pages** hosts the site from the `main` branch.
- **A service worker** (`sw.js`) keeps a copy of the site's files, so the app opens offline. It also shows the rest timer's notifications.

The classes follow the project's class diagram:
- `User`, `Exercise`, `Workout`, `WorkoutSet`, `WorkoutHistory`, `TrainingPlan`;
- also `SavedWorkout` and `Database`.

How the parts fit together, and the data each page saves, are explained in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Project files

```
index.html            Log in and register (F1)
log.html              Today: the first questions, the Today card, workout mode, logging by hand (F3)
history.html          Workout history, search and the training calendar (F4, F5)
exercises.html        Your exercises and the exercise library, a part of the Plan tab (F2)
bests.html            Progress charts, personal bests and body weight (F6)
plan.html             Training plans, programmes and My workouts (F7)
css/style.css         The styling for every page, light and dark
js/                   The code (one file per page, and the shared classes)
data/exercises.json   The exercise library (made by data/make-exercises.py)
images/               The login photo and the app icons
sw.js                 The service worker (offline copy and notifications)
manifest.webmanifest  The app's name, icons and colours, for installing it
firestore.rules       Who may read and write what in the database
firebase.json         Firebase settings, used by the rules tests
tests/                The automated tests (see tests/README.md)
docs/                 More documentation, and the pictures in this README
.github/              The tests on GitHub, and the issue and pull request templates
```

What each file in `js/` does is listed in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md#the-javascript-files).

## Running it on your computer

The pages use JavaScript modules, so open them through a local server, not by double-clicking a file. Either:
- in VS Code, use the **Live Server** extension; or
- run this, then open http://localhost:8000:

```bash
python3 -m http.server 8000
```

Until `js/firebase-config.js` has real values, the site runs in **preview mode**: you can see every page with sample data, but nothing is saved.

The service worker always asks the network first, so a new version shows straight away. If you ever see an old page, reload it.

## Setting up Firebase

The site already points at our Firebase project. To use your own:

1. Create a project in the [Firebase console](https://console.firebase.google.com/).
2. Add a web app, and paste its settings into `js/firebase-config.js`.
3. In **Authentication**, turn on **Email/Password**.
4. In **Firestore Database**, create a database, then paste the contents of `firestore.rules` into its **Rules** tab and publish them.
5. In **Authentication → Settings → Authorised domains**, add the domain the site runs on (for example `yourname.github.io`).

## Testing

The `tests` folder has three sets of automated tests. GitHub runs all of them after every push and on every pull request (see the **Actions** tab).

To run them on your computer you need Node.js 22, and Java 21 for the rules tests:

```bash
cd tests
npm install
npx playwright install chromium
npm test
```

| Command | What it checks |
|---|---|
| `npm run test:unit` | The code that needs no browser: dates, plates, search, bests, saving workouts, the progression tip, streaks, recaps, the calendar file, warm-ups, the service worker's file list |
| `npm run test:browser` | Uses every page in Chromium like a person would, on a computer and on phones. This includes workout mode, installing the app, offline use and the rest notification. Firebase is swapped for a stand-in, so it never touches real accounts |
| `npm run test:rules` | Checks `firestore.rules` in the Firebase emulator: you can only see and change your own data |

More about the tests: [tests/README.md](tests/README.md).

## Publishing

GitHub Pages publishes the `main` branch, so a change is live a minute or two after it is merged into `main`.

Work happens on a separate branch and is merged into `main` only when the tests pass. How we work together is described in [CONTRIBUTING.md](CONTRIBUTING.md).

## More documentation

- [docs/USER_GUIDE.md](docs/USER_GUIDE.md): how to use each page
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md): how the code is organised, the data model, the offline copy and the service worker
- [CONTRIBUTING.md](CONTRIBUTING.md): how to make a change, the rules the tests check, and how to add a page or a programme
- [tests/README.md](tests/README.md): the tests in detail

## Credits

- Exercise library (names, muscles, steps and photos): [free-exercise-db](https://github.com/yuhonas/free-exercise-db), public domain (Unlicense). The photos are loaded from its GitHub.
- Font: [Geist](https://vercel.com/font) by Vercel (SIL Open Font License), from Google Fonts.
- Firebase by Google.
