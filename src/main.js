import { openRepository } from "./storage/repository.js";
import {
  readTrainingDraft,
  saveTrainingDraft,
  clearTrainingDraft,
} from "./storage/draft.js";
import {
  readRepRange,
  saveRepRange,
  readRestSeconds,
  saveRestSeconds,
} from "./storage/training-prefs.js";
import { createService } from "./app/service.js";
import { createAuth } from "./google/auth.js";
import { readDefaultClientId } from "./google/config.js";
import { createSheets } from "./google/sheets.js";
import { createSyncEngine } from "./sync/engine.js";
import { analyze } from "./domain/analytics.js";
import { EXERCISES } from "./domain/catalog.js";
import { openTraining } from "./ui/training.js";
import { renderTrainingDay } from "./ui/training-day.js";
import { openInbody } from "./ui/inbody.js";
import { renderDashboard } from "./ui/dashboard.js";
import { renderHistory } from "./ui/history.js";
import { openSettings } from "./ui/settings.js";
import { renderEquipmentShortcuts } from "./ui/equipment-shortcuts.js";
import { collectSuggestions } from "./ui/training-controls.js";
import { el, button, localDate } from "./ui/dom.js";
import { startFromEquipment } from "./domain/training-template.js";
import { streamHistory } from "./domain/progression.js";
import { newBestMessage } from "./ui/stream-progress.js";
import { trainingStreamId } from "./domain/training-streams.js";
import { openSymptom, openRehabPlan } from "./ui/rehab-form.js";

const initialRange = new URL(location.href).searchParams.get("range");
if (["30", "56", "0"].includes(initialRange))
  document.querySelector("#range").value = initialRange;
const notice = document.querySelector("#notice"),
  status = document.querySelector("#sync-status"),
  syncButton = document.querySelector("#sync");
// Native text zoom can wrap the sticky navigation; anchors need its actual height.
const navigation = document.querySelector(".dashboard-nav");
const updateScrollOffset = () =>
  document.documentElement.style.setProperty(
    "--section-scroll-offset",
    `${Math.ceil(navigation.getBoundingClientRect().height) + 12}px`,
  );
