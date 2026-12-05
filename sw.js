// The service worker: it lets GymTrack open like an app (from the home screen, even with a weak
// connection) and lets the rest timer show a notification.
// Every request to GymTrack's own files goes to the network first, so a new version shows at once.
// If the network is slow (3 seconds) or gone, the copy saved here is used instead.
// Firebase's own files have their version in the address, so once saved they are used from here.
// Other requests to other sites (Firebase's servers, fonts) are left alone.
const CACHE = "gymtrack-v5";

// The files the app needs to open. Keep this in step with the html and js files
// (tests/unit.test.mjs checks it).
const FILES = [
  "./",
  "index.html",
  "log.html",
  "history.html",
  "exercises.html",
  "bests.html",
  "plan.html",
  "css/style.css",
  "manifest.webmanifest",
  "images/icon-192.png",
  "images/favicon.png",
  "js/activity.js",
  "js/bests-page.js",
  "js/bodyweight.js",
  "js/calendar.js",
  "js/chart.js",
  "js/coach.js",
  "js/database.js",
  "js/demo.js",
  "js/demo-dialog.js",
  "js/onboarding.js",
  "js/exercise.js",
  "js/exercises-page.js",
  "js/firebase-config.js",
  "js/firebase.js",
  "js/format.js",
  "js/history-page.js",
  "js/history.js",
  "js/howto.js",
  "js/library.js",
  "js/log.js",
  "js/login.js",
  "js/notes-dialog.js",
  "js/notes.js",
  "js/page.js",
  "js/plan-page.js",
  "js/plans.js",
  "js/plates.js",
  "js/progress.js",
  "js/pwa.js",
  "js/recap.js",
  "js/reminders.js",
  "js/saved-workout.js",
  "js/session.js",
  "js/share-image.js",
  "js/theme.js",
  "js/user.js",
  "js/workout.js"
];

self.addEventListener("install", (event) => {
  // One missing file must not stop the others from being saved
  event.waitUntil(caches.open(CACHE).then((cache) => Promise.all(FILES.map((file) => cache.add(file).catch(() => {})))));
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter((name) => name !== CACHE).map((name) => caches.delete(name)));
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  if (request.url.startsWith(FIREBASE)) {
    event.respondWith(fromCacheOrNetwork(request));
    return;
  }
  if (new URL(request.url).origin !== self.location.origin) return;
  event.respondWith(fromNetworkOrCache(request));
});

const FIREBASE = "https://www.gstatic.com/firebasejs/";

async function fromCacheOrNetwork(request) {
  const cache = await caches.open(CACHE);
  const saved = await cache.match(request);
  if (saved) return saved;
  const response = await fetch(request);
  if (response.ok) cache.put(request, response.clone()).catch(() => {});
  return response;
}

async function fromNetworkOrCache(request) {
  const cache = await caches.open(CACHE);
  const network = fetch(request).then((response) => {
    if (response.ok) cache.put(request, response.clone()).catch(() => {});
    return response;
  });
  const slow = new Promise((resolve) => setTimeout(resolve, 3000, null));
  try {
    const first = await Promise.race([network, slow]);
    if (first) return first;
  } catch (error) {
    // No connection: use the saved copy below
  }
  const saved = await cache.match(request, { ignoreSearch: true });
  if (saved) return saved;
  return network; // nothing saved: wait for the network after all
}

// The rest timer's alarm (see restAlarm in js/session.js): the page says when the rest ends, and at
// that time a notification is shown, unless GymTrack is on the screen. A new message replaces the
// alarm; { at: null } cancels it. Browsers let this wait a few minutes, enough for a rest.
let alarm = 0;
let endWait = null;
self.addEventListener("message", (event) => {
  const data = event.data || {};
  if (data.type !== "rest-alarm") return;
  const id = ++alarm;
  if (endWait) endWait();
  if (!data.at) return;
  event.waitUntil(new Promise((resolve) => {
    const timer = setTimeout(async () => {
      try {
        if (id === alarm) {
          const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
          const looking = windows.some((client) => client.visibilityState === "visible");
          if (!looking) {
            await self.registration.showNotification(data.title || "Rest over: go!", {
              body: data.body || "", tag: "gymtrack-rest", renotify: true, requireInteraction: false,
              vibrate: [300, 120, 300], icon: "images/icon-192.png", badge: "images/icon-192.png"
            });
          }
        }
      } catch (error) {
        // Notifications not allowed: nothing to show
      }
      resolve();
    }, Math.max(0, data.at - Date.now()));
    endWait = () => { clearTimeout(timer); resolve(); };
  }));
});

// Tapping the "Rest over" notification brings the app back
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    const open = windows.find((client) => client.url.includes("log.html"));
    if (open) return open.focus();
    return self.clients.openWindow("log.html");
  })());
});
