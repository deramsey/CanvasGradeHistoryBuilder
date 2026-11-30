import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { parseGradebook } from "./parseGradebook.js";
import {
  buildHistoryRows,
  formatBlackboardDate,
  guessSnapshotDateFromFilename,
  displayName,
  toBlackboardText,
  toBlackboardXlsBytes,
  toCsvText,
  BLACKBOARD_HEADERS,
  EVENTS,
} from "./historyRows.js";

const csv = readFileSync(new URL("../../tests/fixtures/canvas-gradebook-sample.csv", import.meta.url), "utf8");
const parsed = parseGradebook(csv);
const snap = new Date(2026, 10, 30, 14, 5, 9); // Nov 30, 2026 2:05:09 PM

describe("formatBlackboardDate", () => {
  it("matches Blackboard's style", () => {
    expect(formatBlackboardDate(snap)).toBe("Nov 30, 2026 2:05:09 PM");
    expect(formatBlackboardDate(new Date(2020, 1, 7, 11, 1, 45))).toBe("Feb 7, 2020 11:01:45 AM");
    expect(formatBlackboardDate(new Date(2020, 1, 7, 0, 3, 0))).toBe("Feb 7, 2020 12:03:00 AM");
    expect(formatBlackboardDate(new Date(2020, 1, 7, 12, 0, 0))).toBe("Feb 7, 2020 12:00:00 PM");
  });
});

describe("helpers", () => {
  it("guesses snapshot date from Canvas filename prefixes", () => {
    const d = guessSnapshotDateFromFilename("2026-11-30T0915_Grades-CIS115.csv");
    expect(d.getFullYear()).toBe(2026);
    expect(d.getHours()).toBe(9);
    expect(guessSnapshotDateFromFilename("20261130T1730_x.csv").getMinutes()).toBe(30);
    expect(guessSnapshotDateFromFilename("grades.csv")).toBeNull();
  });
  it("flips Last, First", () => {
    expect(displayName("Oliver, Avery", true)).toBe("Avery Oliver");
    expect(displayName("Oliver, Avery", false)).toBe("Oliver, Avery");
    expect(displayName("Cher", true)).toBe("Cher");
  });
});

describe("buildHistoryRows", () => {
  it("excludes Test Student and the class-wide-blank Final Project by default", () => {
    const rows = buildHistoryRows(parsed, { snapshotDate: snap });
    expect(rows.some((r) => /Test|Student/.test(r.user))).toBe(false);
    expect(rows.some((r) => r.column === "Final Project")).toBe(false);
    expect(rows).toHaveLength(4 * 3);
  });

  it("classifies graded, excused and missing", () => {
    const rows = buildHistoryRows(parsed, { snapshotDate: snap });
    const frye = rows.filter((r) => r.user === "Andrew Frye");
    expect(frye.find((r) => r.column.startsWith("Lab 1"))).toMatchObject({ value: "EX", event: EVENTS.excused });
    const maeve = rows.filter((r) => r.user === "Maëve O'Brien");
    expect(maeve.find((r) => r.column.startsWith("Lab 1"))).toMatchObject({ value: "", event: EVENTS.missing });
    expect(maeve.find((r) => r.column === "Introduce Yourself")).toMatchObject({ value: "90", event: EVENTS.graded, pointsPossible: "100" });
  });

  it("can include upcoming and totals", () => {
    const rows = buildHistoryRows(parsed, { snapshotDate: snap, includeUpcoming: true, includeTotals: true });
    expect(rows.filter((r) => r.event === EVENTS.upcoming)).toHaveLength(4);
    expect(rows.filter((r) => r.type === "Total")).toHaveLength(8);
  });

  it("orders by assignment or by student", () => {
    const byA = buildHistoryRows(parsed, { snapshotDate: snap, order: "assignment" });
    expect(byA.slice(0, 4).every((r) => r.column === "Orientation Quiz")).toBe(true);
    const byS = buildHistoryRows(parsed, { snapshotDate: snap, order: "student" });
    expect(byS.slice(0, 3).every((r) => r.user === "Avery Oliver")).toBe(true);
  });
});

