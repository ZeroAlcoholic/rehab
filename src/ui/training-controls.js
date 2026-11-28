import { el, button } from "./dom.js";
import { machineDisplayName, displayRecordText } from "./record-text.js";

export function weightStep(unit) {
  return unit === "lb" ? 5 : 2.5;
}

export function adjustNumber(current, delta, { min = 0, fallback = 0 } = {}) {
  const base =
    current === "" || current === null || current === undefined || Number.isNaN(Number(current))
      ? fallback
      : Number(current);
  const next = Math.round((base + delta) * 100) / 100;
  return Math.max(min, next);
}

export function createStepper(fieldNode, input, { step, min = 0, fallback = 0, minusLabel, plusLabel, disabled = false }) {
  const apply = (delta) => {
    if (input.disabled) return;
    const next = adjustNumber(input.value, delta, { min, fallback });
    input.value = String(next);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  };
  const minus = button("−", () => apply(-step), {
    class: "secondary stepper-btn",
    disabled,
    "aria-label": minusLabel,
  });
  const plus = button("＋", () => apply(step), {
    class: "secondary stepper-btn",
    disabled,
    "aria-label": plusLabel,
  });
  return el("div", { class: "stepper" }, minus, fieldNode, plus);
}

export function createQuickFeeling({ pain, technique, observations }) {
  const smooth = button("無痛且穩定", () => {
    const active = pain.value === "none" && technique.value === "stable";
    pain.value = active ? "unknown" : "none";
    technique.value = active ? "unknown" : "stable";
    pain.dispatchEvent(new Event("input", { bubbles: true }));
    sync();
  }, { class: "secondary feeling-chip", "aria-pressed": "false" });

  const mild = button("輕微不適", () => {
    const active = pain.value === "mild";
    pain.value = active ? "unknown" : "mild";
    if (!active && observations) observations.open = true;
    pain.dispatchEvent(new Event("input", { bubbles: true }));
    sync();
  }, { class: "secondary feeling-chip", "aria-pressed": "false" });

  const comp = button("有代償", () => {
    const active = technique.value === "compensation";
    technique.value = active ? "unknown" : "compensation";
    if (!active && observations) observations.open = true;
    technique.dispatchEvent(new Event("input", { bubbles: true }));
    sync();
  }, { class: "secondary feeling-chip", "aria-pressed": "false" });

  function sync() {
    smooth.setAttribute("aria-pressed", String(pain.value === "none" && technique.value === "stable"));
    mild.setAttribute("aria-pressed", String(pain.value === "mild"));
    comp.setAttribute("aria-pressed", String(technique.value === "compensation"));
  }

  pain.addEventListener("change", sync);
  technique.addEventListener("change", sync);
  sync();

  return el(
    "div",
    { class: "quick-feeling", role: "group", "aria-label": "快速標記本次體感" },
    el("span", { class: "quick-feeling-label" }, "體感（選填）"),
    el("div", { class: "quick-feeling-chips" }, smooth, mild, comp),
  );
}

export function collectSuggestions(records) {
  const machines = new Set();
  const postures = new Set();
  const inbodyDevices = new Set();
  let lastInbodyContext = null;

  for (const record of records ?? []) {
    if (record.kind === "training") {
      const m = machineDisplayName(record.data.machine ?? "");
      if (m && m !== "未指定機台") machines.add(m);
      const p = displayRecordText(record.data.posture ?? "").trim();
      if (p) postures.add(p);
    } else if (record.kind === "inbody") {
      const device = displayRecordText(record.data.measurementContext?.device ?? "").trim();
      const conditions = displayRecordText(record.data.measurementContext?.conditions ?? "").trim();
      if (device) inbodyDevices.add(device);
      if (device || conditions) lastInbodyContext = { device, conditions };
    }
  }

  return {
    machines: [...machines].sort((a, b) => a.localeCompare(b, "zh-Hant")),
    postures: [...postures].sort((a, b) => a.localeCompare(b, "zh-Hant")),
    inbodyDevices: [...inbodyDevices].sort((a, b) => a.localeCompare(b, "zh-Hant")),
    lastInbodyContext,
  };
}

export function createDatalist(id, items) {
  return el(
    "datalist",
    { id },
    items.map((item) => el("option", { value: item })),
  );
}
