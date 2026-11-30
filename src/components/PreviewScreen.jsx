import { useId } from "react";
import { toLocalInputValue } from "../lib/format.js";

const PREVIEW_ROWS = 12;

export default function PreviewScreen({
  fileName,
  summary,
  options,
  onOptionsChange,
  reportTitle,
  onTitleChange,
  rows,
  rowSummary,
  times,
  standalone,
  timesError,
  onTimesFile,
  onTimesClear,
  busy,
  error,
  doneMessage,
  onDownload,
  onStartOver,
}) {
  const id = useId();
  const set = (patch) => onOptionsChange({ ...options, ...patch });
  const eventEntries = Object.entries(rowSummary.byEvent);
  const timesInputId = `${id}-times`;

  return (
    <div className="preview-screen">
      <h1>Review your grade history</h1>
      <p className="tagline">
        Parsed <strong>{fileName}</strong>. Adjust the options, check the
        preview, then download the format you need.
      </p>

      <label className="title-field">
        <span>Course title (used in the PDF and file names)</span>
        <input
          type="text"
          value={reportTitle}
          onChange={(e) => onTitleChange(e.target.value)}
          placeholder="e.g. CIS 115 401"
        />
      </label>

      <label className="title-field">
        <span>Grades as of (goes in the Date column of every row)</span>
        <input
          type="datetime-local"
          value={toLocalInputValue(options.snapshotDate)}
          onChange={(e) => {
            const d = new Date(e.target.value);
            if (!Number.isNaN(d.getTime())) set({ snapshotDate: d });
          }}
        />
      </label>
      {options.snapshotFromFilename ? (
        <p className="test-student-note">
          Pre-filled from the time in the file name. Change it if that's not when you exported.
        </p>
      ) : (
        <p className="test-student-note">
          The file name had no export time, so this starts as right now. Change it if you exported earlier.
        </p>
      )}

      <fieldset className="options">
        <legend>Submission and graded times (optional)</legend>
        {times && standalone ? (
          <p className="times-status" role="status">
            You uploaded the times CSV (<strong>{times.fileName}</strong>) by itself, so this report lists only work
            that was submitted or graded, using its real times. To also list missing and excused work, start over
            and upload the Canvas gradebook first, then add this file here.
          </p>
        ) : times ? (
          <>
            <p className="times-status" role="status">
              Loaded <strong>{times.fileName}</strong>. Matched {rowSummary.matched} of{" "}
              {rowSummary.matchable} grade rows. Matched rows now show the time the grade was
              given in the Date column and the time the student submitted in Attempt Submitted.
              {rowSummary.matched < rowSummary.matchable &&
                " Unmatched rows keep the \"Grades as of\" date above."}
            </p>
            <p className="times-status">
              The file has {times.rowCount} rows: {times.gradedCount} with a graded time and{" "}
              {times.submittedCount} with a submitted time.
            </p>
            {times.legacy && (
              <p className="warnings-inline" role="status">
                This file came from an earlier version of the Grade History Exporter. Its
                submission times were read as US Eastern time. It has no graded times, so graded
                rows keep the "Grades as of" date. A newer version of the Exporter adds graded times.
              </p>
            )}
            {!times.legacy && times.gradedCount === 0 && (
              <p className="warnings-inline" role="alert">
                None of the rows in this file has a graded time. The file has submission times
                only, so graded rows keep the "Grades as of" date.
              </p>
            )}
            {rowSummary.matchable > 0 && rowSummary.matched === 0 && (
              <p className="warnings-inline" role="alert">
                No rows matched this gradebook. The times file must come from the same course. Its
                first row is student "{times.sample.student}" and assignment "
                {times.sample.assignment}". Student and assignment names have to match the gradebook.
              </p>
            )}
            <button type="button" className="secondary-button small" onClick={onTimesClear}>
              Remove this file
            </button>
          </>
        ) : (
          <>
            <p className="times-help">
              A Canvas gradebook has no submission or graded times. To add them, run the
              "Canvas Grade Times" bookmark on your course in Canvas and add the CSV it downloads
              here. <a className="help-link" href="#help-times">How?</a>
            </p>
            <label htmlFor={timesInputId} className="secondary-button file-button">
              Choose times CSV
              <input
                id={timesInputId}
                type="file"
                accept=".csv,text/csv"
                className="visually-hidden-input"
                onChange={(e) => {
                  onTimesFile(e.target.files?.[0]);
                  e.target.value = "";
                }}
              />
            </label>
          </>
        )}
        {timesError && <p className="error-message" role="alert">{timesError}</p>}
      </fieldset>

      <fieldset className="options">
        <legend>Options</legend>
        <label className="check">
          <input type="checkbox" checked={options.blackboardLayout} onChange={(e) => set({ blackboardLayout: e.target.checked })} />
          <span>
            Use Blackboard's exact column layout in the Excel and CSV files
            <small> (adds the "Last Edited by" and "Attempt Submitted" columns, left empty)</small>
          </span>
        </label>
        <label className="check">
          <input type="checkbox" checked={options.firstLast} onChange={(e) => set({ firstLast: e.target.checked })} />
          <span>Show names as "First Last" instead of "Last, First"</span>
        </label>
        <label className="check">
          <input type="checkbox" checked={options.includeUpcoming} onChange={(e) => set({ includeUpcoming: e.target.checked })} />
          <span>Also list assignments nobody has been graded on yet ({summary.upcomingCount})</span>
        </label>
        <label className="check">
          <input type="checkbox" checked={options.includeTotals} onChange={(e) => set({ includeTotals: e.target.checked })} />
          <span>Add each student's Current Score and Current Grade at the end</span>
        </label>
        <div className="radio-row" role="radiogroup" aria-labelledby={`${id}-order`}>
          <span id={`${id}-order`}>Sort rows by:</span>
          <label>
            <input type="radio" name={`${id}-o`} checked={options.order === "assignment"} onChange={() => set({ order: "assignment" })} /> Assignment, then student
          </label>
          <label>
            <input type="radio" name={`${id}-o`} checked={options.order === "student"} onChange={() => set({ order: "student" })} /> Student, then assignment
          </label>
          <label>
            <input type="radio" name={`${id}-o`} checked={options.order === "date"} onChange={() => set({ order: "date" })} /> Date, newest first
          </label>
        </div>
      </fieldset>

      <dl className="summary-grid">
        <div className="summary-item"><dt>Students</dt><dd>{summary.studentCount}</dd></div>
        <div className="summary-item"><dt>Assignments with grades</dt><dd>{summary.gradedCount}</dd></div>
        <div className="summary-item"><dt>History rows</dt><dd>{rowSummary.total}</dd></div>
        <div className="summary-item">
          <dt>Rows by event</dt>
          <dd className="small">
            {eventEntries.length
              ? eventEntries.map(([k, v]) => `${k}: ${v}`).join(" · ")
              : "—"}
          </dd>
        </div>
      </dl>

      <p className="test-student-note">
        {summary.testStudentExcludedCount > 0
          ? `The "Test Student" row was found and left out.`
          : `No "Test Student" row was found in this export.`}
      </p>

      {summary.warnings.length > 0 && (
        <div className="warnings" role="status">
          <p><strong>Heads up:</strong></p>
          <ul>{summary.warnings.map((w, i) => <li key={i}>{w}</li>)}</ul>
        </div>
      )}

      <div className="table-wrap" tabIndex={0} role="region" aria-label={`Preview of the first ${Math.min(PREVIEW_ROWS, rows.length)} history rows`}>
        <table className="preview-table">
          <caption>Preview: first {Math.min(PREVIEW_ROWS, rows.length)} of {rows.length} rows</caption>
          <thead>
            <tr><th scope="col">Date</th><th scope="col">Column</th><th scope="col">User</th><th scope="col">Type</th><th scope="col">Value</th>{times && <th scope="col">Attempt Submitted</th>}<th scope="col">Event</th></tr>
          </thead>
          <tbody>
            {rows.slice(0, PREVIEW_ROWS).map((r, i) => (
              <tr key={i}>
                <td>{r.date}</td><td>{r.column}</td><td>{r.user}</td><td>{r.type}</td><td>{r.value || "—"}</td>{times && <td>{r.attemptSubmitted || "—"}</td>}<td>{r.event}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {error && <p className="error-message" role="alert">{error}</p>}
      {doneMessage && <p className="success-message" role="status">{doneMessage}</p>}

      <div className="actions">
        <button type="button" className="primary-button" disabled={busy || rows.length === 0} onClick={() => onDownload("xls")}>
          Download Excel (.xls)
        </button>
        <button type="button" className="primary-button" disabled={busy || rows.length === 0} onClick={() => onDownload("csv")}>
          Download CSV
        </button>
        <button type="button" className="primary-button" disabled={busy || rows.length === 0} onClick={() => onDownload("pdf")}>
          {busy === "pdf" ? "Generating PDF…" : "Download PDF"}
        </button>
        <button type="button" className="secondary-button" disabled={Boolean(busy)} onClick={onStartOver}>
          Upload a different file
        </button>
      </div>
      <p className="test-student-note">
        Excel may warn that the .xls file's format and extension don't match.
        That's the same message Blackboard's own download triggers. Choose Yes
        to open it.
      </p>
    </div>
  );
}
