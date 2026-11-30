// Pattern-based parser for a Canvas "Export Entire Gradebook" CSV.
//
// Deliberately does NOT rely on fixed column positions (see MVP plan Section 6.2 /
// Section 13): institution settings (SIS integration on/off, multiple sections,
// weighted assignment groups on/off, unposted-grade export toggle) all change which
// columns are present. Instead we detect column *roles* by header-name pattern.
//
// This module has no side effects and does no I/O — it takes CSV text in and returns
// a plain-data parse result. It never persists anything and never leaves the caller's
// memory space, in keeping with the tool's core "nothing leaves the browser" promise.

import Papa from "papaparse";

/** Known identity-column header names (Section 6.2), matched case-insensitively. */
const IDENTITY_HEADERS = new Set([
  "student",
  "id",
  "sis user id",
  "sis login id",
  "section",
]);

/**
 * Known summary/group-column suffixes (Section 6.2 / 6.3 / 13). A column is a
 * summary column if its header, once trimmed and lowercased, ENDS WITH one of
 * these — whether it's the whole-course version ("Current Score") or a
 * per-assignment-group version ("Assignments Current Score",
 * "Attendance/Discussion Current Score", etc.).
 *
 * Sorted longest-first purely so the "matched suffix" we report for debugging
 * is the most specific one; matching itself doesn't depend on order.
 */
const SUMMARY_SUFFIXES = [
  "unposted current score",
  "unposted final score",
  "unposted current points",
  "unposted final points",
  "unposted current grade",
  "unposted final grade",
  "current score",
  "final score",
  "current points",
  "final points",
  "current grade",
  "final grade",
].sort((a, b) => b.length - a.length);

/** The whole-course (no group prefix) summary columns we surface on each report. */
const OVERALL_COLUMNS = {
  currentScore: "current score",
  finalScore: "final score",
  currentGrade: "current grade",
  finalGrade: "final grade",
};

const POINTS_POSSIBLE_SCAN_ROWS = 5; // how many rows to scan looking for the marker
const MAX_ID_SUFFIX_SCAN = 200; // sanity guard, not a real limit on assignment count

class GradebookParseError extends Error {}

function norm(s) {
  return (s ?? "").toString().trim().toLowerCase();
}

function isBlankRow(row) {
  return row.every((cell) => norm(cell) === "");
}

/** Strip a trailing " (123456)"-style Canvas disambiguation ID from a title. */
function stripIdSuffix(title) {
  return title.replace(/\s*\(\d+\)\s*$/, "").trim();
}

/**
 * Detect whether a raw student name field is Canvas's "Test Student" pseudo-user.
 * Canvas exports it as "Student, Test" (Last, First), so a naive substring check
 * for "test student" would miss it — we check the Last/First pair explicitly, and
 * also fall back to a plain "test student" match in case of format variation.
 */
function isTestStudentName(rawName) {
  const name = norm(rawName);
  if (!name) return false;
  if (name === "test student") return true;
  const parts = name.split(",").map((p) => p.trim());
  if (parts.length === 2) {
    const [last, first] = parts;
    if (last === "student" && first === "test") return true;
  }
  return false;
}

function classifySuffix(header) {
  const h = norm(header);
  for (const suffix of SUMMARY_SUFFIXES) {
    if (h.endsWith(suffix)) return suffix;
  }
  return null;
}

/**
 * Parse a Canvas gradebook export.
 *
 * @param {string} csvText raw CSV file contents
 * @returns {{
 *   assignments: Array<{key: string, title: string, pointsPossible: string, upcoming: boolean}>,
 *   students: Array<{
 *     name: string, id: string, sisUserId: string, sisLoginId: string, section: string,
 *     cells: Record<string, string>,
 *     currentScore: string, finalScore: string, currentGrade: string, finalGrade: string
 *   }>,
 *   warnings: string[],
 *   testStudentExcludedCount: number,
 * }}
 * @throws {GradebookParseError} if the file doesn't look like a Canvas gradebook export.
 */
