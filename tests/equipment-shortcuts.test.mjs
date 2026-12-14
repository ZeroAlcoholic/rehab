import test from "node:test";
import assert from "node:assert/strict";
import { equipmentShortcuts } from "../src/domain/equipment-shortcuts.js";

const record = (recordId, date, exerciseId, machine, extra = {}) => ({
  kind: "training",
  recordId,
  createdAt: `${date}T12:00:00.000Z`,
  data: {
    date,
    exerciseId,
    machine,
    unit: "lb",
    sets: [{ load: 20, reps: 10 }],
    ...extra,
  },
});

test("equipment shortcuts keep one latest record per exact stream and put recent equipment first", () => {
  const result = equipmentShortcuts([
    record("old-a", "2026-09-01", "chest_press", "胸推 A"),
    record("new-a", "2026-09-17", "chest_press", "胸推 A"),
    record("row", "2026-09-16", "seated_row", "划船 A"),
    record("excluded", "2026-09-18", "lat_pulldown", "待核對", {
      analysisExcludedReason: "資料待核對",
    }),
    record("reviewed", "2026-09-18", "leg_extension", "器材待核對", {
      review: { machine: "型號待核對" },
    }),
    record("load-reviewed", "2026-09-18", "leg_curl", "重量待核對", {
      review: { load: "重量待核對" },
    }),
    { kind: "inbody", recordId: "body", data: { date: "2026-09-18" } },
  ]);
  // An unchecked machine name stays reachable; unchecked numbers do not.
  assert.deepEqual(
    result.map(({ record }) => record.recordId),
    ["reviewed", "new-a", "row"],
  );
});

test("same-day equipment order is stable by exercise catalog then machine", () => {
  const result = equipmentShortcuts([
    record("row", "2026-09-17", "seated_row", "划船 A"),
    record("press-b", "2026-09-17", "chest_press", "胸推 B"),
    record("press-a", "2026-09-17", "chest_press", "胸推 A"),
  ]);
  assert.deepEqual(
    result.map(({ record }) => record.recordId),
    ["press-a", "press-b", "row"],
  );
});

test("recording again today does not reorder the shortcut list", () => {
  const history = [
    record("pull", "2026-09-17", "assisted_pull_up", "輔助機"),
    record("abduction", "2026-09-16", "hip_abduction", "外展機"),
    record("press", "2026-09-15", "chest_press", "胸推 A"),
  ];
  const before = equipmentShortcuts(history, "2026-10-10").map((s) => s.id);
  // The third card is used again during today's session.
  const after = equipmentShortcuts(
    [...history, record("press-today", "2026-10-10", "chest_press", "胸推 A")],
    "2026-10-10",
  ).map((s) => s.id);
  assert.deepEqual(after, before);
});

test("equipment first used today ranks after equipment with earlier sessions", () => {
  const result = equipmentShortcuts(
    [
      record("press", "2026-09-15", "chest_press", "胸推 A"),
      record("row-today", "2026-10-10", "seated_row", "划船 A"),
    ],
    "2026-10-10",
  );
  assert.deepEqual(
    result.map(({ record }) => record.recordId),
    ["press", "row-today"],
  );
});

test("the card still shows the most recent session even when ranking ignores today", () => {
  const result = equipmentShortcuts(
    [
      record("press", "2026-09-15", "chest_press", "胸推 A"),
      record("press-today", "2026-10-10", "chest_press", "胸推 A"),
    ],
    "2026-10-10",
  );
  assert.equal(result[0].record.recordId, "press-today");
});
