/**
 * Build the pre-generation preview summary (MVP plan Section 6.6): counts the
 * instructor needs to sanity-check before printing a full stack of reports.
 */
export function computeSummary(parseResult) {
  const { assignments, students, warnings, testStudentExcludedCount } =
    parseResult;
  const upcomingCount = assignments.filter((a) => a.upcoming).length;
  return {
    studentCount: students.length,
    assignmentCount: assignments.length,
    gradedCount: assignments.length - upcomingCount,
    upcomingCount,
    warnings,
    testStudentExcludedCount,
  };
}
