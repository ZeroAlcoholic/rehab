import { NUMBER_REVIEW_FIELDS } from "./progression.js";

// A new workout can reuse a setup, never an old observation or provenance.
export function repeatTraining(data, date) {
  const result = {
    date, exerciseId: data.exerciseId, machine: data.machine, unit: data.unit,
    sets: data.sets.map(s => ({...s})),
    pain: "unknown", technique: "unknown", note: "",
  };
  for (const key of ["loadBasis", "posture"])
    if (data[key] !== undefined) result[key] = data[key];
  // Copied uncertain loads/units/sets remain uncertain until explicitly
  // checked. The machine and posture are seen again in this session, so their
  // marks are not copied; copying them would keep every later record unchecked.
  const review = Object.fromEntries(
    Object.entries(data.review ?? {}).filter(([field]) => NUMBER_REVIEW_FIELDS.includes(field)),
  );
  if (Object.keys(review).length) result.review = review;
  return result;
}

export function startFromEquipment(data, date) {
  const result = repeatTraining(data, date);
  result.sets = result.sets.map((set) => ({ ...set, reps: null }));
  return result;
}
