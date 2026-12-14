import { REP_RANGES } from "../domain/progression.js";
import { el, select } from "./dom.js";

export function targetSummary(suggestion) {
  if (!suggestion.targets) return "";
  const loads = new Set(suggestion.targets.map((t) => t.load));
  const reps = suggestion.targets.map((t) => t.reps).join(" · ");
  if (suggestion.metric === "bodyweight") return `每組 ${reps} 次`;
  const prefix = suggestion.metric === "assistance" ? "輔助 " : "";
  return loads.size === 1
    ? `${prefix}${suggestion.targets[0].load} ${suggestion.unit} × ${reps}`
    : suggestion.targets.map((t) => `${prefix}${t.load}×${t.reps}`).join(" · ");
}

// Today's target from the last comparable session; the user picks the range.
export function createTargetCard({ onRangeChange }) {
  const element = el("section", { class: "target-card", "aria-label": "今日目標" });
  function update(suggestion) {
    if (suggestion.kind === "none") {
      element.hidden = true;
      element.replaceChildren();
      return;
    }
    element.hidden = false;
    element.dataset.kind = suggestion.kind;
    const range = select(
      REP_RANGES.map((item) => [item.id, `${item.low}–${item.high} 次`]),
      suggestion.range.id,
      { class: "range-select", "aria-label": "目標次數範圍" },
    );
    range.addEventListener("change", () => onRangeChange(range.value));
    const children = [
      el("span", { class: "target-eyebrow" }, "今日目標"),
      el("strong", { class: "target-title" }, suggestion.title),
      suggestion.targets
        ? el("p", { class: "target-sets" }, targetSummary(suggestion))
        : null,
      el("p", { class: "target-detail" }, suggestion.detail),
      el(
        "label",
        { class: "range-line" },
        el("span", {}, "次數範圍"),
        range,
      ),
    ];
    element.replaceChildren(...children.filter(Boolean));
  }
  return { element, update };
}
