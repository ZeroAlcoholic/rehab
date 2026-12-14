// Device-only training preferences: the rep range chosen per equipment stream
// and the preferred rest length. Not part of records, backups or the Sheet.
const KEY = "rehab-training-prefs-v1";
const RANGE_IDS = ["5-8", "8-12", "12-15", "15-20"];
const REST_SECONDS = [60, 90, 120, 180];
export const DEFAULT_REST_SECONDS = 90;

// Reading may fall back to defaults; saving must report why it did not save.
function storage() {
  try {
    return globalThis.localStorage ?? null;
  } catch (error) {
    if (error?.name === "SecurityError") return null;
    throw error;
  }
}

function valid(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  if (!value.ranges || typeof value.ranges !== "object" || Array.isArray(value.ranges))
    return false;
  if (!Object.values(value.ranges).every((id) => RANGE_IDS.includes(id)))
    return false;
  return value.rest === undefined || REST_SECONDS.includes(value.rest);
}

// Corrupt or foreign data is dropped instead of being partly trusted.
function read() {
  const store = storage();
  if (!store) return { ranges: {} };
  try {
    const raw = store.getItem(KEY);
    if (!raw) return { ranges: {} };
    const parsed = JSON.parse(raw);
    if (valid(parsed)) return parsed;
  } catch (error) {
    if (!(error instanceof SyntaxError)) throw error;
  }
  console.warn(`${KEY}: 偏好資料損壞，已改用預設值。`);
  store.removeItem(KEY);
  return { ranges: {} };
}

function write(prefs) {
  const store = storage();
  if (!store) throw new Error("瀏覽器不允許儲存偏好（可能是私密瀏覽）");
  try {
    store.setItem(KEY, JSON.stringify(prefs));
  } catch (error) {
    throw new Error(`偏好未儲存：${error.message}`);
  }
}

export function readRepRange(streamId) {
  return read().ranges[streamId] ?? null;
}

export function saveRepRange(streamId, rangeId) {
  if (!RANGE_IDS.includes(rangeId)) throw new Error(`未知的次數範圍：${rangeId}`);
  const prefs = read();
  write({ ...prefs, ranges: { ...prefs.ranges, [streamId]: rangeId } });
}

export function readRestSeconds() {
  return read().rest ?? DEFAULT_REST_SECONDS;
}

export function saveRestSeconds(seconds) {
  if (!REST_SECONDS.includes(seconds)) throw new Error(`未知的休息秒數：${seconds}`);
  write({ ...read(), rest: seconds });
}
