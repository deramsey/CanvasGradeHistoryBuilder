import { useCallback, useId, useState } from "react";

/**
 * Drag-and-drop + file-picker upload control. A <label> wrapping the real file
 * input (not a div[role=button] around it) so there is exactly one interactive
 * control -- same fix the Progress Report Generator needed for axe's
 * nested-interactive rule. Hands the File to the parent and does nothing else.
 */
export default function UploadArea({ onFileSelected, error }) {
  const [isDragOver, setIsDragOver] = useState(false);
  const inputId = useId();

  const handleFiles = useCallback(
    (fileList) => {
      const file = fileList?.[0];
      if (!file) return;
      if (!/\.csv$/i.test(file.name)) {
        onFileSelected(
          null,
          `"${file.name}" isn't a .csv file. Export your gradebook from Canvas (Grades → Actions → Export Entire Gradebook) and upload that file.`
        );
        return;
      }
      onFileSelected(file, null);
    },
    [onFileSelected]
  );

  return (
    <div className="upload-screen">
      <h1>Grade History Report Generator</h1>
      <p className="tagline">
        Upload your Canvas gradebook export and get a Blackboard-style grade
        history file you can open in Excel, plus a printable PDF.
      </p>

      <label
        htmlFor={inputId}
        className={`upload-dropzone${isDragOver ? " drag-over" : ""}`}
        onDrop={(e) => {
          e.preventDefault();
          setIsDragOver(false);
          handleFiles(e.dataTransfer?.files);
        }}
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragOver(true);
        }}
        onDragLeave={() => setIsDragOver(false)}
      >
        <p className="dropzone-headline">Drag your gradebook CSV here</p>
        <p className="dropzone-sub">or click to choose a file</p>
        <p className="dropzone-sub">Works with the Canvas gradebook export, or with the CSV from the Canvas Grade Times bookmark.</p>
        <input
          id={inputId}
          type="file"
          accept=".csv,text/csv"
          aria-describedby="dropzone-help"
          onChange={(e) => handleFiles(e.target.files)}
          className="visually-hidden-input"
        />
      </label>
      <p id="dropzone-help" className="visually-hidden-input">
        Upload your Canvas gradebook CSV export, or the CSV from the Canvas Grade Times bookmark.
      </p>

      {error && (
        <p className="error-message" role="alert">
          {error}
        </p>
      )}

      <p className="privacy-note">
        <strong>Your file never leaves this browser tab.</strong> There's no
        server, no upload, and nothing is saved after you close this tab. The
        CSV, the parsed grades and every file this tool creates stay on this
        computer.
      </p>

      <p className="snapshot-note">
        <strong>What "history" means here:</strong> a Canvas gradebook export
        only holds each student's <em>current</em> grades. Blackboard's grade
        history also records when each grade changed and who changed it, and
        Canvas's export doesn't contain that. This tool lists every current
        grade in Blackboard's layout, all stamped with the export date, and
        leaves the "Last Edited by" and "Attempt Submitted" columns empty
        rather than guessing.
      </p>

      <details className="how-to">
        <summary>How do I export my gradebook from Canvas?</summary>
        <p>
          In your Canvas course, go to <strong>Grades</strong>, open the{" "}
          <strong>Actions (⋮)</strong> menu above the gradebook, and choose{" "}
          <strong>Export Entire Gradebook</strong>. Upload the CSV that
          downloads. Don't rename, filter or re-save it first.
        </p>
      </details>
    </div>
  );
}
