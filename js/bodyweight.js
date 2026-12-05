// Body weight: one number per day, e.g. 82.4 kg on 2026-12-04, kept at users/{uid}/bodyweight/{date}.
// The date is the document's name, so weighing yourself twice on one day keeps the newer number.
import { Database } from "./database.js";

export const MIN_BODY_WEIGHT = 20;
export const MAX_BODY_WEIGHT = 400;

export class BodyWeight {
  constructor(date, kg) {
    this.date = date;
    this.kg = kg;
  }

  // Every weigh-in, oldest first
  static async getAll(uid) {
    const rows = await Database.getAll(`users/${uid}/bodyweight`);
    return rows
      .filter((row) => row.date && row.kg)
      .map((row) => new BodyWeight(row.date, row.kg))
      .sort((a, b) => a.date.localeCompare(b.date));
  }

  // A message if the number cannot be right, or "" if it is fine
  static problem(date, kg) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return "Pick the date you weighed yourself.";
    if (!(kg >= MIN_BODY_WEIGHT && kg <= MAX_BODY_WEIGHT)) return `Your weight must be between ${MIN_BODY_WEIGHT} and ${MAX_BODY_WEIGHT} kg.`;
    return "";
  }

  static async save(uid, date, kg) {
    await Database.set(`users/${uid}/bodyweight/${date}`, { date, kg });
    return new BodyWeight(date, kg);
  }

  async delete(uid) {
    await Database.delete(`users/${uid}/bodyweight/${this.date}`);
  }
}
