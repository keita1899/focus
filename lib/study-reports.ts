export type JournalRow = { id: string; debitAccount: string; debitAmount: string; creditAccount: string; creditAmount: string };
export type ReportDoubt = { subject?: string; unitId?: string; lectureId?: string; createdAt?: string; question: string; answer: string; resolved: boolean };
export type ReportLearned = { id?: string; subject: string; unitId?: string; lectureId?: string; createdAt?: string; title?: string; oneLineSummary?: string; text: string; kind?: "unit"; completed?: boolean; taskCompletions?: Record<string, boolean>; completedTimingKeys?: string[]; understandingLevelId?: string };
export type ReportReview = { id?: string; subject: string; unitReview?: true; unitId?: string; unitOrder?: number; lectureId?: string; createdAt?: string; understandingLevelId?: string; cue?: string; text: string; completedTimingKeys?: string[] };
export type ReportMistake = { subject?: string; unitId?: string; lectureId?: string; createdAt?: string; material?: string; page?: string; reason?: string; reasonDetail?: string; understandingLevelId?: string; answerMode?: "text" | "journal"; answerJournalRows?: JournalRow[]; question: string; answer: string };
export type DailyReport = { date: string; learned: string; learnedItems: ReportLearned[]; minutes: number; hours: number; reviewItems: ReportReview[]; doubtItems: ReportDoubt[]; mistakeItems: ReportMistake[]; memo: string };

function object(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

const string = (value: unknown) => typeof value === "string" ? value : "";
const optionalString = (value: unknown) => typeof value === "string" ? value : undefined;
const nonnegative = (value: unknown, fallback = 0) => typeof value === "number" && Number.isFinite(value) ? Math.max(0, value) : fallback;
const strings = (value: unknown) => Array.isArray(value) ? value.filter((key): key is string => typeof key === "string") : [];

function recordFields(value: Record<string, unknown>) {
  return {
    subject: string(value.subject),
    unitId: string(value.unitId),
    lectureId: string(value.lectureId),
    createdAt: string(value.createdAt),
  };
}

function normalizeLearned(value: unknown, legacyId: string): ReportLearned {
  const item = object(value);
  return {
    ...item,
    id: string(item.id) || legacyId,
    ...recordFields(item),
    title: string(item.title),
    oneLineSummary: optionalString(item.oneLineSummary),
    text: string(item.text),
    kind: item.kind === "unit" ? "unit" : undefined,
    completed: typeof item.completed === "boolean" ? item.completed : undefined,
    taskCompletions: item.taskCompletions && typeof item.taskCompletions === "object" && !Array.isArray(item.taskCompletions)
      ? Object.fromEntries(Object.entries(object(item.taskCompletions)).filter((entry): entry is [string, boolean] => typeof entry[1] === "boolean"))
      : {},
    completedTimingKeys: strings(item.completedTimingKeys),
    understandingLevelId: optionalString(item.understandingLevelId),
  };
}

function hasRecordData(value: unknown) {
  return Object.values(object(value)).some((field) => Array.isArray(field) ? field.length > 0 : Boolean(field) || field === 0);
}

function normalizeReview(value: unknown, legacyId: string): ReportReview | undefined {
  const item = typeof value === "string" ? { text: value } : object(value);
  // Older journal forms used an empty row as an editing placeholder. It is not a saved review.
  if (!hasRecordData(item)) return undefined;
  return {
    ...item,
    id: string(item.id) || legacyId,
    ...recordFields(item),
    unitReview: item.unitReview === true ? true : undefined,
    unitOrder: typeof item.unitOrder === "number" && Number.isSafeInteger(item.unitOrder) && item.unitOrder >= 0 ? item.unitOrder : undefined,
    understandingLevelId: string(item.understandingLevelId),
    cue: string(item.cue),
    text: string(item.text),
    completedTimingKeys: strings(item.completedTimingKeys),
  };
}

function normalizeDoubt(value: unknown): ReportDoubt {
  const item = typeof value === "string" ? { question: value } : object(value);
  return { ...item, ...recordFields(item), question: string(item.question), answer: string(item.answer), resolved: Boolean(item.resolved) };
}

function normalizeMistake(value: unknown): ReportMistake {
  const item = typeof value === "string" ? { question: value } : object(value);
  return {
    ...item, ...recordFields(item),
    material: string(item.material),
    page: string(item.page),
    reason: string(item.reason),
    reasonDetail: optionalString(item.reasonDetail),
    understandingLevelId: string(item.understandingLevelId),
    answerMode: item.answerMode === "journal" ? "journal" : "text",
    answerJournalRows: Array.isArray(item.answerJournalRows) ? item.answerJournalRows : [],
    question: string(item.question),
    answer: string(item.answer),
  };
}

export function emptyStudyReport(date: string): DailyReport {
  return { date, learned: "", learnedItems: [], minutes: 0, hours: 0, reviewItems: [], doubtItems: [], mistakeItems: [], memo: "" };
}

export function normalizeStudyReports(value: unknown): DailyReport[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((entry) => {
    const item = object(entry);
    if (typeof item.date !== "string") return [];
    const date = item.date.slice(0, 10);
    const learned = string(item.learned);
    const minutes = nonnegative(item.minutes);
    return [{
      ...item,
      date,
      learned,
      learnedItems: (Array.isArray(item.learnedItems) ? item.learnedItems : [{ text: learned }]).filter(hasRecordData).map((note, index) => normalizeLearned(note, `legacy-learning-${date}-${index}`)),
      minutes,
      hours: nonnegative(item.hours, minutes / 60),
      reviewItems: Array.isArray(item.reviewItems) ? item.reviewItems.map((review, index) => normalizeReview(review, `legacy-review-${date}-${index}`)).filter((review) => review !== undefined) : [],
      doubtItems: Array.isArray(item.doubtItems) ? item.doubtItems.filter((value) => typeof value === "string" ? Boolean(value) : hasRecordData(value)).map(normalizeDoubt) : [],
      mistakeItems: Array.isArray(item.mistakeItems) ? item.mistakeItems.filter((value) => typeof value === "string" ? Boolean(value) : hasRecordData(value)).map(normalizeMistake) : [],
      memo: string(item.memo),
    }];
  });
}
