import { el, button, numberInput } from "./dom.js";
import { createStepper } from "./training-controls.js";

const loadText = (load, unit, metric) =>
  load === null ? "自體重量" : `${metric === "assistance" ? "輔助 " : ""}${load} ${unit}`;

// Column captions are shown once; each input still carries its own label.
export function setColumns(loadLabel, metric) {
  return el(
    "div",
    { class: `set-columns${metric === "bodyweight" ? " bodyweight" : ""}`, "aria-hidden": "true" },
    el("span", { class: "field" }, loadLabel),
    el("span", {}, "次數"),
  );
}

// One set on two short lines: reference and quick fills, then load and reps.
export function setRow({
  index,
  set,
  metric,
  loadLabel,
  unit,
  loadStep,
  previous,
  previousUnit,
  target,
  canRemove,
  onRemove,
  onTarget,
}) {
  const n = index + 1;
  const load = numberInput(set.load, {
    "data-load": "",
    "aria-label": `第 ${n} 組重量`,
    enterkeyhint: "next",
    required: metric !== "bodyweight",
    disabled: metric === "bodyweight",
  });
  const reps = numberInput(set.reps, {
    "data-reps": "",
    "aria-label": `第 ${n} 組次數`,
    required: true,
    min: 1,
    step: 1,
    inputmode: "numeric",
    enterkeyhint: "next",
    placeholder: target ? String(target.reps) : previous ? String(previous.reps) : "",
  });
  const fill = (value) => {
    reps.value = value;
    reps.dispatchEvent(new Event("input", { bubbles: true }));
  };
  const loadControl =
    metric === "bodyweight"
      ? el("span", { class: "set-bodyweight" }, load, "自重")
      : createStepper(load, load, {
          step: loadStep,
          min: 0,
          fallback: target?.load ?? previous?.load ?? 0,
          minusLabel: `第 ${n} 組減 ${loadStep} ${unit}`,
          plusLabel: `第 ${n} 組加 ${loadStep} ${unit}`,
        });
  if (metric !== "bodyweight") loadControl.dataset.caption = loadLabel;
  const repsControl = createStepper(reps, reps, {
    step: 1,
    min: 1,
    fallback: previous?.reps ?? target?.reps ?? 0,
    minusLabel: `第 ${n} 組減 1 次`,
    plusLabel: `第 ${n} 組加 1 次`,
  });
  repsControl.dataset.caption = "次數";
  const targetLoadDiffers =
    target && metric !== "bodyweight" && target.load !== set.load;
  return el(
    "div",
    { class: "set-row", "data-set-index": index },
    el(
      "div",
      { class: "set-head" },
      el("span", { class: "set-number" }, String(n).padStart(2, "0")),
      previous
        ? el(
            "span",
            { class: "set-reference" },
            button(
              `前次 ${loadText(previous.load, previousUnit, metric)} × ${previous.reps}`,
              () => fill(previous.reps),
              { class: "quiet set-previous", "aria-label": `第 ${n} 組同前次 ${previous.reps} 次` },
            ),
          )
        : null,
      target
        ? button(
            targetLoadDiffers ? `✓ ${target.load}×${target.reps}` : `✓ 目標 ${target.reps}`,
            () => {
              if (metric !== "bodyweight" && target.load !== null) {
                load.value = String(target.load);
                load.dispatchEvent(new Event("input", { bubbles: true }));
              }
              fill(target.reps);
              onTarget?.(index);
            },
            {
              class: "secondary set-target",
              "aria-label": `第 ${n} 組完成目標 ${targetLoadDiffers ? `${target.load} ${unit} ` : ""}${target.reps} 次`,
            },
          )
        : null,
      button("✕", onRemove, {
        class: "quiet set-remove",
        disabled: !canRemove,
        "aria-label": `移除第 ${n} 組`,
      }),
    ),
    el("div", { class: "set-controls" }, loadControl, repsControl),
  );
}
