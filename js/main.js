import { bookmarkletCode } from "./bookmarklet.js";
import { buildOutputs } from "./calendar.js";
import { installContactReveal } from "./contact.js";
import { buildOccurrences, findDiagnostics } from "./diagnostics.js";
import { elements } from "./dom.js";
import {
  adoptPayload,
  changeTeachingBreaks,
  changeWeekOne,
  defaultPreferences,
  getEffectiveEvents,
  mergePreferences,
  validatePreferences,
} from "./preferences.js";
import { loadProfiles, saveProfiles } from "./profiles.js";
import { installPrivacyControls } from "./privacy.js";
import { normalizeTeachingBreaks, validatePayload } from "./timetable.js";
import { renderProfiles, renderSummary, renderSummaryUnavailable, syncControls } from "./ui.js";
import { createWeekView } from "./week.js";

const state = {
  payload: null,
  preferences: null,
  outputs: [],
  preferencesPayload: null,
  pendingExports: [],
  pasted: false,
  freshPayload: false,
  inputTimer: null,
  toastTimer: null,
};

const weekView = createWeekView(elements.weekView);

installContactReveal(document.querySelector("#reveal-email"));
installPrivacyControls({
  openButton: document.querySelector("#open-privacy"),
  dialog: document.querySelector("#privacy-dialog"),
  toggle: document.querySelector("#analytics-enabled"),
  stateLabel: document.querySelector("#analytics-switch-state"),
  saveRegion: document.querySelector("#privacy-preference-save"),
  saveButton: document.querySelector("#save-privacy"),
  notify: showToast,
});

function showToast(message) {
  clearTimeout(state.toastTimer);
  elements.toast.textContent = message;
  elements.toast.classList.add("show");
  state.toastTimer = setTimeout(() => elements.toast.classList.remove("show"), 2800);
}

async function copyText(text, successMessage) {
  let copied = true;
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const temporary = document.createElement("textarea");
    temporary.value = text;
    temporary.className = "clipboard-fallback";
    document.body.appendChild(temporary);
    temporary.select();
    try {
      copied = document.execCommand("copy");
    } catch {
      copied = false;
    }
    temporary.remove();
  }
  showToast(copied ? successMessage : "Your browser blocked copying. Select the text and copy it yourself.");
}

