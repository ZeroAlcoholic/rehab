import test from "node:test";
import assert from "node:assert/strict";
import { EXERCISES } from "../src/domain/catalog.js";
import { EXERCISE_GUIDE, exerciseGuide } from "../src/domain/exercise-guide.js";

test("every catalog exercise has feel, cues and mistakes; no orphan guide", () => {
  for (const exercise of EXERCISES) {
    const guide = exerciseGuide(exercise.id);
    assert.ok(guide, exercise.id);
    assert.ok(guide.feel.length > 1, exercise.id);
    assert.ok(guide.cues.length >= 2 && guide.mistakes.length >= 2, exercise.id);
    for (const line of [...guide.cues, ...guide.mistakes])
      assert.ok(line.length <= 30, `${exercise.id}: ${line}`);
  }
  const ids = new Set(EXERCISES.map((exercise) => exercise.id));
  assert.deepEqual(Object.keys(EXERCISE_GUIDE).filter((id) => !ids.has(id)), []);
  assert.equal(exerciseGuide("unknown"), null);
});
