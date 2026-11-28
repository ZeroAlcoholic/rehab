const DRAFT_KEY = "rehab-training-draft-v1";
const DRAFT_VERSION = 1;

function storage() {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

function isValidDraft(value) {
  if (!value || typeof value !== "object" || value.version !== DRAFT_VERSION)
    return false;
  if (!value.data || typeof value.data !== "object") return false;
  if (typeof value.data.exerciseId !== "string" || !Array.isArray(value.data.sets))
    return false;
  if (value.reference != null && typeof value.reference !== "object")
    return false;
  return true;
}

export function readTrainingDraft() {
  const store = storage();
  if (!store) return null;
  try {
    const raw = store.getItem(DRAFT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!isValidDraft(parsed)) {
      store.removeItem(DRAFT_KEY);
      return null;
    }
    return parsed;
  } catch {
    try {
      store.removeItem(DRAFT_KEY);
    } catch {
      // Ignore storage cleanup failures.
    }
    return null;
  }
}

export function saveTrainingDraft({ data, reference = null, quick = false, repeating = false }) {
  const store = storage();
  if (!store) return false;
  try {
    const payload = {
      version: DRAFT_VERSION,
      savedAt: new Date().toISOString(),
      data,
      reference,
      quick: Boolean(quick),
      repeating: Boolean(repeating),
    };
    if (!isValidDraft(payload)) return false;
    store.setItem(DRAFT_KEY, JSON.stringify(payload));
    return true;
  } catch {
    return false;
  }
}

export function clearTrainingDraft() {
  const store = storage();
  if (!store) return;
  try {
    store.removeItem(DRAFT_KEY);
  } catch {
    // Ignore storage unavailability.
  }
}
