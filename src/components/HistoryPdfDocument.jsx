import { Document, Page, View, Text, StyleSheet, Font } from "@react-pdf/renderer";

Font.registerHyphenationCallback((word) => [word]);

const styles = StyleSheet.create({
  page: { padding: 32, paddingBottom: 44, fontSize: 9, fontFamily: "Helvetica", color: "#1a1a1a" },
  header: { marginBottom: 8, paddingBottom: 6, borderBottom: "2pt solid #1a1a1a" },
  title: { fontSize: 15, fontFamily: "Helvetica-Bold", marginBottom: 3 },
  sub: { fontSize: 9, color: "#333333", marginBottom: 2 },
  note: { fontSize: 8, color: "#555555" },
  headRow: { flexDirection: "row", backgroundColor: "#e8e8e8", borderBottom: "1pt solid #999999", paddingVertical: 4 },
  row: { flexDirection: "row", borderBottom: "0.5pt solid #cccccc", paddingVertical: 3 },
  bold: { fontFamily: "Helvetica-Bold" },
  cUser: { flexBasis: "22%", paddingRight: 6 },
  cCol: { flexBasis: "36%", paddingRight: 6 },
  cVal: { flexBasis: "10%", textAlign: "right", paddingRight: 10 },
  cPts: { flexBasis: "10%", textAlign: "right", paddingRight: 10 },
  cEvent: { flexBasis: "22%" },
  // Narrower set used when submission/graded times are merged in
  tUser: { flexBasis: "14%", paddingRight: 6 },
  tCol: { flexBasis: "19%", paddingRight: 6 },
  tVal: { flexBasis: "7%", textAlign: "right", paddingRight: 8 },
  tPts: { flexBasis: "8%", textAlign: "right", paddingRight: 8 },
  tDate: { flexBasis: "17%", paddingRight: 6 },
  tEvent: { flexBasis: "18%" },
  muted: { color: "#8a5a00" },
  footer: { position: "absolute", bottom: 18, left: 32, right: 32, flexDirection: "row", justifyContent: "space-between", fontSize: 8, color: "#555555" },
});

const ROWS_PER_PAGE = 24;

function chunk(rows) {
  const pages = [];
  for (let i = 0; i < rows.length; i += ROWS_PER_PAGE) pages.push(rows.slice(i, i + ROWS_PER_PAGE));
  return pages.length ? pages : [[]];
}

/**
 * Landscape table of every history row, paged explicitly (ROWS_PER_PAGE rows per
 * page) instead of as one long flowing table. react-pdf's automatic page-wrap
 * layout is super-linear in row count: a 9,000-row table did not finish in
 * 170 s, while fixed pages of 24 rows lay out in linear time. A row whose text
 * wraps to a second line still fits: 24 rows leaves spare room on a landscape
 * Letter page, and any overflow just spills onto an extra page rather than
 * being lost. The snapshot date sits in each page header instead of repeating
 * on every row.
 */
export default function HistoryPdfDocument({ rows, hasTimes = false, reportTitle, snapshotDate, generatedOn }) {
  const c = hasTimes
    ? { user: styles.tUser, col: styles.tCol, val: styles.tVal, pts: styles.tPts, date: styles.tDate, event: styles.tEvent }
    : { user: styles.cUser, col: styles.cCol, val: styles.cVal, pts: styles.cPts, event: styles.cEvent };
  const pages = chunk(rows);
  return (
    <Document title={`${reportTitle || "Course"} - Grade History`}>
      {pages.map((pageRows, p) => (
        <Page key={p} size="LETTER" orientation="landscape" style={styles.page} wrap>
          <View style={styles.header}>
            <Text style={styles.title}>{reportTitle || "Course"} - Grade History</Text>
            <Text style={styles.sub}>Grades as of {snapshotDate} · Report generated {generatedOn}</Text>
            <Text style={styles.note}>
              {hasTimes
                ? "Current Canvas grades. Date is when the grade was given (or when work was submitted, if not yet graded); rows without a match show the date above. Editors and earlier values are not available from Canvas exports."
                : "Snapshot of current Canvas grades. Edit dates, editors and earlier values are not part of a Canvas gradebook export."}
            </Text>
          </View>

          <View style={styles.headRow}>
            <Text style={[c.user, styles.bold]}>Student</Text>
            <Text style={[c.col, styles.bold]}>Column</Text>
            <Text style={[c.val, styles.bold]}>Value</Text>
            <Text style={[c.pts, styles.bold]}>Points Possible</Text>
            {hasTimes && <Text style={[c.date, styles.bold]}>Date</Text>}
            {hasTimes && <Text style={[c.date, styles.bold]}>Attempt Submitted</Text>}
            <Text style={[c.event, styles.bold]}>Event</Text>
          </View>

          {pageRows.map((r, i) => (
            <View key={i} style={styles.row} wrap={false}>
              <Text style={c.user}>{r.user}</Text>
              <Text style={c.col}>{r.column}</Text>
              <Text style={c.val}>{r.value || "—"}</Text>
              <Text style={c.pts}>{r.pointsPossible || "—"}</Text>
              {hasTimes && <Text style={c.date}>{r.date}</Text>}
              {hasTimes && <Text style={c.date}>{r.attemptSubmitted || "—"}</Text>}
              <Text style={[c.event, r.event === "No Grade Recorded" ? styles.muted : null]}>{r.event}</Text>
            </View>
          ))}

          <View style={styles.footer} fixed>
            <Text>{reportTitle || "Course"}</Text>
            <Text render={({ pageNumber, totalPages }) => `Page ${pageNumber} of ${totalPages}`} />
          </View>
        </Page>
      ))}
    </Document>
  );
}
