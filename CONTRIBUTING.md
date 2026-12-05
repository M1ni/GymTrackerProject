# Working on GymTrack

How we make changes, and the few rules the code follows. How the code is organised is in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## The steps

1. **Make a branch from `main`.** `main` is the live site: GitHub Pages publishes it, so a change on `main` is live within a few minutes.

   ```bash
   git checkout main
   git pull
   git checkout -b my-change
   ```

2. **Make the change, and try it** through a local server (Live Server in VS Code, or `python3 -m http.server 8000`). Check it on a phone-sized window too.
3. **Run the tests** (see [tests/README.md](tests/README.md)):

   ```bash
   cd tests
   npm run test:unit
   npm run test:browser
   ```

4. **Push the branch.** GitHub runs all the tests. Open a pull request into `main`, and fill in its checklist.
5. **Merge into `main`** when the tests pass and your teammate has looked at it.

## Commit messages

- **The first line:** a short summary in plain English, starting with a verb, for example *Add warm-up sets to workout mode*.
- **Below it (optional):** after an empty line, say what changed and why.

## The rules the code follows

These keep the site simple. Most of them are checked by the tests.

- **No build step, no frameworks.** Plain HTML, CSS and JavaScript modules. The files in the repository are what the browser loads.
- **Every page lists the scripts it uses** as `<link rel="modulepreload">` in its `<head>`, so they all download at once. The list must match the page's imports exactly: when you add an `import`, add the file to each page that uses it. *Checked by the unit test "each page preloads exactly the scripts it uses".*
- **A new JavaScript file or page goes into `FILES` in `sw.js`**, so the app has it offline. *Checked by the unit test for the service worker.*
- **Only `js/database.js` talks to Firestore.** Pages and classes use `Database`.
- **Logic without Firebase or the page** (numbers in, numbers or text out) goes in its own file, so it can be unit tested. Examples: `format.js`, `coach.js`, `recap.js`.
- **Text from users is never inserted as HTML** without `escapeHtml` (from `format.js`). *Checked by a browser test with an exercise named `<img onerror=…>`.*
- **The interface is in English.** Write short, plain sentences, as in the rest of the site.
- **Colours are CSS variables.** Use the variables in `css/style.css` (`--text`, `--surface`, `--accent`…), never a fixed colour. Then the light and dark themes both work. A new variable needs a value in all three places: `:root`, the `prefers-color-scheme: dark` block, and the `[data-theme="dark"]` block.
- **It must work on phones.** Check 360 px and 320 px wide: nothing may stick out sideways (the browser tests check this on several pages). Buttons should be easy to tap.
- **Data stays private.** Everything is saved under `users/{uid}/`. The rules allow nothing else. If you add a new kind of data, keep it there and add a rules test.

## Common changes

### Add a programme

Programmes are in `js/plans.js`:
- add your programme to `PROGRAMMES` (popular) or `LEGEND_PROGRAMMES` (famous bodybuilders), with `programme(...)` for weekly days or `rotation(...)` for workouts done in turn;
- targets are written like `"3 × 8–12"`; add `NEXT` (the → arrow) for a superset;
- use exercise names from the library where possible, so How to works; `js/library.js` maps names to library entries;
- update the programme count in the tests if one checks it.

### Add a page

1. Copy an existing page (for example `bests.html`), with its sidebar, phone bar and bottom tab bar.
2. Give it its own script, for example `js/my-page.js`, which imports `page.js` and calls `whenLoggedIn`.
3. Add the page to the menus of every other page. There are four tabs (Today, History, Progress, Plan): a new page usually belongs under one of them, like Exercises under Plan.
4. Add its scripts to its `modulepreload` list, and the page and script to `FILES` in `sw.js`.
5. Add browser tests for it, and a line for it in the README.

### Change the database rules

1. Edit `firestore.rules`, and add a test in `tests/rules.test.mjs`.
2. Run `npm run test:rules`.
3. Then paste the rules into the Firebase console (**Firestore Database → Rules**) and publish them. The site uses the console's copy, not the file.
