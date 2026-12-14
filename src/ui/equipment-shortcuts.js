import { equipmentShortcuts } from "../domain/equipment-shortcuts.js";
import { BODY_REGIONS, MUSCLE_ROLES } from "../domain/muscles.js";
import { el, field, select, button, localDate } from "./dom.js";
import { exerciseIllustration } from './exercise-illustration.js';
import { weightBasisLabel } from './training-sets.js';
import { suggestNext, streamHistory } from '../domain/progression.js';
import { muscleSummary } from './exercise-guide-panel.js';
import { machineDisplayName, displayRecordText } from './record-text.js';

const PRIMARY_LIMIT = 6;

const setsText = (data) => {
  const loads = new Set(data.sets.map((set) => set.load));
  const load = (value) => (value === null ? "自重" : `${value} ${data.unit}`);
  return loads.size === 1
    ? `${load(data.sets[0].load)} × ${data.sets.map((set) => set.reps).join(" · ")}`
    : data.sets.map((set) => `${load(set.load)}×${set.reps}`).join(" · ");
};

// Today's equipment continues the same record, so one session stays one record.
function shortcutButton(shortcut, { onSelect, onContinue, rangeFor, records }, container, today) {
  const machine = machineDisplayName(shortcut.machine);
  const data = shortcut.record.data;
  const posture = displayRecordText(data.posture ?? "").trim();
  const doneToday = data.date === today && Boolean(onContinue);
  const suggestion = doneToday
    ? null
    : suggestNext(streamHistory(records, data, { until: shortcut.record }), {
        rangeId: rangeFor?.(shortcut.id) ?? null,
      });
  const targetText = suggestion?.targets
    ? `今日 ${suggestion.title}`
    : suggestion?.kind === "rest"
      ? "上次明顯疼痛：先降重或暫停"
      : "";
  const basis = `${weightBasisLabel(data)}${shortcut.metric === "bodyweight" ? "" : ` ${shortcut.unit}`}`;
  return el(
    "button",
    {
      type: "button",
      class: `equipment-shortcut${doneToday ? " done-today" : ""}`,
      "data-shortcut-id": shortcut.id,
      onClick: () => {
        (doneToday ? onContinue : onSelect)(shortcut.record);
        // Saving re-renders these cards before the dialog closes, so the card
        // is looked up again here instead of holding on to this element.
        document.querySelector("dialog[open]")?.addEventListener(
          "close",
          () =>
            container
              .querySelector(`[data-shortcut-id="${CSS.escape(shortcut.id)}"]`)
              ?.focus({ preventScroll: true }),
          { once: true },
        );
      },
      "aria-label": doneToday
        ? `繼續記錄 ${shortcut.name}，${machine}，今天已記 ${data.sets.length} 組`
        : `記錄 ${shortcut.name}，${machine}，${basis}${targetText ? `，${targetText}` : ""}`,
    },
    el("span", { class: "equipment-identity" }, exerciseIllustration(data.exerciseId),
      el("span", {},
        el("strong", {}, shortcut.name),
        el("span", { class: "equipment-name" }, machine),
        muscleSummary(data.exerciseId)
          ? el("span", { class: "equipment-muscles" }, muscleSummary(data.exerciseId))
          : null,
        posture ? el("span", { class: "equipment-posture" }, posture) : null)),
    el("span", { class: "equipment-action", "aria-hidden": "true" }, doneToday ? "繼續 ›" : "記錄 ›"),
    el("span", { class: "equipment-last" },
      el("small", {}, doneToday ? `今天已記 ${data.sets.length} 組` : `前次 ${data.date.slice(5).replace("-", "/")}`),
      el("span", { class: "equipment-sets" }, `${shortcut.metric === "assistance" ? "輔助 " : data.loadBasis === "added_plates" ? "掛片 " : ""}${setsText(data)}`)),
    targetText
      ? el("span", { class: `equipment-target ${suggestion.kind}`, "aria-hidden": "true" },
          `${suggestion.kind === "load" ? "↑ " : ""}${targetText}`)
      : null,
  );
}

