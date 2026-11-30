// Small formatting helpers shared by the preview screen and the PDF document.
// No I/O, no persistence — pure string functions.

/**
 * A rough starting guess at a course title from the uploaded filename, per the
 * MVP plan's Section 6.7 / 13 note that the export has no dedicated course-name
 * field. This is ALWAYS just a pre-fill for an editable text field — never
 * trusted as authoritative, and the caller should present it as editable.
 */
export function guessTitleFromFilename(filename) {
  if (!filename) return "";
  let base = filename.replace(/\.csv$/i, "");
  // Strip a leading upload-timestamp prefix some systems add (e.g. "20260826T1319_").
  base = base.replace(/^\d{4}-?\d{2}-?\d{2}T\d{4}_/, "");
  // Strip Canvas's common "Grades" prefix/suffix.
  base = base.replace(/^grades[-_]?/i, "").replace(/[-_]?grades$/i, "");
  base = base.replace(/[_-]+/g, " ").trim();
  return base;
}

/**
 * Sanitize a string for use as a filesystem-safe download filename.
 *
 * The on-screen report title can contain anything the instructor types
 * (smart quotes, em dashes, accented letters) — that's fine for display, but
 * some of those characters break the browser's download-filename handling.
 * (Concretely: an em dash in the title caused Chromium to silently fall back
 * to a generic "download" filename instead of honoring the anchor's
 * `download` attribute — caught during end-to-end testing.) So the filename
 * gets folded down to plain ASCII; the title shown on the PDF itself is
 * untouched.
 */
export function sanitizeFilename(str) {
  return (str || "")
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "") // strip diacritics: café -> cafe
    .replace(/[–—]/g, "-") // en/em dash -> hyphen
    .replace(/[‘’]/g, "'") // curly single quotes -> straight
    .replace(/[“”]/g, '"') // curly double quotes -> straight
    .replace(/[\\/:*?"<>|]/g, "-") // filesystem-reserved characters
    .replace(/[^\x20-\x7e]/g, "") // anything else non-ASCII-printable
    .replace(/\s+/g, " ")
    .trim()
    .replace(/-+/g, "-")
    .slice(0, 120);
}

/** YYYY-MM-DD for filenames. */
export function formatDateForFilename(date) {
  const d = date || new Date();
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}

/** Human-readable date for display on the report itself. */
export function formatDateForDisplay(date) {
  const d = date || new Date();
  return d.toLocaleDateString(undefined, {
    year: "numeric",
    month: "long",
    day: "numeric",
  });
}

export function buildPdfFilename(courseTitle, date) {
  const titlePart = sanitizeFilename(courseTitle) || "course";
  return `${titlePart}-progress-reports-${formatDateForFilename(date)}.pdf`;
}

/** Value for an <input type="datetime-local">, in the user's local time. */
export function toLocalInputValue(d) {
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}
