// The end-of-workout summary as a picture (1080 × 1350, the size Instagram and stories like),
// to share from the phone or save. Drawn on a canvas, in the app's dark colours.
import { platesPerSide, BAR } from "./plates.js";
import { dayDate, timeText } from "./format.js";

const W = 1080;
const H = 1350;
const FONT = 'Geist, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
const COLOURS = { ground: "#121211", card: "#1f1f1d", text: "#f2f1ee", muted: "#a09f99", blue: "#6b9be6", green: "#8fd19e" };
const PLATE_COLOURS = { 25: "#c4242a", 20: "#1d5fbf", 15: "#e2b007", 10: "#2e7d32", 5: "#f2f1ee", 2.5: "#8c8b86", 1.25: "#6a6964" };
const PLATE_HEIGHT = { 25: 1, 20: 1, 15: 0.9, 10: 0.8, 5: 0.62, 2.5: 0.5, 1.25: 0.42 };

function roundRect(c, x, y, w, h, r, fill) {
  c.beginPath();
  c.roundRect(x, y, w, h, r);
  c.fillStyle = fill;
  c.fill();
}

// A barbell with its plates, like the drawings on the Bests page
function drawBarbell(c, weight, x, y, width) {
  const plates = platesPerSide(weight);
  const middle = y;
  c.fillStyle = "#8c8b86";
  c.fillRect(x, middle - 6, width, 12);
  const plateWidth = 26;
  const tall = 170;
  [-1, 1].forEach((side) => {
    let at = side < 0 ? x + 90 : x + width - 90 - plateWidth;
    plates.forEach((plate) => {
      const h = tall * PLATE_HEIGHT[plate];
      roundRect(c, at, middle - h / 2, plateWidth, h, 6, PLATE_COLOURS[plate]);
      at += side < 0 ? -(plateWidth + 4) : plateWidth + 4;
    });
  });
}

// Long text is cut to fit, with "…"
function fit(c, text, width) {
  if (c.measureText(text).width <= width) return text;
  let cut = text;
  while (cut.length > 1 && c.measureText(`${cut}…`).width > width) cut = cut.slice(0, -1);
  return `${cut}…`;
}

export function drawSummary(title, date, summary) {
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const c = canvas.getContext("2d");
  c.fillStyle = COLOURS.ground;
  c.fillRect(0, 0, W, H);
  c.textBaseline = "alphabetic";

  // The top: app name and date, then what the workout was
  c.fillStyle = COLOURS.muted;
  c.font = `600 34px ${FONT}`;
  c.fillText("GYMTRACK", 80, 120);
  c.textAlign = "right";
  c.fillText(dayDate(date), W - 80, 120);
  c.textAlign = "left";
  c.fillStyle = COLOURS.blue;
  c.font = `700 40px ${FONT}`;
  c.fillText("WORKOUT DONE", 80, 230);
  c.fillStyle = COLOURS.text;
  // A long title gets a smaller font first, and is only cut if it still does not fit
  let size = 88;
  do {
    c.font = `800 ${size}px ${FONT}`;
    size -= 4;
  } while (size >= 56 && c.measureText(title).width > W - 160);
  c.fillText(fit(c, title, W - 160), 80, 330);

  // Four numbers
  const tiles = [["Time", timeText(summary.seconds)], ["Exercises", String(summary.exercises)], ["Sets", String(summary.sets)], ["Lifted", `${summary.kg.toLocaleString("en-GB")} kg`]];
  tiles.forEach(([label, value], i) => {
    const x = 80 + (i % 2) * 470;
    const y = 400 + Math.floor(i / 2) * 210;
    roundRect(c, x, y, 450, 190, 28, COLOURS.card);
    c.fillStyle = COLOURS.muted;
    c.font = `500 34px ${FONT}`;
    c.fillText(label, x + 36, y + 64);
    c.fillStyle = COLOURS.text;
    c.font = `800 72px ${FONT}`;
    c.fillText(fit(c, value, 380), x + 36, y + 150);
  });

  let y = 880;
  if (summary.change != null) {
    c.fillStyle = summary.change >= 0 ? COLOURS.green : COLOURS.muted;
    c.font = `600 38px ${FONT}`;
    const percent = Math.abs(Math.round(summary.change * 100));
    c.fillText(`${summary.change >= 0 ? "▲" : "▼"} ${percent}% ${summary.change >= 0 ? "more" : "less"} than last time`, 80, y);
    y += 80;
  }

  // New bests, with the heaviest one as a barbell
  if (summary.bests.length) {
    c.fillStyle = COLOURS.blue;
    c.font = `700 36px ${FONT}`;
    c.fillText(summary.bests.length === 1 ? "NEW PERSONAL BEST" : "NEW PERSONAL BESTS", 80, y);
    y += 62;
    summary.bests.slice(0, 3).forEach((best) => {
      c.fillStyle = COLOURS.text;
      c.font = `600 44px ${FONT}`;
      c.fillText(fit(c, best.name, 560), 80, y);
      c.textAlign = "right";
      c.font = `800 48px ${FONT}`;
      c.fillText(best.text, W - 80, y);
      c.textAlign = "left";
      y += 64;
    });
    const heaviest = Math.max(0, ...summary.bests.map((b) => b.weight || 0));
    if (heaviest >= BAR && y < H - 150) drawBarbell(c, heaviest, 80, Math.min(H - 120, y + 70), W - 160);
  } else if (summary.names && summary.names.length) {
    c.fillStyle = COLOURS.muted;
    c.font = `500 38px ${FONT}`;
    summary.names.slice(0, 5).forEach((name) => {
      c.fillText(fit(c, `· ${name}`, W - 160), 80, y);
      y += 56;
    });
  }
  return canvas;
}

// Shares the picture (phones), or saves it (computers). Returns "shared", "saved" or "cancelled".
export async function shareSummary(title, date, summary) {
  const canvas = drawSummary(title, date, summary);
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
  const file = new File([blob], `gymtrack-${date}.png`, { type: "image/png" });
  try {
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      await navigator.share({ files: [file], title: `${title} · GymTrack` });
      return "shared";
    }
  } catch (error) {
    if (error.name === "AbortError") return "cancelled";
  }
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = file.name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  return "saved";
}
