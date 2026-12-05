// The theme button: Auto (like the phone or computer), Dark or Light.
// The choice is kept in this browser. A tiny script at the top of each page applies it
// before the page is drawn, so a dark page never flashes white first.
const KEY = "gymtrack-theme";
const ORDER = ["auto", "dark", "light"];
const NAMES = { auto: "Auto", dark: "Dark", light: "Light" };

export function currentTheme() {
  try {
    return localStorage.getItem(KEY) || "auto";
  } catch (error) {
    return "auto";
  }
}

function applyTheme(theme) {
  if (theme === "auto") {
    delete document.documentElement.dataset.theme; // follow the phone or computer
  } else {
    document.documentElement.dataset.theme = theme;
  }
  try {
    if (theme === "auto") {
      localStorage.removeItem(KEY);
    } else {
      localStorage.setItem(KEY, theme);
    }
  } catch (error) {
    // Storage turned off: the theme still changes, it is just not remembered
  }
}

// Every button with data-theme-button switches Auto -> Dark -> Light
export function setUpThemeButtons() {
  const buttons = document.querySelectorAll("[data-theme-button]");
  const show = () => {
    const theme = currentTheme();
    buttons.forEach((button) => {
      button.querySelector(".theme-name").textContent = NAMES[theme];
      button.setAttribute("aria-label", `Theme: ${NAMES[theme]}. Press to change`);
    });
  };
  buttons.forEach((button) => {
    button.addEventListener("click", () => {
      applyTheme(ORDER[(ORDER.indexOf(currentTheme()) + 1) % ORDER.length]);
      show();
    });
  });
  show();
}
