import test from "node:test";
import assert from "node:assert/strict";
import {
  suggestNext,
  repRange,
  streamProgress,
  streamHistory,
  isNewBest,
  topSet,
} from "../src/domain/progression.js";

const session = (reps, load = 30, extra = {}) => ({
  date: "2026-12-01",
  exerciseId: "chest_press",
  machine: "測試胸推",
  unit: "kg",
  sets: reps.map((r) => ({ load, reps: r })),
  pain: "none",
  technique: "stable",
  note: "",
  ...extra,
});

test("adds the smallest load step only when every set reaches the top cleanly", () => {
  const result = suggestNext([session([12, 12, 12])], { rangeId: "8-12" });
  assert.equal(result.kind, "load");
  assert.deepEqual(result.targets, [
    { load: 32.5, reps: 8 },
    { load: 32.5, reps: 8 },
    { load: 32.5, reps: 8 },
  ]);
  assert.match(result.title, /30 → 32.5 kg/);
  const lb = suggestNext([session([12, 12], 50, { unit: "lb" })], { rangeId: "8-12" });
  assert.equal(lb.targets[0].load, 55);
});

test("asks for one more rep per set below the top, capped at the range", () => {
  const result = suggestNext([session([12, 10, 9])], { rangeId: "8-12" });
  assert.equal(result.kind, "reps");
  assert.deepEqual(
    result.targets.map((t) => [t.load, t.reps]),
    [[30, 12], [30, 11], [30, 10]],
  );
});

test("never suggests more load after reported pain, compensation or failure", () => {
  assert.equal(suggestNext([session([12, 12], 30, { pain: "significant" })]).kind, "rest");
  assert.equal(suggestNext([session([12, 12], 30, { pain: "significant" })]).targets, null);
  for (const extra of [
    { pain: "mild" },
    { technique: "compensation" },
    { technique: "failed" },
  ]) {
    const result = suggestNext([session([12, 12], 30, extra)], { rangeId: "8-12" });
    assert.equal(result.kind, "hold", JSON.stringify(extra));
    assert.ok(result.targets.every((t) => t.load === 30));
  }
  // An unrecorded feeling is not a problem: the load step still applies.
  assert.equal(
    suggestNext([session([12, 12], 30, { pain: "unknown", technique: "unknown" })], { rangeId: "8-12" }).kind,
    "load",
  );
  assert.equal(
    suggestNext([session([10, 9], 30, { pain: "unknown", technique: "unknown" })]).kind,
    "reps",
  );
});

test("assistance progresses by removing assistance and stops at zero", () => {
  const assisted = (load) =>
    session([12, 12], load, { exerciseId: "assisted_pull_up", machine: "輔助引體" });
  const result = suggestNext([assisted(20)], { rangeId: "8-12" });
  assert.equal(result.kind, "load");
  assert.equal(result.targets[0].load, 17.5);
  assert.match(result.title, /減輔助/);
  assert.equal(suggestNext([assisted(0)], { rangeId: "8-12" }).kind, "hold");
});

test("excluded, unchecked and breathing records give no target", () => {
  assert.equal(suggestNext([]).kind, "none");
  assert.equal(suggestNext([session([12], 30, { analysisExcludedReason: "暖身" })]).kind, "none");
  assert.equal(suggestNext([session([12], 30, { review: { load: "待核對" } })]).kind, "none");
  // An unchecked machine name keeps the target but never counts as a best.
  const machineReviewed = session([10, 9], 30, { review: { machine: "型號待核對" } });
  assert.equal(suggestNext([machineReviewed]).kind, "reps");
  assert.equal(isNewBest([session([8], 30)], machineReviewed), false);
  assert.equal(streamProgress([machineReviewed]), null);
  assert.equal(
    suggestNext([session([12], null, { exerciseId: "abdominal_bracing" })]).kind,
    "none",
  );
});

