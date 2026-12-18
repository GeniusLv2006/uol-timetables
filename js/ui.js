import { DESCRIPTION_FIELDS } from "./constants.js";

export function renderOutputFiles(elements, outputs, onDownload) {
  elements.outputFiles.hidden = outputs.length < 2;
  elements.outputFiles.replaceChildren(...(outputs.length < 2 ? [] : outputs.map((output) => {
    const row = document.createElement("div");
    row.className = "output-file";
    const name = document.createElement("span");
    const file = document.createElement("b");
    file.textContent = output.filename;
    file.title = output.filename;
    const count = document.createElement("small");
    count.textContent = `${output.sessions} ${output.sessions === 1 ? "class" : "classes"}`;
    name.append(file, count);
    const button = document.createElement("button");
    button.type = "button";
    button.className = "plain";
    button.textContent = "Download";
    button.setAttribute("aria-label", `Download ${output.filename}`);
    button.addEventListener("click", () => onDownload(output));
    row.append(name, button);
    return row;
  })));
}

export function renderDiagnostics(elements, issues) {
  elements.diagnostics.hidden = !issues.length;
  const groups = new Map();
  for (const issue of issues) {
    const match = /^(Overlap|Duplicate): (.+) on .+\.$/.exec(issue);
    const label = match ? (match[1] === "Duplicate" ? `${match[2]} twice` : match[2]) : issue;
    groups.set(label, (groups.get(label) || 0) + 1);
  }
  elements.diagnosticsCount.textContent = groups.size === 1 ? "Two classes overlap" : `${groups.size} pairs of classes overlap`;
  elements.diagnosticsList.replaceChildren(...[...groups].slice(0, 6).map(([label, count]) => {
    const item = document.createElement("li");
    const times = document.createElement("span");
    times.textContent = count === 1 ? "once" : `${count} times`;
    item.append(label, times);
    return item;
  }));
}

export function renderSummary(elements, { preferences, entries, occurrences, issues, outputs }, onDownload) {
  const modules = new Set(entries.map(({ event }) => event.moduleCode));
  elements.loadedName.textContent = preferences.calendarName;
  elements.loadedMeta.textContent = occurrences.length
    ? `${modules.size} ${modules.size === 1 ? "module" : "modules"}, ${occurrences.length} ${occurrences.length === 1 ? "class" : "classes"}`
    : "No classes match your options";
  elements.exportIcal.textContent = outputs.length > 1 ? `Download ${outputs.length} calendars` : "Download calendar";
  elements.exportIcal.disabled = !outputs.length;
  elements.copyIcal.disabled = !outputs.length;
  elements.settingsMessage.hidden = true;
  renderDiagnostics(elements, issues);
  renderOutputFiles(elements, outputs, onDownload);
}

// Clears the last valid result so nothing stale can be downloaded.
export function renderSummaryUnavailable(elements, preferences, message) {
  elements.loadedName.textContent = preferences?.calendarName || "Your timetable";
  elements.loadedMeta.textContent = "Check your options";
  elements.exportIcal.textContent = "Download calendar";
  elements.exportIcal.disabled = true;
  elements.copyIcal.disabled = true;
  elements.settingsMessage.textContent = message;
  elements.settingsMessage.hidden = false;
  renderDiagnostics(elements, []);
  renderOutputFiles(elements, [], () => {});
}

function renderMappingList(container, values, preferences, preferenceKey, placeholder, onChange) {
  container.replaceChildren(...values.map((value) => {
    const row = document.createElement("label");
    row.className = "mapping-row";
    const code = document.createElement("code");
    code.textContent = value;
    code.title = value;
    const input = document.createElement("input");
    input.type = "text";
    input.placeholder = placeholder;
    input.value = preferences[preferenceKey][value] || "";
    input.addEventListener("input", () => {
      preferences[preferenceKey][value] = input.value;
      onChange();
    });
    row.append(code, input);
    return row;
  }));
}

function renderDescriptionFields(elements, preferences, onChange) {
  elements.descriptionFields.replaceChildren(...preferences.descriptionOrder.map((key, index) => {
    const row = document.createElement("div");
    row.className = "field-order-row";
    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.checked = Boolean(preferences.descriptionEnabled[key]);
    checkbox.setAttribute("aria-label", `Include ${DESCRIPTION_FIELDS[key].label}`);
    checkbox.addEventListener("change", () => {
      preferences.descriptionEnabled[key] = checkbox.checked;
      onChange();
    });
    const label = document.createElement("span");
    label.textContent = DESCRIPTION_FIELDS[key].label;
    const up = document.createElement("button");
    up.type = "button";
    up.textContent = "↑";
    up.title = "Move up";
    up.setAttribute("aria-label", `Move ${DESCRIPTION_FIELDS[key].label} up`);
    up.disabled = index === 0;
    const down = document.createElement("button");
    down.type = "button";
    down.textContent = "↓";
    down.title = "Move down";
    down.setAttribute("aria-label", `Move ${DESCRIPTION_FIELDS[key].label} down`);
    down.disabled = index === preferences.descriptionOrder.length - 1;
    const move = (offset) => {
      const next = index + offset;
      [preferences.descriptionOrder[index], preferences.descriptionOrder[next]] = [preferences.descriptionOrder[next], preferences.descriptionOrder[index]];
      renderDescriptionFields(elements, preferences, onChange);
      onChange();
    };
    up.addEventListener("click", () => move(-1));
    down.addEventListener("click", () => move(1));
    row.append(checkbox, label, up, down);
    return row;
  }));
}