export function parseGradebook(csvText) {
  if (!csvText || !csvText.trim()) {
    throw new GradebookParseError("This file is empty.");
  }

  const result = Papa.parse(csvText.trim(), {
    skipEmptyLines: false,
    // No `header: true` — the "Points Possible" marker row breaks the usual
    // one-header-row assumption, so we work with raw row arrays instead.
  });

  if (result.errors && result.errors.length) {
    const fatal = result.errors.filter((e) => e.type !== "FieldMismatch");
    if (fatal.length) {
      throw new GradebookParseError(
        `This file couldn't be parsed as CSV (${fatal[0].message}). Make sure you're uploading the unmodified file from Canvas's "Export Entire Gradebook."`
      );
    }
  }

  const rows = result.data;
  if (!rows.length) {
    throw new GradebookParseError("This file has no rows.");
  }

  const header = rows[0].map((h) => (h ?? "").toString());
  if (header.length < 2) {
    throw new GradebookParseError(
      "This doesn't look like a Canvas gradebook export — no recognizable header row."
    );
  }

  const studentHeaderIdx = header.findIndex((h) => norm(h) === "student");
  if (studentHeaderIdx === -1) {
    throw new GradebookParseError(
      "This doesn't look like a Canvas gradebook export — no \"Student\" column found. Make sure you're uploading the unmodified file from Canvas's \"Export Entire Gradebook\" (not a filtered or re-saved copy)."
    );
  }

  // --- Identity columns: consume from the front while header names match the
  // known identity set. Stops at the first column that isn't an identity name,
  // which per Section 6.2 is where assignment columns begin. ---
  let firstNonIdentityIdx = 0;
  while (
    firstNonIdentityIdx < header.length &&
    IDENTITY_HEADERS.has(norm(header[firstNonIdentityIdx]))
  ) {
    firstNonIdentityIdx++;
  }
  if (firstNonIdentityIdx === 0) {
    throw new GradebookParseError(
      "This doesn't look like a Canvas gradebook export — expected identity columns (Student, ID, etc.) at the start of the file."
    );
  }

  const identityIndex = {};
  for (let i = 0; i < firstNonIdentityIdx; i++) {
    identityIndex[norm(header[i])] = i;
  }

  // --- Find the Points Possible marker row (Section 6.2 step 2). Canvas pads
  // the label with leading spaces, hence the trim in norm(). ---
  let pointsPossibleRowIdx = -1;
  for (
    let i = 1;
    i < Math.min(rows.length, 1 + POINTS_POSSIBLE_SCAN_ROWS);
    i++
  ) {
    if (norm(rows[i]?.[0]) === "points possible") {
      pointsPossibleRowIdx = i;
      break;
    }
  }
  if (pointsPossibleRowIdx === -1) {
    throw new GradebookParseError(
      'This doesn\'t look like a Canvas gradebook export — no "Points Possible" row found near the top. Make sure you used Canvas\'s "Export Entire Gradebook," not a customized or filtered export.'
    );
  }
  const pointsPossibleRow = rows[pointsPossibleRowIdx];

  // --- Assignment columns vs. summary columns: walk forward from the first
  // non-identity column until we hit the first column whose header matches a
  // known summary suffix. Everything up to there is an assignment column;
  // everything from there to the end is a summary column (Section 6.2 step 4). ---
  let summaryStartIdx = header.length;
  for (let i = firstNonIdentityIdx; i < header.length; i++) {
    if (classifySuffix(header[i])) {
      summaryStartIdx = i;
      break;
    }
  }

  const assignmentColumnIndices = [];
  for (let i = firstNonIdentityIdx; i < summaryStartIdx; i++) {
    assignmentColumnIndices.push(i);
  }

  const warnings = [];
  if (assignmentColumnIndices.length === 0) {
    warnings.push(
      "No assignment columns were detected between the identity columns and the summary columns — the report tables will be empty. Double-check this is a full, unfiltered gradebook export."
    );
  }

  // Guard against two assignment columns sharing an identical raw header
  // (would otherwise collide in the key->column-index map below and silently
  // drop one column's data). Not expected from a real Canvas export, but if
  // it happens, keep the first occurrence and warn rather than fail silently.
  {
    const seenKeys = new Set();
    const deduped = [];
    for (const idx of assignmentColumnIndices) {
      const key = header[idx].toString();
      if (seenKeys.has(key)) {
        warnings.push(
          `Two assignment columns both have the exact header "${key}" — only the first was used. This is unusual for a Canvas export; consider re-exporting.`
        );
        continue;
      }
      seenKeys.add(key);
      deduped.push(idx);
    }
    assignmentColumnIndices.length = 0;
    assignmentColumnIndices.push(...deduped);
  }

  // --- Overall (whole-course, no-group-prefix) summary columns. ---
  const overallIdx = {};
  for (let i = summaryStartIdx; i < header.length; i++) {
    const h = norm(header[i]);
    for (const [key, label] of Object.entries(OVERALL_COLUMNS)) {
      if (h === label) overallIdx[key] = i;
    }
  }

  // --- Build assignment title map with duplicate-safe ID-suffix stripping
  // (Section 6.2: strip the "(123456)" suffix UNLESS two assignments in this
  // export share the same stripped title, in which case keep the ID on both
  // so they stay distinguishable). ---
  const rawTitles = assignmentColumnIndices.map((idx) =>
    header[idx].toString().trim()
  );
  const strippedTitles = rawTitles.map(stripIdSuffix);
  const strippedCounts = strippedTitles.reduce((acc, t) => {
    acc[t] = (acc[t] || 0) + 1;
    return acc;
  }, {});

  const assignments = assignmentColumnIndices.map((idx, i) => {
    const useStripped = strippedCounts[strippedTitles[i]] <= 1;
    return {
      key: header[idx].toString(), // exact original header — used to key student cells
      title: useStripped ? strippedTitles[i] : rawTitles[i],
      pointsPossible: (pointsPossibleRow[idx] ?? "").toString().trim(),
      upcoming: false, // filled in below, once we've seen every real student's row
    };
  });

  if (assignmentColumnIndices.length > MAX_ID_SUFFIX_SCAN) {
    warnings.push(
      `This export has ${assignmentColumnIndices.length} assignment columns — reports will run long, but nothing is truncated.`
    );
  }

  // --- Student rows: everything after Points Possible, skipping blank rows
  // and the Test Student pseudo-user (Section 6.2 step 5 / Section 13). ---
  const students = [];
  let testStudentExcludedCount = 0;

  // Precompute assignment-key -> column-index once, rather than re-scanning
  // the header for every student row.
  const colIndexByKey = new Map(
    assignmentColumnIndices.map((idx) => [header[idx].toString(), idx])
  );

  for (let r = pointsPossibleRowIdx + 1; r < rows.length; r++) {
    const row = rows[r];
    if (!row || isBlankRow(row)) continue;

    const name = (row[identityIndex["student"]] ?? "").toString().trim();
    if (!name) continue;

    if (isTestStudentName(name)) {
      testStudentExcludedCount++;
      continue;
    }

    const cells = {};
    for (const a of assignments) {
      const idx = colIndexByKey.get(a.key);
      cells[a.key] = (row[idx] ?? "").toString().trim();
    }

    students.push({
      name,
      id: (row[identityIndex["id"]] ?? "").toString().trim(),
      sisUserId: (row[identityIndex["sis user id"]] ?? "").toString().trim(),
      sisLoginId: (row[identityIndex["sis login id"]] ?? "")
        .toString()
        .trim(),
      section: (row[identityIndex["section"]] ?? "").toString().trim(),
      cells,
      currentScore:
        overallIdx.currentScore !== undefined
          ? (row[overallIdx.currentScore] ?? "").toString().trim()
          : "",
      finalScore:
        overallIdx.finalScore !== undefined
          ? (row[overallIdx.finalScore] ?? "").toString().trim()
          : "",
      currentGrade:
        overallIdx.currentGrade !== undefined
          ? (row[overallIdx.currentGrade] ?? "").toString().trim()
          : "",
      finalGrade:
        overallIdx.finalGrade !== undefined
          ? (row[overallIdx.finalGrade] ?? "").toString().trim()
          : "",
    });
  }

  if (students.length === 0) {
    throw new GradebookParseError(
      "No student rows were found after the \"Points Possible\" row. Make sure this export includes your full roster."
    );
  }

  // --- Class-wide "Upcoming" detection (Section 6.3): an assignment is
  // Upcoming if EVERY real student's cell for it is empty. Evaluated once per
  // assignment column, over real students only — Test Student never counts. ---
  for (const a of assignments) {
    a.upcoming = students.every((s) => norm(s.cells[a.key]) === "");
  }

  return { assignments, students, warnings, testStudentExcludedCount };
}

