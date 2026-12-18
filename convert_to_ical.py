#!/usr/bin/env python3
# SPDX-License-Identifier: AGPL-3.0-only
# Copyright © 2026 Tingkai Lyu
"""Convert a University of Liverpool timetable JSON export to iCalendar."""

from __future__ import annotations

import argparse
import json
import re
import sys
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Iterable


DAY_OFFSETS = {
    "MON": 0,
    "TUE": 1,
    "WED": 2,
    "THU": 3,
    "FRI": 4,
    "SAT": 5,
    "SUN": 6,
}
TIME_RE = re.compile(r"([01]\d|2[0-3]):[0-5]\d", re.ASCII)
WEEK_TOKEN_RE = re.compile(r"^S\d+\s+(\d{1,2})(?:\s*-\s*S\d+\s+(\d{1,2}))?$", re.IGNORECASE | re.ASCII)
CONTROL_CHARS_RE = re.compile(r"[\x00-\x08\x0b-\x1f\x7f-\x9f]")
# The URL property is written unescaped, so only plain https links are allowed.
MODULE_URL_RE = re.compile(r"https://[^\s\x00-\x1f\x7f-\x9f]+", re.IGNORECASE)


def escape_ical(value: Any) -> str:
    """Escape an RFC 5545 TEXT value; line breaks become \\n and other control characters are dropped."""
    text = str(value).replace("\r\n", "\n").replace("\r", "\n")
    return (
        CONTROL_CHARS_RE.sub("", text)
        .replace("\\", "\\\\")
        .replace("\n", "\\n")
        .replace(";", "\\;")
        .replace(",", "\\,")
    )


def fold_line(line: str, limit: int = 75) -> list[str]:
    """Fold an iCalendar content line without splitting a UTF-8 sequence."""
    pieces: list[str] = []
    current = ""
    current_bytes = 0
    byte_limit = limit

    for char in line:
        size = len(char.encode("utf-8"))
        if current and current_bytes + size > byte_limit:
            pieces.append(current)
            current = " " + char
            current_bytes = 1 + size
            byte_limit = limit
        else:
            current += char
            current_bytes += size

    pieces.append(current)
    return pieces


def add_line(lines: list[str], name: str, value: Any) -> None:
    lines.extend(fold_line(f"{name}:{value}"))


def parse_week_ranges(value: str) -> list[tuple[int, int]]:
    tokens = [token.strip() for token in str(value).split(",") if token.strip()]
    matches = [WEEK_TOKEN_RE.fullmatch(token) for token in tokens]
    if not tokens or any(match is None for match in matches):
        raise ValueError(f"Cannot parse teachingWeeks: {value!r}")
    ranges = [(int(match.group(1)), int(match.group(2) or match.group(1))) for match in matches]
    if any(start < 1 or end < start or end > 53 for start, end in ranges):
        raise ValueError(f"Invalid teachingWeeks range: {value!r}")
    return ranges


def local_stamp(day: date, hhmm: str) -> str:
    hour, minute = (int(part) for part in hhmm.split(":"))
    return datetime(day.year, day.month, day.day, hour, minute).strftime("%Y%m%dT%H%M%S")


def stable_hash(value: str) -> str:
    """FNV-1a over UTF-16 code units, matching stableHash in js/calendar.js."""
    encoded = value.encode("utf-16-le")
    result = 2166136261
    for index in range(0, len(encoded), 2):
        result ^= encoded[index] | (encoded[index + 1] << 8)
        result = (result * 16777619) & 0xFFFFFFFF
    return f"{result:08x}"


def break_weeks_before(week: int, breaks: list[tuple[int, int]]) -> int:
    """Calendar weeks skipped before a teaching week; mirrors breakWeeksBefore in js/timetable.js."""
    return sum(length for after_week, length in breaks if week > after_week)


def contiguous_ranges(weeks: list[int], breaks: list[tuple[int, int]]) -> list[tuple[int, int]]:
    ranges: list[tuple[int, int]] = []
    for week in weeks:
        previous = ranges[-1][1] if ranges else None
        if (
            previous is not None
            and week == previous + 1
            and break_weeks_before(week, breaks) == break_weeks_before(previous, breaks)
        ):
            ranges[-1] = (ranges[-1][0], week)
        else:
            ranges.append((week, week))
    return ranges


def last_sunday(year: int, month: int) -> date:
    day = date(year, month + 1, 1) - timedelta(days=1)
    return day - timedelta(days=(day.weekday() + 1) % 7)