describe("serializers", () => {
  const rows = buildHistoryRows(parsed, { snapshotDate: snap });

  it("Blackboard layout reproduces Blackboard's header line exactly", () => {
    const first = toBlackboardText(rows, true).split("\n")[0];
    // copied verbatim from a real Blackboard grade history download
    const real = '"Date"\t"Column"\t"Last Edited by: Name"\t"Last Edited by: Username"\t"Last Edited by: Role"\t"Last Edited by: IP Address"\t"User"\t"Type"\t"Value"\t"Attempt Submitted"\t"Event"\t\t';
    expect(first).toBe(real);
    expect(BLACKBOARD_HEADERS).toHaveLength(11);
  });

  it("Blackboard rows have 13 fields, 11 quoted + 2 empty trailing", () => {
    const line = toBlackboardText(rows, true).split("\n")[1];
    expect(line.split("\t")).toHaveLength(13);
    expect(line).toMatch(/^"Nov 30, 2026 2:05:09 PM"\t"Orientation Quiz"\t"{2}\t"{2}\t"{2}\t"{2}\t"Avery Oliver"\t"Grade"\t"1"\t"{2}\t"Current Grade"\t\t$/);
  });

  it("xls bytes are UTF-16LE with BOM and decode back to the text", () => {
    const bytes = toBlackboardXlsBytes(rows, true);
    expect([bytes[0], bytes[1]]).toEqual([0xff, 0xfe]);
    expect(new TextDecoder("utf-16le").decode(bytes.slice(2))).toBe(toBlackboardText(rows, true));
  });

  it("keeps non-ASCII names intact and neutralises formula-looking text", () => {
    expect(toBlackboardText(rows, true)).toContain('"Maëve O\'Brien"');
    const lastFirst = buildHistoryRows(parsed, { snapshotDate: snap, firstLast: false });
    const text = toBlackboardText(lastFirst, true);
    expect(text).toContain(`"'=Evil, Zed"`);
    expect(text).not.toMatch(/\t"=/);
  });

  it("compact layout has no empty editor columns", () => {
    const lines = toBlackboardText(rows, false).split("\n");
    expect(lines[0].split("\t")).toHaveLength(8);
    expect(lines[1].endsWith("\t")).toBe(false);
  });

  it("CSV is UTF-8 BOM, CRLF, and round-trips quotes", () => {
    const out = toCsvText(rows, false);
    expect(out.charCodeAt(0)).toBe(0xfeff);
    expect(out).toContain('"Lab 1: ""Basics"""');
    expect(out.split("\r\n")[0]).toBe("\ufeffDate,Column,User,Student ID,Type,Value,Points Possible,Event");
  });
});

import { parseSubmissionTimes, SubmissionTimesError, normTitle, parseLocalDisplay } from "./submissionTimes.js";
import { COMPACT_HEADERS_WITH_TIMES, summarizeRows } from "./historyRows.js";

describe("merging Grade History Exporter times", () => {
  const exporterCsv = readFileSync(new URL("../../tests/fixtures/exporter-sample.csv", import.meta.url), "utf8");
  const { index, rowCount } = parseSubmissionTimes(exporterCsv);
  const fmt = (iso) => formatBlackboardDate(new Date(iso));
  const rows = buildHistoryRows(parsed, { snapshotDate: snap, times: index });
  const find = (user, colStart) => rows.find((r) => r.user === user && r.column.startsWith(colStart));

  it("indexes the exporter CSV and strips Canvas id suffixes from titles", () => {
    expect(rowCount).toBe(7);
    expect(normTitle("Lab 1: \"Basics\" (1003)")).toBe(normTitle("Lab 1: \"Basics\""));
  });

  it("graded rows get the graded time as Date and the submit time as Attempt Submitted", () => {
    const r = find("Avery Oliver", "Introduce");
    expect(r.date).toBe(fmt("2026-02-06T17:30:00Z"));
    expect(r.attemptSubmitted).toBe(fmt("2026-02-04T14:00:00Z"));
    expect(r.event).toBe(EVENTS.graded);
    expect(r.matched).toBe(true);
  });

  it("uses the latest attempt for resubmitted work", () => {
    const r = find("Avery Oliver", "Lab 1");
    expect(r.value).toBe("45");
    expect(r.date).toBe(fmt("2026-02-08T11:15:00Z"));
    expect(r.attemptSubmitted).toBe(fmt("2026-02-07T14:00:00Z"));
  });

  it("graded-but-never-submitted work has a graded Date and empty Attempt Submitted", () => {
    const r = find("Andrew Frye", "Orientation");
    expect(r.date).toBe(fmt("2026-02-07T16:01:43Z"));
    expect(r.attemptSubmitted).toBe("");
  });

  it("a blank grade with a submission becomes 'Submitted (needs grading)' dated at submission", () => {
    const r = find("Maëve O'Brien", "Lab 1");
    expect(r.event).toBe(EVENTS.needsGrading);
    expect(r.date).toBe(fmt("2026-02-09T20:00:00Z"));
    expect(r.attemptSubmitted).toBe(fmt("2026-02-09T20:00:00Z"));
  });

  it("rows with no match keep the snapshot date and are not counted as matched", () => {
    const r = find("Zed =Evil", "Orientation");
    expect(r.date).toBe(formatBlackboardDate(snap));
    expect(r.matched).toBe(false);
    expect(summarizeRows(rows)).toMatchObject({ matchable: 12 });
    expect(summarizeRows(rows).matched).toBe(6); // Avery 3, Andrew 2, Maëve 1
  });

  it("matches by name when the gradebook has no SIS ID", () => {
    const noSis = { ...parsed, students: parsed.students.map((s) => ({ ...s, sisUserId: "" })) };
    const r = buildHistoryRows(noSis, { snapshotDate: snap, times: index }).find((x) => x.user === "Avery Oliver" && x.column === "Orientation Quiz");
    expect(r.matched).toBe(true);
  });

  it("order 'date' sorts newest first", () => {
    const sorted = buildHistoryRows(parsed, { snapshotDate: snap, times: index, order: "date" });
    for (let i = 1; i < sorted.length; i++) expect(sorted[i - 1].dateMs).toBeGreaterThanOrEqual(sorted[i].dateMs);
    expect(sorted[0].dateMs).toBe(snap.getTime()); // unmatched rows carry the (newest) snapshot date
  });

  it("Blackboard layout carries Attempt Submitted; compact layout adds the column only with times", () => {
    const line = toBlackboardText(rows, true, true).split("\n").find((l) => l.includes("Avery Oliver") && l.includes("Introduce"));
    expect(line.split("\t")[9]).toBe(`"${fmt("2026-02-04T14:00:00Z")}"`);
    expect(toBlackboardText(rows, false, true).split("\n")[0].split("\t")).toHaveLength(COMPACT_HEADERS_WITH_TIMES.length);
    expect(toBlackboardText(rows, false, false).split("\n")[0].split("\t")).toHaveLength(8);
    expect(toCsvText(rows, false, true).split("\r\n")[0]).toContain("Attempt Submitted");
  });

  it("still accepts the (UTC) column names written by exporter v1.1.0 first release", () => {
    const utc = "Student SIS ID,Student Name,Assignment Name,Attempt,Submitted At (UTC),Graded At (UTC)\nS0001,Avery Oliver,Orientation Quiz,1,2026-02-03T15:00:00Z,2026-02-03T15:00:05Z\n";
    const { index: idx } = parseSubmissionTimes(utc);
    const r = buildHistoryRows(parsed, { snapshotDate: snap, times: idx }).find((x) => x.user === "Avery Oliver" && x.column === "Orientation Quiz");
    expect(r.date).toBe(fmt("2026-02-03T15:00:05Z"));
  });

  it("reads offset times (Eastern) as the same instant", () => {
    expect(fmt("2026-02-03T10:00:05-05:00")).toBe(fmt("2026-02-03T15:00:05Z"));
  });

  it("reads Eastern display times, including daylight saving", () => {
    expect(parseLocalDisplay("2026-02-04 03:00 PM").toISOString()).toBe("2026-02-04T20:00:00.000Z"); // EST
    expect(parseLocalDisplay("2026-03-10 08:00 AM").toISOString()).toBe("2026-03-10T12:00:00.000Z"); // EDT
    expect(parseLocalDisplay("2026-02-04 12:05 AM").toISOString()).toBe("2026-02-04T05:05:00.000Z");
    expect(parseLocalDisplay("2026-02-04 12:05 PM").toISOString()).toBe("2026-02-04T17:05:00.000Z");
    expect(parseLocalDisplay("garbage")).toBeNull();
  });

  it("accepts the OLD exporter CSV (no ISO columns) by reading its local-time columns", () => {
    const old = readFileSync(new URL("../../tests/fixtures/exporter-old-v1.csv", import.meta.url), "utf8");
    const res = parseSubmissionTimes(old);
    expect(res.legacy).toBe(true);
    expect(res.gradedCount).toBe(0);
    expect(res.submittedCount).toBeGreaterThan(0);
    const r = buildHistoryRows(parsed, { snapshotDate: snap, times: res.index }).find((x) => x.user === "Avery Oliver" && x.column === "Introduce Yourself");
    expect(r.attemptSubmitted).toBe(fmt("2026-02-04T14:00:00Z")); // 09:00 AM EST
    expect(r.date).toBe(formatBlackboardDate(snap)); // no graded time in an old file
    const waiting = buildHistoryRows(parsed, { snapshotDate: snap, times: res.index }).find((x) => x.user === "Maëve O'Brien" && x.column.startsWith("Lab 1"));
    expect(waiting.event).toBe(EVENTS.needsGrading);
  });

  it("rejects a file with no time columns at all, and the wrong kind of file", () => {
    const none = "Student SIS ID,Student Name,Assignment Name,Grade,Attempt\nS1,A B,X,5,1\n";
    expect(() => parseSubmissionTimes(none)).toThrow(/no submission or graded time/);
    expect(() => parseSubmissionTimes(csv)).toThrow(SubmissionTimesError);
    expect(() => parseSubmissionTimes("")).toThrow(/empty/);
  });
});