function downloadCalendar(output) {
  const blob = new Blob([output.ical], { type: "text/calendar;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = output.filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function requestCalendarExport(outputs) {
  const requestedOutputs = Array.isArray(outputs) ? outputs : [outputs];
  if (!requestedOutputs.length) return;
  state.pendingExports = requestedOutputs;
  elements.exportDialog.returnValue = "";
  elements.exportDialog.showModal();
  document.documentElement.classList.add("has-open-dialog");
}

function confirmCalendarExport() {
  const outputs = state.pendingExports;
  state.pendingExports = [];
  outputs.forEach((output, index) => setTimeout(() => downloadCalendar(output), index * 120));
  showToast(outputs.length === 1 ? `${outputs[0].filename} downloaded.` : `${outputs.length} calendar files downloaded.`);
}

function refreshOutput() {
  if (!state.payload || !state.preferences) return;
  try {
    validatePreferences(state.preferences);
    const entries = getEffectiveEvents(state.payload, state.preferences);
    const occurrences = buildOccurrences(entries, state.preferences)
      .sort((a, b) => a.date - b.date || a.start - b.start);
    const issues = findDiagnostics(entries, state.preferences);
    state.outputs = buildOutputs(state.payload, state.preferences, entries);
    const modules = [...new Set(state.payload.events.map((event) => event.moduleCode))].sort();
    renderSummary(elements, {
      preferences: state.preferences,
      entries,
      occurrences,
      issues,
      outputs: state.outputs,
    }, requestCalendarExport);
    weekView.show({ entries, occurrences, preferences: state.preferences, modules }, { fresh: state.freshPayload });
    state.freshPayload = false;
  } catch (error) {
    state.outputs = [];
    renderSummaryUnavailable(elements, state.preferences, error.message);
  }
}

// One place decides which parts of the three steps are visible.
function setStage() {
  const loaded = Boolean(state.payload);
  elements.stepGet.classList.toggle("is-done", loaded);
  elements.stepPaste.classList.toggle("is-done", loaded);
  elements.stepDownload.classList.toggle("is-waiting", !loaded);
  elements.getBody.hidden = loaded && elements.showGet.getAttribute("aria-expanded") !== "true";
  elements.getDone.hidden = !loaded;
  elements.pasteEmpty.hidden = loaded;
  elements.pasteDone.hidden = !loaded;
  elements.downloadWait.hidden = loaded;
  elements.downloadBody.hidden = !loaded;
  elements.options.hidden = !loaded;
  elements.jsonArea.hidden = !state.showJson;
  elements.editJson.setAttribute("aria-expanded", String(Boolean(state.showJson)));
  elements.editJson.textContent = state.showJson ? "Hide JSON" : "Edit JSON";
}

function showJson(visible, focus = false) {
  state.showJson = visible;
  setStage();
  if (visible && focus) elements.jsonInput.focus();
}

function renderValid(payload) {
  const fresh = !state.payload;
  state.payload = payload;
  if (!state.preferences || !state.preferencesPayload) {
    state.preferences = defaultPreferences(payload);
    elements.profileSelect.value = "";
  } else if (payload !== state.preferencesPayload) {
    state.preferences = adoptPayload(state.preferences, state.preferencesPayload, payload);
  }
  state.preferencesPayload = payload;
  state.freshPayload = fresh;
  syncControls(elements, payload, state.preferences, loadProfiles(), refreshOutput);
  elements.validationMessage.hidden = true;
  setStage();
  refreshOutput();
}

function renderInvalid(message) {
  state.payload = null;
  state.outputs = [];
  elements.validationMessage.textContent = message;
  elements.validationMessage.hidden = !message;
  setStage();
  weekView.showExample();
}

// Returns true when the text held a valid timetable.
function processJson({ hideEditor = false } = {}) {
  const value = elements.jsonInput.value.trim();
  if (!value) {
    renderInvalid("");
    return false;
  }
  try {
    renderValid(validatePayload(JSON.parse(value)));
    if (hideEditor) showJson(false);
    return true;
  } catch (error) {
    const message = error instanceof SyntaxError
      ? "This isn’t timetable data. Click the bookmark on My Timetable, then paste again."
      : error.message;
    state.showJson = true;
    renderInvalid(message);
    return false;
  }
}

function importText(text, successMessage) {
  elements.jsonInput.value = text;
  if (processJson({ hideEditor: true }) && successMessage) showToast(successMessage);
}

async function loadFile(file) {
  if (!file) return;
  if (file.size > 5 * 1024 * 1024) {
    showToast("That file is larger than the 5 MB limit.");
    return;
  }
  importText(await file.text(), `${file.name} loaded.`);
}

function bindPreference(element, key, eventName = "input", transform = (value) => value) {
  element.addEventListener(eventName, () => {
    if (!state.preferences) return;
    state.preferences[key] = transform(element.value);
    refreshOutput();
  });
}

elements.bookmarklet.setAttribute("href", bookmarkletCode);
elements.bookmarklet.addEventListener("click", (event) => {
  event.preventDefault();
  showToast("Drag this button to your bookmarks bar, then click it on My Timetable.");
});
elements.copyBookmarklet.addEventListener("click", () => copyText(bookmarkletCode, "Code copied. Paste it as the address of a new bookmark."));
elements.showGet.addEventListener("click", () => {
  const open = elements.showGet.getAttribute("aria-expanded") !== "true";
  elements.showGet.setAttribute("aria-expanded", String(open));
  elements.showGet.textContent = open ? "Hide" : "Show how";
  setStage();
});

elements.pasteClipboard.addEventListener("click", async () => {
  let text = "";
  try {
    text = await navigator.clipboard.readText();
  } catch {
    showJson(true, true);
    showToast("Your browser blocked the clipboard. Paste into the box instead.");
    return;
  }
  if (!text.trim()) {
    showToast("The clipboard is empty. Click the bookmark on My Timetable first.");
    return;
  }
  importText(text, "Timetable pasted.");
});

// Pasting anywhere on the page, outside a form field, imports the timetable.
document.addEventListener("paste", (event) => {
  if (event.target.closest("input, textarea, select, [contenteditable]") || document.querySelector("dialog[open]")) return;
  const text = event.clipboardData?.getData("text") || "";
  if (!text.trim()) return;
  event.preventDefault();
  importText(text, "Timetable pasted.");
});

elements.showJson.addEventListener("click", () => showJson(true, true));
elements.editJson.addEventListener("click", () => showJson(!state.showJson, true));
elements.jsonInput.addEventListener("paste", () => {
  state.pasted = true;
});
elements.jsonInput.addEventListener("input", () => {
  clearTimeout(state.inputTimer);
  const hideEditor = state.pasted && !state.payload;
  state.pasted = false;
  state.inputTimer = setTimeout(() => processJson({ hideEditor }), 180);
});
elements.fileInput.addEventListener("change", () => loadFile(elements.fileInput.files[0]));

// Browsers don't always send dragleave when a drag passes over the page into
// another window. dragover repeats for as long as the file is over the page
// (at most about 550 ms apart), so the overlay goes once those events stop.
let dropTimer;
const hideDropOverlay = () => {
  clearTimeout(dropTimer);
  document.body.classList.remove("is-dropping");
};
const carriesFiles = (event) => [...(event.dataTransfer?.types || [])].includes("Files");
document.addEventListener("dragover", (event) => {
  if (!carriesFiles(event)) return;
  event.preventDefault();
  document.body.classList.add("is-dropping");
  clearTimeout(dropTimer);
  dropTimer = setTimeout(hideDropOverlay, 700);
});
document.addEventListener("drop", (event) => {
  if (!carriesFiles(event)) return;
  event.preventDefault();
  hideDropOverlay();
  loadFile(event.dataTransfer.files[0]);
});

elements.loadSample.addEventListener("click", async () => {
  try {
    const response = await fetch("timetable.sample.json");
    if (!response.ok) throw new Error();
    importText(JSON.stringify(await response.json(), null, 2), "Sample timetable loaded.");
  } catch {
    showToast("The sample couldn’t be loaded. Run the site from a local server.");
  }
});
elements.clearJson.addEventListener("click", () => {
  elements.jsonInput.value = "";
  elements.fileInput.value = "";
  state.showJson = false;
  processJson();
  elements.pasteClipboard.focus();
});
const optionTabs = [...elements.options.querySelectorAll('[role="tab"]')];
function selectOptionTab(tab, focus = false) {
  for (const other of optionTabs) {
    const selected = other === tab;
    other.setAttribute("aria-selected", String(selected));
    other.tabIndex = selected ? 0 : -1;
    document.getElementById(other.getAttribute("aria-controls")).hidden = !selected;
  }
  if (focus) tab.focus();
}
for (const tab of optionTabs) {
  tab.addEventListener("click", () => selectOptionTab(tab));
  tab.addEventListener("keydown", (event) => {
    const step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[event.key];
    const index = optionTabs.indexOf(tab);
    let next = null;
    if (step) next = optionTabs[(index + step + optionTabs.length) % optionTabs.length];
    if (event.key === "Home") next = optionTabs[0];
    if (event.key === "End") next = optionTabs.at(-1);
    if (!next) return;
    event.preventDefault();
    selectOptionTab(next, true);
  });
}

elements.titleFormat.addEventListener("change", () => {
  if (!state.preferences) return;
  state.preferences.titleFormat = elements.titleFormat.value;
  elements.customTitleGroup.hidden = state.preferences.titleFormat !== "custom";
  refreshOutput();
});
elements.reminderMinutes.addEventListener("change", () => {
  if (!state.preferences) return;
  state.preferences.reminderMinutes = elements.reminderMinutes.value;
  elements.customReminderGroup.hidden = state.preferences.reminderMinutes !== "custom";
  refreshOutput();
});

bindPreference(elements.customTitle, "customTitle");
bindPreference(elements.calendarName, "calendarName");
bindPreference(elements.fileName, "fileName");
bindPreference(elements.calendarDescription, "calendarDescription");
bindPreference(elements.calendarColor, "calendarColor");
bindPreference(elements.locationFormat, "locationFormat", "change");
bindPreference(elements.customReminder, "customReminderMinutes", "input", Number);
elements.weekOne.addEventListener("change", () => {
  if (!state.preferences) return;
  state.preferences = changeWeekOne(state.preferences, elements.weekOne.value);
  syncControls(elements, state.payload, state.preferences, loadProfiles(), refreshOutput);
  refreshOutput();
});
// The fields edit the first break; any further breaks from the JSON are kept.
function changeBreakFields() {
  if (!state.preferences) return;
  const afterWeek = elements.breakAfterWeek.value.trim();
  const length = elements.breakLength.value.trim();
  const rest = state.preferences.teachingBreaks.slice(1);
  let breaks;
  if (!afterWeek && !length) {
    breaks = rest;
  } else if (!afterWeek || !length) {
    return;
  } else {
    try {
      breaks = normalizeTeachingBreaks([{ afterWeek: Number(afterWeek), weeks: Number(length) }, ...rest], "the break settings");
    } catch {
      showToast("Break after week and break length must be whole numbers from 1 to 52.");
      return;
    }
  }
  state.preferences = changeTeachingBreaks(state.preferences, state.payload, breaks);
  syncControls(elements, state.payload, state.preferences, loadProfiles(), refreshOutput);
  refreshOutput();
}
elements.breakAfterWeek.addEventListener("change", changeBreakFields);
elements.breakLength.addEventListener("change", changeBreakFields);
bindPreference(elements.timezone, "timezone");
bindPreference(elements.semesterStart, "semesterStart", "change");
bindPreference(elements.semesterEnd, "semesterEnd", "change");
bindPreference(elements.includeWeeks, "includeWeeks");
bindPreference(elements.excludeWeeks, "excludeWeeks");
bindPreference(elements.readingWeek, "readingWeek");

for (const name of ["recurrence-mode", "split-mode"]) {
  document.querySelectorAll(`input[name="${name}"]`).forEach((radio) => {
    radio.addEventListener("change", () => {
      if (!state.preferences || !radio.checked) return;
      state.preferences[name === "recurrence-mode" ? "recurrenceMode" : "splitMode"] = radio.value;
      refreshOutput();
    });
  });
}

elements.selectAllTypes.addEventListener("click", () => {
  if (!state.payload || !state.preferences) return;
  const all = [...new Set(state.payload.events.map((event) => event.deliveryType || "Not Specified"))];
  state.preferences.includedDeliveryTypes = state.preferences.includedDeliveryTypes.length === all.length ? [] : all;
  syncControls(elements, state.payload, state.preferences, loadProfiles(), refreshOutput);
  refreshOutput();
});
elements.selectAllActivities.addEventListener("click", () => {
  if (!state.payload || !state.preferences) return;
  const all = [...new Set(state.payload.events.map((event) => event.activity))];
  state.preferences.includedActivities = state.preferences.includedActivities.length === all.length ? [] : all;
  syncControls(elements, state.payload, state.preferences, loadProfiles(), refreshOutput);
  refreshOutput();
});

elements.saveProfile.addEventListener("click", () => {
  if (!state.preferences) return;
  const name = elements.profileName.value.trim();
  if (!name) {
    showToast("Give these settings a name first.");
    elements.profileName.focus();
    return;
  }
  const profiles = loadProfiles();
  if (profiles[name] && !confirm(`Replace the saved settings “${name}”?`)) return;
  profiles[name] = structuredClone(state.preferences);
  if (!saveProfiles(profiles)) {
    showToast("This browser blocked saving. Check private browsing or storage settings.");
    return;
  }
  renderProfiles(elements, profiles);
  elements.profileSelect.value = name;
  elements.profileName.value = "";
  showToast(`${name} saved in this browser.`);
});
elements.profileSelect.addEventListener("change", () => {
  const name = elements.profileSelect.value;
  if (!name || !state.payload) return;
  const saved = loadProfiles()[name];
  if (!saved) return;
  state.preferences = mergePreferences(saved, state.payload, state.preferences);
  syncControls(elements, state.payload, state.preferences, loadProfiles(), refreshOutput);
  elements.profileSelect.value = name;
  refreshOutput();
  showToast("Saved settings applied.");
});
elements.deleteProfile.addEventListener("click", () => {
  const name = elements.profileSelect.value;
  if (!name) {
    showToast("Choose saved settings to delete.");
    return;
  }
  if (!confirm(`Delete the saved settings “${name}”?`)) return;
  const profiles = loadProfiles();
  delete profiles[name];
  if (!saveProfiles(profiles)) {
    showToast("This browser blocked the change to saved settings.");
    return;
  }
  elements.profileSelect.value = "";
  renderProfiles(elements, profiles);
  showToast(`${name} deleted.`);
});

elements.exportIcal.addEventListener("click", () => {
  if (!state.outputs.length) return;
  requestCalendarExport(state.outputs);
});
elements.exportDialog.addEventListener("close", () => {
  document.documentElement.classList.remove("has-open-dialog");
  if (elements.exportDialog.returnValue === "confirm") confirmCalendarExport();
  else state.pendingExports = [];
});
elements.exportDialog.addEventListener("click", (event) => {
  if (event.target === elements.exportDialog) elements.exportDialog.close("cancel");
});
elements.copyIcal.addEventListener("click", () => {
  if (!state.outputs.length) return;
  const suffix = state.outputs.length > 1 ? " Only the first calendar was copied." : "";
  copyText(state.outputs[0].ical, `Calendar text copied.${suffix}`);
});

processJson();
