import {
  streamProgress,
  streamHistory,
  isNewBest,
  topSet,
} from "../domain/progression.js";
import { EXERCISES } from "../domain/catalog.js";
import { el } from "./dom.js";

const shortDate = (date) => date.slice(5).replace("-", "/");
const setText = (set, unit, metric) =>
  set.load === null
    ? `${set.reps} 次`
    : `${metric === "assistance" ? "輔助 " : ""}${set.load} ${unit} × ${set.reps}`;

function changeText(progress) {
  if (!progress.change) return "";
  const amount = Math.abs(progress.change);
  if (progress.metric === "assistance")
    return `期間輔助 ${progress.change > 0 ? "−" : "+"}${amount} ${progress.unit}`;
  return `期間 ${progress.change > 0 ? "+" : "−"}${amount} ${progress.unit}`;
}

// Summary line for an exercise: the stream with the most sessions speaks for it.
export function progressHeadline(streams) {
  const stream = [...streams].sort((a, b) => b.sessions.length - a.sessions.length)[0];
  const progress = stream && streamProgress(stream.sessions);
  if (!progress) return null;
  const change = changeText(progress);
  return el(
    "span",
    { class: "performance-trend" },
    `最佳 ${setText(progress.best.set, progress.unit, progress.metric)}${change ? ` · ${change}` : ""}`,
  );
}

// Raw first, latest and best top sets of one stream within the shown range.
export function progressDetail(stream) {
  const progress = streamProgress(stream.sessions);
  if (!progress) return null;
  const text = (entry) =>
    `${shortDate(entry.date)} ${setText(entry.set, progress.unit, progress.metric)}`;
  return el(
    "p",
    { class: "stream-progress" },
    progress.count > 1
      ? `${progress.count} 次：首次 ${text(progress.first)} → 最近 ${text(progress.latest)}；最佳 ${text(progress.best)}`
      : `1 次：${text(progress.latest)}`,
  );
}

// Announced once: an appended set does not repeat a best already reached.
export function newBestMessage(records, data, { recordId = null, previousData = null } = {}) {
  const earlier = streamHistory(records, data, { exclude: recordId });
  if (!isNewBest(earlier, data)) return "";
  if (previousData && isNewBest(earlier, previousData)) return "";
  const top = topSet(data);
  const name = EXERCISES.find((e) => e.id === data.exerciseId)?.name ?? "";
  const load = top.load === null ? "" : `${top.load} ${data.unit} × `;
  return `新個人紀錄：${name} ${load}${top.reps} 次。`;
}
