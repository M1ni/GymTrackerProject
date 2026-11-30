"""Makes data/exercises.json, the exercise library, from free-exercise-db.

free-exercise-db (https://github.com/yuhonas/free-exercise-db) is public domain (Unlicense).
It has 800+ exercises, each with two photos (start and end) and step-by-step instructions.
We keep only what GymTrack uses, and leave out stretches and cardio.

Run it again to update the library:
    curl -L -o /tmp/fedb.json https://raw.githubusercontent.com/yuhonas/free-exercise-db/main/dist/exercises.json
    python3 data/make-exercises.py /tmp/fedb.json
"""
import json
import os
import sys

# Muscles grouped the way GymTrack shows them
GROUPS = {
    "chest": "Chest",
    "lats": "Back", "middle back": "Back", "lower back": "Back", "traps": "Back",
    "shoulders": "Shoulders", "neck": "Shoulders",
    "biceps": "Arms", "triceps": "Arms", "forearms": "Arms",
    "quadriceps": "Legs", "hamstrings": "Legs", "glutes": "Legs", "calves": "Legs",
    "adductors": "Legs", "abductors": "Legs",
    "abdominals": "Core",
}
SKIP_CATEGORIES = {"stretching", "cardio"}


def kind_of(row):
    """weights, bodyweight or timed, the kinds GymTrack's Log page uses"""
    if row.get("force") == "static" and row.get("equipment") in ("body only", None):
        return "timed"  # e.g. Plank
    if row.get("equipment") in ("body only", None):
        return "bodyweight"
    return "weights"


def main(source):
    rows = json.load(open(source, encoding="utf-8"))
    library = []
    for row in rows:
        if row.get("category") in SKIP_CATEGORIES or len(row.get("images", [])) < 2:
            continue
        primary = row.get("primaryMuscles") or []
        library.append({
            "id": row["id"],
            "name": row["name"],
            "group": GROUPS.get(primary[0], "Other") if primary else "Other",
            "muscles": primary + (row.get("secondaryMuscles") or []),
            "equipment": row.get("equipment") or "other",
            "level": row.get("level"),
            "kind": kind_of(row),
            "steps": row.get("instructions") or [],
            "images": row["images"][:2],
        })
    library.sort(key=lambda e: e["name"].lower())
    out = os.path.join(os.path.dirname(os.path.abspath(__file__)), "exercises.json")
    with open(out, "w", encoding="utf-8") as f:
        json.dump(library, f, ensure_ascii=False, separators=(",", ":"))
    print(f"{len(library)} exercises saved to {out}")


if __name__ == "__main__":
    main(sys.argv[1])
