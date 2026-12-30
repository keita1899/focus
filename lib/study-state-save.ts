import { applyStateChanges, type StateChange } from "./state-changes";
import { emptyStudyReport, normalizeStudyReports } from "./study-reports";

type SavedState = Parameters<typeof applyStateChanges>[0];
type SavedValue = SavedState[string];

function serializeReports(value: unknown): SavedValue {
  return JSON.parse(JSON.stringify(normalizeStudyReports(value)));
}

export function applyStudyStateChanges(current: SavedState, changes: StateChange[]): SavedState {
  const reportChange = changes.find((change) => change.key === "reports");
  if (!reportChange) return applyStateChanges(current, changes);

  const savedReports = normalizeStudyReports(current.reports);
  const before = normalizeStudyReports(reportChange.before);
  const after = normalizeStudyReports(reportChange.after);
  const knownDates = new Set(before.map((report) => report.date));
  const savedDates = new Set(savedReports.map((report) => report.date));

  // Two tabs can create the same day's report from an empty form.
  // Compare both versions against that empty form so independent fields merge.
  for (const report of after) {
    if (!knownDates.has(report.date) && savedDates.has(report.date)) {
      before.push(emptyStudyReport(report.date));
      knownDates.add(report.date);
    }
  }

  return applyStateChanges(
    { ...current, reports: serializeReports(savedReports) },
    changes.map((change) => change === reportChange ? {
      ...reportChange, before: serializeReports(before), after: serializeReports(after),
    } : change),
  );
}