function renderFilters(elements, payload, preferences, onChange) {
  const types = [...new Set(payload.events.map((event) => event.deliveryType || "Not Specified"))].sort();
  const activities = new Set(payload.events.map((event) => event.activity));
  const updateToggleLabels = () => {
    elements.selectAllTypes.textContent = preferences.includedDeliveryTypes.length === types.length ? "Clear all" : "Select all";
    elements.selectAllActivities.textContent = preferences.includedActivities.length === activities.size ? "Clear all" : "Select all";
  };
  updateToggleLabels();
  elements.deliveryFilters.replaceChildren(...types.map((type) => {
    const label = document.createElement("label");
    label.className = "filter-item";
    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.checked = preferences.includedDeliveryTypes.includes(type);
    checkbox.addEventListener("change", () => {
      preferences.includedDeliveryTypes = checkbox.checked
        ? [...new Set([...preferences.includedDeliveryTypes, type])]
        : preferences.includedDeliveryTypes.filter((item) => item !== type);
      updateToggleLabels();
      onChange();
    });
    const text = document.createElement("span");
    text.textContent = type;
    label.append(checkbox, text);
    return label;
  }));
  elements.activityFilters.replaceChildren(...payload.events.map((event) => {
    const label = document.createElement("label");
    label.className = "activity-filter-item";
    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.checked = preferences.includedActivities.includes(event.activity);
    checkbox.dataset.activity = event.activity;
    checkbox.addEventListener("change", () => {
      preferences.includedActivities = checkbox.checked
        ? [...new Set([...preferences.includedActivities, event.activity])]
        : preferences.includedActivities.filter((item) => item !== event.activity);
      // Rows sharing an activity code are one filter; keep their boxes in step.
      elements.activityFilters.querySelectorAll("input").forEach((other) => {
        if (other.dataset.activity === event.activity) other.checked = checkbox.checked;
      });
      updateToggleLabels();
      onChange();
    });
    const text = document.createElement("span");
    text.innerHTML = `<strong></strong><small></small>`;
    text.querySelector("strong").textContent = event.activity;
    text.querySelector("small").textContent = `${event.day.charAt(0)}${event.day.slice(1).toLowerCase()} ${event.start}–${event.end}`;
    const code = document.createElement("em");
    code.textContent = event.moduleCode;
    label.append(checkbox, text, code);
    return label;
  }));
}

export function renderProfiles(elements, profiles) {
  const current = elements.profileSelect.value;
  elements.profileSelect.replaceChildren(
    new Option("Current settings", ""),
    ...Object.keys(profiles).sort().map((name) => new Option(name, name)),
  );
  if (current in profiles) elements.profileSelect.value = current;
}

export function syncControls(elements, payload, preferences, profiles, onChange) {
  elements.titleFormat.value = preferences.titleFormat;
  elements.customTitle.value = preferences.customTitle;
  elements.customTitleGroup.hidden = preferences.titleFormat !== "custom";
  elements.calendarName.value = preferences.calendarName;
  elements.fileName.value = preferences.fileName;
  elements.calendarDescription.value = preferences.calendarDescription;
  elements.calendarColor.value = preferences.calendarColor;
  elements.locationFormat.value = preferences.locationFormat;
  elements.reminderMinutes.value = preferences.reminderMinutes;
  elements.customReminder.value = preferences.customReminderMinutes;
  elements.customReminderGroup.hidden = preferences.reminderMinutes !== "custom";
  elements.weekOne.value = preferences.weekOneMonday;
  elements.timezone.value = preferences.timezone;
  elements.semesterStart.value = preferences.semesterStart;
  elements.semesterEnd.value = preferences.semesterEnd;
  elements.breakAfterWeek.value = preferences.teachingBreaks[0]?.afterWeek ?? "";
  elements.breakLength.value = preferences.teachingBreaks[0]?.weeks ?? "";
  elements.includeWeeks.value = preferences.includeWeeks;
  elements.excludeWeeks.value = preferences.excludeWeeks;
  elements.readingWeek.value = preferences.readingWeek;
  for (const [name, value] of [["recurrence-mode", preferences.recurrenceMode], ["split-mode", preferences.splitMode]]) {
    document.querySelectorAll(`input[name="${name}"]`).forEach((radio) => { radio.checked = radio.value === value; });
  }
  const modules = [...new Set(payload.events.map((event) => event.moduleCode))].sort();
  const locations = [...new Set(payload.events.map((event) => event.location).filter(Boolean))].sort();
  renderMappingList(elements.moduleAliases, modules, preferences, "moduleAliases", "Short name", onChange);
  renderMappingList(elements.locationAliases, locations, preferences, "locationAliases", "Short name", onChange);
  renderDescriptionFields(elements, preferences, onChange);
  renderFilters(elements, payload, preferences, onChange);
  renderProfiles(elements, profiles);
}
