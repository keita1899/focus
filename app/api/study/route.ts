import { saveAppState } from "../../../lib/save-app-state";
import { normalizeStudyReports } from "../../../lib/study-reports";

export const PUT = saveAppState("cpa-study-v1", undefined, (value) =>
  Object.hasOwn(value, "reports") ? { ...value, reports: normalizeStudyReports(value.reports) } : value);
