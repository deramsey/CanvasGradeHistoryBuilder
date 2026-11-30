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
