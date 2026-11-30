// Turns a parsed Canvas gradebook (see parseGradebook.js) into Blackboard-style
// "grade history" rows, and serializes them to the formats Blackboard's own
// Grade History download uses.
//
// IMPORTANT, and the reason this file exists in the shape it does: a Canvas
// "Export Entire Gradebook" CSV is a SNAPSHOT. It holds each student's current
// score per assignment and nothing else -- no edit timestamps, no editor, no
// IP address, no earlier values. Blackboard's grade history is an audit log with
// all of those. So every row built here is a "current value as of the snapshot
// date" row; the Blackboard columns Canvas can't supply (Last Edited by: ...,
// Attempt Submitted) are left empty rather than invented.
//
// Pure functions, no I/O, no persistence.

import Papa from "papaparse";
import { classifyCell } from "./parseGradebook.js";
import { lookupTimes } from "./submissionTimes.js";

/** Blackboard's exact header row, in order (from a real Blackboard download). */
export const BLACKBOARD_HEADERS = [
  "Date",
  "Column",
  "Last Edited by: Name",
  "Last Edited by: Username",
  "Last Edited by: Role",
  "Last Edited by: IP Address",
  "User",
  "Type",
  "Value",
  "Attempt Submitted",
  "Event",
];

/** Compact layout: only columns a Canvas snapshot can actually fill. */
export const COMPACT_HEADERS = [
  "Date",
  "Column",
  "User",
  "Student ID",
  "Type",
  "Value",
  "Points Possible",
  "Event",
];

/** Compact layout when submission/graded times were merged in. */
export const COMPACT_HEADERS_WITH_TIMES = [
  "Date",
  "Column",
  "User",
  "Student ID",
  "Type",
  "Value",
  "Points Possible",
  "Attempt Submitted",
  "Event",
];

export const EVENTS = {
  graded: "Current Grade",
  excused: "Excused",
  missing: "No Grade Recorded",
  upcoming: "Not Yet Graded",
  needsGrading: "Submitted (needs grading)",
  total: "Course Total",
};

const MONTHS = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
];

/** "Feb 7, 2020 11:01:45 AM" -- the exact style Blackboard writes. */
export function formatBlackboardDate(date) {
  const h24 = date.getHours();
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  const pad = (n) => String(n).padStart(2, "0");
  return `${MONTHS[date.getMonth()]} ${date.getDate()}, ${date.getFullYear()} ${h12}:${pad(
    date.getMinutes()
  )}:${pad(date.getSeconds())} ${h24 < 12 ? "AM" : "PM"}`;
}

/**
 * Canvas filenames often start with a timestamp, e.g. "2026-11-30T0915_Grades-CIS115.csv"
 * or "20261130T0915_...". If we can find one, that's the true snapshot time; otherwise
 * the caller falls back to "now".
 */
export function guessSnapshotDateFromFilename(filename) {
  const m = /(\d{4})-?(\d{2})-?(\d{2})T(\d{2})(\d{2})/.exec(filename || "");
  if (!m) return null;
  const d = new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], 0);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** Canvas exports "Last, First"; Blackboard's history shows "First Last". */
export function displayName(canvasName, firstLast) {
  if (!firstLast) return canvasName;
  const i = canvasName.indexOf(",");
  if (i === -1) return canvasName;
  const last = canvasName.slice(0, i).trim();
  const first = canvasName.slice(i + 1).trim();
  return first && last ? `${first} ${last}` : canvasName;
}

/**
 * Build the history rows.
 *
 * options:
 *   snapshotDate: Date            -- goes in the Date column of every row
 *   firstLast: boolean            -- show "First Last" instead of "Last, First"
 *   includeUpcoming: boolean      -- also list assignments nobody has a grade for yet
 *   includeTotals: boolean        -- add Current Score / Current Grade rows per student
 *   order: "assignment" | "student" | "date"   ("date" = newest first, like Blackboard)
 *   times: Map | null             -- from parseSubmissionTimes(); adds real submitted/graded times
 *
 * Date column rule: when times are loaded, a row's Date is when it was graded
 * (or, for submitted work still waiting on a grade, when it was submitted --
 * Blackboard's "Attempt submitted (needs grading)" does the same). Rows with
 * no matching time keep the snapshot date.
 *
 * Each row is a plain object; serializers pick the columns they need.
 */
