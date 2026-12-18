import { DAY_OFFSETS } from "./constants.js";
import { formatLocation, titleForEvent } from "./preferences.js";
import { dateForWeek } from "./timetable.js";

const WEEKDAYS = ["MON", "TUE", "WED", "THU", "FRI"];
const WEEKEND = ["SAT", "SUN"];
const MIN_HOUR = 56;
const MAX_HOUR = 96;
const COLOURS = [
  { bg: "#dde7fc", bg2: "#eef3fe", fg: "#1c3d93" },
  { bg: "#d3efea", bg2: "#e9f7f5", fg: "#0a5048" },
  { bg: "#ebe0f6", bg2: "#f5effb", fg: "#56297c" },
  { bg: "#fbdfe6", bg2: "#fdeff3", fg: "#8a2140" },
  { bg: "#fbecc8", bg2: "#fdf5e3", fg: "#6b4800" },
  { bg: "#e1e8ef", bg2: "#eff3f7", fg: "#304a63" },
];

// Shown before any timetable is loaded: one made-up week, drawn in grey.
const EXAMPLE = [
  ["MON", "09:00", "10:00", "DEMO101", "Lecture Theatre A"],
  ["MON", "14:00", "16:00", "DEMO202", "Lab 3"],
  ["TUE", "10:00", "11:00", "DEMO303", "Room 101"],
  ["TUE", "13:00", "14:00", "DEMO404", "Lecture Theatre B"],
  ["WED", "11:00", "12:00", "DEMO101", "Room 204"],
  ["THU", "09:00", "10:00", "DEMO202", "Lecture Theatre A"],
  ["THU", "15:00", "16:00", "DEMO303", "Online"],
  ["FRI", "10:00", "12:00", "DEMO101", "Lab 1"],
].map(([day, start, end, title, place]) => ({ day, start: minutes(start), end: minutes(end), title, place, time: `${start}–${end}` }));

function minutes(value) {
  const [hours, mins] = value.split(":").map(Number);
  return hours * 60 + mins;
}

function formatDate(date, options) {
  return date.toLocaleDateString("en-GB", { timeZone: "UTC", ...options });
}

