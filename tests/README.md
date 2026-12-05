# GymTrack's tests

Three sets of automated tests. GitHub runs all of them after every push and on every pull request (`.github/workflows/tests.yml`). The results are in the **Actions** tab. If the browser tests fail there, the screenshots are kept as a download on that run's page.

## Running them

You need Node.js 22. The rules tests also need Java 21.

```bash
cd tests
npm install
npx playwright install chromium
npm test                 # all three
npm run test:unit        # about 3 seconds
npm run test:browser     # about 1 minute
npm run test:rules       # starts the Firestore emulator
```

The website itself does not need any of this: the `tests` folder holds the only tools in the project.

## The three sets

### `unit.test.mjs`: the code without a browser

Runs the site's own modules in Node. `loader.mjs` points the Firebase imports at the stand-in in `fake-firebase/`, and gives Node a simple `localStorage`.

It checks:
- dates;
- plates;
- search;
- personal bests;
- saving and changing workouts;
- plans and programmes;
- the exercise library;
- the progression tip (`coach.js`);
- streaks and calendar shading (`activity.js`);
- the week and month recaps;
- the calendar file;
- warm-up sets.

The notes sheet (`notes.js`) has its own file, `notes.test.mjs`, which `npm run test:unit` runs too. It checks making a sheet for the phone's Notes app, and reading a filled-in one back: the many ways people write a set, names with a wrong letter, and numbers that look wrong.

It also checks two rules for the whole project:
- **Each page preloads exactly the scripts it uses.** Add a `<link rel="modulepreload">` when you add an import.
- **The service worker saves every page and script.** Add new files to `FILES` in `sw.js`.

### `browser.test.mjs`: using the site like a person

Opens the site in Chromium and goes through every page: registering, the first questions of a new account, logging workouts, editing history, bests, plans, the library, workout mode and more. It works on a computer-sized window, and on phones (360 px and 320 px wide, an iPhone 13 and a Pixel 7).

- **The steps run in order and build on each other**, like one person using the site. So run the whole file, not one test.
- **The date is fixed** to Friday 20 November 2026 (Athens time), so results do not depend on the day.
- **Firebase is swapped for the stand-in** in `fake-firebase/`, which keeps its data in the page's `localStorage`. The tests never touch real accounts.
- **The service worker is turned off** in these windows, because it would answer requests itself, past the stand-in. One test (32g) turns it on in a browser of its own. That test checks installing, opening offline, and the rest timer notification. It needs Playwright's `chromium` channel, because notifications need Chromium's newer headless mode.
- **Screenshots** of the important screens are saved in `tests/screenshots/`. They are not uploaded to GitHub.
- **No JavaScript errors:** the last test fails if any page had a JavaScript error during the run.

### `rules.test.mjs`: the database rules

Starts the Firebase emulator with `firestore.rules`, and checks that a user can read and write their own `users/{uid}/...`, and nothing of anyone else's.

## Writing a new test

- **Unit:** import the module at the top of `unit.test.mjs`, then add a `test("...", () => { ... })`. Each test starts with an empty database and an empty `localStorage`.
- **Browser:**
  - add a `test("NN. ...")` before test 33 (the JavaScript errors check);
  - use the helpers at the top: `open`, `noticeAfter`, `workoutDocs`, `exerciseRow`, `fakeData`;
  - for a test with its own data, make a new window with `newWindow()`, then put an account in `localStorage` as `seededWindow` does.
- **Name a test by what a user sees,** for example *"a heavier set gets a personal best message"*.
