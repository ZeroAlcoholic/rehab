import { EXERCISES } from "../domain/catalog.js";
import { exerciseGuide } from "../domain/exercise-guide.js";
import { BODY_REGIONS, MUSCLE_ROLES } from "../domain/muscles.js";
import { el } from "./dom.js";

const regionName = (id) => BODY_REGIONS.find((region) => region.id === id)?.name ?? id;

export function muscleSummary(exerciseId, { support = false } = {}) {
  const roles = MUSCLE_ROLES[exerciseId];
  if (!roles?.primary.length) return "";
  const helpers =
    support && roles.support.length
      ? ` · 協同 ${roles.support.map(regionName).join("、")}`
      : "";
  return `主練 ${roles.primary.map(regionName).join("、")}${helpers}`;
}

// Always visible: which muscles this trains and where it should be felt.
export function createMuscleLine(exerciseId) {
  const element = el("p", { class: "exercise-muscles" });
  function update(id) {
    const guide = exerciseGuide(id);
    const muscles = muscleSummary(id);
    // Native replaceChildren would print a null child as the text "null".
    element.replaceChildren(
      ...[
        muscles ? el("span", {}, muscles) : null,
        guide ? el("span", { class: "exercise-feel" }, `感覺在${guide.feel}`) : null,
      ].filter(Boolean),
    );
    element.hidden = !muscles && !guide;
  }
  update(exerciseId);
  return { element, update };
}

// The summary already states the first cue, so the key point needs no click.
export function createGuidePanel(exerciseId, { open = false } = {}) {
  const element = el("details", { class: "exercise-guide", open });
  function update(id) {
    const guide = exerciseGuide(id);
    element.hidden = !guide;
    if (!guide) {
      element.replaceChildren();
      return;
    }
    element.replaceChildren(
      el("summary", {}, el("strong", {}, "要點 "), guide.cues[0]),
      el(
        "div",
        { class: "exercise-guide-body" },
        muscleSummary(id, { support: true })
          ? el("p", { class: "guide-muscles" }, muscleSummary(id, { support: true }))
          : null,
        el("p", { class: "guide-heading" }, "這樣做"),
        el("ul", { class: "guide-cues" }, guide.cues.map((cue) => el("li", {}, cue))),
        el("p", { class: "guide-heading" }, "這樣算練錯"),
        el("ul", { class: "guide-mistakes" }, guide.mistakes.map((item) => el("li", {}, item))),
      ),
    );
  }
  update(exerciseId);
  return { element, update };
}

// Exercise picker grouped by the main body region, in body-map order.
export function exerciseSelect(value) {
  const order = (id) => {
    const index = BODY_REGIONS.findIndex((region) => region.id === id);
    return index < 0 ? BODY_REGIONS.length : index;
  };
  const sorted = [...EXERCISES].sort(
    (a, b) => order(MUSCLE_ROLES[a.id]?.primary[0]) - order(MUSCLE_ROLES[b.id]?.primary[0]),
  );
  const groups = new Map();
  for (const exercise of sorted) {
    const region = MUSCLE_ROLES[exercise.id]?.primary[0];
    const label = region ? regionName(region) : "平衡與其他";
    if (!groups.has(label)) groups.set(label, []);
    groups.get(label).push(exercise);
  }
  const node = el(
    "select",
    {},
    [...groups].map(([label, items]) =>
      el(
        "optgroup",
        { label },
        items.map((exercise) => el("option", { value: exercise.id }, exercise.name)),
      ),
    ),
  );
  node.value = value;
  return node;
}