new ResizeObserver(updateScrollOffset).observe(navigation);
navigation.addEventListener("click", updateScrollOffset);
updateScrollOffset();
function message(text, error = false) {
  notice.textContent = text;
  notice.classList.toggle("error", error);
}
try {
  const repository = await openRepository(),
    service = createService(repository),
    auth = createAuth();
  const initialSettings = (await service.read()).settings;
  auth.restore(initialSettings.clientId || readDefaultClientId());
  const remote = createSheets({ getToken: () => auth.token() }),
    engine = createSyncEngine({ repository, remote });
  const channel = globalThis.BroadcastChannel
    ? new BroadcastChannel("rehab-log-updates")
    : null;
  let state,
    busy = false,
    renderVersion = 0;
  async function render() {
    const version = ++renderVersion,
      next = await service.read();
    if (version !== renderVersion) return;
    state = next;
    const pending = state.pending.length;
    status.textContent = busy
      ? "正在同步…"
      : pending
        ? "已存手機 · 待同步"
        : state.settings.sheetId
          ? `已同步紀錄${auth.isConnected() ? "" : " · Google 待連線"}`
          : "僅存手機 · 尚未設定雲端";
    if (!navigator.onLine) status.textContent += " · 離線";
    showDraftBanner();
    showEquipment();
    renderTrainingDay(document.querySelector("#training-day"), state.records, {
      onEdit: edit,
      onAppendSet: continueToday,
      conflicts: state.conflicts,
    });
    const days = Number(document.querySelector("#range").value),
      to = localDate(),
      from = days
        ? localDate(
            new Date(Date.parse(`${to}T00:00:00+08:00`) - (days - 1) * 86400000),
          )
        : "1900-01-01";
    renderDashboard(
      document.querySelector("#dashboard"),
      analyze(state.records, { from, to, inbodyFrom: null }),
      {
        onSymptom: () => openSymptom({ onSave: (data) => save("rehab", data) }),
        onPlan: editPlan,
        onExercise: recordPlanned,
        onRepeat: repeat,
        onFindEquipment: findEquipment,
      },
    );
    renderHistory(document.querySelector("#history"), {
      records: state.records,
      conflicts: state.conflicts,
      onEdit: edit,
      onRepeat: repeat,
      onDelete: remove,
      onResolve: resolve,
    });
    document.querySelector("#last-sync").textContent = state.lastSync
      ? `上次確認雲端：${new Date(state.lastSync).toLocaleString("zh-TW")}`
      : "尚未確認雲端同步";
  }
  async function changed(text) {
    await render();
    channel?.postMessage("changed");
    if (text) message(text);
  }
  async function sync() {
    if (busy) return;
    busy = true;
    syncButton.disabled = true;
    status.textContent = "正在同步…";
    try {
      await engine.run();
      await changed("已讀回並確認雲端資料。");
    } catch (error) {
      if (error.code === "auth") auth.disconnect();
      message(error.message, true);
    } finally {
      busy = false;
      syncButton.disabled = false;
      await render();
    }
  }
  async function autoSync() {
    if (
      document.visibilityState === "visible" &&
      navigator.onLine &&
      auth.isConnected() &&
      state?.settings.sheetId
    )
      await sync();
  }
  async function save(kind, data, options) {
    const { previousData, ...saveOptions } = options ?? {};
    const best =
      kind === "training"
        ? newBestMessage(state?.records ?? [], data, {
            recordId: saveOptions.recordId,
            previousData,
          })
        : "";
    await service.save(kind, data, saveOptions);
    if (kind === "training")
      document.querySelector("#training-day").dataset.date = data.date;
    await changed(`已存手機。${best}`);
    void autoSync();
  }
  function progressionFor(data, until) {
    const id = trainingStreamId(data);
    return {
      history: streamHistory(state?.records ?? [], data, { until }),
      rangeId: readRepRange(id),
      onRangeChange: (rangeId) => saveRepRange(id, rangeId),
    };
  }
  const restOptions = () => ({
    restSeconds: readRestSeconds(),
    onRestChange: saveRestSeconds,
  });
  function trainingOptions(extra = {}) {
    return {
      suggestions: collectSuggestions(state?.records ?? []),
      ...restOptions(),
      onDraftChange: (draft) => {
        saveTrainingDraft(draft);
        showDraftBanner();
      },
      onDraftDiscard: () => {
        clearTrainingDraft();
        showDraftBanner();
      },
      ...extra,
    };
  }
  function showDraftBanner() {
    const banner = document.querySelector("#draft-banner");
    if (!banner) return;
    const draft = readTrainingDraft();
    if (!draft) {
      banner.hidden = true;
      banner.replaceChildren();
      return;
    }
    const exerciseName =
      EXERCISES.find((e) => e.id === draft.data.exerciseId)?.name ?? "訓練";
    banner.hidden = false;
    banner.replaceChildren(
      el(
        "span",
        {},
        `有未儲存的草稿：${exerciseName}${draft.data.machine ? ` · ${draft.data.machine}` : ""}`,
      ),
      el(
        "div",
        { class: "draft-banner-actions" },
        button(
          "繼續編輯",
          () =>
            openTraining(
              trainingOptions({
                data: draft.data,
                reference: draft.reference,
                quick: draft.quick,
                repeating: draft.repeating,
                isDraft: true,
                progression: draft.reference
                  ? progressionFor(draft.reference, {
                      data: draft.reference,
                      createdAt: "\uffff",
                      recordId: "\uffff",
                    })
                  : null,
                onSave: (data) => save("training", data),
              }),
            ),
          { class: "primary" },
        ),
        button(
          "捨棄草稿",
          () => {
            clearTrainingDraft();
            showDraftBanner();
          },
          { class: "quiet" },
        ),
      ),
    );
  }
  function edit(record, extra = {}) {
    const open =
      record.kind === "rehab"
        ? record.data.type === "plan"
          ? openRehabPlan
          : openSymptom
        : record.kind === "training"
          ? openTraining
          : openInbody;
    open({
      data: record.data,
      editing: true,
      suggestions: collectSuggestions(state?.records ?? []),
      ...(record.kind === "training" ? restOptions() : {}),
      ...extra,
      onSave: (data) =>
        save(record.kind, data, {
          recordId: record.recordId,
          parents: [record.eventId],
          previousData: record.data,
        }),
    });
  }
  // Another set for a record made today: show the previous session's values
  // and today's target beside the rows, and keep it one record.
  function continueToday(record) {
    const earlier = streamHistory(state.records, record.data, {
      exclude: record.recordId,
    }).filter((data) => data.date < record.data.date);
    const previous = earlier.at(-1) ?? null;
    edit(record, {
      appendSet: true,
      ...restOptions(),
      ...(previous
        ? {
            reference: previous,
            progression: { ...progressionFor(previous), history: earlier },
          }
        : {}),
    });
  }
  function repeat(record) {
    openTraining(
      trainingOptions({
        data: startFromEquipment(record.data, localDate()),
        reference: record.data,
        repeating: true,
        quick: true,
        progression: progressionFor(record.data, record),
        onSave: (data) => save("training", data),
      }),
    );
  }
  function showEquipment(regionId) {
    renderEquipmentShortcuts(
      document.querySelector("#equipment-shortcuts"),
      state.records,
      {
        onSelect: repeat,
        onContinue: continueToday,
        rangeFor: readRepRange,
        regionId,
      },
    );
  }
  function findEquipment(regionId) {
    showEquipment(regionId);
    const target = document.querySelector("#equipment-shortcuts select");
    target?.focus({ preventScroll: true });
    document.querySelector("#entry").scrollIntoView({ block: "start" });
  }
  function editPlan() {
    const plan = state.records
      .filter((r) => r.kind === "rehab" && r.data.type === "plan")
      .at(-1);
    if (plan) edit(plan);
    else openRehabPlan({ onSave: (data) => save("rehab", data) });
  }
  function recordPlanned(exerciseId) {
    const old = state.records
      .filter(
        (r) =>
          r.kind === "training" &&
          r.data.exerciseId === exerciseId &&
          !r.data.analysisExcludedReason,
      )
      .at(-1);
    if (old) {
      repeat(old);
      return;
    }
    openTraining(
      trainingOptions({
        data: {
          date: localDate(),
          exerciseId,
          machine: "",
          unit: "kg",
          sets: [{ load: null, reps: null }],
          pain: "unknown",
          technique: "unknown",
          note: "",
        },
        onSave: (data) => save("training", data),
      }),
    );
  }
  async function remove(record) {
    if (!confirm("刪除這筆紀錄？刪除狀態也會同步；歷史版本仍保留在備份。"))
      return;
    try {
      await service.remove(record.recordId, [record.eventId]);
      await changed("已儲存刪除狀態。");
      void autoSync();
    } catch (error) {
      message(error.message, true);
    }
  }
  async function resolve(conflict, version) {
    try {
      const parents = conflict.versions.map((e) => e.id);
      if (version.deleted) await service.remove(conflict.recordId, parents);
      else
        await service.save(version.kind, version.data, {
          recordId: conflict.recordId,
          parents,
        });
      await changed("已儲存選擇的版本。");
      void autoSync();
    } catch (error) {
      message(error.message, true);
    }
  }
  document
    .querySelector("#record")
    .addEventListener("click", () =>
      openTraining(trainingOptions({ onSave: (data) => save("training", data) })),
    );
  document
    .querySelector("#inbody")
    .addEventListener("click", () =>
      openInbody({
        suggestions: collectSuggestions(state?.records ?? []),
        onSave: (data) => save("inbody", data),
      }),
    );
  document
    .querySelector("#range")
    .addEventListener("change", () =>
      render().catch((e) => message(e.message, true)),
    );
  syncButton.addEventListener("click", () => {
    if (!auth.isConnected() || !state.settings.sheetId) {
      document.querySelector("#settings").click();
      return;
    }
    void sync();
  });
  document.querySelector("#settings").addEventListener("click", () =>
    openSettings({
      settings: state.settings,
      defaultClientId: readDefaultClientId(),
      connected: auth.isConnected(),
      isConnected: auth.isConnected,
      onPrepare: async (id) => {
        await service.setClientId(id);
        await changed();
        await auth.prepare(id);
      },
      onConnect: async (id) => {
        await auth.connect(id);
        await changed("Google 已連線。");
        void autoSync();
        return auth.sessionSaved();
      },
      onDisconnect: () => {
        auth.disconnect();
        void render();
      },
      onCreate: async () => {
        if (state.settings.sheetId) throw new Error("目前已綁定試算表。");
        const file = await remote.create();
        await service.bind(file.id, await remote.read(file.id));
        await changed();
        await sync();
        return file;
      },
      onList: () => remote.list(),
      onBind: async (id) => {
        await service.bind(id, await remote.read(id));
        await changed();
        await sync();
      },
      onExport: () => service.exportBackup(),
      onImport: async (text) => {
        await service.importBackup(text);
        await changed();
        const result = {
          recordCount: state.records.length,
          conflictCount: state.conflicts.length,
          pendingCount: state.pending.length,
          bound: Boolean(state.settings.sheetId),
        };
        void autoSync();
        return result;
      },
      onViewRecords: () => {
        const history = document.querySelector("#history");
        const archive = history.querySelector(".history-archive");
        if (archive) archive.open = true;
        history.tabIndex = -1;
        history.focus();
        history.scrollIntoView({ block: "start" });
      },
    }),
  );
  channel?.addEventListener("message", () =>
    render().catch((e) => message(e.message, true)),
  );
  window.addEventListener("online", () => {
    void render();
    void autoSync();
  });
  window.addEventListener("offline", () => void render());
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") {
      void render();
      void autoSync();
    }
  });
  await render();
  document
    .querySelectorAll("[data-startup]")
    .forEach((button) => (button.disabled = false));
  void autoSync();
  if ("serviceWorker" in navigator)
    navigator.serviceWorker
      .register("./sw.js")
      .catch(() =>
        message(
          "離線功能尚未準備完成；本機紀錄仍可儲存，下次連線後再試。",
          true,
        ),
      );
  const install = document.querySelector("#install");
  let installPrompt;
  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    installPrompt = event;
    install.hidden = false;
  });
  install.addEventListener("click", async () => {
    if (installPrompt) {
      await installPrompt.prompt();
      installPrompt = null;
      install.hidden = true;
    }
  });
} catch (error) {
  message(error.message || "程式無法開啟，請重新載入。", true);
}
