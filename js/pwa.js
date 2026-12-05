// GymTrack as an app on the phone: the service worker (sw.js) and the "Install app" button.
// Chrome, Edge and Samsung Internet (Android and computers): the browser offers to install,
// and the button opens that offer. Other Android browsers (e.g. Firefox): the button says where
// it is in the menu. iPhone and iPad: no browser there offers it, so the button says how
// (Share, then Add to Home Screen).

const isStandalone = () => window.matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
const isAndroid = () => /Android/i.test(navigator.userAgent);
const isIPhone = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);

export function registerServiceWorker() {
  if (!("serviceWorker" in navigator) || location.protocol === "file:") return;
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("sw.js").catch(() => {
      // No service worker (e.g. a private window): the site still works, just not offline
    });
  });
}

const ICON = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 2v8M4.5 6.5 8 10l3.5-3.5M3 13h10"/></svg>';

// Puts an "Install app" button before each theme button (sidebar and phone bar), when installing is possible.
// tell(message) shows the iPhone instructions.
export function setUpInstallButton(tell) {
  if (isStandalone()) return;
  let offer = null;
  const buttons = [];

  const add = () => {
    if (buttons.length) return;
    document.querySelectorAll("[data-theme-button]").forEach((themeButton) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "text-button theme-button install-button";
      const inPhoneBar = Boolean(themeButton.closest(".phone-bar"));
      button.innerHTML = inPhoneBar ? ICON : `${ICON}Install app`;
      button.setAttribute("aria-label", "Install GymTrack as an app");
      button.addEventListener("click", async () => {
        if (offer) {
          offer.prompt();
          const choice = await offer.userChoice.catch(() => null);
          if (choice && choice.outcome === "accepted") remove();
          offer = null;
        } else if (isIPhone()) {
          tell("To install GymTrack on your iPhone: tap the Share button (the square with an arrow), then “Add to Home Screen”. Open GymTrack from its new icon and log in once more there: it runs full screen and can alert you when a rest is over (iOS 16.4 or newer).");
        } else {
          tell("To install GymTrack: open the browser menu (⋮) and tap “Install app” or “Add to Home screen”. Then open it from its new icon.");
        }
      });
      themeButton.before(button);
      buttons.push(button);
    });
  };
  const remove = () => {
    buttons.forEach((button) => button.remove());
    buttons.length = 0;
  };

  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault(); // show our button instead of the browser's banner
    offer = event;
    add();
  });
  window.addEventListener("appinstalled", remove);
  if (isIPhone()) add();
  // Android browsers that never offer to install (e.g. Firefox): show the button with the menu hint
  else if (isAndroid()) setTimeout(() => { if (!offer) add(); }, 4000);
}
