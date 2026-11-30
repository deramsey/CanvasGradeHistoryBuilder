import { useEffect, useRef, useState } from "react";
import { BOOKMARKLET_CODE } from "../lib/bookmarkletCode.js";

const HREF = "javascript:" + encodeURIComponent(BOOKMARKLET_CODE);
const LABEL = "Canvas Grade Times";

/**
 * Drag-to-bookmarks-bar link plus a copy-the-code fallback.
 * React blocks javascript: hrefs in JSX, so the href is set on the element directly.
 * This page's own security policy would block the link if it were clicked here,
 * so a click only explains what to do instead.
 */
export default function BookmarkletInstall() {
  const linkRef = useRef(null);
  const [copied, setCopied] = useState("");
  const [showCode, setShowCode] = useState(false);

  useEffect(() => {
    linkRef.current?.setAttribute("href", HREF);
  }, []);

  async function copy() {
    try {
      await navigator.clipboard.writeText("javascript:" + BOOKMARKLET_CODE);
      setCopied("Copied. Paste it into the URL box of a new bookmark.");
    } catch {
      setShowCode(true);
      setCopied("Copying was blocked. Select the code below and copy it yourself.");
    }
  }

  return (
    <div className="bookmarklet-box">
      <p>
        <strong>Step 1, once only:</strong> drag this button up to your browser's bookmarks bar.
        (Press Ctrl+Shift+B to show the bar if you don't see it.)
      </p>
      <p>
        <a
          ref={linkRef}
          className="bookmarklet-link"
          draggable="true"
          onClick={(e) => {
            e.preventDefault();
            setCopied("Don't click it here. Drag it to your bookmarks bar, or use the copy button below.");
          }}
        >
          {LABEL}
        </a>
      </p>
      <p>
        <button type="button" className="secondary-button small" onClick={copy}>
          Copy bookmark code instead
        </button>{" "}
        <button
          type="button"
          className="secondary-button small"
          aria-expanded={showCode}
          onClick={() => setShowCode((v) => !v)}
        >
          {showCode ? "Hide code" : "Show code"}
        </button>
      </p>
      {copied && <p role="status" className="times-status">{copied}</p>}
      {showCode && (
        <textarea
          className="bookmarklet-code"
          readOnly
          rows={6}
          aria-label="Bookmark code"
          value={"javascript:" + BOOKMARKLET_CODE}
          onFocus={(e) => e.target.select()}
        />
      )}
    </div>
  );
}