test("inferred range follows recent best reps so a new heavier load keeps it", () => {
  assert.equal(repRange([session([12, 11]), session([8, 7], 32.5)]).id, "8-12");
  assert.equal(repRange([session([6, 6])]).id, "5-8");
  assert.equal(repRange([session([8, 8, 8])]).id, "8-12");
  assert.equal(suggestNext([session([8, 8, 8])]).kind, "reps");
  assert.equal(repRange([session([13])]).id, "12-15");
  assert.equal(repRange([session([20, 18])]).id, "15-20");
  assert.equal(repRange([session([30])]).id, "15-20");
  // A lower chosen range never asks for fewer reps than were done.
  assert.deepEqual(
    suggestNext([session([10, 10, 6])], { rangeId: "5-8" }).targets.map((t) => t.reps),
    [10, 10, 7],
  );
  assert.equal(repRange([]).id, "8-12");
  assert.equal(repRange([session([6])], "12-15").inferred, false);
  assert.equal(repRange([session([6])], "bogus").id, "5-8");
});

test("progress reports raw first, latest and best top sets", () => {
  const progress = streamProgress([
    session([10, 9], 30),
    session([11, 8], 35, { date: "2026-12-05" }),
    session([12, 10], 32.5, { date: "2026-12-09" }),
  ]);
  assert.equal(progress.count, 3);
  assert.deepEqual(progress.first.set, { load: 30, reps: 10 });
  assert.deepEqual(progress.best, { date: "2026-12-05", set: { load: 35, reps: 11 } });
  assert.equal(progress.change, 2.5);
  assert.equal(streamProgress([session([10], 30, { review: { sets: "x" } })]), null);
  assert.deepEqual(topSet(session([10, 12], 30)), { load: 30, reps: 12 });
});

test("new best needs an earlier session and must beat every earlier top set", () => {
  const earlier = [session([10, 9], 30), session([8], 32.5)];
  assert.equal(isNewBest(earlier, session([9], 32.5)), true);
  assert.equal(isNewBest(earlier, session([8], 32.5)), false);
  assert.equal(isNewBest(earlier, session([12], 30)), false);
  assert.equal(isNewBest([], session([12], 50)), false);
  assert.equal(isNewBest(earlier, session([12], 50, { analysisExcludedReason: "暖身" })), false);
});

test("stream history keeps same machine and unit, oldest first, up to the record", () => {
  const record = (date, extra = {}, id = date) => ({
    kind: "training",
    recordId: id,
    createdAt: date,
    data: session([10], 30, { date, ...extra }),
  });
  const records = [
    record("2026-12-05"),
    record("2026-12-01"),
    record("2026-12-03", { machine: "別台" }),
    record("2026-12-04", { unit: "lb" }),
    record("2026-12-06", { analysisExcludedReason: "暖身" }),
    record("2026-12-09"),
  ];
  assert.deepEqual(
    streamHistory(records, records[0].data, { until: records[0] }).map((d) => d.date),
    ["2026-12-01", "2026-12-05"],
  );
  assert.deepEqual(
    streamHistory(records, records[0].data, { exclude: "2026-12-09" }).map((d) => d.date),
    ["2026-12-01", "2026-12-05"],
  );
  assert.equal(streamHistory(records, records[0].data).length, 3);
  // An unchecked latest record must not borrow an older session's target.
  const flagged = record("2026-12-10", { review: { load: "待核對" } });
  assert.deepEqual(streamHistory([...records, flagged], flagged.data, { until: flagged }), []);
  assert.equal(suggestNext(streamHistory([...records, flagged], flagged.data, { until: flagged })).kind, "none");
  // Plates-only and total-load records never mix.
  const plates = record("2026-12-11", { loadBasis: "added_plates" });
  assert.deepEqual(streamHistory([...records, plates], plates.data).map((d) => d.date), ["2026-12-11"]);
  assert.equal(isNewBest(streamHistory(records, records[0].data), plates.data), false);
});
