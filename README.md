# Grade History Report Generator

Version 1.1.0

A front-end-only web app (Vite + React) that turns a Canvas gradebook CSV into a Blackboard-style grade history: a tab-delimited `.xls` in Blackboard's exact layout, a CSV, and a printable PDF. Sibling of the Gradebook Progress Report Generator; it reuses that tool's pattern-based gradebook parser and its privacy design.

## The important limitation

Blackboard's grade history is an **audit log**: one row per grade change, with the time, who changed it, their role and IP address, and the event. A Canvas "Export Entire Gradebook" CSV is a **snapshot**: only each student's current score per assignment. So every row this tool writes means "this was the grade when the gradebook was exported."

- `Date` is the snapshot time on every row. It is pre-filled from the timestamp in Canvas's file name (e.g. `2026-11-30T0915_Grades-CIS115.csv`) when present, otherwise from now, and is editable.
- `Last Edited by: Name / Username / Role / IP Address` and `Attempt Submitted` are present in the Blackboard layout but **empty**. They are never guessed.
- `Event` is `Current Grade`, `Excused`, `No Grade Recorded` (blank cell on an assignment others were graded on), optionally `Not Yet Graded` (blank for everyone), and `Course Total` for the optional total rows.
- Real change history in Canvas lives in its Grade Change Log / submission versions (API), which is what `CanvasGradeHistoryExporter` reads. That tool needs a token; this one never touches Canvas.

## Real submission and graded times (v1.1.0, optional)

Canvas keeps submission and grading times in its submissions data, not in the gradebook CSV. So the review screen has an optional second upload: the CSV from the **Canvas Grade History Exporter v1.1.0+** (which now adds `Submitted At (UTC)` and `Graded At (UTC)` columns and can include graded-but-never-submitted work). The two files are matched by SIS ID (falling back to the student's name) plus assignment title, using the latest attempt.

- A matched row's `Date` is when it was graded; `Attempt Submitted` is when the student submitted (empty for never-submitted work such as an entered zero).
- Submitted work with a blank grade becomes `Submitted (needs grading)`, dated at submission, like Blackboard's event of the same name.
- Unmatched rows keep the snapshot date. The screen reports "Matched X of Y grade rows".
- Times display in the browser's time zone. Canvas keeps only the latest grading time per attempt, so this is still not a full change log, and the "Last Edited by" columns stay empty.
- Extra sort option: Date, newest first (Blackboard's order).

## Outputs

| File | Notes |
|------|-------|
| `.xls` | UTF-16LE + BOM, tab-delimited, every field quoted, LF line endings, two trailing empty fields per line: the same bytes layout as Blackboard's download. Excel shows its usual "format and extension don't match" prompt; choose Yes. |
| `.csv` | UTF-8 with BOM, CRLF. Same columns as the chosen layout. |
| `.pdf` | Landscape Letter, 24 rows per page, snapshot date in each page header, page numbers. A 9,000-row course (150 students x 60 assignments) makes 375 pages in about 10 seconds. |

Options: Blackboard exact layout vs. compact layout (compact drops the empty columns and adds Student ID and Points Possible), "First Last" vs. "Last, First", include assignments nobody is graded on, add Current Score/Grade rows, sort by assignment or by student. Text that starts with `=`, `+`, `@` or `-` (non-numeric) is prefixed with an apostrophe in the Excel/CSV files so spreadsheets don't treat it as a formula.

## Privacy

Same as the Progress Report Generator: no backend, no storage, and a Content-Security-Policy (`connect-src 'self' data: blob:`) in `index.html` and `vercel.json` that makes the browser refuse any outbound request. Verified in a browser test: zero network requests after page load, through upload and all three downloads.

## Develop / deploy

```
npm install --legacy-peer-deps   # plain `npm install` hit an npm arborist bug here
npm test                         # 23 vitest cases
npm run build
npx vercel --prod                # zero-config static deploy
```

Help page: every screen links to `#help` (`src/components/HelpPage.jsx`), which has step-by-step instructions, an Event column glossary, and a list of what the tool can't do compared with Blackboard's grade history. Visiting it keeps the loaded gradebook in memory.

Source: `src/lib/historyRows.js` (row building + serializers), `src/lib/parseGradebook.js` (shared parser), `src/components/` (upload, preview/options, PDF), `src/App.jsx`.

## Testing done

- 23 unit tests (13 for the base report, 10 for the time merge: latest-attempt choice, graded-never-submitted, needs-grading, name fallback, unmatched rows, date sort, layouts, old-exporter CSV rejection): Blackboard date format, filename timestamp guessing, name flipping, Test Student exclusion, graded/excused/missing/upcoming classification, ordering, header line identical to a real Blackboard download, 13-field rows, UTF-16LE round trip, formula-injection guard, CSV quoting.
- Browser end-to-end (Playwright, production build): upload, preview, all three downloads, option toggles, zero requests after load, zero console errors, axe-core 0 violations on both screens.
- Not yet run against one of your real Canvas gradebook exports. Try one before relying on it.

## Phase 2 ideas

A grader-name column (Canvas has `grader_id`, which needs a user lookup in the Exporter), multi-file merge for cross-listed sections, an editor/instructor name field, per-student PDFs.
