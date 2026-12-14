import { EXERCISES } from "./catalog.js";
import { compareRecordOrder } from "./records.js";
import { trainingStreamId } from "./training-streams.js";

// Double progression: stay on one load until every set reaches the top of the
// rep range, then add the smallest step. Recorded pain or poor technique holds.
export const REP_RANGES = Object.freeze(
  [
    { id: "5-8", low: 5, high: 8 },
    { id: "8-12", low: 8, high: 12 },
    { id: "12-15", low: 12, high: 15 },
    { id: "15-20", low: 15, high: 20 },
  ].map(Object.freeze),
);

export function loadStep(unit) {
  return unit === "lb" ? 5 : 2.5;
}

const metricOf = (exerciseId) =>
  EXERCISES.find((exercise) => exercise.id === exerciseId)?.metric ?? null;
// Bests and progress need fully checked records. A target only needs trusted
// numbers: an unchecked machine name or posture does not change the loads.
const usable = (data) =>
  !data.analysisExcludedReason && !Object.keys(data.review ?? {}).length;
export const NUMBER_REVIEW_FIELDS = Object.freeze(["load", "unit", "sets"]);
export const numbersTrusted = (data) =>
  !data.analysisExcludedReason &&
  !NUMBER_REVIEW_FIELDS.some((field) => data.review?.[field]);
const round = (value) => Math.round(value * 100) / 100;

// Same exercise, machine, unit, load basis and posture: only these compare.
const sameCondition = (a, b) =>
  trainingStreamId(a) === trainingStreamId(b) &&
  (a.loadBasis ?? "") === (b.loadBasis ?? "") &&
  (a.posture ?? "") === (b.posture ?? "");

// Sessions under the same condition as `data`, oldest first. `until` keeps
// records up to and including that record; `exclude` drops one record id.
// Records with excluded or unchecked numbers are left out, and such an `until`
// record yields no history, so no target borrows an older session.
export function streamHistory(records, data, { until = null, exclude = null } = {}) {
  if (until && !numbersTrusted(until.data)) return [];
  return records
    .filter(
      (item) =>
        item.kind === "training" &&
        item.recordId !== exclude &&
        numbersTrusted(item.data) &&
        sameCondition(item.data, data) &&
        (!until || compareRecordOrder(item, until) <= 0),
    )
    .sort(compareRecordOrder)
    .map((item) => item.data);
}

// A chosen range wins; otherwise the range is read from the best reps of the
// last few sessions, so a fresh heavier load (fewer reps) keeps its range.
// 8–12 claims its whole span: a first 3×8 is the start of 8–12, not the top
// of 5–8, so it does not trigger a load increase.
export function repRange(history, chosenId = null) {
  const chosen = REP_RANGES.find((range) => range.id === chosenId);
  if (chosen) return { ...chosen, inferred: false };
  const best = Math.max(
    0,
    ...history.slice(-4).flatMap((data) => data.sets.map((set) => set.reps ?? 0)),
  );
  const id = best < 8 ? "5-8" : best <= 12 ? "8-12" : best <= 15 ? "12-15" : "15-20";
  return { ...REP_RANGES.find((range) => range.id === (best ? id : "8-12")), inferred: true };
}

const NONE = Object.freeze({ kind: "none", targets: null, title: "", detail: "" });

