import { EXERCISES } from "./catalog.js";
import { compareRecordOrder } from "./records.js";
import { trainingStreamId } from "./training-streams.js";
import { numbersTrusted } from "./progression.js";

const exerciseOrder = new Map(
  EXERCISES.map((exercise, index) => [exercise.id, index]),
);

// `today` keeps the running session from reordering the list: a set recorded
// now updates its card but not its rank, so the next machine stays put.
export function equipmentShortcuts(records, today = null) {
  const latest = new Map();
  const earlier = new Map();
  for (const record of records) {
    if (
      record.kind !== "training" ||
      // Unchecked numbers cannot be prefilled; an unchecked machine name can,
      // and the copy keeps its review mark.
      !numbersTrusted(record.data) ||
      !record.data.machine
    )
      continue;
    const id = trainingStreamId(record.data);
    const current = latest.get(id);
    if (!current || compareRecordOrder(current, record) < 0)
      latest.set(id, record);
    if (today && record.data.date < today) {
      const previous = earlier.get(id);
      if (!previous || compareRecordOrder(previous, record) < 0)
        earlier.set(id, record);
    }
  }
  return [...latest.entries()]
    .map(([id, record]) => {
      const exercise = EXERCISES.find(
        (item) => item.id === record.data.exerciseId,
      );
      return {
        id,
        name: exercise.name,
        metric: exercise.metric,
        machine: record.data.machine,
        unit: record.data.unit,
        record,
        // Ranked by the last session before today; null when first used today.
        rank: today ? (earlier.get(id) ?? null) : record,
      };
    })
    .sort((left, right) => {
      if (Boolean(left.rank) !== Boolean(right.rank)) return left.rank ? -1 : 1;
      const recency =
        left.rank && right.rank
          ? right.rank.data.date.localeCompare(left.rank.data.date) ||
            (right.rank.data.time ?? "").localeCompare(
              left.rank.data.time ?? "",
            ) ||
            (right.rank.createdAt ?? "").localeCompare(left.rank.createdAt ?? "")
          : 0;
      return (
        recency ||
        exerciseOrder.get(left.record.data.exerciseId) -
          exerciseOrder.get(right.record.data.exerciseId) ||
        left.machine.localeCompare(right.machine, "zh-Hant")
      );
    });
}