def london_timezone(first_year: int, last_year: int) -> list[str]:
    """UK clocks change at 01:00 UTC on the last Sundays of March and October."""

    def observance(kind: str, offset_from: str, offset_to: str, name: str, start: str) -> list[str]:
        return [
            f"BEGIN:{kind}",
            f"TZOFFSETFROM:{offset_from}",
            f"TZOFFSETTO:{offset_to}",
            f"TZNAME:{name}",
            f"DTSTART:{start}",
            f"END:{kind}",
        ]

    lines = [
        "BEGIN:VTIMEZONE",
        "TZID:Europe/London",
        "X-LIC-LOCATION:Europe/London",
        *observance("STANDARD", "+0000", "+0000", "GMT", f"{first_year}0101T000000"),
    ]
    for year in range(first_year, last_year + 1):
        spring = last_sunday(year, 3).strftime("%Y%m%d")
        autumn = last_sunday(year, 10).strftime("%Y%m%d")
        lines += observance("DAYLIGHT", "+0000", "+0100", "BST", f"{spring}T010000")
        lines += observance("STANDARD", "+0100", "+0000", "GMT", f"{autumn}T020000")
    lines.append("END:VTIMEZONE")
    return lines


def source_weeks(event: dict[str, Any]) -> list[int]:
    weeks = {week for start, end in parse_week_ranges(event["teachingWeeks"]) for week in range(start, end + 1)}
    return sorted(weeks)


def event_date(week_one_monday: date, week: int, day_code: str, breaks: list[tuple[int, int]]) -> date:
    return week_one_monday + timedelta(weeks=week - 1 + break_weeks_before(week, breaks), days=DAY_OFFSETS[day_code])


def parse_teaching_breaks(value: Any) -> list[tuple[int, int]]:
    """Mirror normalizeTeachingBreaks in js/timetable.js: (afterWeek, weeks) pairs, sorted."""
    if value is None:
        return []
    if not isinstance(value, list):
        raise ValueError("teachingBreaks must be a list.")

    def whole(number: Any) -> bool:
        return isinstance(number, int) and not isinstance(number, bool) and 1 <= number <= 52

    breaks = []
    for gap in value:
        if not isinstance(gap, dict) or not whole(gap.get("afterWeek")) or not whole(gap.get("weeks")):
            raise ValueError("Each entry in teachingBreaks needs whole-number afterWeek and weeks between 1 and 52.")
        breaks.append((gap["afterWeek"], gap["weeks"]))
    breaks.sort()
    if len({after_week for after_week, _ in breaks}) != len(breaks):
        raise ValueError("teachingBreaks lists the same afterWeek more than once.")
    return breaks


def event_components(
    event: dict[str, Any],
    week_one_monday: date,
    breaks: list[tuple[int, int]],
    timezone_name: str,
    dtstamp: str,
) -> Iterable[list[str]]:
    """Mirror the web app's default export settings."""
    day_code = event["day"]

    description = "\n".join(
        f"{prefix}: {event[field]}"
        for prefix, field in (
            ("Activity", "activity"),
            ("Type", "deliveryType"),
            ("Teaching Weeks", "teachingWeeks"),
            ("Academic", "academic"),
        )
        if event.get(field)
    )
    for range_start, range_end in contiguous_ranges(source_weeks(event), breaks):
        event_day = event_date(week_one_monday, range_start, day_code, breaks)
        count = range_end - range_start + 1
        uid_source = "|".join(
            [
                event["activity"],
                event["day"],
                event["start"],
                str(range_start),
                str(range_end),
                week_one_monday.isoformat(),
            ]
        )
        lines = ["BEGIN:VEVENT"]
        add_line(lines, "UID", f"{stable_hash(uid_source)}@timetables.xjtlu.uk")
        add_line(lines, "DTSTAMP", dtstamp)
        add_line(lines, f"DTSTART;TZID={timezone_name}", local_stamp(event_day, event["start"]))
        add_line(lines, f"DTEND;TZID={timezone_name}", local_stamp(event_day, event["end"]))
        if count > 1:
            add_line(lines, "RRULE", f"FREQ=WEEKLY;COUNT={count}")
        add_line(lines, "SUMMARY", escape_ical(event["moduleCode"]))
        add_line(lines, "LOCATION", escape_ical(event.get("location") or ""))
        add_line(lines, "DESCRIPTION", escape_ical(description))
        if event.get("moduleUrl"):
            add_line(lines, "URL", event["moduleUrl"])
        add_line(lines, "CATEGORIES", escape_ical(event["moduleCode"]))
        add_line(lines, "X-UOL-ACTIVITY", escape_ical(event["activity"]))
        add_line(lines, "X-UOL-TEACHING-WEEK", range_start)
        lines.append("END:VEVENT")
        yield lines


def minutes_from_time(value: str) -> int:
    hours, minutes = (int(part) for part in value.split(":"))
    return hours * 60 + minutes


