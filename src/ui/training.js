import { qualityEditor } from "./record-quality.js";
import { machineDisplayName, displayRecordText, recordTextValue } from "./record-text.js";
import { EXERCISES } from "../domain/catalog.js";
import { exerciseIllustration } from "./exercise-illustration.js";
import { weightBasisLabel } from "./training-sets.js";
import { createRestTimer } from "./rest-timer.js";
import {
  weightStep,
  adjustNumber,
  createStepper,
  createQuickFeeling,
  createDatalist,
} from "./training-controls.js";
import {
  el,
  button,
  field,
  select,
  modal,
  submit,
  localDate,
  numberInput,
} from "./dom.js";

export function openTraining({
  data = null,
  reference = null,
  editing = false,
  repeating = false,
  quick = false,
  appendSet = false,
  isDraft = false,
  suggestions = {},
  onDraftChange = null,
  onDraftDiscard = null,
  onSave,
}) {
  quick = quick || editing;
  const view = modal(editing ? "修改訓練" : "記一筆訓練"),
    form = el("form");
  const quality = qualityEditor("training", data ?? {}, {
    postures: suggestions.postures ?? [],
  });
  const initial = data ?? {
    date: localDate(),
    exerciseId: "chest_press",
    machine: "",
    unit: "kg",
    sets: [{ load: null, reps: null }],
    pain: "unknown",
    technique: "unknown",
    note: "",
  };
  const exercise = select(
    EXERCISES.map((e) => [e.id, e.name]),
    initial.exerciseId,
  );
  const date = el("input", {
    type: "date",
    required: true,
    value: initial.date,
  });
  const time = el("input", { type: "time", value: initial.time ?? "" });
  const machineListId = suggestions.machines?.length ? "machine-suggestions" : null;
  const machine = el("input", {
    type: "text",
    maxlength: 120,
    list: machineListId,
    value: initial.machine ? machineDisplayName(initial.machine) : "",
    placeholder: "例如：A 館胸推 02",
  });
  const machineValue = () =>
    initial.machine
      ? recordTextValue(initial.machine, machine.value, machineDisplayName)
      : machine.value;
  const unit = select(
    [
      ["kg", "kg"],
      ["lb", "lb"],
    ],
    initial.unit,
  );
  const pain = select(
    [
      ["unknown", "未記錄"],
      ["none", "無痛"],
      ["mild", "輕微"],
      ["significant", "明顯"],
    ],
    initial.pain,
  );
  const technique = select(
    [
      ["unknown", "未記錄"],
      ["stable", "穩定"],
      ["corrected", "已修正"],
      ["compensation", "有代償"],
      ["failed", "未完成"],
    ],
    initial.technique,
  );
  const note = el(
    "textarea",
    {
      "aria-label": "備註",
      rows: 3,
      maxlength: 10000,
      placeholder: "例如：最後一組手肘外開",
    },
    displayRecordText(initial.note),
  );
  const observations = el(
    "details",
    {
      class: "training-observations",
      open: isDraft && Boolean(displayRecordText(initial.note)),
    },
    el("summary", {}, "感受與備註（選填）"),
    el("div", { class: "form-grid" }, field("疼痛", pain), field("動作狀況", technique)),
    field("備註", note),
  );
  const rows = el("div", { class: "set-list" }),
    hint = el("p", { class: "muted" });
  const progress = el("p", { class: "set-progress", role: "status" });
  const fillPrevious = button(
    "空白次數同前次",
    () => {
      if (!matchesReference()) return;
      capture();
      sets = sets.map((set, i) => ({
        ...set,
        reps: set.reps ?? references[i]?.reps ?? null,
      }));
      drawSets();
      scheduleDraft();
    },
    { class: "secondary fill-previous", disabled: true },
  );
  const duplicate = button(
    "複製上一組",
    () => {
      capture();
      sets.push({ ...sets.at(-1) });
      references.push(null);
      drawSets();
      scheduleDraft();
      rows.lastElementChild.scrollIntoView({ block: "nearest" });
    },
    { class: "secondary", disabled: true },
  );

  let sets = initial.sets.map((s) => ({ ...s }));
  if (appendSet) {
    sets.push({ load: sets.at(-1)?.load ?? null, reps: null });
  }
  // Keep the reference attached to its original row when a set is removed.
  let references = sets.map((_, i) => reference?.sets[i] ?? null);
  const matchesReference = () =>
    reference &&
    exercise.value === reference.exerciseId &&
    machineValue() === reference.machine &&
    unit.value === reference.unit &&
    quality.context().loadBasis === (reference.loadBasis ?? "") &&
    quality.context().posture === (reference.posture ?? "");
  const currentMetric = () =>
    EXERCISES.find((e) => e.id === exercise.value).metric;

  const bulkLoadMinus = button("全組 −", () => adjustAllLoads(-1), {
    class: "secondary bulk-load-btn",
  });
  const bulkLoadPlus = button("全組 ＋", () => adjustAllLoads(1), {
    class: "secondary bulk-load-btn",
  });
  const bulkLoadBar = el(
    "div",
    { class: "bulk-load-bar", role: "group", "aria-label": "同步調整所有組重量" },
    el("span", { class: "bulk-load-label" }, "全組調重"),
    bulkLoadMinus,
    bulkLoadPlus,
  );

  function adjustAllLoads(direction) {
    if (currentMetric() === "bodyweight") return;
    const step = weightStep(unit.value) * direction;
    capture();
    sets = sets.map((set, i) => ({
      ...set,
      load: adjustNumber(set.load, step, {
        min: 0,
        fallback: references[i]?.load ?? 0,
      }),
    }));
    drawSets();
    scheduleDraft();
  }

  function updateBulkLoadBar() {
    const metric = currentMetric();
    const step = weightStep(unit.value);
    const show = metric !== "bodyweight" && sets.length > 1;
    bulkLoadBar.hidden = !show;
    bulkLoadMinus.textContent = `全組 −${step}`;
    bulkLoadPlus.textContent = `全組 ＋${step}`;
    bulkLoadMinus.setAttribute("aria-label", `全部組數重量減少 ${step} ${unit.value}`);
    bulkLoadPlus.setAttribute("aria-label", `全部組數重量增加 ${step} ${unit.value}`);
  }

  function updateProgress() {
    const complete = [...rows.children].filter((row) =>
      [...row.querySelectorAll("input")].every(
        (input) => input.disabled || (input.value !== "" && input.validity.valid),
      ),
    ).length;
    const lastInputs = [...(rows.lastElementChild?.querySelectorAll("input") ?? [])];
    duplicate.disabled =
      !lastInputs.length ||
      lastInputs.some(
        (input) => !input.disabled && (input.value === "" || !input.validity.valid),
      );
    fillPrevious.disabled =
      !matchesReference() ||
      ![...rows.children].some(
        (row, i) => row.querySelector("[data-reps]").value === "" && references[i],
      );
    progress.textContent = `已填 ${complete} / ${rows.children.length} 組`;
    updateBulkLoadBar();
  }

  function buildPayload(draftMode = false) {
    capture();
    let qualityData = {};
    if (draftMode) {
      const ctx = quality.context();
      if (ctx.loadBasis) qualityData.loadBasis = ctx.loadBasis;
      if (ctx.posture) qualityData.posture = ctx.posture;
      if (initial.source) qualityData.source = initial.source;
      if (initial.review) qualityData.review = { ...initial.review };
    } else {
      qualityData = quality.value();
    }
    return {
      ...qualityData,
      date: date.value,
      ...(time.value || initial.time !== undefined ? { time: time.value } : {}),
      exerciseId: exercise.value,
      machine: machineValue(),
      unit: unit.value,
      sets: sets.map((s) => ({
        ...s,
        load: currentMetric() === "bodyweight" ? null : s.load,
      })),
      pain: pain.value,
      technique: technique.value,
      note: recordTextValue(initial.note, note.value),
    };
  }

  let draftTimer = null;
  let savedSuccessfully = false;
  function cancelDraftTimer() {
    if (draftTimer !== null) {
      clearTimeout(draftTimer);
      draftTimer = null;
    }
  }
  function scheduleDraft() {
    if (editing || !onDraftChange || savedSuccessfully) return;
    cancelDraftTimer();
    draftTimer = setTimeout(() => {
      draftTimer = null;
      if (!view.dialog.open || savedSuccessfully) return;
      onDraftChange({
        data: buildPayload(true),
        reference,
        quick,
        repeating,
      });
    }, 180);
  }

  form.addEventListener("input", () => {
    updateProgress();
    scheduleDraft();
  });
  form.addEventListener("keydown", (event) => {
    if (event.key !== "Enter" || event.target.type !== "number") return;
    event.preventDefault();
    const inputs = [...rows.querySelectorAll("input:not(:disabled)")];
    const next = inputs[inputs.indexOf(event.target) + 1];
    (next ?? form.querySelector("[type=submit]")).focus();
  });

  function capture() {
    sets = [...rows.children].map((row) => ({
      load:
        row.querySelector("[data-load]").value === ""
          ? null
          : Number(row.querySelector("[data-load]").value),
      reps:
        row.querySelector("[data-reps]").value === ""
          ? null
          : Number(row.querySelector("[data-reps]").value),
    }));
  }

  function drawSets() {
    const metric = currentMetric();
    const loadStep = weightStep(unit.value);
    const loadLabel =
      metric === "bodyweight"
        ? "自重"
        : `${metric === "assistance" ? "輔助" : quality.context().loadBasis === "added_plates" ? "掛片" : "重量"}（${unit.value}）`;
    hint.textContent =
      metric === "assistance"
        ? "請填輔助重量；同條件下，較少輔助才可能代表進步。"
        : metric === "bodyweight"
          ? exercise.value === "abdominal_bracing"
            ? "每次自然呼吸算 1 次；不憋氣。"
            : "自體重量動作記錄次數；不以體重計算訓練量。"
          : "每組可填不同重量。";
    rows.replaceChildren(
      ...sets.map((s, i) => {
        const previous = matchesReference() ? references[i] : null;
        const load = numberInput(s.load, {
          "data-load": "",
          "aria-label": `第 ${i + 1} 組重量`,
          enterkeyhint: "next",
          required: metric !== "bodyweight",
          disabled: metric === "bodyweight",
        });
        const reps = numberInput(s.reps, {
          "data-reps": "",
          "aria-label": `第 ${i + 1} 組次數`,
          required: true,
          min: 1,
          step: 1,
          inputmode: "numeric",
          enterkeyhint: "next",
        });
        const loadField = field(loadLabel, load);
        const repsField = field("次數", reps);
        const loadControl =
          metric === "bodyweight"
            ? loadField
            : createStepper(loadField, load, {
                step: loadStep,
                min: 0,
                fallback: previous?.load ?? 0,
                minusLabel: `第 ${i + 1} 組減 ${loadStep} ${unit.value}`,
                plusLabel: `第 ${i + 1} 組加 ${loadStep} ${unit.value}`,
              });
        const repsControl = createStepper(repsField, reps, {
          step: 1,
          min: 1,
          fallback: previous?.reps ?? 0,
          minusLabel: `第 ${i + 1} 組減 1 次`,
          plusLabel: `第 ${i + 1} 組加 1 次`,
        });
        return el(
          "div",
          { class: "set-row" },
          el("span", { class: "set-number" }, String(i + 1).padStart(2, "0")),
          loadControl,
          repsControl,
          button(
            "移除",
            () => {
              capture();
              sets.splice(i, 1);
              references.splice(i, 1);
              drawSets();
              scheduleDraft();
            },
            {
              class: "quiet",
              disabled: sets.length === 1,
              "aria-label": `移除第 ${i + 1} 組`,
            },
          ),
          previous
            ? el(
                "div",
                { class: "set-reference" },
                button(
                  `前次 ${previous.load === null ? "自體重量" : `${metric === "assistance" ? "輔助 " : ""}${previous.load} ${reference.unit}`} × ${previous.reps} · 套用次數`,
                  () => {
                    reps.value = previous.reps;
                    reps.dispatchEvent(new Event("input", { bubbles: true }));
                  },
                  {
                    class: "secondary",
                    "aria-label": `第 ${i + 1} 組同前次 ${previous.reps} 次`,
                  },
                ),
              )
            : null,
        );
      }),
    );
    updateProgress();
  }

  exercise.addEventListener("change", () => {
    capture();
    drawSets();
    scheduleDraft();
  });
  for (const input of [machine, unit])
    input.addEventListener("input", () => {
      capture();
      drawSets();
      scheduleDraft();
    });
  quality.element.addEventListener("input", () => {
    capture();
    drawSets();
    scheduleDraft();
  });
  drawSets();

  const setup = el(
    "div",
    { class: "form-grid" },
    field("動作", exercise),
    field("機台／場地識別", machine),
    field("單位", unit),
    machineListId ? createDatalist(machineListId, suggestions.machines) : null,
  );
  const dateSetup = el(
    "div",
    { class: "form-grid" },
    field("日期", date),
    field("時間（台灣時間，選填）", time),
  );
  if (quick) setup.append(dateSetup, hint);
  const identityContext = () => [
    el("span", {}, `${date.value} · ${unit.value}`),
    reference
      ? el(
          "span",
          {},
          matchesReference() ? `前次 ${reference.date}` : "已改用不同條件",
        )
      : null,
    quality.context().posture
      ? el("span", { class: "training-posture-tag" }, `設定：${displayRecordText(quality.context().posture)}`)
      : null,
    quality.context().loadBasis === "added_plates"
      ? el(
          "span",
          {},
          weightBasisLabel({ exerciseId: exercise.value, ...quality.context() }),
        )
      : null,
  ];
  const restTimer = createRestTimer(view.dialog);
  const quickFeeling = createQuickFeeling({ pain, technique, observations });

  form.append(
    ...(quick
      ? [
          el(
            "div",
            { class: "training-identity" },
            exerciseIllustration(initial.exerciseId),
            el(
              "div",
              {},
              el(
                "strong",
                {},
                EXERCISES.find((e) => e.id === initial.exerciseId).name,
              ),
              el("p", { class: "training-machine" }, machineDisplayName(initial.machine)),
              el("p", { class: "training-context muted" }, identityContext()),
            ),
          ),
        ]
      : []),
    ...(!quick ? [setup] : []),
    ...(repeating && !quick
      ? [el("p", { class: "muted" }, "填本次次數，或逐組點「同前次」。")]
      : []),
    ...(!quick ? [hint] : []),
    el("div", { class: "training-quick-tools" }, reference ? fillPrevious : null, bulkLoadBar),
    rows,
    el(
      "div",
      { class: "set-actions" },
      duplicate,
      button(
        "增加一組",
        () => {
          capture();
          sets.push({ load: sets.at(-1)?.load ?? null, reps: null });
          references.push(null);
          drawSets();
          scheduleDraft();
        },
        { class: "secondary" },
      ),
    ),
    restTimer.element,
    quickFeeling,
    el(
      "details",
      { class: "training-setup" },
      el("summary", {}, quick ? "日期與器材設定" : `日期與時間 · ${date.value}`),
      quick ? setup : dateSetup,
    ),
    observations,
    quality.element,
    el(
      "div",
      { class: "training-save" },
      progress,
      el("button", { type: "submit", class: "primary wide" }, "儲存紀錄"),
    ),
  );

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    submit(view, async () => {
      const payload = buildPayload(false);
      await onSave(payload);
      savedSuccessfully = true;
      cancelDraftTimer();
      if (!editing) onDraftDiscard?.();
    });
  });
  view.body.append(form);

  if (appendSet) {
    const lastReps = rows.lastElementChild?.querySelector("[data-reps]");
    lastReps?.focus();
    rows.lastElementChild?.scrollIntoView({ block: "nearest" });
  }

  function updateIdentity() {
    if (!quick)
      form.querySelector(".training-setup > summary").textContent =
        `日期與時間 · ${date.value}`;
    const identity = form.querySelector(".training-identity");
    if (!identity) return;
    identity
      .querySelector("svg")
      .replaceWith(exerciseIllustration(exercise.value));
    identity.querySelector("strong").textContent = EXERCISES.find(
      (e) => e.id === exercise.value,
    ).name;
    identity.querySelector(".training-machine").textContent = machineDisplayName(
      machine.value,
    );
    identity
      .querySelector(".training-context")
      .replaceChildren(...identityContext().filter(Boolean));
  }
  for (const input of [exercise, machine, unit, date])
    input.addEventListener("input", updateIdentity);
  quality.element.addEventListener("input", updateIdentity);

  // Only actual form changes need a discard confirmation; saving closes normally.
  const values = () =>
    JSON.stringify(
      [...form.querySelectorAll("input,select,textarea")].map((n) => [
        n.value,
        n.checked,
      ]),
    );
  const baseline = isDraft || appendSet ? "" : values();
  function guardClose(event) {
    if (values() !== baseline && !confirm("尚未儲存這次輸入，確定捨棄？")) {
      event.preventDefault();
      event.stopImmediatePropagation();
      return;
    }
    cancelDraftTimer();
    if (!editing && !savedSuccessfully) onDraftDiscard?.();
  }
  view.dialog.addEventListener("cancel", guardClose);
  view.dialog
    .querySelector(".dialog-header button")
    .addEventListener("click", guardClose, true);
  view.dialog.addEventListener("close", cancelDraftTimer, { once: true });
}
