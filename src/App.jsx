import { useCallback, useEffect, useMemo, useState } from "react";
import "./App.css";
import UploadArea from "./components/UploadArea.jsx";
import PreviewScreen from "./components/PreviewScreen.jsx";
import HelpPage from "./components/HelpPage.jsx";
import { parseGradebook } from "./lib/parseGradebook.js";
import { computeSummary } from "./lib/summary.js";
import {
  buildHistoryRows,
  formatBlackboardDate,
  guessSnapshotDateFromFilename,
  summarizeRows,
  toBlackboardXlsBytes,
  toCsvText,
} from "./lib/historyRows.js";
import { guessTitleFromFilename, sanitizeFilename, formatDateForFilename, formatDateForDisplay } from "./lib/format.js";
import { downloadBlob } from "./lib/download.js";
import { parseSubmissionTimes } from "./lib/submissionTimes.js";

// Privacy: everything below lives in this component's React state, in this tab's
// memory. Nothing is written to localStorage/sessionStorage/IndexedDB and nothing
// is sent anywhere (the page's Content-Security-Policy forbids it).

function baseName(title, date) {
  return `${sanitizeFilename(title) || "course"}-grade-history-${formatDateForFilename(date)}`;
}

export default function App() {
  const [stage, setStage] = useState("upload");
  const [fileName, setFileName] = useState("");
  const [uploadError, setUploadError] = useState(null);
  const [parseResult, setParseResult] = useState(null);
  const [reportTitle, setReportTitle] = useState("");
  const [options, setOptions] = useState(null);
  const [busy, setBusy] = useState(null); // null | "xls" | "csv" | "pdf"
  const [error, setError] = useState(null);
  const [doneMessage, setDoneMessage] = useState(null);
  // Optional second file: submitted/graded times from the Canvas Grade History Exporter.
  const [times, setTimes] = useState(null); // { index, fileName, rowCount } | null
  const [timesError, setTimesError] = useState(null);
  // The help page is a view toggled by the URL hash (#help), so it can be
  // bookmarked. Switching to it keeps the loaded gradebook in memory.
  const isHelpHash = (h) => h === "#help" || h === "#help-times";
  const [showHelp, setShowHelp] = useState(() => isHelpHash(window.location.hash));

  useEffect(() => {
    const onHash = () => {
      const h = window.location.hash;
      setShowHelp(isHelpHash(h));
      window.scrollTo(0, 0);
      // The target section only exists once the help view has rendered.
      if (h === "#help-times") {
        requestAnimationFrame(() => document.getElementById("help-times")?.scrollIntoView());
      }
    };
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  const summary = useMemo(() => (parseResult ? computeSummary(parseResult) : null), [parseResult]);
  const rows = useMemo(
    () => (parseResult && options ? buildHistoryRows(parseResult, { ...options, times: times?.index ?? null }) : []),
    [parseResult, options, times]
  );
  const hasTimes = Boolean(times);
  const rowSummary = useMemo(() => summarizeRows(rows), [rows]);

  // Prefetch the PDF chunk with the app's own static assets, before any file is
  // chosen, so no network activity ever coincides with handling student data.
  useEffect(() => {
    import("@react-pdf/renderer");
    import("./components/HistoryPdfDocument.jsx");
  }, []);

  const handleFileSelected = useCallback(async (file, err) => {
    setDoneMessage(null);
    if (err) return setUploadError(err);
    if (!file) return;
    try {
      const result = parseGradebook(await file.text());
      const fromName = guessSnapshotDateFromFilename(file.name);
      setParseResult(result);
      setReportTitle(guessTitleFromFilename(file.name));
      setFileName(file.name);
      setOptions({
        snapshotDate: fromName || new Date(),
        snapshotFromFilename: Boolean(fromName),
        blackboardLayout: true,
        firstLast: true,
        includeUpcoming: false,
        includeTotals: false,
        order: "assignment",
      });
      setUploadError(null);
      setStage("preview");
    } catch (e) {
      let looksLikeTimes = false;
      try {
        parseSubmissionTimes(await file.text());
        looksLikeTimes = true;
      } catch {
        /* not a times file either */
      }
      setUploadError(
        looksLikeTimes
          ? "This is the submission and graded times file (from the Canvas Grade Times bookmark). Upload your Canvas gradebook export here first. You'll add this times file on the next screen, under \"Submission and graded times\"."
          : e?.message || "This file couldn't be read as a Canvas gradebook export.",
      );
    }
  }, []);

  const handleTimesFile = useCallback(async (file) => {
    if (!file) return;
    setDoneMessage(null);
    if (!/\.csv$/i.test(file.name)) {
      setTimesError(`"${file.name}" isn't a .csv file. Upload the CSV made by the Canvas Grade Times bookmark (or the Grade History Exporter app).`);
      return;
    }
    try {
      const parsedTimes = parseSubmissionTimes(await file.text());
      setTimes({ ...parsedTimes, fileName: file.name });
      setTimesError(null);
    } catch (e) {
      setTimesError(e?.message || "This file couldn't be read.");
    }
  }, []);

  const handleTimesClear = useCallback(() => {
    setTimes(null);
    setTimesError(null);
    setDoneMessage(null);
  }, []);

  const handleStartOver = useCallback(() => {
    setStage("upload");
    setFileName("");
    setUploadError(null);
    setParseResult(null);
    setOptions(null);
    setTimes(null);
    setTimesError(null);
    setReportTitle("");
    setError(null);
    setDoneMessage(null);
  }, []);

  const handleDownload = useCallback(
    async (kind) => {
      setBusy(kind);
      setError(null);
      setDoneMessage(null);
      try {
        const name = baseName(reportTitle, new Date());
        if (kind === "xls") {
          const bytes = toBlackboardXlsBytes(rows, options.blackboardLayout, hasTimes);
          downloadBlob(new Blob([bytes], { type: "application/vnd.ms-excel" }), `${name}.xls`);
        } else if (kind === "csv") {
          downloadBlob(new Blob([toCsvText(rows, options.blackboardLayout, hasTimes)], { type: "text/csv;charset=utf-8" }), `${name}.csv`);
        } else {
          const [{ pdf }, { default: HistoryPdfDocument }] = await Promise.all([
            import("@react-pdf/renderer"),
            import("./components/HistoryPdfDocument.jsx"),
          ]);
          const blob = await pdf(
            <HistoryPdfDocument
              rows={rows}
              hasTimes={hasTimes}
              reportTitle={reportTitle}
              snapshotDate={formatBlackboardDate(options.snapshotDate)}
              generatedOn={formatDateForDisplay(new Date())}
            />
          ).toBlob();
          downloadBlob(blob, `${name}.pdf`);
        }
        setDoneMessage(`Downloaded ${name}.${kind} with ${rows.length} rows. Check your browser's downloads.`);
      } catch (e) {
        console.error(e);
        setError(`Something went wrong creating the ${kind.toUpperCase()} file (${e?.message || "unknown error"}). Your data is still in this tab, so you can try again.`);
      } finally {
        setBusy(null);
      }
    },
    [rows, options, reportTitle, hasTimes]
  );

  return (
    <main className="app-shell">
      {showHelp ? (
        <HelpPage />
      ) : (
        <>
      <p className="help-nav">
        <a className="help-link" href="#help">How to use this tool, and what it can't do</a>
      </p>
      {stage === "upload" && <UploadArea onFileSelected={handleFileSelected} error={uploadError} />}
      {stage === "preview" && parseResult && options && (
        <PreviewScreen
          fileName={fileName}
          summary={summary}
          options={options}
          onOptionsChange={setOptions}
          reportTitle={reportTitle}
          onTitleChange={setReportTitle}
          rows={rows}
          rowSummary={rowSummary}
          times={times}
          timesError={timesError}
          onTimesFile={handleTimesFile}
          onTimesClear={handleTimesClear}
          busy={busy}
          error={error}
          doneMessage={doneMessage}
          onDownload={handleDownload}
          onStartOver={handleStartOver}
        />
      )}
        </>
      )}
    </main>
  );
}
