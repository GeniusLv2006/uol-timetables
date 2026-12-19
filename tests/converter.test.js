import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

import { buildOutputs } from "../js/calendar.js";
import { defaultPreferences, getEffectiveEvents } from "../js/preferences.js";
import { validatePayload } from "../js/timetable.js";

const run = promisify(execFile);
const script = fileURLToPath(new URL("../convert_to_ical.py", import.meta.url));
const source = JSON.parse(await readFile(new URL("fixtures/timetable.json", import.meta.url), "utf8"));
const hasPython = await run("python3", ["--version"]).then(() => true, () => false);

async function convertWithPython(payload) {
  const directory = await mkdtemp(join(tmpdir(), "uol-timetable-"));
  try {
    const input = join(directory, "timetable.json");
    const output = join(directory, "timetable.ics");
    await writeFile(input, JSON.stringify(payload));
    await run("python3", [script, input, output]);
    return await readFile(output, "utf8");
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

function convertWithBrowserCode(payload) {
  const validated = validatePayload(structuredClone(payload));
  const preferences = defaultPreferences(validated);
  return buildOutputs(validated, preferences, getEffectiveEvents(validated, preferences))[0].ical;
}

test("Python converter matches the web app's default export", { skip: !hasPython && "python3 is not installed" }, async () => {
  const payload = structuredClone(source);
  payload.events[0].teachingWeeks = "S1 01, S1 02, S1 03-S1 08, S1 10";
  payload.events[0].location = "Central Teaching Hub, Room 1; Floor 2";
  payload.events[1].academic = "Dr Zoë Ångström 高级讲师 ".repeat(3).trim();
  payload.events[2].moduleUrl = "https://tulip.liv.ac.uk/mods/student/DEMO202_202627.htm";
  assert.equal(await convertWithPython(payload), convertWithBrowserCode(payload));
});

test("Python converter matches the web app across the Semester 2 Easter break", { skip: !hasPython && "python3 is not installed" }, async () => {
  const payload = { ...structuredClone(source), semester: 2, weekOneMonday: "2027-02-01", teachingBreaks: [{ afterWeek: 7, weeks: 3 }] };
  payload.events[0].teachingWeeks = "S2 01-S2 07, S2 08-S2 12";
  payload.events[1].teachingWeeks = "S2 07, S2 08-S2 11";
  const ical = await convertWithPython(payload);
  assert.equal(ical, convertWithBrowserCode(payload));
  assert.match(ical, /DTSTART;TZID=Europe\/London:20270412T/);
});

test("Python converter needs teachingBreaks for Semester 2 and checks them like the web app", { skip: !hasPython && "python3 is not installed" }, async () => {
  const missing = { ...structuredClone(source), semester: 2, weekOneMonday: "2027-02-01" };
  await assert.rejects(convertWithPython(missing), /teachingBreaks is missing/);
  for (const teachingBreaks of [{ afterWeek: 7, weeks: 3 }, [{ afterWeek: 7 }], [{ afterWeek: true, weeks: 3 }], [{ afterWeek: 7, weeks: 53 }], [{ afterWeek: 7, weeks: 1 }, { afterWeek: 7, weeks: 2 }]]) {
    const payload = { ...missing, teachingBreaks };
    assert.throws(() => validatePayload(structuredClone(payload)), /teachingBreaks/);
    await assert.rejects(convertWithPython(payload), (error) => /teachingBreaks/.test(error.stderr) && !/Traceback/.test(error.stderr));
  }
});

test("Python converter cleans line breaks and control characters like the web app", { skip: !hasPython && "python3 is not installed" }, async () => {
  const payload = structuredClone(source);
  payload.events[0].location = "Hall\rATTENDEE:mailto:a@example.com\r\nAnnex\u0000\u000b\u0085";
  payload.events[1].academic = "Dr A\rDr B";
  payload.calendarName = "Timetable\r\nX-INJECTED:1";
  assert.equal(await convertWithPython(payload), convertWithBrowserCode(payload));
});

test("Python converter rejects the payloads the web app rejects", { skip: !hasPython && "python3 is not installed" }, async () => {
  const cases = [
    [{ moduleUrl: "javascript:alert(1)" }, /not an https:\/\/ link/],
    [{ moduleUrl: "https://example.com/\nBEGIN:VALARM" }, /not an https:\/\/ link/],
    [{ moduleCode: { code: "DEMO101" } }, /missing moduleCode/],
    [{ location: 101 }, /not text/],
    [{ day: "mon" }, /invalid day/],
    [{ day: ["MON"] }, /invalid day/],
    [{ start: "25:00" }, /invalid start or end time/],
    [{ end: "09:00" }, /must end after it starts/],
    [{ teachingWeeks: "S1 54" }, /Invalid (week|teachingWeeks) range/],
  ];
  for (const [fields, message] of cases) {
    const payload = structuredClone(source);
    Object.assign(payload.events[0], fields);
    assert.throws(() => validatePayload(structuredClone(payload)), message);
    await assert.rejects(convertWithPython(payload), message);
  }
  const tuesday = { ...structuredClone(source), weekOneMonday: "2026-09-29" };
  assert.throws(() => validatePayload(structuredClone(tuesday)), /valid Monday/);
  await assert.rejects(convertWithPython(tuesday), (error) => /valid Monday/.test(error.stderr) && !/Traceback/.test(error.stderr));
});

test("Python converter refuses timezones it cannot describe", { skip: !hasPython && "python3 is not installed" }, async () => {
  const payload = { ...structuredClone(source), timezone: "Asia/Shanghai" };
  await assert.rejects(convertWithPython(payload), /only supports Europe\/London/);
});

test("Python converter explains a missing Week One", { skip: !hasPython && "python3 is not installed" }, async () => {
  const payload = { ...structuredClone(source), weekOneMonday: "" };
  await assert.rejects(convertWithPython(payload), /weekOneMonday is missing/);
});

test("the published sample is valid and converts identically in Python", { skip: !hasPython && "python3 is not installed" }, async () => {
  const sample = JSON.parse(await readFile(new URL("../timetable.sample.json", import.meta.url), "utf8"));
  assert.equal(await convertWithPython(sample), convertWithBrowserCode(sample));
});