def validate_payload(payload: Any) -> None:
    """Mirror the event checks in validatePayload (js/timetable.js)."""

    def is_text(value: Any) -> bool:
        return isinstance(value, str) and value.strip() != ""

    def is_optional_text(value: Any) -> bool:
        return value is None or isinstance(value, str)

    if not isinstance(payload, dict):
        raise ValueError("The JSON root must be an object.")
    events = payload.get("events")
    if not isinstance(events, list) or not events:
        raise ValueError("The JSON must contain a non-empty events array.")
    if not is_optional_text(payload.get("calendarName")):
        raise ValueError("calendarName must be text.")
    for index, event in enumerate(events, start=1):
        prefix = f"Event {index}"
        if not isinstance(event, dict):
            raise ValueError(f"{prefix} must be an object.")
        if not isinstance(event.get("day"), str) or event["day"] not in DAY_OFFSETS:
            raise ValueError(f"{prefix} has an invalid day.")
        times = (event.get("start"), event.get("end"))
        if not all(isinstance(value, str) and TIME_RE.fullmatch(value) for value in times):
            raise ValueError(f"{prefix} has an invalid start or end time.")
        if minutes_from_time(event["end"]) <= minutes_from_time(event["start"]):
            raise ValueError(f"{prefix} must end after it starts.")
        if not all(is_text(event.get(field)) for field in ("moduleCode", "moduleTitle", "activity")):
            raise ValueError(f"{prefix} is missing moduleCode, moduleTitle, or activity.")
        if not all(is_optional_text(event.get(field)) for field in ("deliveryType", "academic", "location", "moduleUrl")):
            raise ValueError(f"{prefix} has a deliveryType, academic, location, or moduleUrl that is not text.")
        if event.get("moduleUrl") and not MODULE_URL_RE.fullmatch(event["moduleUrl"]):
            raise ValueError(f"{prefix} has a moduleUrl that is not an https:// link.")
        if not isinstance(event.get("teachingWeeks"), str):
            raise ValueError(f"{prefix} has teachingWeeks that are not text.")
        parse_week_ranges(event["teachingWeeks"])


def convert(payload: dict[str, Any]) -> str:
    validate_payload(payload)
    timezone_name = payload.get("timezone") or "Europe/London"
    if timezone_name != "Europe/London":
        # The VTIMEZONE below encodes UK daylight-saving rules only.
        raise ValueError(
            f"Unsupported timezone {timezone_name!r}; the Python converter only supports Europe/London."
        )
    if not payload.get("weekOneMonday"):
        raise ValueError("weekOneMonday is missing; add the semester's first teaching Monday (YYYY-MM-DD) to the JSON.")
    week_one_text = payload["weekOneMonday"]
    week_one_monday = None
    if isinstance(week_one_text, str) and re.fullmatch(r"\d{4}-\d{2}-\d{2}", week_one_text, re.ASCII):
        try:
            week_one_monday = date.fromisoformat(week_one_text)
        except ValueError:
            pass
    if week_one_monday is None or week_one_monday.weekday() != 0:
        raise ValueError("weekOneMonday must be a valid Monday date (YYYY-MM-DD).")
    if "teachingBreaks" not in payload and payload.get("semester") == 2:
        # Semester 2 week numbers skip the Easter break, so dates after it need the break.
        raise ValueError(
            "teachingBreaks is missing; Semester 2 week numbers skip the Easter break. "
            'Add it to the JSON, for example "teachingBreaks": [{"afterWeek": 7, "weeks": 3}], or [] if there is none.'
        )
    breaks = parse_teaching_breaks(payload.get("teachingBreaks"))
    generated_at = payload.get("generatedAt")
    if generated_at:
        parsed = datetime.fromisoformat(generated_at.replace("Z", "+00:00"))
        dtstamp = parsed.astimezone(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    else:
        dtstamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")

    years = [
        event_date(week_one_monday, week, event["day"], breaks).year
        for event in payload["events"]
        for week in source_weeks(event)
    ]
    description = " ".join(
        f"University of Liverpool {payload.get('academicYear') or ''} Semester {payload.get('semester') or ''} timetable".split()
    )
    lines = [
        "BEGIN:VCALENDAR",
        "VERSION:2.0",
        "PRODID:-//UoL Timetable Converter//UoL JSON to iCalendar//EN",
        "CALSCALE:GREGORIAN",
        "METHOD:PUBLISH",
    ]
    add_line(lines, "X-WR-CALNAME", escape_ical(payload.get("calendarName") or "University of Liverpool Timetable"))
    add_line(lines, "X-WR-CALDESC", escape_ical(description))
    add_line(lines, "X-WR-TIMEZONE", timezone_name)
    add_line(lines, "X-APPLE-CALENDAR-COLOR", "#243352")
    lines += london_timezone(min(years), max(years))

    for event in payload["events"]:
        for component in event_components(event, week_one_monday, breaks, timezone_name, dtstamp):
            lines.extend(component)

    lines.append("END:VCALENDAR")
    return "\r\n".join(lines) + "\r\n"


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("input", type=Path, help="Timetable JSON file")
    parser.add_argument("output", type=Path, help="Destination .ics file")
    args = parser.parse_args()

    try:
        payload = json.loads(args.input.read_text(encoding="utf-8"))
        calendar = convert(payload)
    except (OSError, ValueError) as error:
        sys.exit(f"Error: {error}")
    args.output.write_text(calendar, encoding="utf-8", newline="")
    print(f"Wrote {args.output} from {len(payload['events'])} activity patterns")


if __name__ == "__main__":
    main()
