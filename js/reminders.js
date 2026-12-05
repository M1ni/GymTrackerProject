// Reminders for the training days: a calendar file (.ics) with a repeating event for each day of
// the plan, and an alert 30 minutes before. Phones and computers open it in their calendar app,
// so the reminders work even when GymTrack is closed.
import { addDays, weekday } from "./format.js";

const BYDAY = { Mon: "MO", Tue: "TU", Wed: "WE", Thu: "TH", Fri: "FR", Sat: "SA", Sun: "SU" };

// Text in a calendar file: commas, semicolons and new lines are written with a backslash
function text(value) {
  return String(value).replace(/\\/g, "\\\\").replace(/([,;])/g, "\\$1").replace(/\n/g, "\\n");
}

// Long lines are folded at 74 characters, as the calendar format asks
function fold(line) {
  const parts = [];
  for (let i = 0; i < line.length; i += 74) parts.push((i ? " " : "") + line.slice(i, i + 74));
  return parts.join("\r\n");
}

const stamp = (date, time) => `${date.replace(/-/g, "")}T${time.replace(":", "")}00`;

// plan: a TrainingPlan; time: "18:00"; today: "YYYY-MM-DD". Returns the file's text.
export function calendarFile(plan, time, today) {
  const now = new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d+/, "");
  const events = plan.schedule.map((day, i) => {
    let first;
    let rule;
    if (plan.every) {
      // A rotation: workout i is every (every × number of workouts) days, starting i × every days in
      first = addDays(plan.start || today, i * plan.every);
      rule = `FREQ=DAILY;INTERVAL=${plan.every * plan.schedule.length}`;
    } else {
      first = today;
      while (weekday(first) !== day.day) first = addDays(first, 1);
      rule = `FREQ=WEEKLY;BYDAY=${BYDAY[day.day]}`;
    }
    const title = `GymTrack: Day ${i + 1} · ${day.title}`;
    const list = day.exercises.map(([name, target]) => `${name}: ${target}`).join("\n");
    return [
      "BEGIN:VEVENT",
      `UID:gymtrack-${plan.id || `${plan.goal}-${plan.level}-${plan.daysPerWeek}`.replace(/\s+/g, "-").toLowerCase()}-${i}@gymtrack`,
      `DTSTAMP:${now}`,
      `DTSTART:${stamp(first, time)}`,
      "DURATION:PT1H",
      `RRULE:${rule}`,
      `SUMMARY:${text(title)}`,
      `DESCRIPTION:${text(`${plan.name || ""}\n\n${list}`.trim())}`,
      "BEGIN:VALARM",
      "ACTION:DISPLAY",
      `DESCRIPTION:${text(title)}`,
      "TRIGGER:-PT30M",
      "END:VALARM",
      "END:VEVENT"
    ];
  });
  return ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//GymTrack//Training plan//EN", "CALSCALE:GREGORIAN", ...events.flat(), "END:VCALENDAR"]
    .map(fold).join("\r\n") + "\r\n";
}

// Hands the file to the browser to save or open
export function downloadCalendar(plan, time, today) {
  const blob = new Blob([calendarFile(plan, time, today)], { type: "text/calendar;charset=utf-8" });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = "gymtrack-training-days.ics";
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}
