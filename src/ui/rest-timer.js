import { el, button } from "./dom.js";

const PRESETS = [60, 90, 120, 180];

function formatSeconds(total) {
  const safe = Math.max(0, Math.ceil(total));
  const minutes = String(Math.floor(safe / 60)).padStart(2, "0");
  const seconds = String(safe % 60).padStart(2, "0");
  return `${minutes}:${seconds}`;
}

// `onPreset` remembers a manual choice; `start` also runs after a set is done.
export function createRestTimer(dialog, { onPreset = null } = {}) {
  let timerId = null;
  let endTime = 0;
  let activePreset = null;

  const readout = el("span", { class: "rest-readout" }, "休息計時");
  // A copy of the countdown for the sticky save bar, where it stays in view.
  const badge = el("span", { class: "rest-badge", "aria-hidden": "true", hidden: true });
  function mirror() {
    badge.textContent = readout.textContent;
    badge.hidden = timerId === null && !readout.classList.contains("done");
    badge.classList.toggle("done", readout.classList.contains("done"));
  }
  const announcement = el("span", { class: "sr-only", role: "status", "aria-live": "polite" });
  const stopBtn = button("停止", () => stop("已停止休息計時"), {
    class: "quiet rest-stop",
    hidden: true,
    "aria-label": "停止休息計時",
  });

  const presetButtons = PRESETS.map((seconds) =>
    button(
      `${seconds}秒`,
      () => {
        start(seconds);
        onPreset?.(seconds);
      },
      {
        class: "secondary rest-preset",
        "data-seconds": seconds,
        "aria-pressed": "false",
        "aria-label": `開始 ${seconds} 秒休息計時`,
      },
    ),
  );

  function syncButtons() {
    for (const btn of presetButtons) {
      btn.setAttribute(
        "aria-pressed",
        String(activePreset === Number(btn.dataset.seconds)),
      );
    }
    stopBtn.hidden = timerId === null;
    mirror();
  }

  function clear() {
    if (timerId !== null) {
      clearInterval(timerId);
      timerId = null;
    }
    activePreset = null;
    endTime = 0;
  }

  function stop(notice = "") {
    clear();
    readout.textContent = "休息計時";
    readout.classList.remove("done");
    if (notice) announcement.textContent = notice;
    syncButtons();
  }

  function tick() {
    const remaining = (endTime - Date.now()) / 1000;
    if (remaining <= 0) {
      clear();
      readout.textContent = "休息結束";
      readout.classList.add("done");
      announcement.textContent = "組間休息結束";
      try {
        navigator.vibrate?.(150);
      } catch {
        // Vibration is optional.
      }
      syncButtons();
      return;
    }
    readout.textContent = `休息 ${formatSeconds(remaining)}`;
    mirror();
  }

  function start(seconds) {
    clear();
    activePreset = seconds;
    endTime = Date.now() + seconds * 1000;
    readout.classList.remove("done");
    readout.textContent = `休息 ${formatSeconds(seconds)}`;
    announcement.textContent = `開始 ${seconds} 秒休息計時`;
    timerId = setInterval(tick, 250);
    syncButtons();
  }

  dialog?.addEventListener("close", () => clear(), { once: true });

  const element = el(
    "div",
    { class: "rest-timer", role: "group", "aria-label": "組間休息計時" },
    readout,
    el("div", { class: "rest-presets" }, ...presetButtons, stopBtn),
    announcement,
  );

  return { element, badge, stop, start };
}