function capitalise(value) {
  const text = String(value || "").toLowerCase();
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function weekRanges(weeks) {
  const parts = [];
  let start = weeks[0];
  let previous = weeks[0];
  for (const week of [...weeks.slice(1), Infinity]) {
    if (week !== previous + 1) {
      parts.push(start === previous ? `${start}` : `${start}–${previous}`);
      start = week;
    }
    previous = week;
  }
  return parts.join(", ");
}

function isOnline(event) {
  return /online/i.test(event.location || "") || /online/i.test(event.deliveryType || "");
}

// Side-by-side lanes for sessions that overlap on the same day.
function assignLanes(items) {
  const laneEnds = [];
  for (const item of items) {
    let lane = laneEnds.findIndex((end) => end <= item.start);
    if (lane === -1) {
      lane = laneEnds.length;
      laneEnds.push(0);
    }
    laneEnds[lane] = item.end;
    item.lane = lane;
  }
  for (const item of items) {
    const overlapping = items.filter((other) => other.start < item.end && item.start < other.end);
    item.lanes = Math.max(...overlapping.map((other) => other.lane)) + 1;
  }
}

function overlaps(a, b) {
  return a.day === b.day && a.start < b.end && b.start < a.end;
}

// Weeks in which two different classes overlap on the same day.
function clashWeeks(occurrences) {
  const weeks = new Set();
  const byDay = new Map();
  for (const item of occurrences) {
    const key = `${item.week}|${item.event.day}`;
    byDay.set(key, [...(byDay.get(key) || []), item]);
  }
  for (const [key, list] of byDay) {
    const clash = list.some((a, i) => list.slice(i + 1).some((b) => a.event.activity !== b.event.activity && a.start < b.end && b.start < a.end));
    if (clash) weeks.add(Number(key.split("|")[0]));
  }
  return weeks;
}

function hourRange(items) {
  const starts = items.map((item) => item.start);
  const ends = items.map((item) => item.end);
  return {
    first: Math.min(9, Math.floor(Math.min(...starts, 9 * 60) / 60)),
    last: Math.max(17, Math.ceil(Math.max(...ends, 17 * 60) / 60)),
  };
}

export function createWeekView(root, { onWeekChange } = {}) {
  const heading = root.querySelector("#week-name");
  const subtitle = root.querySelector("#week-sub");
  const nav = root.querySelector("#week-nav");
  const grid = root.querySelector("#week-grid");
  const frame = root.querySelector("#week-frame");
  const popover = root.querySelector("#week-pop");
  const view = { data: null, week: null, open: null, hour: 58 };

  function block(item, index, { first, interactive }) {
    const element = document.createElement(interactive ? "button" : "div");
    if (interactive) element.type = "button";
    element.className = "event";
    if (item.online) element.classList.add("online");
    const colour = item.colour;
    if (colour) {
      element.style.setProperty("--bg", colour.bg);
      element.style.setProperty("--bg2", colour.bg2);
      element.style.setProperty("--fg", colour.fg);
    }
    element.style.setProperty("--i", index);
    if (item.clash) element.classList.add("clash");
    element.style.setProperty("top", `${((item.start - first * 60) / 60) * view.hour + 2}px`);
    const height = ((item.end - item.start) / 60) * view.hour - 4;
    element.style.setProperty("height", `${height}px`);
    // Show only whole lines: 12px of padding, 17px per line.
    element.style.setProperty("--lines", Math.max(1, Math.floor((height - 12) / 17)));
    element.style.setProperty("left", `calc(${(item.lane / item.lanes) * 100}% + 3px)`);
    element.style.setProperty("width", `calc(${100 / item.lanes}% - 6px)`);
    const lines = document.createElement("span");
    lines.className = "event-text";
    for (const text of [item.title, item.time, item.place]) {
      const line = document.createElement(text === item.title ? "b" : "span");
      // Let codes such as COMP220 break between letters and digits in narrow lanes.
      line.textContent = text === item.title ? text.replace(/([A-Za-z])(?=\d)/g, "$1\u200b") : text;
      lines.append(line);
    }
    element.append(lines);
    return element;
  }

  function drawGrid(days, items, { interactive, dates, arriving }) {
    const range = hourRange(items);
    grid.replaceChildren();
    grid.classList.toggle("is-example", !interactive);
    grid.classList.toggle("is-arriving", Boolean(arriving));
    grid.style.setProperty("--days", days.length);

    const corner = document.createElement("div");
    corner.className = "corner";
    grid.append(corner);
    for (const day of days) {
      const head = document.createElement("div");
      head.className = "day-head";
      const name = document.createElement("b");
      name.textContent = capitalise(day);
      head.append(name);
      if (dates) {
        const number = document.createElement("span");
        number.textContent = formatDate(dates[day], { day: "numeric" });
        head.append(number);
      }
      grid.append(head);
    }

    // On wide screens the hours stretch so the grid fills the window height.
    const span = range.last - range.first;
    if (innerWidth > 900) {
      const above = frame.getBoundingClientRect().top - root.getBoundingClientRect().top;
      const head = grid.querySelector(".day-head")?.offsetHeight || 40;
      const space = innerHeight - 48 - above - head;
      view.hour = Math.round(Math.min(MAX_HOUR, Math.max(MIN_HOUR, space / span)));
    } else {
      view.hour = 58;
    }
    grid.style.setProperty("--hour", `${view.hour}px`);

    const hours = document.createElement("div");
    hours.className = "hours";
    for (let hour = range.first; hour < range.last; hour += 1) {
      const row = document.createElement("div");
      const label = document.createElement("span");
      label.textContent = hour;
      row.append(label);
      hours.append(row);
    }
    grid.append(hours);

    let order = 0;
    for (const day of days) {
      const column = document.createElement("div");
      column.className = "day";
      column.style.setProperty("height", `${span * view.hour}px`);
      const dayItems = items.filter((item) => item.day === day).sort((a, b) => a.start - b.start || a.end - b.end);
      assignLanes(dayItems);
      for (const item of dayItems) {
        const element = block(item, order, { first: range.first, interactive });
        order += 1;
        if (interactive) {
          element.setAttribute("aria-expanded", String(view.open === item.key));
          element.setAttribute("aria-label", `${item.title}, ${capitalise(day)} ${item.time}, ${item.place || "no location"}`);
          element.addEventListener("click", (event) => {
            event.stopPropagation();
            view.open = view.open === item.key ? null : item.key;
            render();
          });
          if (view.open === item.key) requestAnimationFrame(() => showDetails(item, element));
        } else {
          element.setAttribute("aria-hidden", "true");
        }
        column.append(element);
      }
      grid.append(column);
    }
  }

  function showDetails(item, anchor) {
    popover.replaceChildren();
    const title = document.createElement("h3");
    title.textContent = item.detail.title;
    const list = document.createElement("dl");
    for (const [term, value] of item.detail.rows) {
      const dt = document.createElement("dt");
      dt.textContent = term;
      const dd = document.createElement("dd");
      dd.textContent = value;
      list.append(dt, dd);
    }
    popover.append(title, list);
    popover.hidden = false;
    const bounds = frame.getBoundingClientRect();
    const box = anchor.getBoundingClientRect();
    const width = popover.offsetWidth;
    const right = box.right - bounds.left + 10;
    const left = box.left - bounds.left - width - 10;
    popover.style.setProperty("left", `${right + width <= bounds.width ? right : Math.max(0, left)}px`);
    popover.style.setProperty("top", `${box.top - bounds.top}px`);
  }

  function closeDetails() {
    if (view.open === null) return false;
    view.open = null;
    popover.hidden = true;
    grid.querySelectorAll(".event[aria-expanded='true']").forEach((element) => element.setAttribute("aria-expanded", "false"));
    return true;
  }

  function drawNav(weeks, counts, clashes) {
    nav.replaceChildren();
    nav.hidden = !weeks.length;
    const arrow = (label, text, target) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "week-arrow";
      button.textContent = text;
      button.setAttribute("aria-label", label);
      button.disabled = !weeks.includes(target);
      button.addEventListener("click", () => go(target));
      return button;
    };
    nav.append(arrow("Previous week", "‹", weeks[weeks.indexOf(view.week) - 1]));
    for (let week = weeks[0]; week <= weeks.at(-1); week += 1) {
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = week;
      const count = counts.get(week) || 0;
      button.setAttribute("aria-label", `Week ${week}, ${count} ${count === 1 ? "class" : "classes"}`);
      button.setAttribute("aria-current", String(week === view.week));
      if (!count) button.classList.add("is-empty");
      if (clashes.has(week)) {
        button.classList.add("has-clash");
        button.setAttribute("aria-label", `Week ${week}, ${count} classes, some overlap`);
      }
      button.addEventListener("click", () => go(week));
      nav.append(button);
    }
    nav.append(arrow("Next week", "›", weeks[weeks.indexOf(view.week) + 1]));
  }

  function go(week) {
    if (!view.data || week === undefined || week === view.week) return;
    view.week = week;
    view.open = null;
    render();
    onWeekChange?.(week);
  }

  function render({ arriving = false } = {}) {
    popover.hidden = true;
    if (!view.data) {
      heading.textContent = "Example week";
      subtitle.textContent = "Paste your timetable to see your own classes here.";
      nav.hidden = true;
      drawGrid(WEEKDAYS, EXAMPLE.map((item) => ({ ...item })), { interactive: false });
      return;
    }

    const { occurrences, entries, preferences, modules } = view.data;
    const weeks = [...new Set(occurrences.map((item) => item.week))].sort((a, b) => a - b);
    if (!weeks.length) {
      heading.textContent = "No classes";
      subtitle.textContent = "Your filters leave nothing to show. Check More options.";
      nav.hidden = true;
      drawGrid(WEEKDAYS, [], { interactive: true });
      return;
    }
    if (!weeks.includes(view.week)) view.week = weeks[0];

    const counts = new Map();
    for (const item of occurrences) counts.set(item.week, (counts.get(item.week) || 0) + 1);
    const weeksByEvent = new Map(entries.map(({ event, weeks: eventWeeks }) => [event, eventWeeks]));
    const thisWeek = occurrences.filter((item) => item.week === view.week);
    const usesWeekend = occurrences.some((item) => WEEKEND.includes(item.event.day));
    const days = usesWeekend ? [...WEEKDAYS, ...WEEKEND] : WEEKDAYS;
    const dates = Object.fromEntries(days.map((day) => [day, dateForWeek(preferences.weekOneMonday, view.week, day, preferences.teachingBreaks)]));
    const lastDay = dates[days.at(-1)];

    heading.textContent = `Week ${view.week}`;
    subtitle.textContent = `${formatDate(dates.MON, { day: "numeric", month: "long" })} to ${formatDate(lastDay, { day: "numeric", month: "long", year: "numeric" })}`;
    drawNav(weeks, counts, clashWeeks(occurrences));

    const items = thisWeek
      .filter((item) => item.event.day in DAY_OFFSETS)
      .map((item, index) => {
        const { event } = item;
        const place = formatLocation(event, preferences);
        const shortPlace = place.split(/[,:·]/).at(-1).trim();
        return {
          key: `${event.activity}|${event.day}|${event.start}|${index}`,
          day: event.day,
          activity: event.activity,
          start: item.start,
          end: item.end,
          title: titleForEvent(event, preferences),
          time: `${event.start}–${event.end}`,
          place: shortPlace,
          online: isOnline(event),
          colour: COLOURS[Math.max(0, modules.indexOf(event.moduleCode)) % COLOURS.length],
          detail: {
            title: [event.moduleCode, event.moduleTitle].filter(Boolean).join(" "),
            rows: [
              ["When", `${formatDate(item.date, { weekday: "long", day: "numeric", month: "long" })}, ${event.start}–${event.end}`],
              ["Where", place || "Not listed"],
              ["Weeks", weekRanges(weeksByEvent.get(event) || [item.week])],
              ["Type", capitalise(event.deliveryType) || "Not listed"],
              ...(event.academic ? [["Staff", event.academic]] : []),
            ],
          },
        };
      });
    for (const item of items) {
      const others = items.filter((other) => other !== item && other.activity !== item.activity && overlaps(item, other));
      item.clash = others.length > 0;
      if (item.clash) item.detail.rows.push(["Overlaps", [...new Set(others.map((other) => other.title))].join(", ")]);
    }
    drawGrid(days, items, { interactive: true, dates, arriving });
  }

  document.addEventListener("click", (event) => {
    if (!event.target.closest("#week-pop")) closeDetails();
  });
  document.addEventListener("keydown", (event) => {
    if (event.target.closest("input, textarea, select, dialog") || event.metaKey || event.ctrlKey || event.altKey) return;
    if (event.key === "Escape" && closeDetails()) return;
    if (!view.data) return;
    const weeks = [...new Set(view.data.occurrences.map((item) => item.week))].sort((a, b) => a - b);
    const index = weeks.indexOf(view.week);
    if (event.key === "ArrowLeft") go(weeks[index - 1]);
    if (event.key === "ArrowRight") go(weeks[index + 1]);
  });
  let resizing = 0;
  addEventListener("resize", () => {
    cancelAnimationFrame(resizing);
    resizing = requestAnimationFrame(() => render());
  });

  return {
    showExample() {
      view.data = null;
      view.week = null;
      view.open = null;
      render();
    },
    show(data, { fresh = false } = {}) {
      view.data = data;
      view.open = null;
      if (fresh) view.week = null;
      render({ arriving: fresh });
    },
  };
}