export function suggestNext(history, { rangeId = null } = {}) {
  const last = history.at(-1);
  if (!last || !numbersTrusted(last) || last.exerciseId === "abdominal_bracing")
    return NONE;
  const metric = metricOf(last.exerciseId);
  if (!metric || !last.sets.length) return NONE;
  const range = repRange(history, rangeId);
  const same = last.sets.map((set) => ({ load: set.load, reps: set.reps }));
  const base = { range, metric, unit: last.unit };
  if (last.pain === "significant")
    return {
      ...base,
      kind: "rest",
      targets: null,
      title: "上次明顯疼痛",
      detail: "先降重或換動作。",
    };
  if (
    last.pain === "mild" ||
    ["compensation", "failed"].includes(last.technique)
  )
    return {
      ...base,
      kind: "hold",
      targets: same,
      title: "維持上次重量與次數",
      detail: "上次有不適或代償，先做到穩定。",
    };
  const allTop = last.sets.every((set) => set.reps >= range.high);
  if (!allTop)
    return {
      ...base,
      kind: "reps",
      targets: last.sets.map((set) => ({
        load: set.load,
        // Never below what was already done, even under a lower chosen range.
        reps: Math.max(set.reps, Math.min(range.high, set.reps + 1)),
      })),
      title: "同重量，每組多 1 次",
      detail: `每組都做到 ${range.high} 次，下次就加重。`,
    };
  if (metric === "bodyweight")
    return {
      ...base,
      kind: "hold",
      targets: same,
      title: `已達 ${range.high} 次上限`,
      detail: "可增加一組，或改用較難的動作變化。",
    };
  const step = loadStep(last.unit) * (metric === "assistance" ? -1 : 1);
  if (metric === "assistance" && last.sets.every((set) => set.load <= 0))
    return {
      ...base,
      kind: "hold",
      targets: same,
      title: "已不需要輔助",
      detail: "可增加次數或組數，或改用無輔助版本。",
    };
  const targets = last.sets.map((set) => ({
    load: Math.max(0, round(set.load + step)),
    reps: range.low,
  }));
  const uniform = last.sets.every((set) => set.load === last.sets[0].load);
  return {
    ...base,
    kind: "load",
    targets,
    title: uniform
      ? `${metric === "assistance" ? "減輔助" : "加重"}：${last.sets[0].load} → ${targets[0].load} ${last.unit}`
      : `每組${metric === "assistance" ? "減少輔助" : "加"} ${Math.abs(step)} ${last.unit}`,
    detail: `上次每組都達 ${range.high} 次；今天每組先求 ${range.low} 次以上。`,
  };
}

// Best set: heaviest load (least assistance), then most reps at that load.
export function compareSets(a, b, metric) {
  if (metric === "bodyweight") return a.reps - b.reps;
  const load = metric === "assistance" ? b.load - a.load : a.load - b.load;
  return load || a.reps - b.reps;
}

export function topSet(data) {
  const metric = metricOf(data.exerciseId);
  return data.sets.reduce(
    (best, set) => (!best || compareSets(set, best, metric) > 0 ? set : best),
    null,
  );
}

// First, latest and best top sets of one stream; raw values only, no estimate.
export function streamProgress(sessions) {
  const usableData = sessions.map((record) => record.data ?? record).filter(usable);
  if (!usableData.length) return null;
  // Raw loads are comparable only under the latest session's condition.
  const data = usableData.filter((item) => sameCondition(item, usableData.at(-1)));
  const metric = metricOf(data[0].exerciseId);
  const entry = (item) => ({ date: item.date, set: topSet(item) });
  const best = data.reduce((winner, item) =>
    compareSets(topSet(item), topSet(winner), metric) >= 0 ? item : winner,
  );
  const first = entry(data[0]),
    latest = entry(data.at(-1));
  const change =
    metric === "bodyweight" || data.length < 2
      ? null
      : round(
          (latest.set.load - first.set.load) * (metric === "assistance" ? -1 : 1),
        );
  return {
    metric,
    unit: data[0].unit,
    count: data.length,
    first,
    latest,
    best: entry(best),
    change,
  };
}

// True only when an earlier usable session exists and this one beats them all.
export function isNewBest(history, data) {
  const metric = metricOf(data.exerciseId);
  if (!metric || !usable(data) || !data.sets.length) return false;
  const earlier = history.filter((item) => usable(item) && sameCondition(item, data));
  if (!earlier.length) return false;
  const top = topSet(data);
  return earlier.every((item) => compareSets(top, topSet(item), metric) > 0);
}
