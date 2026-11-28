import test from "node:test";
import assert from "node:assert/strict";
import {
  readTrainingDraft,
  saveTrainingDraft,
  clearTrainingDraft,
} from "../src/storage/draft.js";
import { analyzeRehab } from "../src/domain/rehab-analysis.js";
import {
  adjustNumber,
  weightStep,
  collectSuggestions,
} from "../src/ui/training-controls.js";

function withMockLocalStorage(fn) {
  const map = new Map();
  const prev = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: {
      getItem: (k) => (map.has(k) ? map.get(k) : null),
      setItem: (k, v) => map.set(k, String(v)),
      removeItem: (k) => map.delete(k),
    },
  });
  try {
    return fn(map);
  } finally {
    if (prev) Object.defineProperty(globalThis, "localStorage", prev);
    else delete globalThis.localStorage;
  }
}

test("training draft persists, recovers, clears, and discards corrupt JSON safely", () => {
  withMockLocalStorage((map) => {
    assert.equal(readTrainingDraft(), null);
    const saved = saveTrainingDraft({
      data: {
        date: "2026-11-28",
        exerciseId: "chest_press",
        machine: "A 館胸推 02",
        unit: "kg",
        sets: [{ load: 40, reps: 12 }],
      },
      quick: true,
      repeating: true,
    });
    assert.equal(saved, true);
    const loaded = readTrainingDraft();
    assert.equal(loaded.data.machine, "A 館胸推 02");
    assert.equal(loaded.quick, true);

    clearTrainingDraft();
    assert.equal(readTrainingDraft(), null);

    map.set("rehab-training-draft-v1", "{bad-json");
    assert.equal(readTrainingDraft(), null);
    assert.equal(map.has("rehab-training-draft-v1"), false);

    map.set("rehab-training-draft-v1", JSON.stringify({ version: 99, data: {} }));
    assert.equal(readTrainingDraft(), null);
  });
});

test("rehab analysis pairs symptom with prior 24h non-excluded training without causal inference", () => {
  const records = [
    {
      recordId: "t-old",
      eventId: "t-old",
      kind: "training",
      data: {
        date: "2026-11-25",
        exerciseId: "leg_press",
        machine: "腿推 1",
        unit: "kg",
        sets: [{ load: 80, reps: 10 }],
        pain: "none",
        technique: "stable",
        note: "",
      },
    },
    {
      recordId: "t-prev",
      eventId: "t-prev",
      kind: "training",
      data: {
        date: "2026-11-27",
        time: "19:00",
        exerciseId: "v_squat",
        machine: "V-Squat A",
        unit: "kg",
        sets: [
          { load: 40, reps: 10 },
          { load: 50, reps: 8 },
        ],
        pain: "none",
        technique: "stable",
        note: "",
      },
    },
    {
      recordId: "t-warmup",
      eventId: "t-warmup",
      kind: "training",
      data: {
        date: "2026-11-27",
        exerciseId: "squat",
        machine: "",
        unit: "kg",
        sets: [{ load: null, reps: 10 }],
        pain: "none",
        technique: "stable",
        note: "",
        analysisExcludedReason: "暖身",
      },
    },
    {
      recordId: "t-same-early",
      eventId: "t-same-early",
      kind: "training",
      data: {
        date: "2026-11-28",
        time: "08:30",
        exerciseId: "chest_press",
        machine: "胸推 2",
        unit: "kg",
        sets: [{ load: 35, reps: 12 }],
        pain: "none",
        technique: "stable",
        note: "",
      },
    },
    {
      recordId: "t-same-late",
      eventId: "t-same-late",
      kind: "training",
      data: {
        date: "2026-11-28",
        time: "20:00",
        exerciseId: "lat_pulldown",
        machine: "下拉 1",
        unit: "kg",
        sets: [{ load: 45, reps: 10 }],
        pain: "none",
        technique: "stable",
        note: "",
      },
    },
    {
      recordId: "s-1",
      eventId: "s-1",
      kind: "rehab",
      data: {
        type: "symptom",
        date: "2026-11-28",
        time: "10:00",
        locations: ["right_lumbar"],
        score: 3,
        activity: "",
        training: "",
        qualities: [],
        radiation: "unknown",
        numbness: "unknown",
        weakness: "unknown",
        deviation: "unknown",
        direction: "unknown",
        triggers: [],
        recovery: "",
        nextDay: "unknown",
        note: "",
        redFlags: {
          bladder_bowel: "unknown",
          saddle: "unknown",
          bilateral_legs: "unknown",
          sudden_weakness: "unknown",
          fever: "unknown",
          chest_breathing: "unknown",
        },
      },
    },
  ];
  const result = analyzeRehab(records);
  assert.deepEqual(
    result.latestRecentTraining.map((item) => item.recordId),
    ["t-prev", "t-same-early"],
  );
  assert.equal(result.latestRecentTraining[0].maxLoad, 50);
  assert.equal(result.latestRecentTraining[0].setCount, 2);
});

test("stepper math and suggestion collector stay bounded and deduplicated", () => {
  assert.equal(weightStep("kg"), 2.5);
  assert.equal(weightStep("lb"), 5);
  assert.equal(adjustNumber("40", 2.5, { min: 0 }), 42.5);
  assert.equal(adjustNumber("1", -2.5, { min: 0 }), 0);
  assert.equal(adjustNumber("", 1, { min: 1, fallback: 10 }), 11);

  const suggestions = collectSuggestions([
    {
      kind: "training",
      data: { machine: "胸推 01", posture: "座椅 4" },
    },
    {
      kind: "training",
      data: { machine: "胸推 01", posture: "座椅 4" },
    },
    {
      kind: "inbody",
      data: {
        measurementContext: { device: "A 館 InBody 270", conditions: "空腹晨量" },
      },
    },
  ]);
  assert.deepEqual(suggestions.machines, ["胸推 01"]);
  assert.deepEqual(suggestions.postures, ["座椅 4"]);
  assert.deepEqual(suggestions.inbodyDevices, ["A 館 InBody 270"]);
  assert.deepEqual(suggestions.lastInbodyContext, {
    device: "A 館 InBody 270",
    conditions: "空腹晨量",
  });
});
