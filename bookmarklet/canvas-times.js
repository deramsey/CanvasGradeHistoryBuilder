// Grade History bookmarklet. Runs on a Canvas course page while the instructor is
// signed in to Canvas. It reads the course's submissions through Canvas's own
// web API (using the browser's existing login session, no access token) and
// downloads a CSV of real submitted/graded times. Nothing is sent anywhere
// except to the same Canvas site the instructor is already on.
(function () {
  "use strict";

  var HEADERS = [
    "Student SIS ID", "Student Name", "Assignment Name", "Submitted (Local Time)",
    "Grade", "Attempt", "Enrollment Status", "Graded (Local Time)",
    "Submitted At (ISO)", "Graded At (ISO)",
  ];

  function pad(n) { return (n < 10 ? "0" : "") + n; }

  /** ISO-8601 with the browser's own UTC offset, e.g. 2026-02-04T15:00:00-05:00 */
  function isoWithOffset(value) {
    if (!value) return "";
    var d = new Date(value);
    if (isNaN(d.getTime())) return "";
    var off = -d.getTimezoneOffset(), sign = off < 0 ? "-" : "+";
    off = Math.abs(off);
    return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()) + "T" +
      pad(d.getHours()) + ":" + pad(d.getMinutes()) + ":" + pad(d.getSeconds()) +
      sign + pad(Math.floor(off / 60)) + ":" + pad(off % 60);
  }

  /** 2026-02-04 03:00 PM in the browser's local time */
  function display(value) {
    if (!value) return "";
    var d = new Date(value);
    if (isNaN(d.getTime())) return "";
    var h = d.getHours(), ap = h >= 12 ? "PM" : "AM";
    h = h % 12 || 12;
    return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()) + " " +
      pad(h) + ":" + pad(d.getMinutes()) + " " + ap;
  }

  function csvCell(v) {
    var s = v == null ? "" : String(v);
    // Neutralize spreadsheet formulas
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
    return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }

  function toCsv(rows) {
    var lines = [HEADERS.map(csvCell).join(",")];
    rows.forEach(function (r) {
      lines.push([
        r.sis, r.name, r.assignment, display(r.submittedAt), r.grade, r.attempt,
        r.status, display(r.gradedAt), isoWithOffset(r.submittedAt), isoWithOffset(r.gradedAt),
      ].map(csvCell).join(","));
    });
    var nl = String.fromCharCode.apply(null, [13, 10]);
    return String.fromCharCode(0xFEFF) + lines.join(nl) + nl;
  }

  function nextLink(header) {
    if (!header) return null;
    var parts = header.split(",");
    for (var i = 0; i < parts.length; i++) {
      var m = /<([^>]+)>\s*;\s*rel="?next"?/.exec(parts[i]);
      if (m) return m[1];
    }
    return null;
  }

  function parseJson(text) {
    return JSON.parse(text.replace(/^\s*while\s*\(\s*1\s*\)\s*;?/, ""));
  }

  var STATE_RANK = { active: 0, invited: 1, completed: 2, inactive: 3 };

  function buildRoster(enrollments) {
    var byId = {};
    enrollments.forEach(function (e) {
      var u = e.user || {};
      var id = e.user_id || u.id;
      if (id == null) return;
      var state = e.enrollment_state || "active";
      var prev = byId[id];
      if (prev && STATE_RANK[prev.status] <= (STATE_RANK[state] == null ? 9 : STATE_RANK[state])) return;
      byId[id] = { name: u.name || u.sortable_name || "", sis: u.sis_user_id || "", status: state };
    });
    return byId;
  }

  function isGraded(s) {
    return !!(s && (s.excused || s.graded_at || (s.grade != null && s.grade !== "" && s.workflow_state === "graded")));
  }

  /** One row per attempt that was submitted; graded-but-never-submitted work gets one row. */
  function buildRows(subs, roster) {
    var rows = [];
    subs.forEach(function (s) {
      var who = roster[s.user_id];
      if (!who) return;
      var assignment = (s.assignment && s.assignment.name) || "Assignment " + s.assignment_id;
      var history = (s.submission_history || []).filter(function (h) { return h && h.submitted_at; });
      var gradeText = function (x) {
        if (x.excused) return "EX";
        return x.grade == null ? "" : String(x.grade);
      };
      if (history.length) {
        // last version of each attempt wins (regrades add versions with the same attempt)
        var byAttempt = {};
        history.forEach(function (h, i) {
          var key = h.attempt != null ? h.attempt : "n" + i;
          byAttempt[key] = h;
        });
        var keys = Object.keys(byAttempt);
        keys.forEach(function (k, idx) {
          var h = byAttempt[k];
          var latest = idx === keys.length - 1;
          var gradedAt = h.graded_at || (latest ? s.graded_at : "") || "";
          rows.push({
            sis: who.sis, name: who.name, assignment: assignment, submittedAt: h.submitted_at,
            grade: gradeText(latest ? s : h), attempt: h.attempt != null ? h.attempt : idx + 1,
            status: who.status, gradedAt: gradedAt,
          });
        });
      } else if (isGraded(s)) {
        rows.push({
          sis: who.sis, name: who.name, assignment: assignment, submittedAt: s.submitted_at || "",
          grade: gradeText(s), attempt: s.attempt != null ? s.attempt : "", status: who.status,
          gradedAt: s.graded_at || "",
        });
      }
    });
    rows.sort(function (a, b) {
      return a.name.localeCompare(b.name) || a.assignment.localeCompare(b.assignment) ||
        (Number(a.attempt) || 0) - (Number(b.attempt) || 0);
    });
    return rows;
  }

  function flatten(items) {
    var out = [];
    items.forEach(function (it) {
      if (it && Array.isArray(it.submissions)) out.push.apply(out, it.submissions);
      else if (it) out.push(it);
    });
    return out;
  }

  var api = {
    HEADERS: HEADERS, isoWithOffset: isoWithOffset, display: display, toCsv: toCsv,
    nextLink: nextLink, parseJson: parseJson, buildRoster: buildRoster, buildRows: buildRows,
    flatten: flatten,
  };
  if (typeof globalThis !== "undefined" && globalThis.__CGH_EXPORT__) {
    globalThis.__CGH_EXPORT__.api = api;
    return;
  }

  // ---- Browser run --------------------------------------------------------
  var box = null;
  function say(msg, done) {
    if (!box) {
      box = document.createElement("div");
      box.setAttribute("role", "status");
      box.style.cssText = "position:fixed;top:16px;right:16px;z-index:2147483647;max-width:360px;" +
        "background:#fff;color:#111;border:2px solid #0b5394;border-radius:8px;padding:14px 16px;" +
        "font:16px/1.4 Arial,sans-serif;box-shadow:0 4px 16px rgba(0,0,0,.3)";
      document.body.appendChild(box);
    }
    box.textContent = msg;
    if (done) {
      var b = document.createElement("button");
      b.textContent = "Close";
      b.style.cssText = "display:block;margin-top:10px;padding:6px 14px;font:inherit;cursor:pointer";
      b.onclick = function () { box.remove(); box = null; };
      box.appendChild(b);
    }
  }

  function getAll(url, label) {
    var all = [];
    function step(u, page) {
      say(label + " (page " + page + ", " + all.length + " so far)…");
      return fetch(u, { credentials: "same-origin", headers: { Accept: "application/json+canvas-string-ids, application/json" } })
        .then(function (res) {
          if (res.status === 401 || res.status === 403) throw new Error("Canvas said you don't have access (HTTP " + res.status + "). Make sure you're signed in and teach this course.");
          if (!res.ok) throw new Error("Canvas returned an error (HTTP " + res.status + ").");
          var link = nextLink(res.headers.get("Link"));
          return res.text().then(function (t) {
            var data = parseJson(t);
            all.push.apply(all, Array.isArray(data) ? data : [data]);
            return link && page < 500 ? step(link, page + 1) : all;
          });
        });
    }
    return step(url, 1);
  }

  function run() {
    var m = /\/courses\/(\d+)/.exec(location.pathname);
    if (!m) {
      say("Open a Canvas course first (any page whose address contains /courses/ and the course number), then click this bookmark again.", true);
      return;
    }
    var id = m[1], base = location.origin + "/api/v1/courses/" + id;
    getAll(base + "/enrollments?type[]=StudentEnrollment&state[]=active&state[]=invited&state[]=completed&state[]=inactive&per_page=100", "Reading the roster")
      .then(function (enr) {
        var roster = buildRoster(enr);
        return getAll(base + "/students/submissions?student_ids[]=all&include[]=submission_history&include[]=assignment&per_page=100", "Reading submissions")
          .then(function (subs) { return buildRows(flatten(subs), roster); });
      })
      .then(function (rows) {
        if (!rows.length) { say("Canvas returned no submitted or graded work for this course.", true); return; }
        var blob = new Blob([toCsv(rows)], { type: "text/csv;charset=utf-8" });
        var a = document.createElement("a");
        var d = new Date();
        a.href = URL.createObjectURL(blob);
        a.download = "canvas-times-" + id + "-" + d.getFullYear() + pad(d.getMonth() + 1) + pad(d.getDate()) + ".csv";
        document.body.appendChild(a);
        a.click();
        a.remove();
        say("Done. Downloaded " + rows.length + " rows. Add that CSV on the Grade History Report page, under Submission and graded times.", true);
      })
      .catch(function (err) { say("Could not finish: " + (err && err.message ? err.message : err), true); });
  }
  run();
})();
