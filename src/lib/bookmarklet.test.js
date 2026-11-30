import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { BOOKMARKLET_CODE } from "./bookmarkletCode.js";
import { parseSubmissionTimes } from "./submissionTimes.js";

function load() {
  const src = readFileSync(new URL("../../bookmarklet/canvas-times.js", import.meta.url), "utf8");
  globalThis.__CGH_EXPORT__ = {};
  new Function(src)();
  const api = globalThis.__CGH_EXPORT__.api;
  delete globalThis.__CGH_EXPORT__;
  return api;
}

const roster = { 1: { name: "Ada Lovelace", sis: "S1", status: "active" } };

describe("bookmarklet", () => {
  const api = load();

  it("is a single minified expression with no newlines", () => {
    expect(BOOKMARKLET_CODE).not.toMatch(/\n/);
    expect(BOOKMARKLET_CODE.length).toBeLessThan(12000);
  });

  it("strips the while(1); prefix and follows Link next", () => {
    expect(api.parseJson('while(1);[{"a":1}]')).toEqual([{ a: 1 }]);
    expect(api.nextLink('<https://x/a?page=1>; rel="current", <https://x/a?page=2>; rel="next"')).toBe("https://x/a?page=2");
    expect(api.nextLink('<https://x/a?page=1>; rel="current"')).toBeNull();
  });

  it("builds one row per attempt and a row for graded-never-submitted work", () => {
    const subs = [
      {
        user_id: 1, assignment_id: 9, assignment: { name: "Essay" }, grade: "90", graded_at: "2026-02-05T15:00:00Z",
        workflow_state: "graded",
        submission_history: [
          { attempt: 1, submitted_at: "2026-02-04T15:00:00Z", grade: "70", graded_at: "2026-02-04T20:00:00Z" },
          { attempt: 2, submitted_at: "2026-02-05T12:00:00Z", grade: "90" },
          { attempt: 2, submitted_at: "2026-02-05T12:00:00Z", grade: "90" },
        ],
      },
      { user_id: 1, assignment_id: 10, assignment: { name: "Quiz" }, grade: "0", workflow_state: "graded", graded_at: "2026-02-06T10:00:00Z", submission_history: [] },
      { user_id: 1, assignment_id: 11, assignment: { name: "Blank" }, grade: null, workflow_state: "unsubmitted", submission_history: [] },
      { user_id: 99, assignment_id: 9, assignment: { name: "Essay" }, grade: "5", workflow_state: "graded", submission_history: [] },
    ];
    const rows = api.buildRows(subs, roster);
    expect(rows.map((r) => [r.assignment, r.attempt, r.grade])).toEqual([
      ["Essay", 1, "70"], ["Essay", 2, "90"], ["Quiz", "", "0"],
    ]);
    expect(rows[1].gradedAt).toBe("2026-02-05T15:00:00Z"); // falls back to submission-level
  });

  it("writes a CSV the site's own parser reads back", () => {
    const rows = api.buildRows(
      [{ user_id: 1, assignment_id: 9, assignment: { name: "=Essay, \"1\"" }, grade: "90", workflow_state: "graded", graded_at: "2026-02-05T15:00:00Z",
         submission_history: [{ attempt: 1, submitted_at: "2026-02-04T15:00:00Z", grade: "90" }] }],
      roster,
    );
    const parsed = parseSubmissionTimes(api.toCsv(rows));
    expect(parsed.rowCount).toBe(1);
    expect(parsed.gradedCount).toBe(1);
    expect(parsed.submittedCount).toBe(1);
  });

  it("prefers the active enrollment when a student has several", () => {
    const r = api.buildRoster([
      { user_id: 1, enrollment_state: "completed", user: { name: "A", sis_user_id: "S" } },
      { user_id: 1, enrollment_state: "active", user: { name: "A", sis_user_id: "S" } },
    ]);
    expect(r[1].status).toBe("active");
  });
});

import { timesToGradebook } from "./submissionTimes.js";
import { buildHistoryRows } from "./historyRows.js";

describe("times CSV on its own", () => {
  const csv = [
    "Student SIS ID,Student Name,Assignment Name,Submitted (Local Time),Grade,Attempt,Enrollment Status,Graded (Local Time),Submitted At (ISO),Graded At (ISO)",
    "S1,Ada Lovelace,Essay,2026-02-04 03:00 PM,70,1,active,2026-02-04 04:00 PM,2026-02-04T15:00:00-05:00,2026-02-04T16:00:00-05:00",
    "S1,Ada Lovelace,Essay,2026-02-05 03:00 PM,90,2,active,2026-02-05 04:00 PM,2026-02-05T15:00:00-05:00,2026-02-05T16:00:00-05:00",
    "S2,Alan Turing,Quiz,,0,,active,2026-02-06 05:00 AM,,2026-02-06T05:00:00-05:00",
  ].join("\n");

  it("builds a report with latest attempt and real times", () => {
    const { parseResult, times } = timesToGradebook(csv);
    expect(parseResult.students).toHaveLength(2);
    const rows = buildHistoryRows(parseResult, { snapshotDate: new Date("2026-03-01T00:00:00Z"), times: times.index })
      .filter((r) => r.matched);
    expect(rows.map((r) => [r.user, r.column, r.value])).toEqual([
      ["Ada Lovelace", "Essay", "90"],
      ["Alan Turing", "Quiz", "0"],
    ]);
    expect(rows[0].date).not.toBe(rows[1].date);
  });
});