export function buildHistoryRows(parseResult, options) {
  const {
    snapshotDate,
    firstLast = true,
    includeUpcoming = false,
    includeTotals = false,
    order = "assignment",
    times = null,
  } = options;
  const { assignments, students } = parseResult;
  const date = formatBlackboardDate(snapshotDate);

  const make = (student, column, type, value, pointsPossible, event, hit = null) => {
    let when = null;
    if (hit) when = hit.graded || (event === EVENTS.needsGrading ? hit.submitted : null);
    return {
      date: when ? formatBlackboardDate(when) : date,
      dateMs: (when || snapshotDate).getTime(),
      column,
      user: displayName(student.name, firstLast),
      studentId: student.sisUserId || student.id || "",
      type,
      value,
      pointsPossible,
      attemptSubmitted: hit?.submitted ? formatBlackboardDate(hit.submitted) : "",
      matched: Boolean(hit),
      event,
    };
  };

  const forStudent = (student) => {
    const out = [];
    for (const a of assignments) {
      const cell = classifyCell(student.cells[a.key], a.upcoming);
      const hit = times ? lookupTimes(times, student, a.title, displayName(student.name, true)) : null;
      if (cell.type === "upcoming") {
        if (includeUpcoming) {
          out.push(make(student, a.title, "Grade", "", a.pointsPossible, EVENTS.upcoming));
        }
        continue;
      }
      if (cell.type === "excused") {
        out.push(make(student, a.title, "Grade", "EX", a.pointsPossible, EVENTS.excused, hit));
      } else if (cell.type === "missing") {
        // A blank score with a submission on file is work waiting to be graded.
        const waiting = hit?.submitted && !hit.graded;
        out.push(
          make(student, a.title, "Grade", "", a.pointsPossible, waiting ? EVENTS.needsGrading : EVENTS.missing, hit)
        );
      } else {
        out.push(make(student, a.title, "Grade", cell.display, a.pointsPossible, EVENTS.graded, hit));
      }
    }
    return out;
  };

  const totalsFor = (student) => {
    const out = [];
    if (student.currentScore) {
      out.push(make(student, "Current Score (%)", "Total", student.currentScore, "", EVENTS.total));
    }
    if (student.currentGrade) {
      out.push(make(student, "Current Grade", "Total", student.currentGrade, "", EVENTS.total));
    }
    return out;
  };

  if (order === "student") {
    return students.flatMap((s) => [...forStudent(s), ...(includeTotals ? totalsFor(s) : [])]);
  }

  if (order === "date") {
    const all = students.flatMap((s) => [...forStudent(s), ...(includeTotals ? totalsFor(s) : [])]);
    // Array.prototype.sort is stable, so ties keep roster/assignment order.
    return all.sort((a, b) => b.dateMs - a.dateMs);
  }

  // order === "assignment": gradebook column order, students in roster order within each.
  const perStudent = students.map(forStudent);
  const rows = [];
  const maxLen = Math.max(0, ...perStudent.map((r) => r.length));
  // Rows per student can differ in length only when includeUpcoming is off and
  // assignments are upcoming -- but upcoming is class-wide, so lengths are equal.
  // Interleave by index to keep each assignment's rows together.
  for (let i = 0; i < maxLen; i++) {
    for (const list of perStudent) if (list[i]) rows.push(list[i]);
  }
  if (includeTotals) {
    for (const s of students) rows.push(...totalsFor(s));
  }
  return rows;
}

// ---------- serializers ----------

/** Guard against spreadsheet formula injection in text we didn't generate. */
function safeText(s) {
  const t = (s ?? "").toString();
  return /^[=+@\t\r]/.test(t) || /^-(?!\d)/.test(t) ? `'${t}` : t;
}

function rowToFields(row, blackboardLayout, hasTimes = false) {
  if (blackboardLayout) {
    return [
      row.date,
      safeText(row.column),
      "", "", "", "", // Last Edited by: Name / Username / Role / IP -- not in a Canvas export
      safeText(row.user),
      row.type,
      row.value,
      row.attemptSubmitted, // empty unless Exporter times were merged in
      row.event,
    ];
  }
  if (hasTimes) {
    return [
      row.date,
      safeText(row.column),
      safeText(row.user),
      safeText(row.studentId),
      row.type,
      row.value,
      row.pointsPossible,
      row.attemptSubmitted,
      row.event,
    ];
  }
  return [
    row.date,
    safeText(row.column),
    safeText(row.user),
    safeText(row.studentId),
    row.type,
    row.value,
    row.pointsPossible,
    row.event,
  ];
}

export function headersFor(blackboardLayout, hasTimes = false) {
  if (blackboardLayout) return BLACKBOARD_HEADERS;
  return hasTimes ? COMPACT_HEADERS_WITH_TIMES : COMPACT_HEADERS;
}

const q = (s) => `"${String(s ?? "").replace(/"/g, '""')}"`;

/**
 * Blackboard's download is a tab-delimited text file with an .xls extension:
 * every field double-quoted, LF line endings, two empty trailing fields on
 * each line. Matched here byte-for-byte for the Blackboard layout.
 */
export function toBlackboardText(rows, blackboardLayout, hasTimes = false) {
  const tail = blackboardLayout ? "\t\t" : "";
  const lines = [
    headersFor(blackboardLayout, hasTimes).map(q).join("\t") + tail,
    ...rows.map((r) => rowToFields(r, blackboardLayout, hasTimes).map(q).join("\t") + tail),
  ];
  return lines.join("\n") + "\n";
}

/** UTF-16LE with a BOM, as Blackboard writes it (Excel opens it directly). */
export function encodeUtf16le(text) {
  const out = new Uint8Array(2 + text.length * 2);
  out[0] = 0xff;
  out[1] = 0xfe;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    out[2 + i * 2] = c & 0xff;
    out[3 + i * 2] = c >> 8;
  }
  return out;
}

export function toBlackboardXlsBytes(rows, blackboardLayout, hasTimes = false) {
  return encodeUtf16le(toBlackboardText(rows, blackboardLayout, hasTimes));
}

/** UTF-8 with BOM so Excel reads accents correctly. */
export function toCsvText(rows, blackboardLayout, hasTimes = false) {
  const csv = Papa.unparse(
    {
      fields: headersFor(blackboardLayout, hasTimes),
      data: rows.map((r) => rowToFields(r, blackboardLayout, hasTimes)),
    },
    { newline: "\r\n" }
  );
  return "﻿" + csv + "\r\n";
}

/** Distinct counts for the preview screen. */
export function summarizeRows(rows) {
  const byEvent = {};
  let matchable = 0;
  let matched = 0;
  for (const r of rows) {
    byEvent[r.event] = (byEvent[r.event] || 0) + 1;
    if (r.type === "Grade" && r.event !== EVENTS.upcoming) {
      matchable++;
      if (r.matched) matched++;
    }
  }
  return { total: rows.length, byEvent, matchable, matched };
}