/**
 * Classify a single student's cell for a given assignment for display
 * (Section 6.3). Returns one of: "upcoming" | "excused" | "missing" | "grade".
 *
 * IMPORTANT limitation, worth understanding before changing this: Canvas's
 * "Export Entire Gradebook" CSV exports only a score per assignment per
 * student — it does NOT include submission status (submitted-but-ungraded
 * vs. never-submitted aren't distinguishable columns in this file; that
 * distinction lives in Canvas's submissions data, which this export doesn't
 * carry). So a blank cell on an assignment that's graded for at least one
 * other student is exactly one thing we can actually know: this student has
 * no score recorded for it. We display that as "Missing" rather than "Not
 * yet graded" specifically because "not yet graded" implies a submission
 * exists and is just waiting on the instructor — which we cannot verify from
 * this data and would sometimes be wrong (e.g. a student who never turned
 * the assignment in at all).
 */
export function classifyCell(rawValue, assignmentUpcoming) {
  if (assignmentUpcoming) {
    return { type: "upcoming", display: "Upcoming" };
  }
  const trimmed = (rawValue ?? "").toString().trim();
  if (trimmed === "") {
    return { type: "missing", display: "Missing" };
  }
  if (trimmed.toUpperCase() === "EX") {
    return { type: "excused", display: "Excused" };
  }
  return { type: "grade", display: trimmed };
}

export { GradebookParseError };
