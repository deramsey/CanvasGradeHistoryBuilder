// Reads the CSV written by the Canvas Grade History Exporter (v1.1.0 or newer)
// and indexes each student's submitted/graded times by assignment, so they can
// be merged into the Blackboard-style history rows.
//
// Why a second file: a Canvas gradebook export has no submission or grading
// times at all. They only exist in Canvas's submissions data, which the
// Exporter app reads with an API token. This page never talks to Canvas, so it
// takes that app's CSV instead. Pure functions, no I/O.

import Papa from "papaparse";

const SUBMITTED = "Submitted At (UTC)";
const GRADED = "Graded At (UTC)";

export class SubmissionTimesError extends Error {}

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
 *             rowCount: number }}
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
  if (!fields.includes(SUBMITTED) && !fields.includes(GRADED)) {
    throw new SubmissionTimesError(
      `This CSV has no "${SUBMITTED}" or "${GRADED}" columns. It was probably made by an older version of the Canvas Grade History Exporter. Update the app to version 1.1.0 or newer and export again.`
    );
  }

  const index = new Map();
  for (const row of result.data) {
    const title = normTitle(row["Assignment Name"]);
    if (!title) continue;
    const entry = {
      submitted: parseUtc(row[SUBMITTED]),
      graded: parseUtc(row[GRADED]),
      attempt: Number.parseInt(row["Attempt"], 10) || null,
    };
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
  return { index, rowCount: result.data.length };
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
