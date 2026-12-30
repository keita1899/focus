import { saveAppState } from "../../../lib/save-app-state";
import { applyStudyStateChanges } from "../../../lib/study-state-save";

export const PUT = saveAppState("cpa-study-v1", undefined, undefined, applyStudyStateChanges);
