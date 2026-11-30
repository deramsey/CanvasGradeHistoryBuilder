// Reads the CSV written by the Canvas Grade History Exporter (v1.1.0 or newer)
// and indexes each student's submitted/graded times by assignment, so they can
// be merged into the Blackboard-style history rows.
//
// Why a second file: a Canvas gradebook export has no submission or grading
// times at all. They only exist in Canvas's submissions data, which the
// Exporter app reads with an API token. This page never talks to Canvas, so it
// takes that app's CSV instead. Pure functions, no I/O.

import Papa from "papaparse";

// Exporter v1.1.0 wrote "(UTC)" columns; later versions write "(ISO)" columns with
// an Eastern (or chosen-zone) offset. Both are exact instants, so accept either.
const SUBMITTED_NAMES = ["Submitted At (ISO)", "Submitted At (UTC)"];
const GRADED_NAMES = ["Graded At (ISO)", "Graded At (UTC)"];

// The first exporter builds wrote only display columns such as
// "Submitted (Local Time)" = "2026-02-04 03:00 PM" in the exporter's chosen zone
// (default US Eastern). Those can still be read if we assume that zone.
const LEGACY_SUBMITTED = "Submitted (Local Time)";
const LEGACY_GRADED = "Graded (Local Time)";
export const LEGACY_ZONE = "America/New_York";

export class SubmissionTimesError extends Error {}

/** Offset (ms) of `zone` from UTC at the instant `utcMs`. */
function zoneOffsetMs(utcMs, zone) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: zone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(new Date(utcMs));
  const get = (t) => Number(parts.find((p) => p.type === t).value);
  const asUtc = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"), get("second"));
  return asUtc - Math.floor(utcMs / 1000) * 1000;
}

/** "2026-02-04 03:00 PM" read as wall-clock time in `zone` -> Date, or null. */
export function parseLocalDisplay(text, zone = LEGACY_ZONE) {
  const m = /^(\d{4})-(\d{2})-(\d{2}) (\d{1,2}):(\d{2}) (AM|PM)$/i.exec((text ?? "").toString().trim());
  if (!m) return null;
  let h = Number(m[4]) % 12;
  if (m[6].toUpperCase() === "PM") h += 12;
  const wall = Date.UTC(+m[1], +m[2] - 1, +m[3], h, +m[5]);
  const first = wall - zoneOffsetMs(wall, zone);
  const instant = wall - zoneOffsetMs(first, zone); // second pass settles DST edges
  return new Date(instant);
}

/** Lowercase, collapse whitespace, strip diacritics-insensitive differences lightly. */
function normText(s) {
  return (s ?? "").toString().normalize("NFC").trim().replace(/\s+/g, " ").toLowerCase();
}

/** Canvas gradebook headers carry a " (123456)" suffix the Exporter's names don't. */
export function normTitle(title) {
  return normText((title ?? "").toString().replace(/\s*\(\d+\)\s*$/, ""));
}

