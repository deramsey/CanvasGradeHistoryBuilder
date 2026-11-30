import BookmarkletInstall from "./BookmarkletInstall.jsx";
/**
 * Full instructions plus a plain list of what this tool can't do compared with
 * Blackboard's grade history. Reached via the "#help" link on every screen, so
 * it can be bookmarked or shared; it never touches the loaded gradebook.
 */
export default function HelpPage() {
  return (
    <article className="help-page">
      <p>
        <a className="help-link" href="#">← Back to the tool</a>
      </p>
      <h1>How to use the Grade History Report Generator</h1>
      <p className="tagline">
        This tool turns a Canvas gradebook export into a grade history report
        that looks like the one Blackboard lets instructors download. It runs
        entirely in your browser: your file is never uploaded anywhere.
      </p>

      <h2>Before you start</h2>
      <p>
        You need one file: the gradebook CSV that Canvas creates for your
        course. You don't need to log in to anything on this page.
      </p>

      <h2>Step by step</h2>
      <ol className="help-steps">
        <li>
          <strong>Export your gradebook from Canvas.</strong> Open your course,
          go to <em>Grades</em>, open the <em>Actions (⋮)</em> menu above the
          gradebook, and choose <em>Export Entire Gradebook</em>. Canvas
          downloads a .csv file. Don't open and re-save it, rename the columns,
          or filter it. The tool expects the file exactly as Canvas wrote it.
        </li>
        <li>
          <strong>Add the file.</strong> Drag the CSV onto the box on the
          first screen, or click the box and choose the file. The tool reads
          it on your computer and moves to the review screen. If it says the
          file doesn't look like a Canvas gradebook, re-export it using
          Export Entire Gradebook.
        </li>
        <li>
          <strong>Check the course title.</strong> The tool guesses a title
          from the file name. It appears at the top of the PDF and in the
          names of the files you download, so change it to something like
          "CIS 115 401" if needed.
        </li>
        <li>
          <strong>Set the "Grades as of" date and time.</strong> Canvas grades
          have no individual change dates, so this one date and time goes in
          the Date column of every row. If your Canvas file name started with
          a timestamp, the tool filled it in for you. Otherwise it starts as
          the current time. Set it to when you actually exported the gradebook.
        </li>
        <li id="help-times">
          <strong>Optional: add real submission and graded times.</strong> A
          Canvas gradebook has none of these, but Canvas's submissions data
          does. The "Canvas Grade Times" bookmark below reads it for you
          while you're signed in to Canvas. It needs no access token or
          password, and the data goes only to your own computer.
          <BookmarkletInstall />
          <ol>
            <li>
              <strong>Step 2:</strong> In Canvas, open the course you want
              (any page of it, such as Home or Grades).
            </li>
            <li>
              <strong>Step 3:</strong> Click the "Canvas Grade Times" bookmark
              in your bookmarks bar. A small box in the top right corner shows
              progress. A large course can take a minute.
            </li>
            <li>
              <strong>Step 4:</strong> When the box says Done, a CSV file has
              been downloaded (named canvas-times-, then the course number).
            </li>
            <li>
              <strong>Step 5:</strong> Back on the review screen of this tool,
              under "Submission and graded times", choose that CSV. The tool
              lines the two files up by student and assignment name, and tells
              you how many rows matched.
            </li>
          </ol>
          <em>Shortcut:</em> you can also upload the times CSV by itself on
          the first screen, without the gradebook. The report then lists only
          work that was submitted or graded, each with its real times, and
          leaves out missing and excused work that never had a submission.
          Matched rows get two real times:
          <ul>
            <li>
              <em>Date</em> becomes when the grade was given, the same
              meaning it has in Blackboard. For work that was submitted but
              has no grade yet, it is the submission time and the Event says
              "Submitted (needs grading)".
            </li>
            <li>
              <em>Attempt Submitted</em> becomes when the student turned the
              work in. It stays empty for work the student never submitted,
              such as a zero you entered.
            </li>
          </ul>
          Rows that don't match keep the "Grades as of" date. Download the
          gradebook and run the bookmark close together in time so the two
          agree. You must be signed in to Canvas as someone who teaches the
          course.
          <p>
            <strong>If the bookmark does nothing or shows an error:</strong>{" "}
            some schools block bookmarks like this. Open Canvas, press F12,
            choose the Console tab, paste the bookmark code (use "Copy bookmark
            code instead" above, then delete the leading "javascript:" text if
            the console complains) and press Enter. If that is also blocked,
            the Canvas Grade History Exporter app does the same job with an
            access token.
          </p>
        </li>
        <li>
          <strong>Choose your options.</strong>
          <ul>
            <li>
              <em>Blackboard's exact column layout</em> (on by default) gives
              the Excel and CSV files the same 11 columns as a Blackboard
              download. The "Last Edited by" and "Attempt Submitted" columns
              are there but empty. Turn this off for a shorter layout that
              adds Student ID and Points Possible instead.
            </li>
            <li>
              <em>First Last names</em> (on by default) changes Canvas's
              "Last, First" to "First Last", which is how Blackboard shows
              names.
            </li>
            <li>
              <em>Assignments nobody has been graded on yet</em> (off by
              default) adds rows for work with no grades from anyone, marked
              "Not Yet Graded".
            </li>
            <li>
              <em>Current Score and Current Grade</em> (off by default) adds
              each student's course total at the end of the file.
            </li>
            <li>
              <em>Sort order</em> lists rows by assignment and then student
              (the default), by student and then assignment, or by date with
              the newest first, which is how Blackboard lists them. Date
              order is most useful once you've added the times file.
            </li>
          </ul>
        </li>
        <li>
          <strong>Look over the preview.</strong> The counts show how many
          students, graded assignments and history rows were found. The table
          shows the first 12 rows exactly as they will be written. Canvas's
          "Test Student" is always left out.
        </li>
        <li>
          <strong>Download what you need.</strong> Excel (.xls) is the closest
          match to Blackboard's download. CSV works in any spreadsheet
          program. PDF is a printable landscape report with page numbers. You
          can download all three from the same screen, and change an option
          and download again.
        </li>
      </ol>

      <h2>Opening the Excel file</h2>
      <p>
        The .xls file is a text file in the same format Blackboard uses.
        When you open it, Excel will say the file format and extension don't
        match. Choose <em>Yes</em> to open it. Accented letters display
        correctly. If you'd rather avoid the warning, use the CSV file
        instead.
      </p>

      <h2>What the Event column means</h2>
      <dl className="help-defs">
        <dt>Current Grade</dt>
        <dd>The student has a score for this assignment in Canvas.</dd>
        <dt>Excused</dt>
        <dd>The assignment is excused for this student (value "EX").</dd>
        <dt>No Grade Recorded</dt>
        <dd>
          The cell is blank, but at least one other student has a grade. The
          student may not have submitted, or the work may not be graded yet.
          Without the times CSV, a Canvas export can't tell
          those apart.
        </dd>
        <dt>Submitted (needs grading)</dt>
        <dd>
          The student submitted this, and Canvas has no grade for it yet.
          Only shown when you've added the times CSV.
        </dd>
        <dt>Not Yet Graded</dt>
        <dd>Nobody has a grade for this assignment. Only shown if you turn that option on.</dd>
        <dt>Course Total</dt>
        <dd>The student's Current Score or Current Grade. Only shown if you turn that option on.</dd>
      </dl>

      <h2>Privacy</h2>
      <p>
        Nothing you add to this page is sent to a server or saved. The file,
        the rows and the downloads all stay in this browser tab. Closing or
        refreshing the tab clears everything, so there's nothing to delete
        afterward.
      </p>

      <h2 id="limits">What this tool can't do compared with Blackboard's grade history</h2>
      <p>
        Blackboard's grade history is a log of every change. A Canvas
        gradebook export only holds each student's <em>current</em> grades,
        and even with the times CSV added, Canvas only
        keeps the latest grading time for each attempt. So this tool cannot:
      </p>
      <ul className="help-limits">
        <li>
          <strong>Show change history.</strong> You get one row per grade as
          it stands now. Earlier scores, regrades, and grades that were
          changed or cleared are not in the file. If a grade was changed three
          times, you see only the latest time.
        </li>
        <li>
          <strong>Show real dates without the extra file.</strong> With only
          the gradebook CSV, every row has the same date, the "Grades as of"
          time you set, and "Attempt Submitted" is empty. Adding the
          times CSV fills them in for the rows that match.
        </li>
        <li>
          <strong>Show who entered or changed a grade.</strong> The "Last
          Edited by" name, username, role and IP address columns are always
          empty. That means it can't show whether a student, an instructor, or
          someone else made an entry.
        </li>
        <li>
          <strong>Tell an override from an attempt grade,</strong> or show
          Blackboard's other events such as "Attempt Grade Cleared". Events
          here are limited to the six listed above.
        </li>
      </ul>
      <p>
        If you need every change with who made it, that has to come from
        Canvas itself (its grade change log, which needs admin or API
        access), not from these two CSV files.
      </p>

      <p>
        <a className="help-link" href="#">← Back to the tool</a>
      </p>
    </article>
  );
}
