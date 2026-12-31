import { KNOWN_TEACHING_BREAKS, KNOWN_WEEK_ONE_DATES } from "./constants.js";

// Serialised with toString() into the bookmarklet, so the body cannot import
// modules; known Week One dates and teaching breaks are passed in instead.
export async function extractTimetable(knownStarts = {}, knownBreaks = {}) {
  try {
    const table = document.querySelector("table");
    if (!table) throw new Error("No timetable table was found on this page.");

    const pad = (value) => String(value).padStart(2, "0");
    const hhmm = (minutes) => `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`;
    const semester = Number(new URL(location.href).searchParams.get("semester") || 1);
    let previousDay = "";
    /* Rows still covered by a rowspan, per column. Overlapping sessions put a day on
       several rows, and only the first of those rows contains the day cell. */
    const coveredRows = [];
    const events = Array.from(table.querySelectorAll("tr")).slice(1).flatMap((row) => {
      const placed = [];
      let column = 0;
      const skipCovered = () => {
        while (coveredRows[column] > 0) coveredRows[column++] -= 1;
      };
      for (const cell of row.cells) {
        skipCovered();
        const span = cell.colSpan || 1;
        placed.push({ cell, span, logicalColumn: column });
        for (let end = column + span; column < end; column += 1) coveredRows[column] = (cell.rowSpan || 1) - 1;
      }
      while (column < coveredRows.length) {
        if (coveredRows[column] > 0) coveredRows[column] -= 1;
        column += 1;
      }
      const dayCell = placed.find(({ logicalColumn }) => logicalColumn === 0)?.cell;
      const detectedDay = (dayCell?.innerText || "").trim().toUpperCase();
      if (detectedDay) previousDay = detectedDay;
      const day = previousDay;
      const rowEvents = [];
      for (const { cell, span, logicalColumn } of placed) {
        if (logicalColumn > 0 && cell.classList.contains("sm-event")) {
          const paragraphs = Array.from(cell.querySelectorAll(":scope > p"));
          const description = (paragraphs[0]?.innerText || "").trim();
          const activity = (paragraphs[1]?.innerText || "").trim();
          const linkedModule = (paragraphs[2]?.innerText || "").trim();
          const academic = (paragraphs[3]?.innerText || "").trim() || null;
          const eventLocation = (paragraphs[4]?.innerText || "").trim() || null;
          const teachingWeeks = (paragraphs[5]?.innerText || "").trim();
          const match = description.match(/^(\S+)\s+-\s+(.*?)\s+\[([^\]]+)\]$/);
          const startMinutes = 8 * 60 + (logicalColumn - 1) * 30;
          rowEvents.push({
            day,
            start: hhmm(startMinutes),
            end: hhmm(startMinutes + span * 30),
            durationMinutes: span * 30,
            moduleCode: match?.[1] || linkedModule,
            moduleTitle: match?.[2] || description,
            deliveryType: match?.[3] || null,
            activity,
            academic,
            location: eventLocation,
            teachingWeeks,
            moduleUrl: cell.querySelector("a")?.href || null,
          });
        }
      }
      return rowEvents;
    });
    if (!events.length) throw new Error("No timetable events were found.");

    const moduleUrl = events.find((event) => event.moduleUrl)?.moduleUrl || "";
    const yearMatch = moduleUrl.match(/_(\d{4})(\d{2})\.htm/i);
    const academicYear = yearMatch ? `${yearMatch[1]}/${yearMatch[2]}` : "";
    const payload = {
      schemaVersion: 1,
      source: location.href,
      academicYear,
      semester,
      timezone: "Europe/London",
      weekOneMonday: knownStarts[`${academicYear}:${semester}`] || "",
      teachingBreaks: knownBreaks[`${academicYear}:${semester}`] || [],
      calendarName: `University of Liverpool · Semester ${semester}`,
      generatedAt: new Date().toISOString(),
      events,
    };
    const json = JSON.stringify(payload, null, 2);
    /* Matches the .toast in styles.css, which is not available on this page. */
    const notify = (message) => {
      document.querySelector("#uol-timetable-converter-notice")?.remove();
      const notice = document.createElement("div");
      notice.id = "uol-timetable-converter-notice";
      notice.setAttribute("role", "status");
      notice.textContent = message;
      Object.assign(notice.style, {
        position: "fixed", left: "50%", bottom: "24px", zIndex: "2147483647",
        transform: "translateX(-50%)", boxSizing: "border-box",
        width: "max-content", maxWidth: "min(420px, calc(100vw - 32px))",
        padding: "10px 16px", borderRadius: "10px",
        color: "#ffffff", background: "#1b2540",
        boxShadow: "0 12px 32px rgba(27,37,64,.25)",
        font: "400 15px/1.5 'Atkinson Hyperlegible Next', system-ui, -apple-system, 'Segoe UI', sans-serif",
        textAlign: "left", whiteSpace: "pre-line",
      });
      document.body.appendChild(notice);
      setTimeout(() => notice.remove(), 5000);
    };
    try {
      await navigator.clipboard.writeText(json);
      notify("Timetable copied.\nPaste it into UoL Timetable Converter.");
    } catch {
      const blob = new Blob([json], { type: "application/json;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `uol-timetable-semester-${semester}.json`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      notify("Your browser blocked the clipboard.\nThe timetable was saved as a .json file instead.");
    }
  } catch (error) {
    alert(`Timetable extraction failed: ${error.message}`);
  }
}

export const bookmarkletCode = `javascript:(${extractTimetable.toString()})(${JSON.stringify(KNOWN_WEEK_ONE_DATES)}, ${JSON.stringify(KNOWN_TEACHING_BREAKS)})`;