function parseUtc(text) {
  const t = (text ?? "").toString().trim();
  if (!t) return null;
  const d = new Date(t);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** Best entry wins: higher attempt number, then later submitted, then later graded. */
function better(a, b) {
  if (!a) return b;
  const rank = (e) => [e.attempt ?? 0, e.submitted?.getTime() ?? 0, e.graded?.getTime() ?? 0];
  const ra = rank(a);
  const rb = rank(b);
  for (let i = 0; i < 3; i++) {
    if (rb[i] !== ra[i]) return rb[i] > ra[i] ? b : a;
  }
  return a;
}

/**
 * @returns {{ index: Map<string, {submitted: Date|null, graded: Date|null, attempt: number|null}>,
 *             rowCount: number, gradedCount: number, submittedCount: number,
 *             sample: {student: string, assignment: string} }}
 */
export function parseSubmissionTimes(csvText) {
  if (!csvText || !csvText.trim()) throw new SubmissionTimesError("This file is empty.");
  const result = Papa.parse(csvText.replace(/^﻿/, "").trim(), {
    header: true,
    skipEmptyLines: true,
  });
  const fields = result.meta?.fields || [];
  if (!fields.includes("Assignment Name") || !(fields.includes("Student SIS ID") || fields.includes("Student Name"))) {
    throw new SubmissionTimesError(
      "This doesn't look like a Canvas Grade History Exporter CSV. Export one with that app and upload it here."
    );
  }
  let submittedCol = SUBMITTED_NAMES.find((n) => fields.includes(n));
  let gradedCol = GRADED_NAMES.find((n) => fields.includes(n));
  let legacy = false;
  if (!submittedCol && !gradedCol) {
    // Older exporter file: fall back to the readable local-time columns.
    if (fields.includes(LEGACY_SUBMITTED) || fields.includes(LEGACY_GRADED)) {
      legacy = true;
      submittedCol = fields.includes(LEGACY_SUBMITTED) ? LEGACY_SUBMITTED : null;
      gradedCol = fields.includes(LEGACY_GRADED) ? LEGACY_GRADED : null;
    } else {
      throw new SubmissionTimesError(
        "This CSV has no submission or graded time columns, so there is nothing to add. Export the course again with the Canvas Grade History Exporter and add that file."
      );
    }
  }
  const readTime = (value) => (legacy ? parseLocalDisplay(value) : parseUtc(value));

  const index = new Map();
  let gradedCount = 0;
  let submittedCount = 0;
  for (const row of result.data) {
    const title = normTitle(row["Assignment Name"]);
    if (!title) continue;
    const entry = {
      submitted: submittedCol ? readTime(row[submittedCol]) : null,
      graded: gradedCol ? readTime(row[gradedCol]) : null,
      attempt: Number.parseInt(row["Attempt"], 10) || null,
    };
    if (entry.graded) gradedCount++;
    if (entry.submitted) submittedCount++;
    const keys = [];
    const sis = normText(row["Student SIS ID"]);
    const name = normText(row["Student Name"]);
    if (sis) keys.push(`sis:${sis}|${title}`);
    if (name) keys.push(`name:${name}|${title}`);
    for (const k of keys) index.set(k, better(index.get(k), entry));
  }
  if (index.size === 0) {
    throw new SubmissionTimesError("No usable rows were found in this CSV.");
  }
  const first = result.data[0] || {};
  return {
    index,
    rowCount: result.data.length,
    gradedCount,
    submittedCount,
    legacy,
    sample: {
      student: first["Student SIS ID"] || first["Student Name"] || "",
      assignment: first["Assignment Name"] || "",
    },
  };
}

/**
 * Find the times for one gradebook student + assignment. `firstLastName` is
 * the student's name as "First Last" (the Exporter writes Canvas's display name).
 */
export function lookupTimes(index, student, assignmentTitle, firstLastName) {
  if (!index) return null;
  const title = normTitle(assignmentTitle);
  const sis = normText(student.sisUserId);
  if (sis) {
    const hit = index.get(`sis:${sis}|${title}`);
    if (hit) return hit;
  }
  return index.get(`name:${normText(firstLastName)}|${title}`) || null;
}

/**
 * Lets the times CSV (Canvas Grade Times bookmark or Exporter app) stand on its
 * own, with no gradebook. It already holds each student's grade, so build the
 * same structure parseGradebook returns: one cell per student per assignment,
 * using the latest attempt. Students with no row for an assignment get a blank
 * cell, which the caller drops (nothing was submitted or graded).
 */
export function timesToGradebook(csvText) {
  const times = parseSubmissionTimes(csvText);
  const parsed = Papa.parse(csvText.replace(/^﻿/, "").trim(), { header: true, skipEmptyLines: true });
  const titles = [];
  const seenTitles = new Set();
  const people = new Map();
  for (const row of parsed.data) {
    const title = (row["Assignment Name"] ?? "").toString().trim();
    if (!title) continue;
    if (!seenTitles.has(title)) {
      seenTitles.add(title);
      titles.push(title);
    }
    const name = (row["Student Name"] ?? "").toString().trim();
    const sis = (row["Student SIS ID"] ?? "").toString().trim();
    const key = sis || normText(name);
    if (!key) continue;
    let p = people.get(key);
    if (!p) {
      p = { name, id: "", sisUserId: sis, sisLoginId: "", section: "", cells: {}, attempts: {},
        currentScore: "", finalScore: "", currentGrade: "", finalGrade: "" };
      people.set(key, p);
    }
    const attempt = Number.parseInt(row["Attempt"], 10) || 0;
    if (p.attempts[title] === undefined || attempt >= p.attempts[title]) {
      p.attempts[title] = attempt;
      p.cells[title] = (row["Grade"] ?? "").toString().trim();
    }
  }
  const students = [...people.values()].map((p) => {
    const s = { ...p };
    delete s.attempts;
    for (const t of titles) if (s.cells[t] === undefined) s.cells[t] = "";
    return s;
  });
  const assignments = titles.map((t) => ({ key: t, title: t, pointsPossible: "", upcoming: false }));
  return {
    times,
    parseResult: { assignments, students, warnings: [], testStudentExcludedCount: 0 },
  };
}
