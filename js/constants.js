// First teaching Monday per "academicYear:semester", from
// https://www.liverpool.ac.uk/term-dates/. Add a Semester 2 date only together
// with its entry in KNOWN_TEACHING_BREAKS below.
export const KNOWN_WEEK_ONE_DATES = {
  "2026/27:1": "2026-09-28",
  "2026/27:2": "2027-02-01",
  "2027/28:1": "2027-09-27",
  "2027/28:2": "2028-01-31",
  "2028/29:1": "2028-09-25",
  "2028/29:2": "2029-01-29",
};

// Semester 2 week numbers count teaching weeks only: the 2026/27 timetable runs
// S2 01-S2 12 and splits every range at S2 07 / S2 08 around the three-week
// Easter break (22 March to 9 April 2027). Each entry lists the calendar weeks
// skipped after a teaching week.
export const KNOWN_TEACHING_BREAKS = {
  "2026/27:2": [{ afterWeek: 7, weeks: 3 }],
  "2027/28:2": [{ afterWeek: 9, weeks: 3 }],
  "2028/29:2": [{ afterWeek: 8, weeks: 3 }],
};

export const DAY_OFFSETS = {
  MON: 0,
  TUE: 1,
  WED: 2,
  THU: 3,
  FRI: 4,
  SAT: 5,
  SUN: 6,
};

export const DESCRIPTION_FIELDS = {
  activity: { label: "Activity code", prefix: "Activity", field: "activity" },
  deliveryType: { label: "Type", prefix: "Type", field: "deliveryType" },
  teachingWeeks: { label: "Teaching weeks", prefix: "Teaching Weeks", field: "teachingWeeks" },
  academic: { label: "Staff", prefix: "Academic", field: "academic" },
  moduleUrl: { label: "Module link", prefix: "Module", field: "moduleUrl" },
  source: { label: "Timetable source", prefix: "Source", field: "source" },
};
