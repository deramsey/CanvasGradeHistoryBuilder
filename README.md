# Grade History Report Generator

Version 1.0.0

A front-end-only web app (Vite + React) that turns a Canvas gradebook CSV into a Blackboard-style grade history: a tab-delimited `.xls` in Blackboard's exact layout, a CSV, and a printable PDF. Sibling of the Gradebook Progress Report Generator; it reuses that tool's pattern-based gradebook parser and its privacy design.

## The important limitation

Blackboard's grade history is an **audit log**: one row per grade change, with the time, who changed it, their role and IP address, and the event. A Canvas "Export Entire Gradebook" CSV is a **snapshot**: only each student's current score per assignment. So every row this tool writes means "this was the grade when the gradebook was exported."

- `Date` is the snapshot time on every row. It is pre-filled from the timestamp in Canvas's file name (e.g. `2026-11-30T0915_Grades-CIS115.csv`) when present, otherwise from now, and is editable.
- `Last Edited by: Name / Username / Role / IP Address` and `Attempt Submitted` are present in the Blackboard layout but **empty**. They are never guessed.
- `Event` is `Current Grade`, `Excused`, `No Grade Recorded` (blank cell on an assignment others were graded on), optionally `Not Yet Graded` (blank for everyone), and `Course Total` for the optional total rows.
- Real change history in Canvas lives in its Grade Change Log / submission versions (API), which is what `CanvasGradeHistoryExporter` reads. That tool needs a token; this one never touches Canvas.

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
npm test                         # 13 vitest cases
npm run build
npx vercel --prod                # zero-config static deploy
```

Source: `src/lib/historyRows.js` (row building + serializers), `src/lib/parseGradebook.js` (shared parser), `src/components/` (upload, preview/options, PDF), `src/App.jsx`.

## Testing done

- 13 unit tests: Blackboard date format, filename timestamp guessing, name flipping, Test Student exclusion, graded/excused/missing/upcoming classification, ordering, header line identical to a real Blackboard download, 13-field rows, UTF-16LE round trip, formula-injection guard, CSV quoting.
- Browser end-to-end (Playwright, production build): upload, preview, all three downloads, option toggles, zero requests after load, zero console errors, axe-core 0 violations on both screens.
- Not yet run against one of your real Canvas gradebook exports. Try one before relying on it.

## Phase 2 ideas

Merge in real change history from Canvas Grade History Exporter's CSV (adds true timestamps and attempt times), multi-file merge for cross-listed sections, an editor/instructor name field, per-student PDFs.