export function renderEquipmentShortcuts(container, records, { onSelect, onContinue, rangeFor, regionId }) {
  const today = localDate();
  const actions = { onSelect, onContinue, rangeFor, records };
  const previousSearch = container.querySelector('[type="search"]')?.value ?? "";
  const previousRegion = container.querySelector('select')?.value ?? "";
  const wasFiltering = container.querySelector('.equipment-search')?.open ?? false;
  const shortcuts = equipmentShortcuts(records, today);
  if (!shortcuts.length) {
    container.replaceChildren(
      el(
        "p",
        { class: "equipment-empty" },
        "第一次從「其他器材」記錄；之後會在這裡直接選器材。",
      ),
    );
    return;
  }
  const search = el('input', {type:'search', value:regionId !== undefined ? '' : previousSearch,
    placeholder:'動作、機台名稱或位置', 'aria-label':'搜尋已記錄器材'});
  const region = select([['','全部部位'], ...BODY_REGIONS.map(r=>[r.id,r.name])], regionId ?? previousRegion,
    {'aria-label':'依訓練部位找器材'});
  const results = el('div', {class:'equipment-results'});
  const count = el('p', {class:'equipment-count', role:'status'});
  const availableRegions = BODY_REGIONS.filter((item) =>
    shortcuts.some((shortcut) => {
      const roles = MUSCLE_ROLES[shortcut.record.data.exerciseId];
      return roles?.primary.includes(item.id) || roles?.support.includes(item.id);
    }),
  );
  const chipButtons = [['', '全部'], ...availableRegions.map((r) => [r.id, r.name])].map(
    ([id, label]) =>
      button(
        label,
        () => {
          region.value = id;
          draw();
        },
        {
          class: 'region-quick-chip',
          'data-region-chip': id,
          'aria-pressed': String(region.value === id),
        },
      ),
  );
  const quickChips =
    availableRegions.length > 1
      ? el('div', { class: 'region-quick-chips', role: 'group', 'aria-label': '快速依部位篩選器材' }, ...chipButtons)
      : null;
  function draw() {
    for (const chip of chipButtons) {
      chip.setAttribute('aria-pressed', String(chip.dataset.regionChip === region.value));
    }
    const terms = search.value.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
    const filtered = shortcuts.filter(shortcut => {
      const roles = MUSCLE_ROLES[shortcut.record.data.exerciseId];
      const matchesRegion = !region.value || roles?.primary.includes(region.value) || roles?.support.includes(region.value);
      const text = `${shortcut.name} ${shortcut.machine} ${shortcut.unit} ${shortcut.record.data.posture ?? ''}`.toLocaleLowerCase();
      return matchesRegion && terms.every(term => text.includes(term));
    });
    const filtering = terms.length || region.value;
    const primary = filtering ? filtered : filtered.slice(0, PRIMARY_LIMIT);
    const additional = filtering ? [] : filtered.slice(PRIMARY_LIMIT);
    const children = primary.map(shortcut => shortcutButton(shortcut, actions, container, today));
    if (additional.length) children.push(el(
      'details', {class:'equipment-more'},
      el('summary', {}, `其他已記錄器材（${additional.length}）`),
      el('div', {class:'equipment-more-grid'}, additional.map(shortcut => shortcutButton(shortcut, actions, container, today))),
    ));
    if (!filtered.length) children.push(el(
      'p', {class:'equipment-empty'}, '沒有符合的已記錄器材，請調整或清除篩選。',
    ));
    results.replaceChildren(...children);
    count.textContent = filtering
      ? `找到 ${filtered.length} 項器材／動作${region.value ? '（含主要與協同部位）' : ''}`
      : `最近使用 · 共 ${shortcuts.length} 項器材／動作`;
  }
  search.addEventListener('input', draw);
  region.addEventListener('change', draw);
  container.replaceChildren(
    ...(quickChips ? [quickChips] : []),
    el('details',{class:'equipment-search',open:wasFiltering || Boolean(search.value) || Boolean(regionId)},
      el('summary',{},'依部位找器材／搜尋'),
      el('div',{class:'equipment-filters'},field('依訓練部位找器材',region),
        button('清除篩選',()=>{search.value='';region.value='';draw();region.focus();},{class:'quiet'})),
      field('搜尋已記錄器材',search)), count, results);
  draw();
}
