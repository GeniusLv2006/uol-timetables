import assert from "node:assert/strict";
import test from "node:test";

import { bookmarkletCode } from "../js/bookmarklet.js";

function cell(innerText = "", { colSpan = 1, rowSpan = 1, event = false } = {}) {
  const paragraphs = event
    ? [`${innerText} - Example Module [ON CAMPUS LECTURE]`, `${innerText}/LEC/A/01`, innerText, "", "", "S2 01-S2 07"]
    : [];
  return {
    innerText,
    colSpan,
    rowSpan,
    classList: { contains: (name) => event && name === "sm-event" },
    querySelectorAll: () => paragraphs.map((text) => ({ innerText: text })),
    querySelector: () => null,
  };
}

const blank = (count) => Array.from({ length: count }, () => cell());
const session = (code, colSpan, rowSpan = 1) => cell(code, { colSpan, rowSpan, event: true });

// Runs the code exactly as a saved bookmark would, against a minimal page.
// Browsers strip newlines from the URL, so they are stripped here too.
async function extract(rows) {
  const table = { querySelectorAll: () => [{ cells: [] }, ...rows.map((cells) => ({ cells }))] };
  const element = { style: {}, setAttribute() {}, remove() {} };
  const page = {
    document: {
      querySelector: (selector) => (selector === "table" ? table : null),
      createElement: () => element,
      body: { appendChild() {} },
    },
    location: { href: "https://timetables.liverpool.ac.uk/mytimetable/semester?semester=2" },
    navigator: { clipboard: { writeText: async (text) => { page.copied = text; } } },
    setTimeout() {},
    alert: (message) => { throw new Error(message); },
  };
  const code = bookmarkletCode.replace(/^javascript:/, "").replace(/[\r\n]/g, "");
  const names = ["document", "location", "navigator", "setTimeout", "alert"];
  await new Function(...names, `return ${code}`)(...names.map((name) => page[name]));
  return JSON.parse(page.copied).events.map(({ day, start, end, moduleCode }) => `${day} ${start}-${end} ${moduleCode}`);
}

test("the bookmarklet keeps times aligned when overlapping sessions split a day into rows", async () => {
  assert.deepEqual(await extract([
    [cell("Mon", { rowSpan: 2 }), ...blank(2), session("COMP301", 6), session("COMP304", 2), ...blank(11)],
    [...blank(2), session("COMP302", 2), session("COMP303", 2), session("COMP304", 2), ...blank(13)],
    [cell("Tue"), ...blank(2), session("COMP302", 2), ...blank(17)],
  ]), [
    "MON 09:00-12:00 COMP301",
    "MON 12:00-13:00 COMP304",
    "MON 09:00-10:00 COMP302",
    "MON 10:00-11:00 COMP303",
    "MON 11:00-12:00 COMP304",
    "TUE 09:00-10:00 COMP302",
  ]);
});

test("the bookmarklet handles a later row that starts with a session or has an empty day cell", async () => {
  assert.deepEqual(await extract([
    [cell("Mon", { rowSpan: 2 }), session("COMP101", 4), ...blank(17)],
    [session("COMP102", 2), ...blank(19)],
    [cell("Tue"), ...blank(2), session("COMP103", 2), ...blank(17)],
    [cell(""), ...blank(2), session("COMP104", 2), ...blank(17)],
  ]), [
    "MON 08:00-10:00 COMP101",
    "MON 08:00-09:00 COMP102",
    "TUE 09:00-10:00 COMP103",
    "TUE 09:00-10:00 COMP104",
  ]);
});

test("the bookmarklet skips columns covered by a session that spans rows", async () => {
  assert.deepEqual(await extract([
    [cell("Mon", { rowSpan: 2 }), ...blank(2), session("COMP201", 2, 2), session("COMP202", 2), ...blank(15)],
    [...blank(2), session("COMP203", 2), ...blank(15)],
  ]), [
    "MON 09:00-10:00 COMP201",
    "MON 10:00-11:00 COMP202",
    "MON 10:00-11:00 COMP203",
  ]);
});
