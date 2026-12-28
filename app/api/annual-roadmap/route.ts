import { normalizeAnnualRoadmap } from "../../../lib/annual-roadmap";
import { saveAppState } from "../../../lib/save-app-state";

export const PUT = saveAppState("annual-roadmap-v1", undefined, normalizeAnnualRoadmap);
