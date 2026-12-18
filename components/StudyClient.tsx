"use client";

import { FormEvent, KeyboardEvent as ReactKeyboardEvent, ReactElement, ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { nextStudyRounds } from "../lib/study-rounds";
import { getStudySection, type StudySection } from "../lib/study-section";
import {
  ChecklistItem,
  MarkdownPreview,
  normalizeOrderedListAfterDeletion,
  normalizeOrderedListAt,
} from "./MarkdownMemoClient";
import { normalizeStudyDrills, StudyDrillMaster, StudyDrillsPage, type StudyDrill } from "./StudyDrills";
import { useStudyReviewOrder } from "./StudyReviewOrder";

type Level = 0 | 1 | 2;
type ReviewAttempt = { answeredAt: string; answer: string };
type JournalRow = { id: string; debitAccount: string; debitAmount: string; creditAccount: string; creditAmount: string };
type Card = { id: string; question: string; answer: string; answerMode: "text" | "journal"; answerJournalRows: JournalRow[]; notes: string; source: string; material: string; page: string; problemNumber: string; category: string; dueDate: string; level: Level; lastReviewed?: string; createdAt: string; reviewAttempts: ReviewAttempt[] };
type Doubt = { id: string; text: string; answer: string; resolved: boolean; createdAt: string };
type StudyMaterial = { id: string; name: string; subject: string };
type StudyUnit = { id: string; name: string; subject: string; summary: string };
type StudyLecture = { id: string; name: string; subject: string; order: number; completedDates: string[]; note: string };
type UnderstandingLevel = { id: string; level: number; name: string; description: string };
type ReportDoubt = { subject?: string; unitId?: string; lectureId?: string; createdAt?: string; question: string; answer: string; resolved: boolean };
type ReportLearned = { subject: string; unitId?: string; lectureId?: string; createdAt?: string; title?: string; text: string; kind?: "unit"; completed?: boolean; completedTimingKeys?: string[] };
type ReportReview = { subject: string; unitReview?: true; unitId?: string; unitOrder?: number; lectureId?: string; createdAt?: string; understandingLevelId?: string; cue?: string; text: string; completedTimingKeys?: string[] };
type ReportMistake = { subject?: string; unitId?: string; lectureId?: string; createdAt?: string; material?: string; page?: string; reason?: string; reasonDetail?: string; understandingLevelId?: string; answerMode?: "text" | "journal"; answerJournalRows?: JournalRow[]; question: string; answer: string };
type ReportViewItem = Partial<ReportDoubt & ReportLearned & ReportReview & ReportMistake> & { subject?: string; unitId?: string; lectureId?: string };
type StudyJournalTask = { id: string; title: string; completedDates: string[]; contentByDate: Record<string, string> };
type ReviewSchedule = { day: number; morning: boolean; evening: boolean };
type ReflectionChallenge = { challenge: string; action: string };
type StudyReflection = { key: string; type: "week" | "month"; learned: string; challenges: string; challengeActions: ReflectionChallenge[]; nextGoal: string };
type DailyReport = { date: string; learned: string; learnedItems: ReportLearned[]; minutes: number; hours: number; reviewItems: ReportReview[]; doubtItems: ReportDoubt[]; mistakeItems: ReportMistake[]; memo: string };
type State = { intervals: number[]; reviewSchedules: ReviewSchedule[]; reviewMorningTime: string; reviewEveningTime: string; reviewRecalls: Record<string, string>; weekStartDay: number; weeklyLectureTarget: number | null; reflections: StudyReflection[]; studyRules: string[]; categories: string[]; subjects: string[]; materials: StudyMaterial[]; units: StudyUnit[]; lectures: StudyLecture[]; drills: StudyDrill[]; understandingLevels: UnderstandingLevel[]; mistakeReasons: string[]; journalTasks: StudyJournalTask[]; weeklyGoals: Record<string, string>; monthlyGoals: Record<string, string>; cards: Card[]; doubts: Doubt[]; reports: DailyReport[] };
type SortOrder = "newest" | "oldest";
type LevelFilter = "all" | "0" | "1" | "2";
type DailyTab = "report" | "review" | "doubts";
type ReportViewMode = "editor" | "preview" | "split";
type ReportEntryTab = "learning" | "review" | "doubts" | "mistakes";
const journalEntryTabs: { type: ReportEntryTab; label: string }[] = [
  { type: "learning", label: "内容" },
  { type: "review", label: "復習" },
  { type: "doubts", label: "疑問点" },
  { type: "mistakes", label: "問題" },
];
type UnitDetailTab = "overview" | ReportEntryTab;
type StudySettingsTab = "rules" | "calendar" | "frequency" | "tasks" | "subjects" | "materials" | "units" | "lectures" | "levels" | "reasons" | "drills";

const defaultCategories = ["未分類"];
const defaultSubjects = ["簿記入門Ⅱ", "管理会計論入門", "財務計算", "財務理論", "管理会計論", "監査論", "企業法", "租税法", "経営学"];
const defaultMistakeReasons = ["知識不足", "理解不足", "ケアレスミス"];
const carelessMistakeDetails = ["計算ミス（四則演算などの間違い）", "読み取りミス（問題文や条文の見落とし）", "転記ミス（書き間違い）", "解答漏れ（処理や記入の抜け）", "その他"];
const defaultUnderstandingLevels: UnderstandingLevel[] = [
  { id: "level-1", level: 1, name: "未理解", description: "全くわからない" },
  { id: "level-2", level: 2, name: "理解不足", description: "解説を見れば理解できる" },
  { id: "level-3", level: 3, name: "曖昧", description: "部分的に思い出せる" },
  { id: "level-4", level: 4, name: "理解済み", description: "自力で解ける・説明できる" },
  { id: "level-5", level: 5, name: "定着", description: "時間が経っても迷わず解ける・説明できる" },
];
const defaultJournalTasks: StudyJournalTask[] = [];
const isGeneralJournalTask = (task: StudyJournalTask) => {
  const title = task.title.trim();
  return !/コマ目/.test(title) && title !== "朝の復習" && title !== "夜の復習";
};
const reviewDays = [0, 1, 3, 7, 14, 30];
const defaultReviewSchedules = reviewDays.map((day) => ({ day, morning: true, evening: true }));
const defaults: State = { intervals: reviewDays, reviewSchedules: defaultReviewSchedules, reviewMorningTime: "07:00", reviewEveningTime: "20:00", reviewRecalls: {}, weekStartDay: 1, weeklyLectureTarget: null, reflections: [], studyRules: [], categories: defaultCategories, subjects: defaultSubjects, materials: [], units: [], lectures: [], drills: [], understandingLevels: defaultUnderstandingLevels, mistakeReasons: defaultMistakeReasons, journalTasks: defaultJournalTasks, weeklyGoals: {}, monthlyGoals: {}, cards: [], doubts: [], reports: [] };
const levelLabels: Record<Level, string> = { 0: "要復習", 1: "理解中", 2: "定着" };
const intervalLabel = (value: number) => value === 0 ? "当日" : value === 1 ? "1日後" : value === 3 ? "3日後" : value === 7 ? "7日後" : value === 14 ? "14日後" : "1ヶ月後";
const date = (offset = 0) => { const value = new Date(); value.setDate(value.getDate() + offset); return `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, "0")}-${String(value.getDate()).padStart(2, "0")}`; };
const addDateKey = (value: string, offset: number) => { const result = new Date(`${value}T12:00:00`); result.setDate(result.getDate() + offset); return `${result.getFullYear()}-${String(result.getMonth() + 1).padStart(2, "0")}-${String(result.getDate()).padStart(2, "0")}`; };
const shortExamDate = "2027-12-12";
const now = () => new Date().toISOString();
const displayDate = (value: string) => new Intl.DateTimeFormat("ja-JP", { year: "numeric", month: "short", day: "numeric" }).format(new Date(value));
const displayDateTime = (value: string) => new Intl.DateTimeFormat("ja-JP", { year: "numeric", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" }).format(new Date(value));
const resizeTextarea = (target: HTMLTextAreaElement, minHeight = 0) => {
  const active = document.activeElement === target;
  const selectionStart = target.selectionStart;
  const selectionEnd = target.selectionEnd;
  const previousHeight = target.offsetHeight;
  let scrollParent: HTMLElement | null = null;
  if (active) {
    let parent = target.parentElement;
    while (parent) {
      const overflowY = window.getComputedStyle(parent).overflowY;
      if ((overflowY === "auto" || overflowY === "scroll") && parent.scrollHeight > parent.clientHeight) { scrollParent = parent; break; }
      parent = parent.parentElement;
    }
  }
  const previousScrollTop = scrollParent?.scrollTop || 0;
  const previousWindowScroll = { x: window.scrollX, y: window.scrollY };
  target.style.height = "auto";
  target.style.height = `${Math.max(minHeight, target.scrollHeight)}px`;
  if (!active) return;
  const heightChange = target.offsetHeight - previousHeight;
  const restoreScroll = () => {
    if (scrollParent) scrollParent.scrollTop = previousScrollTop + heightChange;
    else window.scrollTo(previousWindowScroll.x, previousWindowScroll.y + heightChange);
  };
  target.setSelectionRange(selectionStart, selectionEnd);
  restoreScroll();
  requestAnimationFrame(restoreScroll);
};
const hasReviewContent = (item: { text?: string }) => Boolean(item.text?.trim());
const reviewContentClass = (item: { text?: string }) => hasReviewContent(item) ? "reviewHasContent" : "reviewMissingContent";
const emptyJournalRow = (): JournalRow => ({ id: `journal-${Date.now()}-${Math.random()}`, debitAccount: "", debitAmount: "", creditAccount: "", creditAmount: "" });
const formatJournal = (rows: JournalRow[]) => rows.filter((row) => row.debitAccount.trim() || row.creditAccount.trim()).map((row) => `借方: ${row.debitAccount || "－"}${row.debitAmount ? ` ${Number(row.debitAmount).toLocaleString()}円` : ""} / 貸方: ${row.creditAccount || "－"}${row.creditAmount ? ` ${Number(row.creditAmount).toLocaleString()}円` : ""}`).join("\n");

const reportViewModeOptions: Array<{ mode: ReportViewMode; label: string; icon: ReactElement }> = [
  {
    mode: "editor",
    label: "フォーム",
    icon: (
      <svg aria-hidden="true" viewBox="0 0 24 24" focusable="false">
        <path d="M5 6.75A1.75 1.75 0 0 1 6.75 5h10.5A1.75 1.75 0 0 1 19 6.75v10.5A1.75 1.75 0 0 1 17.25 19H6.75A1.75 1.75 0 0 1 5 17.25z" fill="none" stroke="currentColor" strokeWidth="1.8" />
        <path d="M8 9.25h8M8 12h8M8 14.75h5" fill="none" stroke="currentColor" strokeLinecap="round" strokeWidth="1.8" />
      </svg>
    ),
  },
  {
    mode: "preview",
    label: "プレビュー",
    icon: (
      <svg aria-hidden="true" viewBox="0 0 24 24" focusable="false">
        <path d="M3.75 12s3.25-5.25 8.25-5.25S20.25 12 20.25 12s-3.25 5.25-8.25 5.25S3.75 12 3.75 12Z" fill="none" stroke="currentColor" strokeWidth="1.8" />
        <circle cx="12" cy="12" r="2.5" fill="none" stroke="currentColor" strokeWidth="1.8" />
      </svg>
    ),
  },
  {
    mode: "split",
    label: "両方",
    icon: (
      <svg aria-hidden="true" viewBox="0 0 24 24" focusable="false">
        <rect x="4.5" y="5" width="15" height="14" rx="2" fill="none" stroke="currentColor" strokeWidth="1.8" />
        <path d="M12 5v14M7.75 9.25h1.75M7.75 12h1.75M7.75 14.75h1.75" fill="none" stroke="currentColor" strokeLinecap="round" strokeWidth="1.8" />
      </svg>
    ),
  },
];

function JournalEditor({ rows, onChange }: { rows: JournalRow[]; onChange: (rows: JournalRow[]) => void }) {
  const update = (id: string, value: Partial<JournalRow>) => onChange(rows.map((row) => row.id === id ? { ...row, ...value } : row));
  return <div className="studyJournalForm">{rows.map((row) => <div className="studyJournalRow" key={row.id}><div><span>借方</span><input value={row.debitAccount} onChange={(event) => update(row.id, { debitAccount: event.currentTarget.value })} placeholder="勘定科目" /><input type="number" min="0" value={row.debitAmount} onChange={(event) => update(row.id, { debitAmount: event.currentTarget.value })} placeholder="金額" /></div><div><span>貸方</span><input value={row.creditAccount} onChange={(event) => update(row.id, { creditAccount: event.currentTarget.value })} placeholder="勘定科目" /><input type="number" min="0" value={row.creditAmount} onChange={(event) => update(row.id, { creditAmount: event.currentTarget.value })} placeholder="金額" /></div>{rows.length > 1 && <button type="button" onClick={() => onChange(rows.filter((item) => item.id !== row.id))} aria-label="仕訳行を削除">×</button>}</div>)}<button type="button" onClick={() => onChange([...rows, emptyJournalRow()])}>＋ 勘定科目を追加</button></div>;
}

function InlineEditableText({ value, placeholder, ariaLabel, onChange }: { value: string; placeholder: string; ariaLabel: string; onChange: (value: string) => void }) {
  const [editing, setEditing] = useState(false);
  if (editing) return <input className="studyInlineEditInput" autoFocus aria-label={ariaLabel} value={value} placeholder={placeholder} onChange={(event) => onChange(event.currentTarget.value)} onBlur={() => setEditing(false)} onKeyDown={(event) => { if (event.key === "Enter" && !event.nativeEvent.isComposing) event.currentTarget.blur(); }} />;
  return <span className={`studyInlineEditText${value ? "" : " empty"}`} role="button" tabIndex={0} title="ダブルクリックで編集" onDoubleClick={() => setEditing(true)} onKeyDown={(event) => { if (event.key === "Enter") setEditing(true); }}>{value || placeholder}</span>;
}

function DynamicReportFields({ label, values, onChange }: { label: string; values: string[]; onChange: (values: string[]) => void }) {
  return <fieldset className="studyDynamicReportFields">
    <legend>{label}</legend>
    {values.map((value, index) => <div key={index}>
      <textarea aria-label={`${label} ${index + 1}`} value={value} onChange={(event) => onChange(values.map((item, itemIndex) => itemIndex === index ? event.currentTarget.value : item))} onInput={(event) => resizeTextarea(event.currentTarget)} ref={(node) => { if (node) resizeTextarea(node); }} />
      {values.length > 1 && <button type="button" onClick={() => onChange(values.filter((_, itemIndex) => itemIndex !== index))} aria-label={`${label} ${index + 1}を削除`}>×</button>}
    </div>)}
    <button type="button" onClick={() => onChange([...values, ""])}>＋ 追加</button>
  </fieldset>;
}

function DynamicDoubtFields({ values, onChange }: { values: ReportDoubt[]; onChange: (values: ReportDoubt[]) => void }) {
  return <fieldset className="studyDynamicReportFields studyReportDoubtFields"><legend>疑問点</legend>{values.map((value, index) => <div className="studyReportDoubtItem" key={index}><textarea aria-label={`疑問点 ${index + 1}`} placeholder="Q. 疑問点" value={value.question} onChange={(event) => onChange(values.map((item, itemIndex) => itemIndex === index ? { ...item, question: event.currentTarget.value } : item))} /><textarea aria-label={`疑問点 ${index + 1}の答え`} placeholder="A. 答え" value={value.answer} onChange={(event) => onChange(values.map((item, itemIndex) => itemIndex === index ? { ...item, answer: event.currentTarget.value } : item))} /><label><input type="checkbox" checked={value.resolved} onChange={(event) => onChange(values.map((item, itemIndex) => itemIndex === index ? { ...item, resolved: event.currentTarget.checked } : item))} />解決済み</label>{values.length > 1 && <button type="button" onClick={() => onChange(values.filter((_, itemIndex) => itemIndex !== index))} aria-label={`疑問点 ${index + 1}を削除`}>×</button>}</div>)}<button type="button" onClick={() => onChange([...values, { question: "", answer: "", resolved: false }])}>＋ 追加</button></fieldset>;
}

function DynamicLearnedFields({ subjects, values, onChange }: { subjects: string[]; values: ReportLearned[]; onChange: (values: ReportLearned[]) => void }) {
  return <fieldset className="studyDynamicReportFields studyReportLearnedFields"><legend>学習</legend>{values.map((value, index) => <div className="studyReportPairedItem" key={index}><select aria-label={`学習 ${index + 1}の科目`} value={value.subject} onChange={(event) => onChange(values.map((item, itemIndex) => itemIndex === index ? { ...item, subject: event.currentTarget.value } : item))}><option value="">科目を選択</option>{subjects.map((subject) => <option key={subject} value={subject}>{subject}</option>)}</select><textarea aria-label={`学習 ${index + 1}`} value={value.text} onChange={(event) => onChange(values.map((item, itemIndex) => itemIndex === index ? { ...item, text: event.currentTarget.value } : item))} onInput={(event) => resizeTextarea(event.currentTarget)} ref={(node) => { if (node) resizeTextarea(node); }} />{values.length > 1 && <button type="button" onClick={() => onChange(values.filter((_, itemIndex) => itemIndex !== index))} aria-label={`学習 ${index + 1}を削除`}>×</button>}</div>)}<button type="button" onClick={() => onChange([...values, { subject: "", text: "" }])}>＋ 追加</button></fieldset>;
}

function DynamicMistakeFields({ values, onChange }: { values: ReportMistake[]; onChange: (values: ReportMistake[]) => void }) {
  return <fieldset className="studyDynamicReportFields studyReportMistakeFields"><legend>間違えた問題</legend>{values.map((value, index) => <div className="studyReportPairedItem" key={index}><textarea aria-label={`間違えた問題 ${index + 1}`} placeholder="問題" value={value.question} onChange={(event) => onChange(values.map((item, itemIndex) => itemIndex === index ? { ...item, question: event.currentTarget.value } : item))} onInput={(event) => resizeTextarea(event.currentTarget)} /><textarea aria-label={`間違えた問題 ${index + 1}の答え`} placeholder="答え" value={value.answer} onChange={(event) => onChange(values.map((item, itemIndex) => itemIndex === index ? { ...item, answer: event.currentTarget.value } : item))} onInput={(event) => resizeTextarea(event.currentTarget)} />{values.length > 1 && <button type="button" onClick={() => onChange(values.filter((_, itemIndex) => itemIndex !== index))} aria-label={`間違えた問題 ${index + 1}を削除`}>×</button>}</div>)}<button type="button" onClick={() => onChange([...values, { question: "", answer: "" }])}>＋ 追加</button></fieldset>;
}

function MasterAddControl({ onSubmit, className = "", children }: { onSubmit: (event: FormEvent<HTMLFormElement>) => void; className?: string; children: ReactElement | ReactElement[] }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (event: MouseEvent) => { if (!ref.current?.contains(event.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);
  if (!open) return <button className="masterAddTrigger" type="button" onClick={() => setOpen(true)}>＋ 追加</button>;
  return <form ref={ref} className={`masterAddForm ${className}`.trim()} onSubmit={onSubmit}>{children}</form>;
}

function MistakeDetailPortal({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const [target, setTarget] = useState<Element | null>(null);
  useEffect(() => { setTarget(document.querySelectorAll(".studyReportEntryModal .studyReportProblemReference")[1] || null); }, []);
  if (!target) return null;
  return createPortal(<label className="studyMistakeDetailField">ミスの種類<select value={value} onChange={(event) => onChange(event.currentTarget.value)}><option value="">選択してください</option>{carelessMistakeDetails.map((detail) => <option key={detail} value={detail}>{detail}</option>)}</select></label>, target);
}

function LectureSettingsTabPortal({ active, onClick }: { active: boolean; onClick: () => void }) {
  const [target, setTarget] = useState<Element | null>(null);
  useEffect(() => { setTarget(document.querySelector(".studySettingsSidebar")); }, []);
  if (!target) return null;
  return createPortal(<button className={`studyLectureSettingsButton${active ? " active" : ""}`} type="button" onClick={onClick}>講義</button>, target);
}

function RulesSettingsTabPortal({ active, onClick }: { active: boolean; onClick: () => void }) {
  const [target, setTarget] = useState<Element | null>(null);
  useEffect(() => { setTarget(document.querySelector(".studySettingsSidebar")); }, []);
  if (!target) return null;
  return createPortal(<button className={`studyRulesSettingsButton${active ? " active" : ""}`} type="button" onClick={onClick}>学習ルール</button>, target);
}

function navigateJournalTabs(event: ReactKeyboardEvent<HTMLDivElement>) {
  const tabs = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]'));
  const index = tabs.findIndex((tab) => tab === event.target);
  if (index < 0) return;
  const last = tabs.length - 1;
  const nextIndex = event.key === "ArrowRight" ? (index + 1) % tabs.length
    : event.key === "ArrowLeft" ? (index + last) % tabs.length
    : event.key === "Home" ? 0 : event.key === "End" ? last : null;
  if (nextIndex === null) return;
  event.preventDefault();
  tabs[nextIndex].focus();
  tabs[nextIndex].click();
}

function JournalLectureTabs({ lectures, selectedLectureId, onSelectLecture, onComplete, onOpenLecture }: {
  lectures: Array<{ id: string; label: string; completed: boolean; hasLecture: boolean }>;
  selectedLectureId: string;
  onSelectLecture: (value: string) => void;
  onComplete: (lectureId: string) => void;
  onOpenLecture: () => void;
}) {
  const selected = lectures.find((lecture) => lecture.id === selectedLectureId && lecture.hasLecture);
  return <div className="studyDailyLectureHeader">
    <div className="studyDailyReportTabs studyDailyLectureList" role="tablist" aria-label="日報の講義" onKeyDown={navigateJournalTabs}>
      {lectures.map((lecture, index) => {
        const isActive = selectedLectureId === lecture.id;
        return <div className={`studyDailyLectureTab${isActive ? " active" : ""}`} key={lecture.id}>
          {lecture.hasLecture && <button
            className="studyLectureTaskComplete"
            type="button"
            aria-label={lecture.completed ? `${lecture.label}は完了済み` : `${lecture.label}を完了`}
            disabled={lecture.completed}
            onClick={() => onComplete(lecture.id)}
          >{lecture.completed && <span aria-hidden="true">✓</span>}</button>}
          <button
            id={`study-journal-lecture-tab-${index}`}
            type="button"
            role="tab"
            aria-selected={isActive}
            aria-controls="study-journal-lecture-panel"
            tabIndex={isActive ? 0 : -1}
            onClick={() => onSelectLecture(lecture.id)}
          >{lecture.label}</button>
        </div>;
      })}
    </div>
    {selected && <div className="studyDailyLectureActions" aria-label="選択中の講義">
      <button type="button" onClick={onOpenLecture} aria-label={`${selected.label}の詳細`}>詳細</button>
    </div>}
  </div>;
}

function JournalUnitPicker({ units, onAdd, onClose }: {
  units: StudyUnit[];
  onAdd: (unitId: string) => void;
  onClose: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = dialogRef.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);

  return <dialog className="studyJournalUnitPicker" ref={dialogRef} aria-labelledby="study-journal-unit-picker-title"
    onCancel={(event) => { event.preventDefault(); onClose(); }}
    onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <form className="studyReportEntryModal" onSubmit={(event) => {
      event.preventDefault();
      onAdd(String(new FormData(event.currentTarget).get("unitId") || ""));
    }}>
      <header><h2 id="study-journal-unit-picker-title">単元を追加</h2></header>
      <label>単元<select name="unitId" defaultValue="" required autoFocus>
        <option value="">単元を選択</option>
        {units.map((unit) => <option key={unit.id} value={unit.id}>{unit.name}</option>)}
      </select></label>
      <div className="studyReportModalActions">
        <button type="button" onClick={onClose}>キャンセル</button>
        <button type="submit">追加</button>
      </div>
    </form>
  </dialog>;
}

function JournalUnitNote({ item, unitName, onSave, onDelete }: {
  item: ReportLearned;
  unitName: string;
  onSave: (value: string) => void;
  onDelete: () => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const [previewHeight, setPreviewHeight] = useState(0);
  const startEditing = (preview: HTMLDivElement) => {
    setPreviewHeight(Math.ceil(preview.getBoundingClientRect().height));
    setDraft(item.text);
  };
  return <article>
    <div className="studyJournalUnitActions">
      {item.text.trim() && <StudyCopyButton className="studyJournalUnitCopy" label="単元の内容をコピー" text={item.text} />}
      <button className="studyJournalUnitDelete" type="button" aria-label="単元を削除" onClick={onDelete}>×</button>
    </div>
    <strong className="studyJournalUnitTitle">{unitName || item.title || "単元"}</strong>
    {draft === null ? <div className="studyJournalUnitText studyLectureMarkdownBody" role="button" tabIndex={0} aria-label="単元の内容を編集"
      onDoubleClick={(event) => startEditing(event.currentTarget)}
      onKeyDown={(event) => {
        if (event.key !== "Enter" && event.key !== " ") return;
        event.preventDefault();
        startEditing(event.currentTarget);
      }}>
      {item.text ? <MarkdownPreview markdown={item.text} /> : <span>ダブルクリックして内容を入力</span>}
    </div> : <form className="studyJournalUnitForm" onSubmit={(event) => {
      event.preventDefault();
      onSave(draft.trim());
      setDraft(null);
    }}>
      <textarea autoFocus aria-label="単元の内容" value={draft} rows={1} style={{ minHeight: Math.max(70, previewHeight) }}
        onChange={(event) => setDraft(event.currentTarget.value)}
        ref={(field) => {
          if (!field) return;
          field.style.height = "auto";
          const borderHeight = field.offsetHeight - field.clientHeight;
          field.style.height = `${field.scrollHeight + borderHeight}px`;
        }} />
      <div>
        <button type="button" onClick={() => setDraft(null)}>キャンセル</button>
        <button type="submit">保存</button>
      </div>
    </form>}
  </article>;
}

function JournalCardAddButton({ label, onClick }: { label: string; onClick: () => void }) {
  return <button className="studyJournalCardAdd" type="button" aria-label={label} onClick={onClick}>
    <svg aria-hidden="true" viewBox="0 0 20 20"><path d="M10 4v12M4 10h12" /></svg>
  </button>;
}

function JournalCardList({ children, addLabel, renderForm, reorderable }: {
  children: ReactNode;
  addLabel: string;
  renderForm?: (close: () => void) => ReactNode;
  reorderable?: boolean;
}) {
  const [adding, setAdding] = useState(false);
  return <div className="studyJournalCards">
    <ul className="studyJournalCardList" role="list" data-review-order-list={reorderable}>{children}</ul>
    {renderForm && (adding ? <div className="studyJournalCard">{renderForm(() => setAdding(false))}</div>
      : <JournalCardAddButton label={addLabel} onClick={() => setAdding(true)} />)}
  </div>;
}

function JournalCardDelete({ label, onDelete }: { label: string; onDelete: () => void }) {
  return <button className="studyJournalCardDelete" type="button" aria-label={`${label}を削除`} onClick={onDelete}>×</button>;
}

function JournalCardFormActions({ canSave, onCancel }: { canSave: boolean; onCancel: () => void }) {
  return <div className="studyJournalCardFormActions">
    <button type="button" onClick={onCancel}>キャンセル</button>
    <button type="submit" disabled={!canSave}>保存</button>
  </div>;
}

function useCloseEmptyJournalForm(isEmpty: boolean, onClose: () => void) {
  const formRef = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (!isEmpty) return;
    const closeOnOutside = (event: PointerEvent) => {
      const card = formRef.current?.closest(".studyJournalCard");
      if (card && event.target instanceof Node && !card.contains(event.target)) onClose();
    };
    document.addEventListener("pointerdown", closeOnOutside);
    return () => document.removeEventListener("pointerdown", closeOnOutside);
  }, [isEmpty, onClose]);
  return formRef;
}

const defaultJournalUnderstanding = (levels: UnderstandingLevel[]) =>
  levels.find((level) => level.name === "未理解") || levels.find((level) => level.level === 1) || levels[0];

const getEntryUnderstandingLevels = (levels: UnderstandingLevel[], isEditing: boolean) =>
  isEditing ? levels : levels.filter((level) => level.name.trim() !== "定着");

type ReviewFields = Pick<ReportReview, "cue" | "text" | "understandingLevelId">;

function JournalReviewForm({ initial, levels, units, onSave, onCancel }: {
  initial?: ReviewFields;
  levels: UnderstandingLevel[];
  units?: StudyUnit[];
  onSave: (item: ReviewFields, unit?: StudyUnit) => void;
  onCancel: () => void;
}) {
  const entryLevels = getEntryUnderstandingLevels(levels, Boolean(initial));
  const defaultLevelId = defaultJournalUnderstanding(entryLevels)?.id;
  const [draft, setDraft] = useState<ReviewFields>({
    cue: initial?.cue || "",
    text: initial?.text || "",
    understandingLevelId: entryLevels.find((level) => level.id === initial?.understandingLevelId)?.id || defaultLevelId,
  });
  const [unitId, setUnitId] = useState("");
  const selectedUnit = units?.find((unit) => unit.id === unitId);
  const hasContent = Boolean(draft.cue?.trim() || draft.text.trim());
  const canSave = hasContent && (!units || Boolean(selectedUnit));
  const formRef = useCloseEmptyJournalForm(!hasContent && draft.understandingLevelId === defaultLevelId && !unitId, onCancel);
  return <form className="studyJournalCardForm" ref={formRef} onSubmit={(event) => {
    event.preventDefault();
    if (!canSave) return;
    onSave({ ...draft, cue: draft.cue?.trim(), text: draft.text.trim() }, selectedUnit);
  }}>
    {units && <div className="studyJournalReviewUnitSelect">
      <select aria-label="単元" value={unitId} required onChange={(event) => setUnitId(event.currentTarget.value)}>
        <option value="">単元を選択</option>
        {units.map((unit) => <option key={unit.id} value={unit.id}>{unit.subject} / {unit.name}</option>)}
      </select>
    </div>}
    <div className="studyJournalReviewRow">
      <textarea className="studyJournalCardQuestion" autoFocus aria-label="問い" placeholder="問い" rows={2} value={draft.cue || ""} onChange={(event) => setDraft({ ...draft, cue: event.currentTarget.value })} />
      <textarea className="studyJournalCardContent" aria-label="内容" placeholder="内容（任意）" rows={2} value={draft.text} onChange={(event) => setDraft({ ...draft, text: event.currentTarget.value })} />
      <select aria-label="理解度" value={draft.understandingLevelId || ""} disabled={entryLevels.length === 0} onChange={(event) => setDraft({ ...draft, understandingLevelId: event.currentTarget.value })}>
        {entryLevels.length === 0 && <option value="">理解度を選択</option>}
        {entryLevels.map((level) => <option key={level.id} value={level.id}>{level.name}</option>)}
      </select>
    </div>
    <JournalCardFormActions canSave={canSave} onCancel={onCancel} />
  </form>;
}

function journalCardEditingHandlers(onEdit: () => void) {
  return {
    tabIndex: 0,
    onDoubleClick: (event: React.MouseEvent<HTMLDivElement>) => {
      if (!(event.target instanceof Element) || !event.target.closest("button, input, label")) onEdit();
    },
    onKeyDown: (event: ReactKeyboardEvent<HTMLDivElement>) => {
      if (event.target !== event.currentTarget || (event.key !== "Enter" && event.key !== " ")) return;
      event.preventDefault();
      onEdit();
    },
  };
}

function reviewCopyText(item: Pick<ReportReview, "cue" | "text">) {
  return [["問い", item.cue], ["復習内容", item.text]].filter(([, value]) => value?.trim())
    .map(([label, value]) => `${label}\n${value}`).join("\n\n");
}

function JournalReviewItem({ item, levels, unitName, orderProps, dragHandle, onSave, onDelete }: {
  item: ReportReview;
  levels: UnderstandingLevel[];
  unitName?: string;
  orderProps?: ReturnType<ReturnType<typeof useStudyReviewOrder>["card"]>;
  dragHandle?: ReactNode;
  onSave: (fields: ReviewFields) => void;
  onDelete: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [showContent, setShowContent] = useState(false);
  const level = levels.find((value) => value.id === item.understandingLevelId) || defaultJournalUnderstanding(levels);
  return <li className={`studyJournalCard${!editing && !hasReviewContent(item) ? " reviewMissingContent" : ""}`} {...orderProps}>
    {!editing && dragHandle}
    {unitName && <small className="studyJournalReviewUnitName">{unitName}</small>}
    {editing ? <JournalReviewForm initial={item} levels={levels} onCancel={() => setEditing(false)} onSave={(fields) => {
      onSave(fields);
      setEditing(false);
    }} /> : <div className="studyJournalReviewSummary" {...journalCardEditingHandlers(() => setEditing(true))}>
      {level && <span className={`studyUnderstandingLabel level-${level.id}`}>{level.name}</span>}
      <strong className="studyJournalCardQuestion">{item.cue || "問い未設定"}</strong>
      {hasReviewContent(item) && <>
        <button className="studyJournalCardContent studyJournalReviewNote" type="button" aria-expanded={showContent}
          aria-label={showContent ? "復習メモを隠す" : "復習メモを表示"} title={showContent ? "復習メモを隠す" : "復習メモを表示"}
          onClick={() => setShowContent((visible) => !visible)}>
          <svg aria-hidden="true" viewBox="0 0 20 20"><path d="M5 3h7l3 3v11H5zM12 3v4h3M8 10h4M8 13h4" /></svg>
        </button>
        {showContent && <p className="studyJournalCardContent studyJournalReviewContent">{item.text}</p>}
      </>}
      <JournalCardDelete label="復習" onDelete={onDelete} />
      <StudyCopyButton className="studyJournalReviewCopy" label="問いと内容をコピー" text={reviewCopyText(item)} />
    </div>}
  </li>;
}

type DoubtFields = Pick<ReportDoubt, "question" | "answer" | "resolved">;

function JournalDoubtForm({ initial, onSave, onCancel }: {
  initial?: DoubtFields;
  onSave: (fields: DoubtFields) => void;
  onCancel: () => void;
}) {
  const [draft, setDraft] = useState<DoubtFields>({
    question: initial?.question || "",
    answer: initial?.answer || "",
    resolved: initial?.resolved || false,
  });
  const formRef = useCloseEmptyJournalForm(!draft.question.trim() && !draft.answer.trim() && !draft.resolved, onCancel);
  return <form className="studyJournalCardForm" ref={formRef} onSubmit={(event) => {
    event.preventDefault();
    const question = draft.question.trim();
    if (question) onSave({ ...draft, question, answer: draft.answer.trim() });
  }}>
    <div className="studyJournalDoubtRow">
      <textarea className="studyJournalCardQuestion" autoFocus aria-label="疑問点" placeholder="疑問点" rows={2} value={draft.question} onChange={(event) => setDraft({ ...draft, question: event.currentTarget.value })} required />
      <textarea className="studyJournalCardContent" aria-label="答え" placeholder="答え（任意）" rows={2} value={draft.answer} onChange={(event) => setDraft({ ...draft, answer: event.currentTarget.value })} />
      <label className="studyJournalDoubtResolved">
        <input type="checkbox" checked={draft.resolved} onChange={(event) => setDraft({ ...draft, resolved: event.currentTarget.checked })} />解決済み
      </label>
    </div>
    <JournalCardFormActions canSave={Boolean(draft.question.trim())} onCancel={onCancel} />
  </form>;
}

function JournalDoubtItem({ item, onSave, onDelete }: {
  item: ReportDoubt;
  onSave: (fields: Partial<DoubtFields>) => void;
  onDelete: () => void;
}) {
  const [editing, setEditing] = useState(false);
  return <li className="studyJournalCard">
    {editing ? <JournalDoubtForm initial={item} onCancel={() => setEditing(false)} onSave={(fields) => {
      onSave(fields);
      setEditing(false);
    }} /> : <div className="studyJournalDoubtSummary" {...journalCardEditingHandlers(() => setEditing(true))}>
      <strong className="studyJournalCardQuestion">{item.question || "疑問点未設定"}</strong>
      {item.answer ? <p className="studyJournalCardContent">{item.answer}</p> : <small className="studyJournalCardContent">答え未入力</small>}
      <label className="studyJournalDoubtResolved">
        <input type="checkbox" checked={item.resolved} onChange={(event) => onSave({ resolved: event.currentTarget.checked })} />解決済み
      </label>
      <JournalCardDelete label="疑問点" onDelete={onDelete} />
    </div>}
  </li>;
}

function ReportViewEditPortal({ onEdit }: { onEdit: () => void }) {
  const [target, setTarget] = useState<Element | null>(null);
  useEffect(() => { setTarget(document.querySelector(".studyReportViewModal > header")); }, []);
  if (!target) return null;
  return createPortal(<button className="studyReportViewEdit" type="button" onClick={onEdit} aria-label="編集" title="編集">✎</button>, target);
}

function StudyCopyButton({ className, label, text }: { className: string; label: string; text: string }) {
  const [status, setStatus] = useState<"idle" | "copied" | "failed">("idle");
  useEffect(() => {
    if (status === "idle") return;
    const timer = window.setTimeout(() => setStatus("idle"), 1600);
    return () => window.clearTimeout(timer);
  }, [status]);
  const copy = async () => {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const field = document.createElement("textarea");
      field.value = text;
      field.style.position = "fixed";
      field.style.opacity = "0";
      document.body.append(field);
      try {
        field.select();
        if (!document.execCommand("copy")) {
          setStatus("failed");
          return;
        }
      } catch {
        setStatus("failed");
        return;
      } finally {
        field.remove();
      }
    }
    setStatus("copied");
  };
  const title = status === "copied" ? "コピーしました" : status === "failed" ? "コピーできませんでした" : label;
  return <button className={`${className}${status === "copied" ? " copied" : ""}`} type="button" onClick={copy} disabled={!text} aria-label={title} title={title}>
    {status === "copied" ? "✓" : status === "failed" ? "!" : <svg aria-hidden="true" viewBox="0 0 24 24"><rect x="8" y="8" width="11" height="12" rx="2" fill="none" stroke="currentColor" strokeWidth="1.8" /><path d="M16 8V6a2 2 0 0 0-2-2H7a2 2 0 0 0-2 2v9.5a1.5 1.5 0 0 0 1.5 1.5H8" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" /></svg>}
  </button>;
}

function ReportViewCopyPortal({ text }: { text: string }) {
  const [target, setTarget] = useState<Element | null>(null);
  useEffect(() => { setTarget(document.querySelector(".studyReportViewModal > header")); }, []);
  return target ? createPortal(<StudyCopyButton className="studyReportViewCopy" label="内容をコピー" text={text} />, target) : null;
}

function StudyReflectionNavPortal({ active }: { active: boolean }) {
  const [target, setTarget] = useState<Element | null>(null);
  useEffect(() => { setTarget(document.querySelector(".studyModeNav")); }, []);
  if (!target) return null;
  return createPortal(<a className={`navLink studyReflectionNavLink${active ? " active" : ""}`} href="/study?page=reflection">振り返り</a>, target);
}

function StudyLectureNavPortal({ active }: { active: boolean }) {
  const [target, setTarget] = useState<Element | null>(null);
  useEffect(() => { setTarget(document.querySelector(".studyModeNav")); }, []);
  if (!target) return null;
  return createPortal(<a className={`navLink studyLectureNavLink${active ? " active" : ""}`} href="/study?page=lectures">講義</a>, target);
}

function CalendarSettingsTabPortal({ active, onClick }: { active: boolean; onClick: () => void }) {
  const [target, setTarget] = useState<Element | null>(null);
  useEffect(() => { setTarget(document.querySelector(".studySettingsSidebar")); }, []);
  if (!target) return null;
  return createPortal(<button className={`studyCalendarSettingsButton${active ? " active" : ""}`} type="button" onClick={onClick}>週の設定</button>, target);
}

function ReportViewNavigationPortal({ canPrevious, canNext, onPrevious, onNext }: { canPrevious: boolean; canNext: boolean; onPrevious: () => void; onNext: () => void }) {
  const [target, setTarget] = useState<Element | null>(null);
  useEffect(() => { setTarget(document.querySelector(".studyReportViewModal")); }, []);
  if (!target) return null;
  return createPortal(<div className="studyReportViewNavigation"><button type="button" onClick={onPrevious} disabled={!canPrevious} aria-label="前の項目">‹</button><button type="button" onClick={onNext} disabled={!canNext} aria-label="次の項目">›</button></div>, target);
}

function ReportViewDeletePortal({ onDelete }: { onDelete: () => void }) {
  const [target, setTarget] = useState<Element | null>(null);
  useEffect(() => { setTarget(document.querySelector(".studyReportViewModal > header")); }, []);
  if (!target) return null;
  return createPortal(<button className="studyReportViewDelete" type="button" onClick={onDelete} aria-label="削除" title="削除"><svg aria-hidden="true" viewBox="0 0 24 24"><path d="M4 7h16M9 7V4h6v3m3 0-1 13H7L6 7m4 4v5m4-5v5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg></button>, target);
}

function LectureLearningFieldPortal({ lectures, subject, lectureId, required, locked, onLectureChange }: { lectures: StudyLecture[]; subject: string; lectureId: string; required: boolean; locked: boolean; onLectureChange: (value: string) => void }) {
  const [target, setTarget] = useState<Element | null>(null);
  useEffect(() => {
    setTarget(document.querySelector(".studyReportMasterFields"));
    const title = document.querySelector<HTMLInputElement>('.studyReportEntryModal input[name="title"]');
    if (title) { title.required = false; title.closest("label")?.classList.add("studyLegacyLearningTitle"); }
    const subjectSelect = document.querySelector<HTMLSelectElement>('.studyReportEntryModal select[name="subject"]');
    if (subjectSelect) subjectSelect.required = true;
    document.querySelector<HTMLTextAreaElement>('.studyReportEntryModal textarea[name="text"]')?.closest("label")?.classList.add("studyLectureContentField");
  }, []);
  if (!target) return null;
  return createPortal(<label className="studyLectureLearningField">講義回{locked ? <><input type="hidden" name="lectureId" value={lectureId} /><input readOnly value={lectures.find((lecture) => lecture.id === lectureId)?.name || "選択中の講義"} /></> : <select name="lectureId" value={lectureId} required={required} onChange={(event) => onLectureChange(event.currentTarget.value)}><option value="">講義回を選択</option>{lectures.filter((lecture) => lecture.subject === subject).sort((left, right) => left.order - right.order).map((lecture) => <option key={lecture.id} value={lecture.id}>{lecture.name}</option>)}</select>}</label>, target);
}

function LectureContentMarkdownPortal({ initialValue }: { initialValue: string }) {
  const [target, setTarget] = useState<Element | null>(null);
  const [mode, setMode] = useState<"editor" | "preview">("editor");
  const [markdown, setMarkdown] = useState(initialValue);

  useEffect(() => {
    const textarea = document.querySelector<HTMLTextAreaElement>('.studyReportEntryModal textarea[name="text"]');
    const label = textarea?.closest("label") || null;
    setTarget(label);
    if (!textarea) return;
    setMarkdown(textarea.value);
    const syncMarkdown = () => setMarkdown(textarea.value);
    textarea.addEventListener("input", syncMarkdown);
    return () => textarea.removeEventListener("input", syncMarkdown);
  }, [initialValue]);

  useEffect(() => {
    target?.classList.toggle("isMarkdownPreview", mode === "preview");
    return () => target?.classList.remove("isMarkdownPreview");
  }, [mode, target]);

  if (!target) return null;
  return createPortal(<><div className="studyJournalMarkdownTabs studyLectureMarkdownTabs" role="tablist" aria-label="講義内容の表示切り替え">{reportViewModeOptions.filter(({ mode: optionMode }) => optionMode !== "split").map(({ mode: optionMode, label, icon }) => <button className={mode === optionMode ? "active" : undefined} type="button" role="tab" aria-selected={mode === optionMode} aria-label={label} title={label} key={optionMode} onClick={() => setMode(optionMode as "editor" | "preview")}>{icon}</button>)}</div>{mode === "preview" && <article className="studyLectureContentPreview"><MarkdownPreview markdown={markdown} /></article>}</>, target);
}

function ReportViewStatusPortal({ type, item, understanding }: { type: ReportEntryTab; item: ReportViewItem; understanding: string }) {
  const [target, setTarget] = useState<Element | null>(null);
  useEffect(() => { setTarget(document.querySelector(".studyReportViewModal > .studyReportViewBody")); }, [type, item]);
  if (!target) return null;
  return createPortal(<>{type === "doubts" && <strong className="studyReportViewQuestion">Q. {item.question}</strong>}<div className="studyReportViewStatus">{understanding && <span className={`studyUnderstandingLabel level-${item.understandingLevelId || "none"}`}>{understanding}</span>}{type === "doubts" && !item.resolved && <span className="studyUnresolvedLabel">未解決</span>}</div></>, target);
}

function ReviewTimingPortal({ item, registeredDate, schedules }: { item: ReportReview; registeredDate: string; schedules: ReviewSchedule[] }) {
  const [target, setTarget] = useState<Element | null>(null);
  useEffect(() => { setTarget(document.querySelector(".studyReportViewModal > .studyReportViewBody")); }, [item, registeredDate]);
  if (!target) return null;
  const rows = schedules.flatMap((schedule) => ([schedule.morning && "morning", schedule.evening && "evening"] as const).filter(Boolean).map((slot) => { const dueDate = addDateKey(registeredDate, schedule.day); const key = `${dueDate}:${slot}:${schedule.day}`; return { key, dueDate, slot, label: intervalLabel(schedule.day), completed: item.completedTimingKeys?.includes(key) || false }; }));
  return createPortal(<details className="studyReviewTiming"><summary>復習タイミング <span>{rows.filter((row) => row.completed).length}/{rows.length}</span></summary><div>{rows.map((row) => <p key={row.key}><span>{row.label}・{row.slot === "morning" ? "朝" : "夜"}</span><time>{displayDate(row.dueDate)}</time><b className={row.completed ? "completed" : undefined}>{row.completed ? "完了" : "未完了"}</b></p>)}</div></details>, target);
}

type ScheduledReviewEntry = { lecture?: boolean; item: ReportReview; itemIndex: number; reportDate: string; schedules: ReviewSchedule[] };
type ScheduledReviewSession = { date: string; slot: "morning" | "evening" };

function lecturesWithCompletions(state: State) {
  const datesByLecture = new Map<string, Set<string>>();
  for (const report of state.reports) {
    for (const item of report.learnedItems) {
      if (!item.completed || !item.lectureId) continue;
      const dates = datesByLecture.get(item.lectureId) || new Set<string>();
      dates.add(report.date);
      datesByLecture.set(item.lectureId, dates);
    }
  }
  return state.lectures.map((lecture) => {
    const dates = datesByLecture.get(lecture.id);
    return dates ? { ...lecture, completedDates: Array.from(new Set([...lecture.completedDates, ...dates])) } : lecture;
  });
}

function reviewTimingKeys(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((key): key is string => typeof key === "string") : [];
}

function moveReviewTimingKeys(keys: string[] | undefined, date: string) {
  return keys?.map((key) => {
    const [, slot, day] = key.split(":");
    return (slot === "morning" || slot === "evening") && /^\d+$/.test(day || "")
      ? `${addDateKey(date, Number(day))}:${slot}:${day}`
      : key;
  });
}

function ReviewSlotIcon({ slot }: { slot: ScheduledReviewSession["slot"] }) {
  return <svg aria-hidden="true" viewBox="0 0 24 24">
    {slot === "morning" ? <>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5" />
    </> : <path d="M20.5 15.5A9 9 0 0 1 8.5 3.5a9 9 0 1 0 12 12Z" />}
  </svg>;
}

function ScheduledReviewPicker({ sessions, onSelect, onCreate, onClose }: {
  sessions: ScheduledReviewSession[];
  onSelect: (session: ScheduledReviewSession) => void;
  onCreate: () => void;
  onClose: () => void;
}) {
  const dates = Array.from(new Set(sessions.map((session) => session.date)));
  return <div className="studyAnswerModalBackdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <section className="studyScheduledReviewPicker" role="dialog" aria-modal="true" aria-labelledby="scheduled-review-picker-title">
      <header>
        <h2 id="scheduled-review-picker-title">復習</h2>
        <button type="button" onClick={onClose} aria-label="閉じる">×</button>
      </header>
      <div className="studyScheduledReviewOptions">
        <button type="button" data-slot="evening" onClick={onCreate}><ReviewSlotIcon slot="evening" />夜の復習を作る</button>
      </div>
      {dates.length ? <div className="studyScheduledReviewDates studyScheduledReviewOptions">
        {dates.map((dueDate) => {
          const pendingSessions = sessions.filter((session) => session.date === dueDate);
          return <section key={dueDate}>
            <header>
              <time dateTime={dueDate}>{displayDate(dueDate)}</time>
              <strong>残り{pendingSessions.length}回</strong>
            </header>
            <div>{pendingSessions.map((session) => <button type="button" key={session.slot} data-slot={session.slot} onClick={() => onSelect(session)}>
              <ReviewSlotIcon slot={session.slot} />
              {session.slot === "morning" ? "朝の復習" : "夜の予定分"}
            </button>)}</div>
          </section>;
        })}
      </div> : <p className="emptyText">現在、復習はありません。</p>}
    </section>
  </div>;
}

function EveningReviewCreateModal({ units, levels, onSave, onClose }: {
  units: StudyUnit[];
  levels: UnderstandingLevel[];
  onSave: (fields: ReviewFields, unit?: StudyUnit) => void;
  onClose: () => void;
}) {
  const [savedCount, setSavedCount] = useState(0);
  return <div className="studyAnswerModalBackdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <section className="studyScheduledReviewPicker studyEveningReviewCreate" role="dialog" aria-modal="true" aria-labelledby="evening-review-create-title">
      <header>
        <h2 id="evening-review-create-title">夜の復習を作る</h2>
        <button type="button" onClick={onClose} aria-label="閉じる">×</button>
      </header>
      {savedCount > 0 && <small role="status">{savedCount}件保存しました</small>}
      {units.length > 0 ? <JournalReviewForm key={savedCount} units={units} levels={levels} onCancel={onClose} onSave={(fields, unit) => {
        if (!unit) return;
        onSave(fields, unit);
        setSavedCount((count) => count + 1);
      }} /> : <p className="emptyText">復習を追加するには、設定で単元を登録してください。</p>}
    </section>
  </div>;
}

function ScheduledReviewWizard({ sessionDate, slot, recall, lectures, entries: initialEntries, getUnitName, getLectureName, getUnitNotes, onRecallChange, onComplete, onUncomplete, onClose }: { sessionDate: string; slot: "morning" | "evening"; recall: string; lectures: ReportLearned[]; entries: ScheduledReviewEntry[]; getUnitName: (unitId?: string) => string; getLectureName: (lectureId?: string) => string; getUnitNotes: (unitId: string) => Array<{ date: string; text: string }>; onRecallChange: (value: string) => void; onComplete: (entry: ScheduledReviewEntry, keys: string[]) => void; onUncomplete: (entry: ScheduledReviewEntry, keys: string[]) => void; onClose: () => void }) {
  const [entries] = useState(initialEntries);
  const [step, setStep] = useState(() => initialEntries.length > 0 && initialEntries.every((entry) => entry.item.unitReview) ? 2 : 0);
  const [showContent, setShowContent] = useState(false);
  const [recallItems, setRecallItems] = useState(() => recall.split("\n").filter(Boolean).length ? recall.split("\n") : [""]);
  const [focusRecallIndex, setFocusRecallIndex] = useState<number | null>(null);
  useEffect(() => {
    const insertRecallItem = (event: KeyboardEvent) => {
      if (event.key !== "Enter" || event.isComposing || !(event.target instanceof HTMLInputElement) || !event.target.closest(".studyRecallList")) return;
      event.preventDefault();
      event.stopPropagation();
      const inputs = Array.from(document.querySelectorAll<HTMLInputElement>(".studyRecallList input"));
      const index = inputs.indexOf(event.target);
      if (index < 0) return;
      setRecallItems((current) => { const next = [...current.slice(0, index + 1), "", ...current.slice(index + 1)]; onRecallChange(next.join("\n")); return next; });
      setFocusRecallIndex(index + 1);
    };
    const removeEmptyRecallItem = (event: FocusEvent) => {
      if (!(event.target instanceof HTMLInputElement) || !event.target.closest(".studyRecallList") || event.target.value.trim()) return;
      const inputs = Array.from(document.querySelectorAll<HTMLInputElement>(".studyRecallList input"));
      const index = inputs.indexOf(event.target);
      if (index < 0) return;
      setRecallItems((current) => { const next = current.filter((_, itemIndex) => itemIndex !== index); onRecallChange(next.join("\n")); return next; });
    };
    document.addEventListener("keydown", insertRecallItem, true);
    document.addEventListener("focusout", removeEmptyRecallItem, true);
    return () => { document.removeEventListener("keydown", insertRecallItem, true); document.removeEventListener("focusout", removeEmptyRecallItem, true); };
  }, [onRecallChange]);
  useEffect(() => { if (focusRecallIndex === null) return; document.querySelectorAll<HTMLInputElement>(".studyRecallList input").item(focusRecallIndex)?.focus(); setFocusRecallIndex(null); }, [focusRecallIndex, recallItems]);
  useEffect(() => {
    const moveReview = (event: MouseEvent) => {
      const button = event.target instanceof Element ? event.target.closest<HTMLButtonElement>(".studyScheduledReviewWizard > footer button") : null;
      if (!button || button.disabled) return;
      if (button.textContent?.includes("次へ") && step >= 2 && step <= entries.length + 1) {
        event.preventDefault(); event.stopPropagation();
        const entry = entries[step - 2];
        onComplete(entry, entry.schedules.map((schedule) => `${sessionDate}:${slot}:${schedule.day}`));
        setShowContent(false); setStep((value) => value + 1);
      } else if (button.textContent?.includes("前へ") && step > 2) {
        event.preventDefault(); event.stopPropagation();
        const entry = entries[Math.min(step - 3, entries.length - 1)];
        onUncomplete(entry, entry.schedules.map((schedule) => `${sessionDate}:${slot}:${schedule.day}`));
        setShowContent(false); setStep((value) => value - 1);
      }
    };
    document.addEventListener("click", moveReview, true);
    return () => document.removeEventListener("click", moveReview, true);
  }, [entries, onComplete, onUncomplete, sessionDate, slot, step]);
  const current = step >= 2 ? entries[step - 2] : null;
  const unitNotes = showContent && current?.item.unitReview && current.item.unitId ? getUnitNotes(current.item.unitId) : [];
  const updateRecall = (items: string[]) => { setRecallItems(items); onRecallChange(items.join("\n")); };
  const completed = current ? current.schedules.every((schedule) => current.item.completedTimingKeys?.includes(`${sessionDate}:${slot}:${schedule.day}`)) : false;
  const completeCurrent = () => { if (!current) return; const keys = current.schedules.map((schedule) => `${sessionDate}:${slot}:${schedule.day}`); onComplete(current, keys); setShowContent(false); if (step <= entries.length) setStep((value) => value + 1); };
  const finished = step > entries.length + 1;
  return <div className="studyAnswerModalBackdrop" role="presentation"><section className="studyScheduledReviewWizard" role="dialog" aria-modal="true" aria-labelledby="scheduled-review-wizard-title"><header><div><small>{slot === "morning" ? "朝の復習" : "夜の復習"}</small><h2 id="scheduled-review-wizard-title">{step === 0 ? (slot === "morning" ? "昨日、何を学びましたか？" : "今日、何を学びましたか？") : step === 1 ? "講義を振り返る" : "復習する"}</h2></div><button type="button" onClick={onClose} aria-label="閉じる">×</button></header>{step === 0 ? <div className="studyRecallList"><p>見ずに思い出したことを箇条書きにしてください。</p>{recallItems.map((value, index) => <div key={index}><span aria-hidden="true">・</span><input value={value} autoFocus={index === 0} aria-label={`思い出したこと ${index + 1}`} onChange={(event) => updateRecall(recallItems.map((item, itemIndex) => itemIndex === index ? event.currentTarget.value : item))} onKeyDown={(event) => { if (event.key === "Enter" && !event.nativeEvent.isComposing) { event.preventDefault(); updateRecall([...recallItems, ""]); } }} />{recallItems.length > 1 && <button type="button" aria-label={`${index + 1}行目を削除`} onClick={() => updateRecall(recallItems.filter((_, itemIndex) => itemIndex !== index))}>×</button>}</div>)}<button type="button" onClick={() => updateRecall([...recallItems, ""])}>＋ 項目を追加</button></div> : step === 1 ? <div className="studyScheduledReviewLectures">{lectures.length ? lectures.map((lecture, index) => <article key={`${lecture.createdAt || index}-${lecture.lectureId || index}`}><small>{[lecture.subject, getLectureName(lecture.lectureId), getUnitName(lecture.unitId)].filter(Boolean).join(" / ")}</small><div className="studyLectureMarkdownBody"><MarkdownPreview markdown={lecture.text} /></div></article>) : <p className="emptyText">対象日の講義はありません。</p>}</div> : current ? <article className="studyScheduledReviewCurrent"><small>{[current.item.subject, getUnitName(current.item.unitId)].filter(Boolean).join(" / ")}</small><h3>{current.item.cue || "復習内容を思い出す"}</h3><button className="studyScheduledReviewReveal" type="button" onClick={() => setShowContent((value) => !value)}>{showContent ? "答えを隠す ↑" : "答えを見る ↓"}</button>{showContent && <>
      {current.item.text && <p>{current.item.text}</p>}
      {unitNotes.length > 0 && <details className="studyScheduledReviewUnitNotes">
        <summary>単元メモ</summary>
        {unitNotes.map((note, index) => <article key={`${note.date}-${index}`} className="studyLectureMarkdownBody">
          <time dateTime={note.date}>{displayDate(note.date)}</time><MarkdownPreview markdown={note.text} />
        </article>)}
      </details>}
      {!current.item.text && !unitNotes.length && <p>内容は登録されていません。</p>}
    </>}{completed ? <strong className="studyScheduledReviewCompleted">完了済み</strong> : <button className="studyScheduledReviewComplete" type="button" onClick={completeCurrent}>この復習を完了</button>}</article> : <div className="studyScheduledReviewFinished"><strong>今回の復習が完了しました</strong></div>}<footer><button type="button" disabled={step === 0} onClick={() => { setShowContent(false); setStep((value) => Math.max(0, value - 1)); }}>‹ 前へ</button><span>{step === 0 ? "思い出す ・ 復習1回分" : step === 1 ? `講義 ・ ${lectures.length}件` : !finished ? `${step - 1} / ${entries.length}` : "復習1回分を完了"}</span>{finished ? <button type="button" onClick={onClose}>閉じる</button> : <button type="button" disabled={step === 0 && !recallItems.some((item) => item.trim())} onClick={() => { setShowContent(false); setStep((value) => value + 1); }}>次へ ›</button>}</footer></section></div>;
}

type UnitReportListItem = ReportViewItem & { date: string; itemIndex: number };

const reviewOrderKey = (date: string, index: number) => `${date}:${index}`;
const compareReviewOrder = (left: { unitOrder?: number }, right: { unitOrder?: number }) =>
  (left.unitOrder ?? Number.MAX_SAFE_INTEGER) - (right.unitOrder ?? Number.MAX_SAFE_INTEGER);

function UnitDetailPortal({ tab, unit, summary, items, levels, onSummaryChange, onAdd, onOpen, onReorder }: { tab: UnitDetailTab; unit: StudyUnit; summary: string; items: UnitReportListItem[]; levels: UnderstandingLevel[]; onSummaryChange: (value: string) => void; onAdd: (tab: ReportEntryTab) => void; onOpen: (tab: ReportEntryTab, item: UnitReportListItem) => void; onReorder: (unitId: string, keys: string[]) => void }) {
  const [target, setTarget] = useState<Element | null>(null);
  const [summaryMode, setSummaryMode] = useState<"editor" | "preview">("editor");
  const reviewOrder = useStudyReviewOrder(tab === "review" ? items.map((item) => ({ key: reviewOrderKey(item.date, item.itemIndex), unitId: unit.id })) : [], onReorder);
  useEffect(() => {
    setTarget(document.querySelector(".studyUnitDetail"));
    const lectureTab = document.querySelectorAll(".studyUnitTabs button").item(1);
    if (lectureTab?.firstChild) lectureTab.firstChild.textContent = "講義";
  }, [tab, unit.id]);
  if (!target) return null;
  if (tab === "overview") return createPortal(<section className="studyUnitEnhanced studyUnitSummaryEditor"><div className="studyJournalMarkdownTabs" role="tablist" aria-label="要点の表示切り替え">{reportViewModeOptions.filter(({ mode }) => mode !== "split").map(({ mode, label, icon }) => <button className={summaryMode === mode ? "active" : undefined} type="button" role="tab" aria-selected={summaryMode === mode} aria-label={label} title={label} key={mode} onClick={() => setSummaryMode(mode as "editor" | "preview")}>{icon}</button>)}</div>{summaryMode === "editor" ? <textarea className="studyUnitSummary" aria-label={`${unit.name}の要点`} value={summary} placeholder="この単元の要点を入力" onChange={(event) => onSummaryChange(event.currentTarget.value)} onInput={(event) => resizeTextarea(event.currentTarget, 220)} ref={(node) => { if (node) resizeTextarea(node, 220); }} /> : <article className="studyUnitSummaryPreview"><MarkdownPreview markdown={summary} /></article>}</section>, target);
  const type = tab as ReportEntryTab;
  const label = { learning: "講義", review: "復習", doubts: "疑問点", mistakes: "問題" }[type];
  const understandingName = (id?: string) => levels.find((level) => level.id === id)?.name || "";
  return createPortal(<section className="studyUnitEnhanced studyUnitEntries">
    <div className="studyJournalEntries" data-review-order-list={type === "review"}>
      {items.map((item, index) => {
        const key = reviewOrderKey(item.date, item.itemIndex);
        return <article
          className={type === "review" ? reviewContentClass(item) : undefined}
          key={type === "review" ? key : `${item.date}-${item.createdAt || index}`}
          onDoubleClick={() => onOpen(type, item)}
          {...(type === "review" ? reviewOrder.card(key) : {})}
        >
          {type === "review" && reviewOrder.handle(key, item.cue || "復習")}
          <time>{displayDate(item.date)}</time>
          <small className="studyJournalEntryType">{label}</small>
          <small className="studyJournalEntryMaster">{unit.subject} / {unit.name}</small>
          {type === "learning" && item.text && <div className="studyLectureMarkdownBody"><MarkdownPreview markdown={item.text} /></div>}
          {type === "review" && <><strong>{item.cue || "復習内容を思い出す"}</strong>{understandingName(item.understandingLevelId) && <span className={`studyUnderstandingLabel level-${item.understandingLevelId}`}>{understandingName(item.understandingLevelId)}</span>}</>}
          {type === "doubts" && <><strong>Q. {item.question}</strong>{item.answer && <p>A. {item.answer}</p>}<span className={item.resolved ? "studyResolvedLabel" : "studyUnresolvedLabel"}>{item.resolved ? "解決済" : "未解決"}</span></>}
          {type === "mistakes" && <><strong>{item.question}</strong>{item.answer && <p>{item.answer}</p>}{(item.material || item.page || item.reason) && <small>{[item.material, item.page && `${item.page}ページ`, item.reason].filter(Boolean).join(" ・ ")}</small>}{understandingName(item.understandingLevelId) && <span className={`studyUnderstandingLabel level-${item.understandingLevelId}`}>{understandingName(item.understandingLevelId)}</span>}</>}
        </article>;
      })}
      {type !== "learning" && <button className={items.length ? "studyJournalAddEntry" : "studyJournalEmptyAdd"} type="button" onClick={() => onAdd(type)}><strong>＋ 追加</strong></button>}
    </div>
  </section>, target);
}

function LectureSettingsPresentation({ lectures, subject }: { lectures: StudyLecture[]; subject: string }) {
  useEffect(() => {
    const subjectButtons = document.querySelectorAll<HTMLButtonElement>('.studyLectureMaster nav button');
    subjectButtons.forEach((button) => { const name = button.querySelector("span")?.textContent || ""; const items = lectures.filter((lecture) => lecture.subject === name); const completed = items.filter((lecture) => lecture.completedDates.length > 0).length; const small = button.querySelector("small"); if (small) small.textContent = `${completed}/${items.length}回`; });
    document.querySelectorAll<HTMLInputElement>('.studyLectureMaster input[aria-label="講義名"]').forEach((input, index) => { input.value = input.value.replace(/回$/, ""); const lecture = lectures.filter((item) => item.subject === subject).sort((left, right) => left.order - right.order)[index]; input.closest(".masterRow")?.classList.toggle("completed", Boolean(lecture?.completedDates.length)); });
  }, [lectures, subject]);
  return null;
}

function ReviewCuePortal({ defaultValue }: { defaultValue: string }) {
  const [target, setTarget] = useState<Element | null>(null);
  useEffect(() => { setTarget(document.querySelector(".studyReportEntryModal")); }, []);
  if (!target) return null;
  return createPortal(<label className="studyReviewCueField">問い<input name="cue" defaultValue={defaultValue} placeholder="問いを入力" autoFocus /></label>, target);
}

function StudyMasterSettings({ state, section, update: commit }: { state: State; section: Exclude<StudySettingsTab, "frequency" | "drills">; update: (value: State) => void }) {
  const update = (updater: (current: State) => State) => commit(updater(state));
  const [selectedSubject, setSelectedSubject] = useState(() => state.subjects[0] || "");
  useEffect(() => {
    if (!state.subjects.includes(selectedSubject)) setSelectedSubject(state.subjects[0] || "");
  }, [selectedSubject, state.subjects]);
  const addSubject = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const name = String(new FormData(event.currentTarget).get("subject") || "").trim();
    if (!name || state.subjects.includes(name)) return;
    update((current) => ({ ...current, subjects: [...current.subjects, name] }));
    event.currentTarget.reset();
  };
  const addMaterial = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const name = String(form.get("material") || "").trim();
    if (!name) return;
    update((current) => ({ ...current, materials: [...current.materials, { id: `material-${Date.now()}`, name, subject: selectedSubject }] }));
    event.currentTarget.reset();
  };
  const addUnit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const name = String(new FormData(event.currentTarget).get("unit") || "").trim();
    if (!name || !selectedSubject) return;
    update((current) => ({ ...current, units: [...current.units, { id: `unit-${Date.now()}`, name, subject: selectedSubject, summary: "" }] }));
    event.currentTarget.reset();
  };
  const addLectures = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const count = Math.max(1, Math.min(999, Number(new FormData(event.currentTarget).get("lectureCount")) || 1));
    if (!selectedSubject) return;
    update((current) => {
      const existing = current.lectures.filter((lecture) => lecture.subject === selectedSubject);
      const lectures = nextStudyRounds(existing.map((lecture) => lecture.order), count).map((order, index) => ({
        id: `lecture-${Date.now()}-${index}`, subject: selectedSubject, order, name: `${order}回`, completedDates: [], note: "",
      }));
      return { ...current, lectures: [...current.lectures, ...lectures] };
    });
    event.currentTarget.reset();
  };
  const addLevel = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const name = String(form.get("name") || "").trim();
    if (!name) return;
    update((current) => ({ ...current, understandingLevels: [...current.understandingLevels, { id: `level-${Date.now()}`, level: Math.max(1, Number(form.get("level")) || current.understandingLevels.length + 1), name, description: String(form.get("description") || "").trim() }] }));
    event.currentTarget.reset();
  };
  const addJournalTask = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const title = String(new FormData(event.currentTarget).get("journalTask") || "").trim();
    if (!title) return;
    update((current) => ({ ...current, journalTasks: [...current.journalTasks, { id: `journal-task-${Date.now()}`, title, completedDates: [], contentByDate: {} }] }));
    event.currentTarget.reset();
  };
  const addMistakeReason = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const reason = String(new FormData(event.currentTarget).get("reason") || "").trim();
    if (!reason || state.mistakeReasons.includes(reason)) return;
    update((current) => ({ ...current, mistakeReasons: [...current.mistakeReasons, reason] }));
    event.currentTarget.reset();
  };
  const addStudyRule = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const rule = String(new FormData(event.currentTarget).get("studyRule") || "").trim();
    if (!rule) return;
    update((current) => ({ ...current, studyRules: [...current.studyRules, rule] }));
    event.currentTarget.reset();
  };
  return <div className="studyMasterSettings" data-active-section={section}>
    {section === "lectures" && <LectureSettingsPresentation lectures={lecturesWithCompletions(state)} subject={selectedSubject} />}
    <section className="masterSection"><h3>今日のデフォルトタスク</h3><div className="masterRows">{state.journalTasks.filter(isGeneralJournalTask).map((task) => <div className="masterRow" key={task.id}><input value={task.title} aria-label="デフォルトタスク名" onChange={(event) => update((current) => ({ ...current, journalTasks: current.journalTasks.map((item) => item.id === task.id ? { ...item, title: event.currentTarget.value } : item) }))} /><button type="button" onClick={() => update((current) => ({ ...current, journalTasks: current.journalTasks.filter((item) => item.id !== task.id) }))}>削除</button></div>)}</div><MasterAddControl onSubmit={addJournalTask}><input name="journalTask" placeholder="デフォルトタスク名" required autoFocus /><button>追加</button></MasterAddControl></section>
    <section className="masterSection"><h3>科目</h3><div className="masterRows">{state.subjects.map((subject, index) => <div className="masterRow" key={`${subject}-${index}`}><input value={subject} aria-label={`科目 ${index + 1}`} onChange={(event) => update((current) => ({ ...current, subjects: current.subjects.map((item, itemIndex) => itemIndex === index ? event.currentTarget.value : item), materials: current.materials.map((material) => material.subject === subject ? { ...material, subject: event.currentTarget.value } : material), units: current.units.map((unit) => unit.subject === subject ? { ...unit, subject: event.currentTarget.value } : unit), drills: current.drills.map((item) => item.subject === subject ? { ...item, subject: event.currentTarget.value } : item) }))} /><button type="button" onClick={() => update((current) => ({ ...current, subjects: current.subjects.filter((_, itemIndex) => itemIndex !== index), materials: current.materials.map((material) => material.subject === subject ? { ...material, subject: "" } : material), units: current.units.map((unit) => unit.subject === subject ? { ...unit, subject: "" } : unit) }))}>削除</button></div>)}</div><MasterAddControl onSubmit={addSubject}><input name="subject" placeholder="科目名" required autoFocus /><button>追加</button></MasterAddControl></section>
    <section className="masterSection"><h3>教材（科目に紐づく教材）</h3><div className="studyMaterialMaster"><nav aria-label="教材の科目">{state.subjects.map((subject) => <button className={selectedSubject === subject ? "active" : undefined} type="button" key={subject} onClick={() => setSelectedSubject(subject)}>{subject}</button>)}</nav><div><div className="masterRows">{state.materials.filter((material) => material.subject === selectedSubject).map((material) => <div className="masterRow" key={material.id}><input value={material.name} aria-label="教材名" onChange={(event) => update((current) => ({ ...current, materials: current.materials.map((item) => item.id === material.id ? { ...item, name: event.currentTarget.value } : item) }))} /><button type="button" onClick={() => update((current) => ({ ...current, materials: current.materials.filter((item) => item.id !== material.id) }))}>削除</button></div>)}</div><MasterAddControl onSubmit={addMaterial}><input name="material" placeholder={`${selectedSubject || "科目"}の教材名`} required disabled={!selectedSubject} autoFocus /><button disabled={!selectedSubject}>追加</button></MasterAddControl></div></div></section>
    <section className="masterSection"><h3>理解度</h3><div className="masterRows">{state.understandingLevels.map((level) => <div className="masterRow masterLevelRow" key={level.id}><input type="number" min="1" value={level.level} aria-label="段階" onChange={(event) => update((current) => ({ ...current, understandingLevels: current.understandingLevels.map((item) => item.id === level.id ? { ...item, level: Number(event.currentTarget.value) } : item) }))} /><input value={level.name} aria-label="理解度名" onChange={(event) => update((current) => ({ ...current, understandingLevels: current.understandingLevels.map((item) => item.id === level.id ? { ...item, name: event.currentTarget.value } : item) }))} /><input value={level.description} aria-label="理解度の説明" onChange={(event) => update((current) => ({ ...current, understandingLevels: current.understandingLevels.map((item) => item.id === level.id ? { ...item, description: event.currentTarget.value } : item) }))} /><button type="button" onClick={() => update((current) => ({ ...current, understandingLevels: current.understandingLevels.filter((item) => item.id !== level.id) }))}>削除</button></div>)}</div><MasterAddControl className="masterLevelRow" onSubmit={addLevel}><input name="level" type="number" min="1" placeholder="番号" required autoFocus /><input name="name" placeholder="理解度名" required /><input name="description" placeholder="説明" /><button>追加</button></MasterAddControl></section>
    <section className="masterSection"><h3>単元（科目に紐づく単元）</h3><div className="studyMaterialMaster"><nav aria-label="単元の科目">{state.subjects.map((subject) => <button className={selectedSubject === subject ? "active" : undefined} type="button" key={subject} onClick={() => setSelectedSubject(subject)}>{subject}</button>)}</nav><div><div className="masterRows">{state.units.filter((unit) => unit.subject === selectedSubject).map((unit) => <div className="masterRow" key={unit.id}><input value={unit.name} aria-label="単元名" onChange={(event) => update((current) => ({ ...current, units: current.units.map((item) => item.id === unit.id ? { ...item, name: event.currentTarget.value } : item) }))} /><button type="button" onClick={() => update((current) => ({ ...current, units: current.units.filter((item) => item.id !== unit.id) }))}>削除</button></div>)}</div><MasterAddControl onSubmit={addUnit}><input name="unit" placeholder={`${selectedSubject || "科目"}の単元名`} required disabled={!selectedSubject} autoFocus /><button disabled={!selectedSubject}>追加</button></MasterAddControl></div></div></section>
    <section className="masterSection"><h3>問題の間違えた理由</h3><div className="masterRows">{state.mistakeReasons.map((reason, index) => <div className="masterRow" key={`${reason}-${index}`}><input value={reason} aria-label={`間違えた理由 ${index + 1}`} onChange={(event) => { const value = event.currentTarget.value; update((current) => ({ ...current, mistakeReasons: current.mistakeReasons.map((item, itemIndex) => itemIndex === index ? value : item) })); }} /><button type="button" onClick={() => update((current) => ({ ...current, mistakeReasons: current.mistakeReasons.filter((_, itemIndex) => itemIndex !== index) }))}>削除</button></div>)}</div><MasterAddControl onSubmit={addMistakeReason}><input name="reason" placeholder="間違えた理由" required autoFocus /><button>追加</button></MasterAddControl></section>
    <section className="masterSection"><h3>講義（科目に紐づく回）</h3><div className="studyMaterialMaster studyLectureMaster"><nav aria-label="講義の科目">{state.subjects.map((subject) => { const count = state.lectures.filter((lecture) => lecture.subject === subject).length; return <button className={selectedSubject === subject ? "active" : undefined} type="button" key={subject} onClick={() => setSelectedSubject(subject)}><span>{subject}</span><small>{count}回</small></button>; })}</nav><div><div className="masterRows">{state.lectures.filter((lecture) => lecture.subject === selectedSubject).sort((left, right) => left.order - right.order).map((lecture) => <div className="masterRow" key={lecture.id}><input value={lecture.name} aria-label="講義名" onChange={(event) => update((current) => ({ ...current, lectures: current.lectures.map((item) => item.id === lecture.id ? { ...item, name: event.currentTarget.value } : item) }))} /><button type="button" onClick={() => update((current) => ({ ...current, lectures: current.lectures.filter((item) => item.id !== lecture.id) }))}>削除</button></div>)}</div><MasterAddControl onSubmit={addLectures}><input name="lectureCount" type="number" min="1" max="999" placeholder="追加する回数" required disabled={!selectedSubject} autoFocus /><button disabled={!selectedSubject}>作成</button></MasterAddControl></div></div></section>
    <section className="masterSection"><h3>学習ルール</h3><div className="masterRows studyRuleRows">{state.studyRules.map((rule, index) => <div className="masterRow" key={index}><span aria-hidden="true">{index + 1}</span><input value={rule} aria-label={`学習ルール ${index + 1}`} onChange={(event) => update((current) => ({ ...current, studyRules: current.studyRules.map((item, itemIndex) => itemIndex === index ? event.currentTarget.value : item) }))} /><button type="button" onClick={() => update((current) => ({ ...current, studyRules: current.studyRules.filter((_, itemIndex) => itemIndex !== index) }))} aria-label={`学習ルール ${index + 1}を削除`}>×</button></div>)}</div><MasterAddControl onSubmit={addStudyRule}><input name="studyRule" placeholder="ルールを入力" required autoFocus /><button>追加</button></MasterAddControl></section>
    <section className="masterSection"><h3>週の設定</h3><label className="studyWeekStartSetting">週の始まり<select value={state.weekStartDay} onChange={(event) => update((current) => ({ ...current, weekStartDay: Number(event.currentTarget.value) }))}>{["日曜日", "月曜日", "火曜日", "水曜日", "木曜日", "金曜日", "土曜日"].map((label, index) => <option value={index} key={label}>{label}</option>)}</select></label><label className="studyWeekStartSetting">週の目標コマ数
      <input type="number" min="1" step="1" value={state.weeklyLectureTarget ?? ""} placeholder="未設定" onChange={(event) => {
        const value = event.currentTarget.valueAsNumber;
        const target = Number.isSafeInteger(value) && value > 0 ? value : null;
        update((current) => ({ ...current, weeklyLectureTarget: target }));
      }} />
    </label><p>設定した週の最終日に「週の振り返り」を表示します。</p></section>
  </div>;
}

function normalize(value: unknown): State {
  if (!value || typeof value !== "object") return defaults;
  const source = value as Partial<State>;
  const cards = Array.isArray(source.cards)
    ? source.cards.filter((card): card is Card => Boolean(card) && typeof card.id === "string").map((card) => ({
      ...card,
      answer: card.answer || "",
      answerMode: (card.answerMode === "journal" ? "journal" : "text") as Card["answerMode"],
      answerJournalRows: Array.isArray(card.answerJournalRows) ? card.answerJournalRows : [],
      notes: card.notes || "",
      source: card.source || "",
      material: card.material || card.source || "",
      page: card.page || "",
      problemNumber: card.problemNumber || "",
      category: card.category || "未分類",
      dueDate: card.dueDate || date(),
      level: (card.level === 1 || card.level === 2 ? card.level : 0) as Level,
      createdAt: card.createdAt || `${card.dueDate || date()}T00:00:00.000Z`,
      reviewAttempts: Array.isArray(card.reviewAttempts) ? card.reviewAttempts.filter((attempt) => attempt && typeof attempt.answer === "string" && typeof attempt.answeredAt === "string") : [],
    }))
    : [];
  const savedCategories = Array.isArray(source.categories) ? source.categories.filter((item): item is string => typeof item === "string" && Boolean(item.trim())).map((item) => item.trim()) : [];
  const categories = Array.from(new Set([...savedCategories, ...cards.map((card) => card.category)]));
  const doubts = Array.isArray(source.doubts) ? source.doubts.filter((item): item is Doubt => Boolean(item) && typeof item.id === "string" && typeof item.text === "string").map((item) => ({ ...item, answer: typeof item.answer === "string" ? item.answer : "", resolved: Boolean(item.resolved), createdAt: item.createdAt || now() })) : [];
  const reports = Array.isArray(source.reports) ? source.reports.filter((item): item is DailyReport => Boolean(item) && typeof item.date === "string").map((item) => {
    const legacyMinutes = typeof item.minutes === "number" && Number.isFinite(item.minutes) ? Math.max(0, item.minutes) : 0;
    return {
      date: item.date.slice(0, 10),
      learned: typeof item.learned === "string" ? item.learned : "",
      learnedItems: Array.isArray(item.learnedItems) ? item.learnedItems.map((value) => value && typeof value === "object" ? { subject: typeof value.subject === "string" ? value.subject : "", unitId: typeof value.unitId === "string" ? value.unitId : "", lectureId: typeof value.lectureId === "string" ? value.lectureId : "", createdAt: typeof value.createdAt === "string" ? value.createdAt : "", title: typeof value.title === "string" ? value.title : "", text: typeof value.text === "string" ? value.text : "", kind: value.kind === "unit" ? "unit" as const : undefined, completed: typeof value.completed === "boolean" ? value.completed : undefined, completedTimingKeys: reviewTimingKeys(value.completedTimingKeys) } : { subject: "", unitId: "", lectureId: "", title: "", text: "" }) : [{ subject: "", unitId: "", lectureId: "", title: "", text: typeof item.learned === "string" ? item.learned : "" }],
      minutes: legacyMinutes,
      hours: Math.round(typeof item.hours === "number" && Number.isFinite(item.hours) ? Math.max(0, item.hours) : legacyMinutes / 60),
      reviewItems: Array.isArray(item.reviewItems) ? item.reviewItems.map((value) => typeof value === "string" ? { subject: "", unitId: "", lectureId: "", understandingLevelId: "", cue: "", text: value } : value && typeof value === "object" ? { subject: typeof value.subject === "string" ? value.subject : "", unitId: typeof value.unitId === "string" ? value.unitId : "", lectureId: typeof value.lectureId === "string" ? value.lectureId : "", createdAt: typeof value.createdAt === "string" ? value.createdAt : "", understandingLevelId: typeof value.understandingLevelId === "string" ? value.understandingLevelId : "", cue: typeof value.cue === "string" ? value.cue : "", text: typeof value.text === "string" ? value.text : "", completedTimingKeys: reviewTimingKeys(value.completedTimingKeys), unitReview: value.unitReview === true ? true as const : undefined, unitOrder: typeof value.unitOrder === "number" && Number.isSafeInteger(value.unitOrder) && value.unitOrder >= 0 ? value.unitOrder : undefined } : { subject: "", unitId: "", lectureId: "", understandingLevelId: "", cue: "", text: "" }) : [{ subject: "", unitId: "", lectureId: "", understandingLevelId: "", cue: "", text: "" }],
      doubtItems: Array.isArray(item.doubtItems) ? item.doubtItems.map((value) => typeof value === "string" ? { subject: "", unitId: "", lectureId: "", question: value, answer: "", resolved: false } : value && typeof value === "object" ? { subject: typeof value.subject === "string" ? value.subject : "", unitId: typeof value.unitId === "string" ? value.unitId : "", lectureId: typeof value.lectureId === "string" ? value.lectureId : "", createdAt: typeof value.createdAt === "string" ? value.createdAt : "", question: typeof value.question === "string" ? value.question : "", answer: typeof value.answer === "string" ? value.answer : "", resolved: Boolean(value.resolved) } : { subject: "", unitId: "", lectureId: "", question: "", answer: "", resolved: false }) : [{ subject: "", unitId: "", lectureId: "", question: "", answer: "", resolved: false }],
      mistakeItems: Array.isArray(item.mistakeItems) ? item.mistakeItems.map((value) => typeof value === "string" ? { subject: "", unitId: "", lectureId: "", material: "", page: "", reason: "", understandingLevelId: "", answerMode: "text" as const, answerJournalRows: [], question: value, answer: "" } : value && typeof value === "object" ? { subject: typeof value.subject === "string" ? value.subject : "", unitId: typeof value.unitId === "string" ? value.unitId : "", lectureId: typeof value.lectureId === "string" ? value.lectureId : "", createdAt: typeof value.createdAt === "string" ? value.createdAt : "", material: typeof value.material === "string" ? value.material : "", page: typeof value.page === "string" ? value.page : "", reason: typeof value.reason === "string" ? value.reason : "", understandingLevelId: typeof value.understandingLevelId === "string" ? value.understandingLevelId : "", answerMode: value.answerMode === "journal" ? "journal" as const : "text" as const, answerJournalRows: Array.isArray(value.answerJournalRows) ? value.answerJournalRows : [], question: typeof value.question === "string" ? value.question : "", answer: typeof value.answer === "string" ? value.answer : "" } : { subject: "", unitId: "", lectureId: "", material: "", page: "", reason: "", understandingLevelId: "", answerMode: "text" as const, answerJournalRows: [], question: "", answer: "" }) : [{ subject: "", unitId: "", lectureId: "", material: "", page: "", reason: "", understandingLevelId: "", answerMode: "text" as const, answerJournalRows: [], question: "", answer: "" }],
      memo: typeof item.memo === "string" ? item.memo : "",
    };
  }) : [];
  reports.forEach((report) => {
    const sourceReport = source.reports?.find((item) => item?.date === report.date);
    report.reviewItems.forEach((review, index) => {
      const sourceReview = sourceReport?.reviewItems?.[index];
      (review as ReportReview).completedTimingKeys = sourceReview && typeof sourceReview === "object" && Array.isArray(sourceReview.completedTimingKeys) ? sourceReview.completedTimingKeys.filter((key): key is string => typeof key === "string") : [];
    });
    report.mistakeItems.forEach((mistake, index) => {
      const sourceMistake = sourceReport?.mistakeItems?.[index];
      if (sourceMistake && typeof sourceMistake === "object" && typeof sourceMistake.reasonDetail === "string") (mistake as ReportMistake).reasonDetail = sourceMistake.reasonDetail;
    });
  });
  const journalTasks = Array.isArray(source.journalTasks) ? source.journalTasks.filter((item): item is StudyJournalTask => Boolean(item) && typeof item.id === "string" && typeof item.title === "string").map((item) => ({ ...item, completedDates: Array.isArray(item.completedDates) ? item.completedDates.filter((value): value is string => typeof value === "string") : [], contentByDate: item.contentByDate && typeof item.contentByDate === "object" ? item.contentByDate : {} })) : defaultJournalTasks;
  const legacyIntervals = Array.isArray(source.intervals) && source.intervals.length ? source.intervals.filter((item): item is number => typeof item === "number") : defaults.intervals;
  const reviewSchedules = Array.isArray(source.reviewSchedules) ? reviewDays.map((day) => source.reviewSchedules?.find((item) => item?.day === day) || { day, morning: legacyIntervals.includes(day), evening: legacyIntervals.includes(day) }) : reviewDays.map((day) => ({ day, morning: legacyIntervals.includes(day), evening: legacyIntervals.includes(day) }));
  return {
    intervals: reviewSchedules.filter((item) => item.morning || item.evening).map((item) => item.day),
    reviewSchedules,
    reviewMorningTime: typeof source.reviewMorningTime === "string" ? source.reviewMorningTime : defaults.reviewMorningTime,
    reviewEveningTime: typeof source.reviewEveningTime === "string" ? source.reviewEveningTime : defaults.reviewEveningTime,
    reviewRecalls: source.reviewRecalls && typeof source.reviewRecalls === "object" ? source.reviewRecalls as Record<string, string> : {},
    weekStartDay: typeof source.weekStartDay === "number" && source.weekStartDay >= 0 && source.weekStartDay <= 6 ? source.weekStartDay : 1,
    weeklyLectureTarget: typeof source.weeklyLectureTarget === "number" && Number.isSafeInteger(source.weeklyLectureTarget) && source.weeklyLectureTarget > 0 ? source.weeklyLectureTarget : null,
    reflections: Array.isArray(source.reflections) ? source.reflections.filter((item): item is StudyReflection => Boolean(item) && typeof item.key === "string" && (item.type === "week" || item.type === "month")).map((item) => { const legacyChallenge = typeof item.challenges === "string" ? item.challenges : ""; return { ...item, learned: typeof item.learned === "string" ? item.learned : "", challenges: legacyChallenge, challengeActions: Array.isArray(item.challengeActions) && item.challengeActions.length ? item.challengeActions.map((row) => ({ challenge: typeof row?.challenge === "string" ? row.challenge : "", action: typeof row?.action === "string" ? row.action : "" })) : legacyChallenge ? [{ challenge: legacyChallenge, action: "" }] : [{ challenge: "", action: "" }], nextGoal: typeof item.nextGoal === "string" ? item.nextGoal : "" }; }) : [],
    studyRules: Array.isArray(source.studyRules) ? source.studyRules.filter((item): item is string => typeof item === "string") : [],
    categories: categories.length ? categories : defaultCategories,
    subjects: Array.isArray(source.subjects) && source.subjects.length ? source.subjects.filter((item): item is string => typeof item === "string") : defaultSubjects,
    materials: Array.isArray(source.materials) ? source.materials.filter((item): item is StudyMaterial => Boolean(item) && typeof item.id === "string" && typeof item.name === "string").map((item) => ({ ...item, subject: typeof item.subject === "string" ? item.subject : "" })) : [],
    units: Array.isArray(source.units) ? source.units.filter((item): item is StudyUnit => Boolean(item) && typeof item.id === "string" && typeof item.name === "string").map((item) => ({ ...item, subject: typeof item.subject === "string" ? item.subject : "", summary: typeof item.summary === "string" ? item.summary : "" })) : [],
    drills: normalizeStudyDrills(source.drills),
    lectures: Array.isArray(source.lectures) ? source.lectures.filter((item): item is StudyLecture => Boolean(item) && typeof item.id === "string" && typeof item.name === "string").map((item, index) => ({ ...item, subject: typeof item.subject === "string" ? item.subject : "", order: Number.isFinite(item.order) ? item.order : index + 1, completedDates: Array.isArray(item.completedDates) ? item.completedDates.filter((value): value is string => typeof value === "string") : [], note: typeof item.note === "string" ? item.note : "" })) : [],
    understandingLevels: Array.isArray(source.understandingLevels) && source.understandingLevels.length ? source.understandingLevels.filter((item): item is UnderstandingLevel => Boolean(item) && typeof item.id === "string") : defaultUnderstandingLevels,
    mistakeReasons: Array.isArray(source.mistakeReasons) && source.mistakeReasons.length ? source.mistakeReasons.filter((item): item is string => typeof item === "string") : defaultMistakeReasons,
    journalTasks,
    weeklyGoals: source.weeklyGoals && typeof source.weeklyGoals === "object" ? source.weeklyGoals : {},
    monthlyGoals: source.monthlyGoals && typeof source.monthlyGoals === "object" ? source.monthlyGoals : {},
    cards,
    doubts,
    reports,
  };
}

async function save(value: State) {
  const body = JSON.stringify(value);
  const response = await fetch("/api/study", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body,
    keepalive: new Blob([body]).size <= 60 * 1024,
  });
  if (!response.ok) throw new Error(`Study save failed: ${response.status}`);
}

export default function StudyClient({ initialValue, initialSection = "daily", initialDate, initialJournalSelection }: {
  initialValue: unknown;
  initialSection?: StudySection;
  initialDate?: string;
  initialJournalSelection?: { lectureId?: string; unitId?: string; entryTab?: string };
}) {
  const [state, setState] = useState(() => normalize(initialValue));
  const [view, setView] = useState<"list" | "add" | "settings">("list");
  const [section, setSection] = useState<StudySection>(initialSection);
  const [dailyTab, setDailyTab] = useState<DailyTab>("report");
  const [reportDate, setReportDate] = useState(initialDate || date());
  const initialSelectedReport = state.reports.find((report) => report.date === reportDate);
  const [reportLearned, setReportLearned] = useState(() => initialSelectedReport?.learned || "");
  const [reportLearnedItems, setReportLearnedItems] = useState<ReportLearned[]>(() => initialSelectedReport?.learnedItems?.length ? initialSelectedReport.learnedItems : [{ subject: "", title: "", text: "" }]);
  const [reportHours, setReportHours] = useState(() => initialSelectedReport?.hours ? String(initialSelectedReport.hours) : "");
  const [reportReviewItems, setReportReviewItems] = useState<ReportReview[]>(() => initialSelectedReport?.reviewItems?.length ? initialSelectedReport.reviewItems : [{ subject: "", text: "" }]);
  const [reportDoubtItems, setReportDoubtItems] = useState<ReportDoubt[]>(() => initialSelectedReport?.doubtItems?.length ? initialSelectedReport.doubtItems : [{ subject: "", question: "", answer: "", resolved: false }]);
  const [reportMistakeItems, setReportMistakeItems] = useState<ReportMistake[]>(() => initialSelectedReport?.mistakeItems?.length ? initialSelectedReport.mistakeItems : [{ subject: "", question: "", answer: "" }]);
  const [reportMemo, setReportMemo] = useState(() => initialSelectedReport?.memo || "");
  const [reportViewMode, setReportViewMode] = useState<ReportViewMode>("editor");
  const [reportSaved, setReportSaved] = useState(false);
  const [reportDetailTab, setReportDetailTab] = useState<ReportEntryTab>(() =>
    journalEntryTabs.find((tab) => tab.type === initialJournalSelection?.entryTab)?.type || "learning",
  );
  const [selectedDailyLectureId, setSelectedDailyLectureId] = useState(() =>
    initialJournalSelection?.lectureId || initialSelectedReport?.learnedItems?.find((item) => item.lectureId)?.lectureId || "",
  );
  const [reportEntryModal, setReportEntryModal] = useState<ReportEntryTab | null>(null);
  const [reportEntryIndex, setReportEntryIndex] = useState<number | null>(null);
  const [relatedLectureId, setRelatedLectureId] = useState("");
  const [relatedUnitId, setRelatedUnitId] = useState("");
  const [journalUnitSelection, setJournalUnitSelection] = useState<{ lectureKey: string; unitId: string } | null>(() =>
    initialJournalSelection?.lectureId && initialJournalSelection.unitId !== undefined
      ? { lectureKey: `${reportDate}:${initialJournalSelection.lectureId}`, unitId: initialJournalSelection.unitId }
      : null,
  );
  const [journalUnitPickerKey, setJournalUnitPickerKey] = useState<string | null>(null);
  const [viewingReportEntry, setViewingReportEntry] = useState<{ type: ReportEntryTab; index: number; date?: string; item?: ReportViewItem } | null>(null);
  const [viewingReviewContent, setViewingReviewContent] = useState(false);
  const [reviewSessionSlot, setReviewSessionSlot] = useState<"morning" | "evening" | null>(null);
  const [reviewSessionDate, setReviewSessionDate] = useState("");
  const [reviewPickerOpen, setReviewPickerOpen] = useState(false);
  const [eveningReviewCreateOpen, setEveningReviewCreateOpen] = useState(false);
  const [reviewClock, setReviewClock] = useState(() => new Date());
  const [reflectionType, setReflectionType] = useState<"week" | "month">("week");
  useEffect(() => {
    const queryType = new URLSearchParams(window.location.search).get("type");
    const storedType = window.localStorage.getItem("study-reflection-type");
    setReflectionType(queryType === "month" || !queryType && storedType === "month" ? "month" : "week");
  }, []);
  const selectReflectionType = (type: "week" | "month") => {
    setReflectionType(type);
    window.localStorage.setItem("study-reflection-type", type);
    const url = new URL(window.location.href);
    url.searchParams.set("type", type);
    url.searchParams.set("date", reportDate);
    window.history.replaceState({}, "", url);
  };
  const [modalSubject, setModalSubject] = useState("");
  const [modalUnitId, setModalUnitId] = useState("");
  const [modalLectureId, setModalLectureId] = useState("");
  const [modalMistakeReason, setModalMistakeReason] = useState("");
  const [modalMistakeReasonDetail, setModalMistakeReasonDetail] = useState("");
  const [standaloneSubjectFilter, setStandaloneSubjectFilter] = useState("all");
  const [standaloneUnitFilter, setStandaloneUnitFilter] = useState("all");
  const [standaloneUnderstandingFilter, setStandaloneUnderstandingFilter] = useState("all");
  const [standaloneResolvedFilter, setStandaloneResolvedFilter] = useState("all");
  const [standaloneMaterialFilter, setStandaloneMaterialFilter] = useState("all");
  const [standaloneOrder, setStandaloneOrder] = useState<"newest" | "oldest">("newest");
  const [problemAnswerMode, setProblemAnswerMode] = useState<"text" | "journal">("text");
  const [problemAnswerJournalRows, setProblemAnswerJournalRows] = useState<JournalRow[]>([emptyJournalRow()]);
  const [studySettingsTab, setStudySettingsTab] = useState<StudySettingsTab>("frequency");
  const [selectedUnitId, setSelectedUnitId] = useState(() => state.units[0]?.id || "");
  const [expandedUnitSubjects, setExpandedUnitSubjects] = useState<string[]>(() => state.units[0]?.subject ? [state.units[0].subject] : []);
  const [unitDetailTab, setUnitDetailTab] = useState<UnitDetailTab>("learning");
  const [selectedLectureId, setSelectedLectureId] = useState(() => state.lectures[0]?.id || "");
  const [expandedLectureSubjects, setExpandedLectureSubjects] = useState<string[]>(() => state.lectures[0]?.subject ? [state.lectures[0].subject] : []);
  const [lectureNoteMode, setLectureNoteMode] = useState<"editor" | "preview">("editor");
  useEffect(() => { setUnitDetailTab("learning"); }, [selectedUnitId]);
  useEffect(() => { if (unitDetailTab === "overview") setUnitDetailTab("learning"); }, [unitDetailTab]);
  useEffect(() => {
    if (modalLectureId && !state.lectures.some((lecture) => lecture.id === modalLectureId && lecture.subject === modalSubject)) setModalLectureId("");
    if (modalUnitId && !state.units.some((unit) => unit.id === modalUnitId && unit.subject === modalSubject)) setModalUnitId("");
  }, [modalLectureId, modalSubject, modalUnitId, state.lectures, state.units]);
  const [category, setCategory] = useState("すべて");
  const [newCategory, setNewCategory] = useState("");
  const [sortOrder, setSortOrder] = useState<SortOrder>("newest");
  const [levelFilter, setLevelFilter] = useState<LevelFilter>("all");
  const [openAnswerCardId, setOpenAnswerCardId] = useState<string | null>(null);
  const [editingCardId, setEditingCardId] = useState<string | null>(null);
  const [reviewAnswer, setReviewAnswer] = useState("");
  const [reviewAnswerMode, setReviewAnswerMode] = useState<"text" | "journal">("text");
  const [journalRows, setJournalRows] = useState<JournalRow[]>([emptyJournalRow()]);
  const [answerMode, setAnswerMode] = useState<"text" | "journal">("text");
  const [answerJournalRows, setAnswerJournalRows] = useState<JournalRow[]>([emptyJournalRow()]);
  const [editAnswerMode, setEditAnswerMode] = useState<"text" | "journal">("text");
  const [editAnswerJournalRows, setEditAnswerJournalRows] = useState<JournalRow[]>([emptyJournalRow()]);
  const [showReferenceAnswer, setShowReferenceAnswer] = useState(false);
  const mounted = useRef(false);
  const reportModalDrafts = useRef<Record<string, { values: Record<string, string>; resolved: boolean; answerMode: "text" | "journal"; journalRows: JournalRow[] }>>({});
  const retainedLectureSelection = useRef({ subject: "", lectureId: "" });
  const reportTextareaRef = useRef<HTMLTextAreaElement | null>(null);

  const visible = useMemo(() => state.cards
    .filter((card) => (category === "すべて" || card.category === category) && (levelFilter === "all" || card.level === Number(levelFilter)))
    .sort((left, right) => sortOrder === "newest" ? right.createdAt.localeCompare(left.createdAt) : left.createdAt.localeCompare(right.createdAt)), [state.cards, category, levelFilter, sortOrder]);
  const visibleGroups = visible.reduce<Array<{ date: string; cards: Card[] }>>((groups, card) => {
    const createdDate = card.createdAt.slice(0, 10);
    const currentGroup = groups.at(-1);
    if (currentGroup?.date === createdDate) currentGroup.cards.push(card);
    else groups.push({ date: createdDate, cards: [card] });
    return groups;
  }, []);
  const due = useMemo(() => state.cards.filter((card) => card.dueDate <= date() && card.lastReviewed !== date()), [state.cards]);
  const openAnswerCard = state.cards.find((card) => card.id === openAnswerCardId);
  const editingCard = state.cards.find((card) => card.id === editingCardId);
  const sortedDoubts = [...state.doubts].sort((left, right) => sortOrder === "newest" ? right.createdAt.localeCompare(left.createdAt) : left.createdAt.localeCompare(right.createdAt));
  const journalAnswer = formatJournal(journalRows);
  const currentReviewAnswer = reviewAnswerMode === "journal" ? journalAnswer : reviewAnswer.trim();
  const reportCards = state.cards.filter((card) => card.createdAt.slice(0, 10) === reportDate);
  const reportDoubts = state.doubts.filter((doubt) => doubt.createdAt.slice(0, 10) === reportDate);
  const selectedUnit = state.units.find((unit) => unit.id === selectedUnitId);
  const selectedLecture = state.lectures.find((lecture) => lecture.id === selectedLectureId);
  const getUnitName = (unitId?: string) => state.units.find((unit) => unit.id === unitId)?.name || "";
  const getLectureName = (lectureId?: string) => state.lectures.find((lecture) => lecture.id === lectureId)?.name || "";
  const getUnderstandingLabel = (id?: string) => state.understandingLevels.find((item) => item.id === id)?.name || "";
  const unitLearningItems = state.reports.flatMap((report) => report.learnedItems.map((item, itemIndex) => ({ ...item, date: report.date, itemIndex })).filter((item) => item.unitId === selectedUnitId)).sort((left, right) => `${right.date}-${right.createdAt || ""}`.localeCompare(`${left.date}-${left.createdAt || ""}`));
  const getUnitReviews = (unitId: string) => state.reports.flatMap((report) => report.reviewItems.flatMap((item, itemIndex) => item.unitId === unitId ? [{ ...item, date: report.date, itemIndex }] : []))
    .sort((left, right) => compareReviewOrder(left, right) || `${right.date}-${right.createdAt || ""}`.localeCompare(`${left.date}-${left.createdAt || ""}`));
  const unitReviewItems = getUnitReviews(selectedUnitId);
  const reorderUnitReviews = (unitId: string, keys: string[]) => {
    if (!unitId) return;
    const unitKeys = getUnitReviews(unitId).map((item) => reviewOrderKey(item.date, item.itemIndex));
    const existingKeys = new Set(unitKeys);
    if (keys.some((key) => !existingKeys.has(key))) return;
    // A filtered list can rearrange its own slots within the complete unit order.
    const movedKeys = new Set(keys);
    let position = 0;
    const order = new Map(unitKeys.map((key, index) => [movedKeys.has(key) ? keys[position++] : key, index]));
    const updateItems = (items: ReportReview[], date: string) => items.map((item, index) => {
      const unitOrder = order.get(reviewOrderKey(date, index));
      return item.unitId === unitId && unitOrder !== undefined && item.unitOrder !== unitOrder ? { ...item, unitOrder } : item;
    });
    setReportReviewItems((current) => updateItems(current, reportDate));
    setState((current) => ({
      ...current,
      reports: current.reports.map((report) => report.reviewItems.some((item) => item.unitId === unitId)
        ? { ...report, reviewItems: updateItems(report.reviewItems, report.date) } : report),
    }));
  };
  const unitDoubtItems = state.reports.flatMap((report) => report.doubtItems.map((item, itemIndex) => ({ ...item, date: report.date, itemIndex })).filter((item) => item.unitId === selectedUnitId)).sort((left, right) => `${right.date}-${right.createdAt || ""}`.localeCompare(`${left.date}-${left.createdAt || ""}`));
  const unitProblemItems = state.reports.flatMap((report) => report.mistakeItems.map((item, itemIndex) => ({ ...item, date: report.date, itemIndex })).filter((item) => item.unitId === selectedUnitId)).sort((left, right) => `${right.date}-${right.createdAt || ""}`.localeCompare(`${left.date}-${left.createdAt || ""}`));
  const lectureLearningItems = state.reports.flatMap((report) => report.learnedItems.map((item, itemIndex) => ({ ...item, date: report.date, itemIndex })).filter((item) => item.lectureId === selectedLectureId && (item.text.trim() || item.completed !== undefined))).sort((left, right) => `${right.date}-${right.createdAt || ""}`.localeCompare(`${left.date}-${left.createdAt || ""}`));
  const standaloneMatches = (item: { subject?: string; unitId?: string }) => (standaloneSubjectFilter === "all" || item.subject === standaloneSubjectFilter) && (standaloneUnitFilter === "all" || item.unitId === standaloneUnitFilter);
  const sortStandalone = <T extends { date: string; createdAt?: string }>(items: T[]) => [...items].sort((left, right) => {
    const comparison = `${left.date}-${left.createdAt || ""}`.localeCompare(`${right.date}-${right.createdAt || ""}`);
    return standaloneOrder === "newest" ? -comparison : comparison;
  });
  const allReviewItems = sortStandalone(state.reports.flatMap((report) => report.reviewItems.map((item, itemIndex) => ({ ...item, date: report.date, itemIndex })).filter((item) => (item.cue || item.text) && standaloneMatches(item) && (standaloneUnderstandingFilter === "all" || item.understandingLevelId === standaloneUnderstandingFilter))));
  const allDoubtItems = sortStandalone(state.reports.flatMap((report) => report.doubtItems.map((item, itemIndex) => ({ ...item, date: report.date, itemIndex })).filter((item) => (item.question || item.answer) && standaloneMatches(item) && (standaloneResolvedFilter === "all" || (standaloneResolvedFilter === "resolved" ? item.resolved : !item.resolved)))));
  const allProblemItems = sortStandalone(state.reports.flatMap((report) => report.mistakeItems.map((item, itemIndex) => ({ ...item, date: report.date, itemIndex })).filter((item) => (item.question || item.answer) && standaloneMatches(item) && (standaloneUnderstandingFilter === "all" || item.understandingLevelId === standaloneUnderstandingFilter) && (standaloneMaterialFilter === "all" || item.material === standaloneMaterialFilter))));
  const currentTime = reviewClock.toTimeString().slice(0, 5);
  const todayDate = date();
  const reviewEntries = state.reports.flatMap((report) => {
    const reviews: ScheduledReviewEntry[] = report.reviewItems.flatMap((item, itemIndex) => {
      if (!hasReviewContent(item)) return [];
      const linked = item.lectureId ? report.learnedItems.filter((lecture) => lecture.lectureId === item.lectureId && lecture.kind !== "unit" && lecture.completed !== undefined) : [];
      if (linked.length && !linked.some((lecture) => lecture.completed)) return [];
      return [{ item, itemIndex, reportDate: report.date, schedules: state.reviewSchedules }];
    });
    const coveredLectures = new Set(reviews.map(({ item }) => item.lectureId).filter(Boolean));
    report.learnedItems.forEach((lecture, itemIndex) => {
      if (lecture.kind === "unit" || !lecture.completed || coveredLectures.has(lecture.lectureId)) return;
      const unitNotes = report.learnedItems.filter((item) => item.kind === "unit" && item.lectureId === lecture.lectureId);
      const text = [lecture, ...unitNotes].filter(hasReviewContent).map((item) => item.text).join("\n\n");
      if (!text) return;
      coveredLectures.add(lecture.lectureId);
      reviews.push({
        lecture: true,
        itemIndex,
        reportDate: report.date,
        schedules: state.reviewSchedules,
        item: { ...lecture, text, cue: `${getLectureName(lecture.lectureId) || "講義"}の要点を思い出す` },
      });
    });
    return reviews;
  });
  const scheduledReviewSessions = new Map<string, ScheduledReviewSession>();
  for (const entry of reviewEntries) {
    for (const schedule of entry.schedules) {
      const dueDate = addDateKey(entry.reportDate, schedule.day);
      for (const slot of ["morning", "evening"] as const) {
        const available = dueDate < todayDate || dueDate === todayDate && currentTime >= (slot === "morning" ? state.reviewMorningTime : state.reviewEveningTime);
        if (schedule[slot] && available && !entry.item.completedTimingKeys?.includes(`${dueDate}:${slot}:${schedule.day}`)) {
          scheduledReviewSessions.set(`${dueDate}:${slot}`, { date: dueDate, slot });
        }
      }
    }
  }
  const reviewSessions = Array.from(scheduledReviewSessions.values()).sort((left, right) => `${left.date}:${left.slot}`.localeCompare(`${right.date}:${right.slot}`));
  const pendingReviewCount = reviewSessions.length;
  const dueReviewItems = reviewSessionSlot && reviewSessionDate ? reviewEntries.flatMap((entry) => {
    const schedules = entry.schedules.filter((schedule) => schedule[reviewSessionSlot] && addDateKey(entry.reportDate, schedule.day) === reviewSessionDate && !entry.item.completedTimingKeys?.includes(`${reviewSessionDate}:${reviewSessionSlot}:${schedule.day}`));
    return schedules.length ? [{ ...entry, schedules }] : [];
  }) : [];
  const getReviewUnitNotes = (unitId: string) => state.reports.flatMap((report) =>
    report.learnedItems.filter((item) => item.unitId === unitId && item.text.trim()).map((item) => ({ date: report.date, text: item.text })),
  ).sort((left, right) => right.date.localeCompare(left.date));
  const reviewSessionLectureDate = reviewSessionDate ? addDateKey(reviewSessionDate, reviewSessionSlot === "morning" ? -1 : 0) : "";
  const reviewSessionLectures = state.reports.find((report) => report.date === reviewSessionLectureDate)?.learnedItems.filter((item) => item.text.trim()) || [];
  const reviewSessionKey = reviewSessionSlot && reviewSessionDate ? `${reviewSessionDate}:${reviewSessionSlot}` : "";
  const reviewSessionRecall = reviewSessionKey ? state.reviewRecalls[reviewSessionKey] || "" : "";
  const updateScheduledReview = (entry: ScheduledReviewEntry, keys: string[], completed: boolean) => {
    const updateItems = <T extends { completedTimingKeys?: string[] }>(items: T[]) => items.map((item, index) => {
      if (index !== entry.itemIndex) return item;
      const existing = item.completedTimingKeys || [];
      return { ...item, completedTimingKeys: completed ? Array.from(new Set([...existing, ...keys])) : existing.filter((key) => !keys.includes(key)) };
    });
    if (entry.reportDate === reportDate) {
      if (entry.lecture) setReportLearnedItems(updateItems);
      else setReportReviewItems(updateItems);
    }
    setState((current) => ({
      ...current,
      reports: current.reports.map((report) => report.date !== entry.reportDate ? report : entry.lecture
        ? { ...report, learnedItems: updateItems(report.learnedItems) }
        : { ...report, reviewItems: updateItems(report.reviewItems) }),
    }));
  };

  const pendingSave = useRef<State | null>(null);
  const saving = useRef(false);
  const [saveStatus, setSaveStatus] = useState<"idle" | "saving" | "failed">("idle");
  const [saveRetry, setSaveRetry] = useState(0);
  useEffect(() => {
    if (!mounted.current) {
      mounted.current = true;
      return;
    }
    pendingSave.current = state;
    if (saving.current) return;
    saving.current = true;
    setSaveStatus("saving");
    void (async () => {
      while (pendingSave.current) {
        const next = pendingSave.current;
        pendingSave.current = null;
        try {
          await save(next);
        } catch {
          if (pendingSave.current) continue;
          saving.current = false;
          setSaveStatus("failed");
          return;
        }
      }
      saving.current = false;
      setSaveStatus("idle");
    })();
  }, [state, saveRetry]);
  useEffect(() => { const timer = window.setInterval(() => setReviewClock(new Date()), 30_000); return () => window.clearInterval(timer); }, []);
  useEffect(() => {
    if (!state.units.some((unit) => unit.id === selectedUnitId)) setSelectedUnitId(state.units[0]?.id || "");
  }, [selectedUnitId, state.units]);
  useEffect(() => {
    const submitStudyForm = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.isComposing || event.repeat || !(event.metaKey || event.ctrlKey) || event.key !== "Enter") return;
      const focusedForm = event.target instanceof HTMLElement
        ? event.target.closest<HTMLFormElement>(".studyJournalCardForm, .studyJournalUnitForm")
        : null;
      const form = document.querySelector<HTMLFormElement>(".studyAnswerModalBackdrop form") || focusedForm;
      const submitButton = form?.querySelector<HTMLButtonElement>('button[type="submit"]:not(:disabled)');
      if (!form || !submitButton) return;
      event.preventDefault();
      form.requestSubmit(submitButton);
    };
    window.addEventListener("keydown", submitStudyForm);
    return () => window.removeEventListener("keydown", submitStudyForm);
  }, []);
  useEffect(() => {
    const saveDraft = (event: Event) => {
      const form = (event.target as HTMLElement | null)?.closest<HTMLFormElement>(".studyReportEntryModal");
      if (!form || !reportEntryModal) return;
      const values = Object.fromEntries(Array.from(new FormData(form).entries()).map(([key, value]) => [key, String(value)]));
      const resolved = form.querySelector<HTMLInputElement>('input[name="resolved"]')?.checked || false;
      reportModalDrafts.current[`${reportEntryModal}:${reportEntryIndex ?? "new"}`] = { values, resolved, answerMode: problemAnswerMode, journalRows: problemAnswerJournalRows };
    };
    document.addEventListener("input", saveDraft);
    document.addEventListener("change", saveDraft);
    return () => { document.removeEventListener("input", saveDraft); document.removeEventListener("change", saveDraft); };
  }, [problemAnswerJournalRows, problemAnswerMode, reportEntryIndex, reportEntryModal]);
  useEffect(() => {
    const syncMistakeReason = (event: Event) => {
      const target = event.target;
      if (!(target instanceof HTMLSelectElement) || target.name !== "reason" || !target.closest(".studyReportEntryModal")) return;
      setModalMistakeReason(target.value);
      if (target.value !== "ケアレスミス") setModalMistakeReasonDetail("");
    };
    document.addEventListener("change", syncMistakeReason);
    return () => document.removeEventListener("change", syncMistakeReason);
  }, []);
  useEffect(() => {
    const retainUnit = (event: Event) => {
      const target = event.target;
      if (target instanceof HTMLSelectElement && target.name === "unitId" && target.closest(".studyReportEntryModal")) setModalUnitId(target.value);
    };
    document.addEventListener("change", retainUnit);
    return () => document.removeEventListener("change", retainUnit);
  }, []);
  useEffect(() => {
    if (!reportEntryModal) return;
    const resizeModalTextareas = () => requestAnimationFrame(() => requestAnimationFrame(() => {
      document.querySelectorAll<HTMLTextAreaElement>(".studyReportEntryModal textarea").forEach((textarea) => resizeTextarea(textarea, 64));
    }));
    resizeModalTextareas();
    if (reportEntryModal === "learning") { document.querySelector<HTMLInputElement>('.studyReportEntryModal input[name="title"]')?.closest("label")?.remove(); const content = document.querySelector<HTMLTextAreaElement>('.studyReportEntryModal textarea[name="text"]'); content?.focus(); }
    if (reportEntryModal === "review") document.querySelector<HTMLTextAreaElement>('.studyReportEntryModal textarea[name="text"]')?.removeAttribute("required");
    if (reportEntryIndex !== null) return;
    const draft = reportModalDrafts.current[`${reportEntryModal}:new`];
    if (!draft) return;
    requestAnimationFrame(() => {
      const form = document.querySelector<HTMLFormElement>(".studyReportEntryModal");
      if (!form) return;
      Object.entries(draft.values).forEach(([name, value]) => {
        if (name === "subject" || name === "lectureId" && relatedLectureId || name === "unitId" && relatedUnitId) return;
        const field = form.elements.namedItem(name);
        if (field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement || field instanceof HTMLSelectElement) field.value = value;
      });
      const resolved = form.querySelector<HTMLInputElement>('input[name="resolved"]');
      if (resolved) resolved.checked = draft.resolved;
      resizeModalTextareas();
    });
  }, [reportEntryIndex, reportEntryModal, reportLearnedItems, reportReviewItems, reportDoubtItems, reportMistakeItems, relatedLectureId, relatedUnitId]);
  useEffect(() => {
    const openSettings = () => { setSection("review"); setView("settings"); };
    window.addEventListener("open-study-settings", openSettings);
    return () => window.removeEventListener("open-study-settings", openSettings);
  }, []);
  useEffect(() => {
    const syncStudyPage = () => {
      const page = new URLSearchParams(window.location.search).get("page");
      setSection(getStudySection(page));
      setView("list");
    };
    window.addEventListener("popstate", syncStudyPage);
    return () => window.removeEventListener("popstate", syncStudyPage);
  }, []);
  useEffect(() => {
    if (!openAnswerCardId && !editingCardId) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") { setOpenAnswerCardId(null); setEditingCardId(null); }
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [openAnswerCardId, editingCardId]);
  useEffect(() => {
    if (section !== "daily" || dailyTab !== "report" || reportViewMode === "preview") return;
    if (reportTextareaRef.current) resizeTextarea(reportTextareaRef.current, 220);
  }, [section, dailyTab, reportViewMode, reportLearned, reportDate]);
  useEffect(() => {
    if (section === "drills") return;
    const hours = Math.max(0, Number(reportHours) || 0);
    const report: DailyReport = { date: reportDate, learned: reportLearnedItems.map((item) => [item.subject, item.text].filter(Boolean).join("：")).filter(Boolean).join("\n"), learnedItems: reportLearnedItems, minutes: Math.round(hours * 60), hours, reviewItems: reportReviewItems, doubtItems: reportDoubtItems, mistakeItems: reportMistakeItems, memo: reportMemo };
    setState((current) => {
      const existing = current.reports.find((item) => item.date === reportDate);
      if (existing && JSON.stringify(existing) === JSON.stringify(report)) return current;
      return { ...current, reports: [...current.reports.filter((item) => item.date !== reportDate), report] };
    });
  }, [section, reportDate, reportHours, reportLearnedItems, reportReviewItems, reportDoubtItems, reportMistakeItems, reportMemo]);

  const handleReportDateChange = (nextDate: string, nextReport = state.reports.find((report) => report.date === nextDate)) => {
    setReportDate(nextDate);
    setReportDetailTab("learning");
    if (section === "reflection") {
      const url = new URL(window.location.href);
      url.searchParams.set("date", nextDate);
      url.searchParams.set("type", reflectionType);
      window.history.replaceState({}, "", url);
    }
    setReportLearned(nextReport?.learned || "");
    setReportLearnedItems(nextReport?.learnedItems?.length ? nextReport.learnedItems : [{ subject: "", title: "", text: nextReport?.learned || "" }]);
    setReportHours(nextReport?.hours ? String(nextReport.hours) : "");
    setReportReviewItems(nextReport?.reviewItems?.length ? nextReport.reviewItems : [{ subject: "", text: "" }]);
    setReportDoubtItems(nextReport?.doubtItems?.length ? nextReport.doubtItems : [{ subject: "", question: "", answer: "", resolved: false }]);
    setReportMistakeItems(nextReport?.mistakeItems?.length ? nextReport.mistakeItems : [{ subject: "", question: "", answer: "" }]);
    setSelectedDailyLectureId(nextReport?.learnedItems?.find((item) => item.lectureId)?.lectureId || "");
    setReportMemo(nextReport?.memo || "");
    setReportSaved(false);
  };
  const moveReportDate = (offset: number) => {
    const nextDate = new Date(`${reportDate}T12:00:00`);
    nextDate.setDate(nextDate.getDate() + offset);
    handleReportDateChange(nextDate.toISOString().slice(0, 10));
  };
  const addReportEntry = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!reportEntryModal) return;
    const form = new FormData(event.currentTarget);
    const subject = String(form.get("subject") || "");
    const unitId = String(form.get("unitId") || "");
    const lectureId = String(form.get("lectureId") || "");
    const createdAt = reportEntryIndex === null ? new Date().toISOString() : (reportEntryModal === "learning" ? reportLearnedItems[reportEntryIndex]?.createdAt : reportEntryModal === "review" ? reportReviewItems[reportEntryIndex]?.createdAt : reportEntryModal === "doubts" ? reportDoubtItems[reportEntryIndex]?.createdAt : reportMistakeItems[reportEntryIndex]?.createdAt) || new Date().toISOString();
    if (reportEntryModal === "learning" && isUnitEntry) {
      if (!lectureId || !state.units.some((unit) => unit.id === unitId && unit.subject === subject)) return;
      const entry: ReportLearned = { kind: "unit", subject, unitId, lectureId, createdAt, text: String(form.get("text") || "").trim() };
      setReportLearnedItems((current) => reportEntryIndex === null
        ? [...current.filter((item) => item.lectureId || item.subject || item.text), entry]
        : current.map((item, index) => index === reportEntryIndex ? entry : item));
    } else if (reportEntryModal === "learning") {
      const receivedDate = String(form.get("lectureDate") || "");
      if (!lectureId || !/^\d{4}-\d{2}-\d{2}$/.test(receivedDate)) return;
      const destination = state.reports.find((report) => report.date === receivedDate);
      const existingLecture = reportEntryIndex === null && (receivedDate === reportDate ? reportLearnedItems : destination?.learnedItems)?.some((item) => item.lectureId === lectureId && item.kind !== "unit");
      if (existingLecture) {
        if (receivedDate !== reportDate) handleReportDateChange(receivedDate);
        setSelectedDailyLectureId(lectureId);
        delete reportModalDrafts.current["learning:new"];
        setReportEntryModal(null);
        return;
      }
      const entry: ReportLearned = {
        subject, unitId: editingLearning?.unitId, lectureId, createdAt, title: editingLearning?.title || "",
        text: String(form.get("text") ?? editingLearning?.text ?? "").trim(),
        completed: editingLearning ? editingLearning.completed : false,
        completedTimingKeys: receivedDate === reportDate ? editingLearning?.completedTimingKeys : moveReviewTimingKeys(editingLearning?.completedTimingKeys, receivedDate),
      };
      const oldLectureId = editingLearning?.lectureId;
      if (receivedDate === reportDate) {
        setReportLearnedItems((current) => reportEntryIndex === null ? [...current.filter((item) => item.subject || item.title || item.text || item.lectureId), entry] : current.map((item, index) => index === reportEntryIndex ? entry : item));
      } else {
        const moveLinked = <T extends { lectureId?: string }>(items: T[]) => oldLectureId ? items.filter((item) => item.lectureId === oldLectureId) : [];
        const keepUnmoved = <T extends { lectureId?: string }>(items: T[]) => oldLectureId ? items.filter((item) => item.lectureId !== oldLectureId) : items;
        const remainingNotes = reportLearnedItems.filter((_, index) => index !== reportEntryIndex);
        const moveNotes = moveLinked(remainingNotes).map((item) => ({ ...item, subject, lectureId, completedTimingKeys: moveReviewTimingKeys(item.completedTimingKeys, receivedDate) }));
        const sourceNotes = keepUnmoved(remainingNotes);
        const destinationNotes = [...(destination?.learnedItems || []), ...moveNotes, entry];
        const sourceReport: DailyReport = {
          date: reportDate,
          learned: sourceNotes.map((item) => [item.subject, item.text].filter(Boolean).join("：")).filter(Boolean).join("\n"),
          learnedItems: sourceNotes,
          hours: Number(reportHours) || 0,
          minutes: Math.round((Number(reportHours) || 0) * 60),
          memo: reportMemo,
          reviewItems: keepUnmoved(reportReviewItems),
          doubtItems: keepUnmoved(reportDoubtItems),
          mistakeItems: keepUnmoved(reportMistakeItems),
        };
        const destinationReport: DailyReport = {
          date: receivedDate,
          learned: destinationNotes.map((item) => [item.subject, item.text].filter(Boolean).join("：")).filter(Boolean).join("\n"),
          learnedItems: destinationNotes,
          hours: destination?.hours || 0,
          minutes: destination?.minutes || 0,
          memo: destination?.memo || "",
          reviewItems: [...(destination?.reviewItems || []), ...moveLinked(reportReviewItems).map((item) => ({ ...item, subject, lectureId, completedTimingKeys: moveReviewTimingKeys(item.completedTimingKeys, receivedDate) }))],
          doubtItems: [...(destination?.doubtItems || []), ...moveLinked(reportDoubtItems).map((item) => ({ ...item, subject, lectureId }))],
          mistakeItems: [...(destination?.mistakeItems || []), ...moveLinked(reportMistakeItems).map((item) => ({ ...item, subject, lectureId }))],
        };
        setState((current) => ({
          ...current,
          reports: [...current.reports.filter((report) => report.date !== reportDate && report.date !== receivedDate), sourceReport, destinationReport],
        }));
        handleReportDateChange(receivedDate, destinationReport);
      }
      retainedLectureSelection.current = { subject, lectureId };
      if (reportEntryIndex === null) setReportDetailTab("learning");
    } else if (reportEntryModal === "review") {
      const text = String(form.get("text") || "").trim();
      const cue = String(form.get("cue") || "").trim();
      if (!cue && !text) return;
      const entry: ReportReview = { subject, unitId, lectureId: editingReview?.unitReview ? undefined : lectureId, unitReview: editingReview?.unitReview, createdAt, unitOrder: editingReview?.unitId === unitId ? editingReview?.unitOrder : undefined, understandingLevelId: String(form.get("understandingLevelId") || ""), cue, text, completedTimingKeys: editingReview?.completedTimingKeys || [] };
      setReportReviewItems((current) => reportEntryIndex === null ? [...current.filter((item) => item.subject || item.cue || item.text), entry] : current.map((item, index) => index === reportEntryIndex ? entry : item));
    } else if (reportEntryModal === "doubts") {
      const question = String(form.get("question") || "").trim();
      if (!question) return;
      const entry = { subject, unitId, lectureId, createdAt, question, answer: String(form.get("answer") || "").trim(), resolved: form.get("resolved") === "on" };
      setReportDoubtItems((current) => reportEntryIndex === null ? [...current.filter((item) => item.question || item.answer), entry] : current.map((item, index) => index === reportEntryIndex ? entry : item));
    } else {
      const question = String(form.get("question") || "").trim();
      if (!question) return;
      const answer = problemAnswerMode === "journal" ? formatJournal(problemAnswerJournalRows) : String(form.get("answer") || "").trim();
      const reason = String(form.get("reason") || "");
      const entry = { subject, unitId, lectureId, createdAt, material: String(form.get("material") || ""), page: String(form.get("page") || "").trim(), reason, reasonDetail: reason === "ケアレスミス" ? modalMistakeReasonDetail : "", understandingLevelId: String(form.get("understandingLevelId") || ""), answerMode: problemAnswerMode, answerJournalRows: problemAnswerMode === "journal" ? problemAnswerJournalRows : [], question, answer };
      setReportMistakeItems((current) => reportEntryIndex === null ? [...current.filter((item) => item.question || item.answer), entry] : current.map((item, index) => index === reportEntryIndex ? entry : item));
    }
    if (lectureId) setSelectedDailyLectureId(lectureId);
    setReportSaved(false);
    delete reportModalDrafts.current[`${reportEntryModal}:${reportEntryIndex ?? "new"}`];
    setReportEntryModal(null);
    setReportEntryIndex(null);
  };

  const handleReportMarkdownKeyDown = (event: ReactKeyboardEvent<HTMLTextAreaElement>) => {
    if (event.nativeEvent.isComposing) return;
    const markdown = reportLearned;
    const textarea = event.currentTarget;
    const cursorStart = textarea.selectionStart;
    const cursorEnd = textarea.selectionEnd;
    const lineStart = markdown.lastIndexOf("\n", cursorStart - 1) + 1;
    const lineEndIndex = markdown.indexOf("\n", cursorStart);
    const lineEnd = lineEndIndex === -1 ? markdown.length : lineEndIndex;
    const currentLine = markdown.slice(lineStart, cursorStart);

    if (event.key === "Tab") {
      event.preventDefault();
      const selectionStartLine = markdown.lastIndexOf("\n", cursorStart - 1) + 1;
      const selectionEndLineEndIndex = markdown.indexOf("\n", cursorEnd);
      const selectionEndLineEnd = selectionEndLineEndIndex === -1 ? markdown.length : selectionEndLineEndIndex;
      const selectedBlock = markdown.slice(selectionStartLine, selectionEndLineEnd);
      const lines = selectedBlock.split("\n");
      const shouldHandleBlock = cursorStart !== cursorEnd || lines.length > 1;

      if (shouldHandleBlock) {
        const updatedLines = lines.map((line) => event.shiftKey ? line.replace(/^ {1,4}/, "") : `    ${line}`);
        const nextBlock = updatedLines.join("\n");
        let nextMarkdown = markdown.slice(0, selectionStartLine) + nextBlock + markdown.slice(selectionEndLineEnd);
        nextMarkdown = normalizeOrderedListAt(nextMarkdown, selectionStartLine);
        const cursorDelta = nextBlock.length - selectedBlock.length;
        setReportLearned(nextMarkdown);
        setReportSaved(false);
        requestAnimationFrame(() => {
          textarea.setSelectionRange(
            Math.max(selectionStartLine, cursorStart + (event.shiftKey ? 0 : 4)),
            Math.max(selectionStartLine, cursorEnd + cursorDelta),
          );
        });
        return;
      }

      if (event.shiftKey) {
        const line = markdown.slice(lineStart, lineEnd);
        const nextLine = line.replace(/^ {1,4}/, "");
        const removed = line.length - nextLine.length;
        if (removed === 0) return;
        let nextMarkdown = markdown.slice(0, lineStart) + nextLine + markdown.slice(lineEnd);
        nextMarkdown = normalizeOrderedListAt(nextMarkdown, lineStart);
        const nextCursor = Math.max(lineStart, cursorStart - removed);
        setReportLearned(nextMarkdown);
        setReportSaved(false);
        requestAnimationFrame(() => textarea.setSelectionRange(nextCursor, nextCursor));
        return;
      }

      const insertion = "    ";
      let nextMarkdown = markdown.slice(0, lineStart) + insertion + markdown.slice(lineStart);
      const nextCursor = cursorStart + insertion.length;
      nextMarkdown = normalizeOrderedListAt(nextMarkdown, nextCursor);
      setReportLearned(nextMarkdown);
      setReportSaved(false);
      requestAnimationFrame(() => textarea.setSelectionRange(nextCursor, nextCursor));
      return;
    }

    if (event.key !== "Enter") return;

    const emptyListMatch = currentLine.match(/^(\s*)([-*+]|\d+\.|[-*+]\s+\[(?: |x|X)\])\s*$/);
    if (emptyListMatch) {
      event.preventDefault();
      const isEmptyOrderedListItem = /^\s*\d+\.\s*$/.test(currentLine);
      const removalEnd = isEmptyOrderedListItem && markdown[cursorEnd] === "\n" ? cursorEnd + 1 : cursorEnd;
      let nextMarkdown = markdown.slice(0, lineStart) + markdown.slice(removalEnd);
      if (isEmptyOrderedListItem) nextMarkdown = normalizeOrderedListAt(nextMarkdown, lineStart);
      setReportLearned(nextMarkdown);
      setReportSaved(false);
      requestAnimationFrame(() => textarea.setSelectionRange(lineStart, lineStart));
      return;
    }

    const checklistMatch = currentLine.match(/^(\s*)[-*+]\s+\[( |x|X)\]\s+.+$/);
    const unorderedMatch = currentLine.match(/^(\s*)([-*+])\s+.+$/);
    const orderedMatch = currentLine.match(/^(\s*)(\d+)\.\s+.+$/);
    let nextPrefix = "";

    if (checklistMatch) nextPrefix = `${checklistMatch[1]}- [ ] `;
    else if (orderedMatch) nextPrefix = `${orderedMatch[1]}${Number(orderedMatch[2]) + 1}. `;
    else if (unorderedMatch) nextPrefix = `${unorderedMatch[1]}${unorderedMatch[2]} `;
    else return;

    event.preventDefault();
    const insertion = `\n${nextPrefix}`;
    let nextMarkdown = markdown.slice(0, cursorStart) + insertion + markdown.slice(cursorEnd);
    const nextCursor = cursorStart + insertion.length;
    if (orderedMatch) nextMarkdown = normalizeOrderedListAt(nextMarkdown, nextCursor);
    setReportLearned(nextMarkdown);
    setReportSaved(false);
    requestAnimationFrame(() => textarea.setSelectionRange(nextCursor, nextCursor));
  };

  const toggleReportChecklist = (item: ChecklistItem) => {
    if (item.lineNumber < 1) return;
    const lineNumbers = new Set<number>();
    const collectLineNumbers = (target: ChecklistItem) => {
      lineNumbers.add(target.lineNumber);
      target.children.forEach(collectLineNumbers);
    };
    collectLineNumbers(item);
    const nextChecked = !item.checked;
    setReportLearned((current) =>
      current
        .split("\n")
        .map((line, index) => {
          if (!lineNumbers.has(index + 1)) return line;
          if (!/^\s*[-*+]\s+\[( |x|X)\]\s+/.test(line)) return line;
          return line.replace(
            /^(\s*[-*+]\s+\[)( |x|X)(\]\s+)/,
            (_match, start: string, _marker: string, end: string) => `${start}${nextChecked ? "x" : " "}${end}`,
          );
        })
        .join("\n"),
    );
    setReportSaved(false);
  };

  const openReview = (id: string) => { setReviewAnswer(""); setReviewAnswerMode("text"); setJournalRows([emptyJournalRow()]); setShowReferenceAnswer(false); setOpenAnswerCardId(id); };
  const openEdit = (card: Card) => { setEditAnswerMode(card.answerMode); setEditAnswerJournalRows(card.answerJournalRows.length ? card.answerJournalRows : [emptyJournalRow()]); setEditingCardId(card.id); };
  const review = (id: string, level: Level) => {
    const answer = currentReviewAnswer;
    if (!answer) return;
    const interval = state.intervals[level === 0 ? 0 : level === 1 ? Math.floor((state.intervals.length - 1) / 2) : state.intervals.length - 1] ?? 1;
    setState((current) => ({ ...current, cards: current.cards.map((item) => item.id === id ? { ...item, level, dueDate: date(interval), lastReviewed: date(), reviewAttempts: [...item.reviewAttempts, { answeredAt: now(), answer }] } : item) }));
    setOpenAnswerCardId(null);
  };
  const updateJournalRow = (id: string, value: Partial<JournalRow>) => setJournalRows((current) => current.map((row) => row.id === id ? { ...row, ...value } : row));

  const addCategory = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const name = newCategory.trim();
    if (!name) return;
    setState((current) => current.categories.includes(name) ? current : { ...current, categories: [...current.categories, name] });
    setCategory(name); setNewCategory("");
  };
  const removeCategory = (name: string) => {
    setState((current) => {
      const remaining = current.categories.filter((item) => item !== name);
      const fallback = remaining[0] || "未分類";
      return { ...current, categories: remaining.length ? remaining : [fallback], cards: current.cards.map((card) => card.category === name ? { ...card, category: fallback } : card) };
    });
    if (category === name) setCategory("すべて");
  };
  const removeCard = (id: string) => {
    setState((current) => ({ ...current, cards: current.cards.filter((item) => item.id !== id) }));
    setEditingCardId(null); setOpenAnswerCardId((current) => current === id ? null : current);
  };
  const editCard = (event: FormEvent<HTMLFormElement>, id: string) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const question = String(form.get("question") || "").trim();
    if (!question) return;
    const answer = editAnswerMode === "journal" ? formatJournal(editAnswerJournalRows) : String(form.get("answer") || "");
    const material = String(form.get("material") || "");
    const page = String(form.get("page") || "");
    const problemNumber = String(form.get("problemNumber") || "");
    const source = [material, page && `${page}ページ`, problemNumber && `問題 ${problemNumber}`].filter(Boolean).join(" / ");
    setState((current) => ({ ...current, cards: current.cards.map((item) => item.id === id ? { ...item, question, answer, answerMode: editAnswerMode, answerJournalRows: editAnswerMode === "journal" ? editAnswerJournalRows : [], notes: String(form.get("notes") || ""), source, material, page, problemNumber, category: String(form.get("category") || item.category) } : item) }));
    setEditingCardId(null);
  };
  const addCard = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const question = String(form.get("question") || "").trim();
    if (!question) return;
    const answer = answerMode === "journal" ? formatJournal(answerJournalRows) : String(form.get("answer") || "");
    const material = String(form.get("material") || "");
    const page = String(form.get("page") || "");
    const problemNumber = String(form.get("problemNumber") || "");
    const source = [material, page && `${page}ページ`, problemNumber && `問題 ${problemNumber}`].filter(Boolean).join(" / ");
    setState((current) => ({ ...current, cards: [...current.cards, { id: `study-${Date.now()}`, question, answer, answerMode, answerJournalRows: answerMode === "journal" ? answerJournalRows : [], notes: String(form.get("notes") || ""), source, material, page, problemNumber, category: String(form.get("category") || current.categories[0] || "未分類"), dueDate: date(), level: 0, createdAt: now(), reviewAttempts: [] }] }));
    event.currentTarget.reset(); setAnswerMode("text"); setAnswerJournalRows([emptyJournalRow()]); setView("list");
  };
  const addDoubt = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const text = String(form.get("doubt") || "").trim();
    if (!text) return;
    setState((current) => ({ ...current, doubts: [...current.doubts, { id: `doubt-${Date.now()}`, text, answer: String(form.get("answer") || "").trim(), resolved: form.get("resolved") === "on", createdAt: now() }] }));
    event.currentTarget.reset();
    setView("list");
  };

  const saveReport = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const hours = Math.max(0, Math.round(Number(reportHours) || 0));
    const report: DailyReport = { date: reportDate, learned: reportLearnedItems.map((item) => [item.subject, item.text].filter(Boolean).join("：")).filter(Boolean).join("\n"), learnedItems: reportLearnedItems, minutes: hours * 60, hours, reviewItems: reportReviewItems, doubtItems: reportDoubtItems, mistakeItems: reportMistakeItems, memo: reportMemo };
    setState((current) => ({ ...current, reports: [...current.reports.filter((item) => item.date !== reportDate), report] }));
    setReportSaved(true);
  };
  const addDailyCard = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const question = String(form.get("question") || "").trim();
    if (!question) return;
    const categoryName = String(form.get("category") || state.categories[0] || "未分類");
    setState((current) => ({ ...current, cards: [...current.cards, { id: `study-${Date.now()}`, question, answer: "", answerMode: "text", answerJournalRows: [], notes: "", source: "", material: "", page: "", problemNumber: "", category: categoryName, dueDate: reportDate <= date() ? date() : reportDate, level: 0, createdAt: `${reportDate}T12:00:00.000Z`, reviewAttempts: [] }] }));
    event.currentTarget.reset();
  };
  const addDailyDoubt = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const text = String(form.get("doubt") || "").trim();
    if (!text) return;
    setState((current) => ({ ...current, doubts: [...current.doubts, { id: `doubt-${Date.now()}`, text, answer: "", resolved: false, createdAt: `${reportDate}T12:00:00.000Z` }] }));
    event.currentTarget.reset();
  };
  const reportDateValue = new Date(`${reportDate}T12:00:00`);
  const reportDateTitle = `${reportDateValue.getFullYear()}年${reportDateValue.getMonth() + 1}月${reportDateValue.getDate()}日`;
  const reportWeekday = ["日曜日", "月曜日", "火曜日", "水曜日", "木曜日", "金曜日", "土曜日"][reportDateValue.getDay()];
  const weekMonday = new Date(reportDateValue);
  weekMonday.setDate(weekMonday.getDate() - ((weekMonday.getDay() - state.weekStartDay + 7) % 7));
  const weekSunday = new Date(weekMonday);
  weekSunday.setDate(weekSunday.getDate() + 6);
  const localDateKey = (value: Date) => `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, "0")}-${String(value.getDate()).padStart(2, "0")}`;
  const weekKey = localDateKey(weekMonday);
  const monthKey = reportDate.slice(0, 7);
  const weekLabel = `${weekMonday.getMonth() + 1}/${weekMonday.getDate()} ~ ${weekSunday.getMonth() + 1}/${weekSunday.getDate()}`;
  const daysUntilShortExam = Math.ceil((new Date(`${shortExamDate}T12:00:00`).getTime() - reportDateValue.getTime()) / 86_400_000);
  const nextReportDate = new Date(reportDateValue); nextReportDate.setDate(nextReportDate.getDate() + 1);
  const isMonthEnd = nextReportDate.getMonth() !== reportDateValue.getMonth();
  const reflectionKey = reflectionType === "week" ? weekKey : monthKey;
  const reflection = state.reflections.find((item) => item.type === reflectionType && item.key === reflectionKey) || { key: reflectionKey, type: reflectionType, learned: "", challenges: "", challengeActions: [{ challenge: "", action: "" }], nextGoal: "" };
  const reflectionStart = reflectionType === "week" ? localDateKey(weekMonday) : `${monthKey}-01`;
  const reflectionEnd = reflectionType === "week" ? localDateKey(weekSunday) : localDateKey(new Date(reportDateValue.getFullYear(), reportDateValue.getMonth() + 1, 0));
  const reflectionReports = state.reports.filter((report) => report.date >= reflectionStart && report.date <= reflectionEnd);
  const reflectionHours = reflectionReports.reduce((total, report) => total + (report.hours || report.minutes / 60 || 0), 0);
  const reflectionToday = date() < reflectionEnd ? date() : reflectionEnd;
  const reflectionDayCount = Math.max(1, Math.floor((new Date(`${reflectionToday}T12:00:00`).getTime() - new Date(`${reflectionStart}T12:00:00`).getTime()) / 86_400_000) + 1);
  const reflectionAverageHours = reflectionHours / reflectionDayCount;
  const reflectionGoal = reflectionType === "week" ? state.weeklyGoals[weekKey] || "" : state.monthlyGoals[monthKey] || "";
  const lecturesWithProgress = lecturesWithCompletions(state);
  const countCompletedLectures = (start: string, end: string) => lecturesWithProgress.reduce((total, lecture) =>
    total + lecture.completedDates.filter((completedDate) => completedDate >= start && completedDate <= end).length, 0);
  const reflectionLectures = countCompletedLectures(reflectionStart, reflectionEnd);
  const weeklyCompletedLectures = countCompletedLectures(weekKey, localDateKey(weekSunday));
  const reflectionLectureItems = reflectionReports.flatMap((report) => report.learnedItems.map((item, itemIndex) => ({ ...item, itemIndex, date: report.date })).filter((item) => item.text.trim())).sort((left, right) => `${right.date}-${right.createdAt || ""}`.localeCompare(`${left.date}-${left.createdAt || ""}`));
  const reflectionLectureGroups = new Map<string, typeof reflectionLectureItems>();
  for (const item of reflectionLectureItems) {
    const key = JSON.stringify([item.date, item.lectureId || null, item.lectureId ? null : item.itemIndex]);
    const items = reflectionLectureGroups.get(key) || [];
    items.push(item);
    reflectionLectureGroups.set(key, items);
  }
  const reflectionDoubts = reflectionReports.flatMap((report) => report.doubtItems.map((item, itemIndex) => ({ ...item, itemIndex, date: report.date })).filter((item) => !item.resolved && item.question.trim())).sort((left, right) => right.date.localeCompare(left.date));
  const updateReflection = (value: Partial<StudyReflection>) => setState((current) => { const exists = current.reflections.some((item) => item.type === reflectionType && item.key === reflectionKey); const next = { ...reflection, ...value }; return { ...current, reflections: exists ? current.reflections.map((item) => item.type === reflectionType && item.key === reflectionKey ? next : item) : [...current.reflections, next] }; });
  const updateReflectionNextGoal = (nextGoal: string) => {
    const nextWeek = new Date(weekMonday); nextWeek.setDate(nextWeek.getDate() + 7);
    const nextMonth = new Date(reportDateValue.getFullYear(), reportDateValue.getMonth() + 1, 1);
    const targetKey = reflectionType === "week" ? localDateKey(nextWeek) : `${nextMonth.getFullYear()}-${String(nextMonth.getMonth() + 1).padStart(2, "0")}`;
    setState((current) => {
      const exists = current.reflections.some((item) => item.type === reflectionType && item.key === reflectionKey);
      const nextReflection = { ...reflection, nextGoal };
      return { ...current, reflections: exists ? current.reflections.map((item) => item.type === reflectionType && item.key === reflectionKey ? nextReflection : item) : [...current.reflections, nextReflection], ...(reflectionType === "week" ? { weeklyGoals: { ...current.weeklyGoals, [targetKey]: nextGoal } } : { monthlyGoals: { ...current.monthlyGoals, [targetKey]: nextGoal } }) };
    });
  };
  const reportEntryLabels: Record<ReportEntryTab, string> = { learning: "講義", review: "復習", doubts: "疑問点", mistakes: "問題" };
  const openReportEntry = (tab: ReportEntryTab, index: number | null = null, lectureContext = "", related = false, unitContext = "") => {
    setRelatedLectureId(related ? lectureContext : "");
    setRelatedUnitId(unitContext);
    const draft = reportModalDrafts.current[`${tab}:${index ?? "new"}`];
    if (tab === "learning" && index === null && draft) {
      draft.values = { subject: draft.values.subject || "", lectureId: draft.values.lectureId || "" };
    }
    if (tab === "review" && index === null && draft) delete draft.values.text;
    const entry = index === null ? null : tab === "learning" ? reportLearnedItems[index] : tab === "review" ? reportReviewItems[index] : tab === "doubts" ? reportDoubtItems[index] : reportMistakeItems[index];
    const retained = tab === "learning" && index === null ? retainedLectureSelection.current : { subject: "", lectureId: "" };
    const contextualLectureId = lectureContext || (section === "daily" && tab !== "learning" ? selectedDailyLectureId : section === "lectures" ? selectedLectureId : "");
    const contextualLecture = state.lectures.find((lecture) => lecture.id === contextualLectureId);
    const entryLectureId = entry && "lectureId" in entry ? entry.lectureId || "" : "";
    setModalSubject(entry ? entry.subject || "" : contextualLecture?.subject || draft?.values.subject || retained.subject || (section === "units" ? selectedUnit?.subject || "" : ""));
    setModalUnitId(entry ? entry.unitId || "" : tab === "learning" ? "" : draft?.values.unitId || (section === "units" ? selectedUnitId : ""));
    setModalLectureId(entry ? entryLectureId : contextualLectureId || draft?.values.lectureId || retained.lectureId);
    const mistake = tab === "mistakes" && index !== null ? reportMistakeItems[index] : null;
    setModalMistakeReason(mistake ? mistake.reason || "" : draft?.values.reason || "");
    setModalMistakeReasonDetail(mistake?.reasonDetail || "");
    setProblemAnswerMode(draft?.answerMode || (mistake?.answerMode === "journal" ? "journal" : "text"));
    setProblemAnswerJournalRows(draft?.journalRows?.length ? draft.journalRows : mistake?.answerJournalRows?.length ? mistake.answerJournalRows : [emptyJournalRow()]);
    setReportEntryModal(tab);
    setReportEntryIndex(index);
  };
  const editingLearning = reportEntryModal === "learning" && reportEntryIndex !== null ? reportLearnedItems[reportEntryIndex] : null;
  const lockedUnitId = reportEntryIndex === null ? relatedUnitId : "";
  const isJournalProblemModal = section === "daily" && reportEntryModal === "mistakes";
  const lockedLectureId = reportEntryIndex === null ? relatedLectureId : editingLearning?.lectureId || "";
  const isUnitEntry = reportEntryModal === "learning" && (reportEntryIndex === null ? Boolean(relatedLectureId) : editingLearning?.kind === "unit");
  const showLearningContent = reportEntryModal === "learning" && (isUnitEntry || Boolean(editingLearning?.text));
  const editingReview = reportEntryModal === "review" && reportEntryIndex !== null ? reportReviewItems[reportEntryIndex] : null;
  const editingDoubt = reportEntryModal === "doubts" && reportEntryIndex !== null ? reportDoubtItems[reportEntryIndex] : null;
  const editingMistake = reportEntryModal === "mistakes" && reportEntryIndex !== null ? reportMistakeItems[reportEntryIndex] : null;
  const reportEntryLevels = getEntryUnderstandingLevels(state.understandingLevels, reportEntryIndex !== null);
  useEffect(() => {
    if (reportEntryIndex === null) return;
    const entry = editingLearning || editingReview || editingDoubt || editingMistake;
    if (!entry) return;
    setModalSubject(entry.subject || "");
    setModalUnitId(entry.unitId || "");
    setModalLectureId(entry.lectureId || "");
  }, [reportEntryModal, reportEntryIndex, editingLearning, editingReview, editingDoubt, editingMistake]);
  const viewingReportItem = (viewingReportEntry?.item || (viewingReportEntry ? viewingReportEntry.type === "learning" ? reportLearnedItems[viewingReportEntry.index] : viewingReportEntry.type === "review" ? reportReviewItems[viewingReportEntry.index] : viewingReportEntry.type === "doubts" ? reportDoubtItems[viewingReportEntry.index] : reportMistakeItems[viewingReportEntry.index] : null)) as ReportViewItem | null;
  const viewingReportCopyText = viewingReportEntry && viewingReportItem ? viewingReportEntry.type === "learning"
    ? viewingReportItem.text || ""
    : viewingReportEntry.type === "review"
      ? reviewCopyText({ cue: viewingReportItem.cue, text: viewingReportItem.text || "" })
      : viewingReportEntry.type === "doubts"
        ? [["疑問点", viewingReportItem.question], ["答え", viewingReportItem.answer]].filter(([, value]) => value).map(([label, value]) => `${label}\n${value}`).join("\n\n")
        : [["問題", viewingReportItem.question], ["答え", viewingReportItem.answer]].filter(([, value]) => value).map(([label, value]) => `${label}\n${value}`).join("\n\n")
    : "";
  const viewingDate = viewingReportEntry?.date || reportDate;
  const viewingPeers = viewingReportEntry ? state.reports.filter((report) => report.date === viewingDate).flatMap((report) => {
    const items = viewingReportEntry.type === "learning" ? report.learnedItems : viewingReportEntry.type === "review" ? report.reviewItems : viewingReportEntry.type === "doubts" ? report.doubtItems : report.mistakeItems;
    return items.map((item, index) => ({ type: viewingReportEntry.type, index, date: report.date, item: item as ReportViewItem }));
  }).filter((entry) => viewingReportEntry.type === "review" ? Boolean(entry.item.cue || entry.item.text) : viewingReportEntry.type === "doubts" || viewingReportEntry.type === "mistakes" ? Boolean(entry.item.question || entry.item.answer) : Boolean(entry.item.title || entry.item.text)).sort((left, right) => `${right.date}-${right.item.createdAt || ""}`.localeCompare(`${left.date}-${left.item.createdAt || ""}`)) : [];
  const viewingPeerIndex = viewingReportEntry ? viewingPeers.findIndex((entry) => entry.date === viewingDate && entry.index === viewingReportEntry.index) : -1;
  const moveViewingReport = (offset: number) => { const next = viewingPeers[viewingPeerIndex + offset]; if (next) { setViewingReviewContent(false); setViewingReportEntry(next); } };
  const deleteViewingReport = () => {
    if (!viewingReportEntry) return;
    const entry = viewingReportEntry;
    const targetDate = entry.date || reportDate;
    if (targetDate === reportDate) {
      if (entry.type === "learning") setReportLearnedItems((current) => current.filter((_, index) => index !== entry.index));
      else if (entry.type === "review") setReportReviewItems((current) => current.filter((_, index) => index !== entry.index));
      else if (entry.type === "doubts") setReportDoubtItems((current) => current.filter((_, index) => index !== entry.index));
      else setReportMistakeItems((current) => current.filter((_, index) => index !== entry.index));
    }
    setState((current) => ({ ...current, reports: current.reports.map((report) => report.date !== targetDate ? report : entry.type === "learning" ? { ...report, learnedItems: report.learnedItems.filter((_, index) => index !== entry.index) } : entry.type === "review" ? { ...report, reviewItems: report.reviewItems.filter((_, index) => index !== entry.index) } : entry.type === "doubts" ? { ...report, doubtItems: report.doubtItems.filter((_, index) => index !== entry.index) } : { ...report, mistakeItems: report.mistakeItems.filter((_, index) => index !== entry.index) }) }));
    setViewingReportEntry(null);
  };
  const editingSubject = editingLearning?.subject || editingReview?.subject || editingDoubt?.subject || editingMistake?.subject || (section === "units" ? selectedUnit?.subject : "") || "";
  const editingUnitId = editingLearning?.unitId || editingReview?.unitId || editingDoubt?.unitId || editingMistake?.unitId || modalUnitId || (section === "units" ? selectedUnitId : "");
  const editingMaterial = editingMistake?.material || "";
  const editingPage = editingMistake?.page || "";
  const dailyLectureTabs = reportLearnedItems.reduce<Array<{ id: string; label: string; completed: boolean; hasLecture: boolean }>>((tabs, item) => {
    if (!item.lectureId) return tabs;
    const lecture = state.lectures.find((value) => value.id === item.lectureId);
    const completed = item.completed === true || Boolean(lecture?.completedDates.includes(reportDate));
    const existing = tabs.find((tab) => tab.id === item.lectureId);
    if (existing) {
      existing.completed ||= completed;
      existing.hasLecture ||= item.kind !== "unit";
    } else {
      tabs.push({ id: item.lectureId, label: lecture ? `${lecture.subject} ${lecture.name}` : "講義", completed, hasLecture: item.kind !== "unit" });
    }
    return tabs;
  }, []);
  const completeDailyLecture = (lectureId: string) => {
    setReportLearnedItems((current) => {
      const index = current.findIndex((item) => item.lectureId === lectureId && item.kind !== "unit");
      return index < 0 ? current : current.map((item, itemIndex) => itemIndex === index ? { ...item, completed: true } : item);
    });
  };
  const openDailyLecture = () => {
    const index = reportLearnedItems.findIndex((item) => item.lectureId === selectedDailyLectureId && item.kind !== "unit");
    if (index >= 0) openReportEntry("learning", index);
  };
  for (const item of [...reportReviewItems, ...reportDoubtItems, ...reportMistakeItems]) {
    if (!item.lectureId || dailyLectureTabs.some((tab) => tab.id === item.lectureId)) continue;
    const lecture = state.lectures.find((value) => value.id === item.lectureId);
    dailyLectureTabs.push({ id: item.lectureId, label: lecture ? `${lecture.subject} ${lecture.name}` : "講義", completed: false, hasLecture: false });
  }
  const unitReviewTabId = "unit-reviews";
  const dailyUnitReviewItems = reportReviewItems.flatMap((item, index) => item.unitReview ? [{ item, index }] : []);
  const isUnitReviewTab = selectedDailyLectureId === unitReviewTabId;
  const hasUnlinkedDailyEntries = [...reportLearnedItems, ...reportReviewItems.filter((item) => !item.unitReview), ...reportDoubtItems, ...reportMistakeItems].some((item) => !item.lectureId && ("text" in item && Boolean(item.text) || "cue" in item && Boolean(item.cue) || "question" in item && Boolean(item.question || item.answer)));
  if (hasUnlinkedDailyEntries) dailyLectureTabs.push({ id: "unlinked", label: "未紐付け", completed: false, hasLecture: false });
  const hasDailyLecture = dailyLectureTabs.some((tab) => tab.hasLecture);
  const canAddUnitReview = reportDate === todayDate;
  if (canAddUnitReview || dailyUnitReviewItems.length) dailyLectureTabs.push({ id: unitReviewTabId, label: "単元の復習", completed: false, hasLecture: false });
  const selectedDailyLectureIndex = dailyLectureTabs.findIndex((tab) => tab.id === selectedDailyLectureId);
  const selectedDailyLecture = dailyLectureTabs.find((tab) => tab.id === selectedDailyLectureId && tab.hasLecture);
  const journalLecture = state.lectures.find((lecture) => lecture.id === selectedDailyLecture?.id);
  const journalUnits = state.units.filter((unit) => unit.subject === journalLecture?.subject);
  const journalLectureKey = `${reportDate}:${selectedDailyLectureId}`;
  const addJournalUnitNote = (unitId: string) => {
    if (!journalLecture || !availableJournalUnits.some((unit) => unit.id === unitId)) return;
    const item: ReportLearned = {
      kind: "unit", lectureId: journalLecture.id, subject: journalLecture.subject, unitId,
      text: "", createdAt: new Date().toISOString(),
    };
    setReportLearnedItems((current) => [...current, item]);
    setJournalUnitSelection({ lectureKey: journalLectureKey, unitId });
    setReportDetailTab("learning");
    setJournalUnitPickerKey(null);
  };
  const addJournalReview = (fields: ReviewFields) => {
    if (!journalLecture || !selectedJournalUnitId) return;
    const item: ReportReview = { ...fields, lectureId: journalLecture.id, subject: journalLecture.subject, unitId: selectedJournalUnitId, createdAt: new Date().toISOString() };
    setReportReviewItems((current) => [...current, item]);
  };

  const addUnitReview = (fields: ReviewFields, unit?: StudyUnit) => {
    if (!unit) return;
    const registrationDate = date();
    const item: ReportReview = { ...fields, unitReview: true, unitId: unit.id, subject: unit.subject, createdAt: now() };
    if (reportDate === registrationDate) {
      setReportReviewItems((current) => [...current, item]);
      return;
    }
    setState((current) => {
      const report = current.reports.find((entry) => entry.date === registrationDate);
      if (report) return { ...current, reports: current.reports.map((entry) => entry.date === registrationDate ? { ...entry, reviewItems: [...entry.reviewItems, item] } : entry) };
      const newReport: DailyReport = { date: registrationDate, learned: "", learnedItems: [], minutes: 0, hours: 0, reviewItems: [item], doubtItems: [], mistakeItems: [], memo: "" };
      return { ...current, reports: [...current.reports, newReport] };
    });
  };
  const addJournalDoubt = (fields: DoubtFields) => {
    if (!journalLecture || !selectedJournalUnitId) return;
    const item: ReportDoubt = { ...fields, lectureId: journalLecture.id, subject: journalLecture.subject, unitId: selectedJournalUnitId, createdAt: new Date().toISOString() };
    setReportDoubtItems((current) => [...current, item]);
  };

  useEffect(() => {
    if (!dailyLectureTabs.length) {
      if (selectedDailyLectureId) setSelectedDailyLectureId("");
      return;
    }
    if (!dailyLectureTabs.some((tab) => tab.id === selectedDailyLectureId)) setSelectedDailyLectureId(dailyLectureTabs[0].id);
  }, [dailyLectureTabs.map((tab) => tab.id).join("|"), selectedDailyLectureId]);
  const lectureEntries = [
    ...reportLearnedItems.flatMap((item, index) => item.lectureId && item.kind !== "unit" ? [] : [{ type: "learning" as const, item, index, createdAt: item.createdAt || `0-learning-${index}` }]),
    ...reportReviewItems.flatMap((item, index) => item.unitReview ? [] : [{ type: "review" as const, item, index, createdAt: item.createdAt || `0-review-${index}` }]),
    ...reportDoubtItems.map((item, index) => ({ type: "doubts" as const, item, index, createdAt: item.createdAt || `0-doubts-${index}` })),
    ...reportMistakeItems.map((item, index) => ({ type: "mistakes" as const, item, index, createdAt: item.createdAt || `0-mistakes-${index}` })),
  ].filter((entry) => (selectedDailyLectureId === "unlinked" ? !entry.item.lectureId : entry.item.lectureId === selectedDailyLectureId) && (entry.type === "learning" ? Boolean(entry.item.subject || entry.item.title || entry.item.text) : entry.type === "review" ? Boolean(entry.item.createdAt || entry.item.subject || entry.item.cue || entry.item.text) : entry.type === "doubts" ? Boolean(entry.item.question || entry.item.answer) : Boolean(entry.item.question || entry.item.answer)));
  const journalUnitIds = Array.from(new Set(lectureEntries.map(({ item }) => item.unitId || "")));
  const availableJournalUnits = journalUnits.filter((unit) => !journalUnitIds.includes(unit.id));
  const defaultJournalUnitId = journalUnitIds.find(Boolean) ?? journalUnitIds[0];
  const selectedJournalUnitId = journalUnitSelection?.lectureKey === journalLectureKey && journalUnitIds.includes(journalUnitSelection.unitId)
    ? journalUnitSelection.unitId
    : defaultJournalUnitId;
  useEffect(() => {
    if (section !== "daily") return;
    const url = new URL(window.location.href);
    url.searchParams.set("date", reportDate);
    if (selectedDailyLectureIndex >= 0) {
      url.searchParams.set("lecture", selectedDailyLectureId);
      if (selectedJournalUnitId !== undefined) {
        url.searchParams.set("unit", selectedJournalUnitId);
        url.searchParams.set("entry", reportDetailTab);
      } else {
        url.searchParams.delete("unit");
        url.searchParams.delete("entry");
      }
    } else {
      url.searchParams.delete("lecture");
      url.searchParams.delete("unit");
      url.searchParams.delete("entry");
    }
    if (url.href !== window.location.href) window.history.replaceState(window.history.state, "", url);
  }, [section, reportDate, selectedDailyLectureId, selectedDailyLectureIndex, selectedJournalUnitId, reportDetailTab]);
  const showJournalUnitContent = selectedJournalUnitId !== undefined;
  const canAddJournalEntry = Boolean(journalLecture && selectedJournalUnitId);
  const journalUnitEntries = lectureEntries.filter((entry) => (entry.item.unitId || "") === selectedJournalUnitId);
  const journalEntryCounts = journalUnitEntries.reduce<Record<ReportEntryTab, number>>((counts, entry) => {
    counts[entry.type] += 1;
    return counts;
  }, { learning: 0, review: 0, doubts: 0, mistakes: 0 });
  const dailyEntries = journalUnitEntries
    .filter((entry) => entry.type === reportDetailTab)
    .sort((left, right) => left.type === "review" && right.type === "review"
      ? compareReviewOrder(left.item, right.item) || left.index - right.index
      : right.createdAt.localeCompare(left.createdAt));
  const dailyReviewsByUnit = new Map<string | undefined, typeof dailyUnitReviewItems>();
  for (const entry of dailyUnitReviewItems) {
    const reviews = dailyReviewsByUnit.get(entry.item.unitId) ?? [];
    reviews.push(entry);
    dailyReviewsByUnit.set(entry.item.unitId, reviews);
  }
  for (const reviews of dailyReviewsByUnit.values()) reviews.sort((left, right) => compareReviewOrder(left.item, right.item));
  const orderedDailyUnitReviews = dailyUnitReviewItems.map((entry) => dailyReviewsByUnit.get(entry.item.unitId)?.shift() ?? entry);
  const visibleJournalReviews = isUnitReviewTab ? orderedDailyUnitReviews : dailyEntries.filter((entry) => entry.type === "review");
  const journalReviewOrder = useStudyReviewOrder(visibleJournalReviews.map(({ item, index }) => ({ key: reviewOrderKey(reportDate, index), unitId: item.unitId })), reorderUnitReviews);
  const renderJournalReview = (item: ReportReview, index: number, unitName?: string) => {
    const key = reviewOrderKey(reportDate, index);
    return <JournalReviewItem
      key={`${key}-${item.createdAt || "review"}`}
      item={item}
      levels={state.understandingLevels}
      unitName={unitName}
      orderProps={journalReviewOrder.card(key)}
      dragHandle={journalReviewOrder.handle(key, item.cue || "復習")}
      onSave={(fields) => setReportReviewItems((current) => current.map((review, itemIndex) => itemIndex === index ? { ...review, ...fields } : review))}
      onDelete={() => setReportReviewItems((current) => current.filter((_, itemIndex) => itemIndex !== index))}
    />;
  };
  useEffect(() => {
    document.querySelectorAll<HTMLElement>(".study-section-doubts .studyStandaloneRow, .studyUnitDetail.doubts .studyStandaloneRow").forEach((entry) => {
      if (!entry.querySelector(".studyResolvedLabel, .studyUnresolvedLabel")) { const label = document.createElement("span"); label.className = "studyUnresolvedLabel"; label.textContent = "未解決"; entry.append(label); }
    });
  }, [section, unitDetailTab, reportDetailTab, reportDoubtItems, allDoubtItems.length]);
  useEffect(() => {
    if (!reportEntryModal) return;
    document.querySelectorAll<HTMLOptionElement>('select[name="understandingLevelId"] option').forEach((option) => {
      const level = state.understandingLevels.find((item) => item.id === option.value);
      if (level) option.textContent = level.name;
    });
  }, [reportEntryModal, state.understandingLevels]);
  const standaloneFilterBar = (kind: "review" | "doubts" | "problems") => <div className="studyStandaloneFilters">
    <label>科目<select value={standaloneSubjectFilter} onChange={(event) => { setStandaloneSubjectFilter(event.currentTarget.value); setStandaloneUnitFilter("all"); }}><option value="all">すべて</option>{state.subjects.map((subject) => <option key={subject} value={subject}>{subject}</option>)}</select></label>
    <label>単元<select value={standaloneUnitFilter} onChange={(event) => setStandaloneUnitFilter(event.currentTarget.value)}><option value="all">すべて</option>{state.units.filter((unit) => standaloneSubjectFilter === "all" || unit.subject === standaloneSubjectFilter).map((unit) => <option key={unit.id} value={unit.id}>{unit.name}</option>)}</select></label>
    {(kind === "review" || kind === "problems") && <label>理解度<select value={standaloneUnderstandingFilter} onChange={(event) => setStandaloneUnderstandingFilter(event.currentTarget.value)}><option value="all">すべて</option>{state.understandingLevels.map((level) => <option key={level.id} value={level.id}>{level.name}</option>)}</select></label>}
    {kind === "doubts" && <label>解決状況<select value={standaloneResolvedFilter} onChange={(event) => setStandaloneResolvedFilter(event.currentTarget.value)}><option value="all">すべて</option><option value="unresolved">未解決</option><option value="resolved">解決済み</option></select></label>}
    {kind === "problems" && <label>教材<select value={standaloneMaterialFilter} onChange={(event) => setStandaloneMaterialFilter(event.currentTarget.value)}><option value="all">すべて</option>{state.materials.filter((material) => standaloneSubjectFilter === "all" || material.subject === standaloneSubjectFilter).map((material) => <option key={material.id} value={material.name}>{material.name}</option>)}</select></label>}
    <label>並び順<select value={standaloneOrder} onChange={(event) => setStandaloneOrder(event.currentTarget.value as "newest" | "oldest")}><option value="newest">新しい順</option><option value="oldest">古い順</option></select></label>
  </div>;

  const examCountdown = <div className="studyHeaderExam">短答まで <b>{daysUntilShortExam.toLocaleString()}</b> 日</div>;
  const reportDateControls = <div className={`studyReportDateControls${section === "daily" ? " studyReportDateControlsWithCreate" : ""}`}>
    <div className="studyHeaderDateControls">
      <button type="button" onClick={() => moveReportDate(-1)} aria-label="前の日">‹</button>
      <strong>{reportDateTitle}</strong>
      <span>{reportWeekday.slice(0, 1)}</span>
      <label className="studyHeaderCalendar">
        <svg aria-hidden="true" viewBox="0 0 24 24"><path d="M7 3v3M17 3v3M4 9h16M5 5h14a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1Z" /></svg>
        <input type="date" value={reportDate} aria-label="日付を選択" onChange={(event) => { if (event.currentTarget.value) handleReportDateChange(event.currentTarget.value); }} />
      </label>
      <button type="button" onClick={() => moveReportDate(1)} aria-label="次の日">›</button>
    </div>
    {examCountdown}
    {section === "daily" && <div className="studyJournalSideActions">
      <button className="studyScheduledReviewButton" type="button" onClick={() => setReviewPickerOpen(true)}>復習する{pendingReviewCount > 0 && <span aria-label={`${pendingReviewCount}回の未消化復習タイミング`}>{pendingReviewCount > 99 ? "99+" : pendingReviewCount}</span>}</button>
      <section className="studyJournalHours"><label>学習時間<input type="number" min="0" step="0.5" value={reportHours} onChange={(event) => { setReportHours(event.currentTarget.value); setReportSaved(false); }} placeholder="0" /></label><span>h</span></section>
      <div className="studyJournalLectureProgress" aria-label={`${weekLabel}の完了コマ数 ${weeklyCompletedLectures}、目標 ${state.weeklyLectureTarget ?? "未設定"}`}>
        <span>週の完了コマ数</span><strong>{weeklyCompletedLectures}/{state.weeklyLectureTarget ?? "—"}</strong>
      </div>
      <button className="studyCreateLecture" type="button" onClick={() => openReportEntry("learning")}>＋ 講義を作成</button>
    </div>}
  </div>;
  const monthlyReflectionPending = isMonthEnd && !state.reflections.some((item) => item.type === "month" && item.key === monthKey);

  return <main className={`studyShell studyDailyShell study-section-${section}`}>
    <div className="studyLayout">
      <div className="studyMain">
        {saveStatus === "saving" && <small role="status">保存中…</small>}
        {saveStatus === "failed" && <aside className="studyAttentionBar" role="alert">
          <span>学習記録を保存できませんでした。</span>
          <button type="button" onClick={() => setSaveRetry((current) => current + 1)}>再試行</button>
        </aside>}
        {monthlyReflectionPending && <aside className="studyAttentionBar" aria-label="未完了のお知らせ"><a href={`/study?page=reflection&type=month&date=${reportDate}`}>月の振り返りが残っています</a></aside>}
        {section !== "daily" && section !== "reflection" && section !== "drills" && examCountdown}
        {section === "drills" && <StudyDrillsPage drills={state.drills} onChange={(id, changes) => {
          setState((current) => ({ ...current, drills: current.drills.map((item) => item.id === id ? { ...item, ...changes } : item) }));
        }} />}
        {section === "daily" && (
          <section className="studyDaily studyJournal">
            <header className="studyJournalDateHeader"><section className="studyJournalGoals"><label className="monthlyGoal"><span><b aria-hidden="true">⚑</b>{reportDateValue.getMonth() + 1}月の目標</span><InlineEditableText value={state.monthlyGoals[monthKey] || ""} placeholder="目標を設定" ariaLabel="月間目標" onChange={(value) => setState((current) => ({ ...current, monthlyGoals: { ...current.monthlyGoals, [monthKey]: value } }))} />{isMonthEnd && <a className="studyReflectionReminder" href={`/study?page=reflection&type=month&date=${reportDate}`}>振り返り</a>}</label><label className="weeklyGoal"><span>今週の目標 <small>{weekLabel}</small></span><InlineEditableText value={state.weeklyGoals[weekKey] || ""} placeholder="目標を設定" ariaLabel="週間目標" onChange={(value) => setState((current) => ({ ...current, weeklyGoals: { ...current.weeklyGoals, [weekKey]: value } }))} /></label></section></header>
            {reportDateControls}
            {dailyLectureTabs.length > 0 && <section className={`studyCard studyDailyReportForm studyDailyReportSimple${hasDailyLecture || isUnitReviewTab ? " hasLecture" : ""}`}>
              <header className="studyJournalListHeader">
                <JournalLectureTabs lectures={dailyLectureTabs} selectedLectureId={selectedDailyLectureId} onSelectLecture={(id) => { setSelectedDailyLectureId(id); setReportDetailTab("learning"); }} onComplete={completeDailyLecture} onOpenLecture={openDailyLecture} />
              </header>
              <div className="studyJournalLecturePanel" id="study-journal-lecture-panel" role="tabpanel" aria-labelledby={`study-journal-lecture-tab-${selectedDailyLectureIndex}`}>
                {isUnitReviewTab ? <>
                  <JournalCardList key={reportDate} addLabel="単元の復習を追加" reorderable
                    renderForm={canAddUnitReview && state.units.length ? (close) => <JournalReviewForm units={state.units} levels={state.understandingLevels} onCancel={close}
                      onSave={(fields, unit) => { addUnitReview(fields, unit); close(); }} /> : undefined}>
                    {orderedDailyUnitReviews.map(({ item, index }) => renderJournalReview(item, index, [item.subject, getUnitName(item.unitId)].filter(Boolean).join(" / ")))}
                  </JournalCardList>
                  {canAddUnitReview && !state.units.length && <p className="emptyText">復習を追加するには、設定で単元を登録してください。</p>}
                </> : <>
                  {(journalUnitIds.length > 0 || journalLecture) && <div className="studyJournalEntryToolbar">
                    <div className="studyDailyReportTabs studyJournalUnitTabs" role="group" aria-label="講義の単元">
                      {journalUnitIds.map((unitId) => <button key={unitId} className={selectedJournalUnitId === unitId ? "active" : undefined}
                        type="button" aria-pressed={selectedJournalUnitId === unitId}
                        onClick={() => setJournalUnitSelection({ lectureKey: journalLectureKey, unitId })}
                      >{unitId ? getUnitName(unitId) || "単元" : "単元未設定"}</button>)}
                    </div>
                    {journalLecture && availableJournalUnits.length > 0 && <button className="studyJournalCreateEntry" type="button" onClick={() => setJournalUnitPickerKey(journalLectureKey)}>＋ 単元を追加</button>}
                  </div>}
                  {journalUnitPickerKey === journalLectureKey && <JournalUnitPicker units={availableJournalUnits} onAdd={addJournalUnitNote} onClose={() => setJournalUnitPickerKey(null)} />}
                  {showJournalUnitContent && <>
                    <div className="studyJournalEntryToolbar">
                      <div className="studyDailyReportTabs" role="tablist" aria-label="講義の記録" onKeyDown={navigateJournalTabs}>
                        {journalEntryTabs.map((tab) => <button
                          key={tab.type}
                          id={`study-journal-tab-${tab.type}`}
                          className={reportDetailTab === tab.type ? "active" : undefined}
                          type="button"
                          role="tab"
                          aria-selected={reportDetailTab === tab.type}
                          aria-controls="study-journal-entry-panel"
                          tabIndex={reportDetailTab === tab.type ? 0 : -1}
                          onClick={() => setReportDetailTab(tab.type)}
                        >{tab.label}{tab.type !== "learning" && <small className="studyJournalTabCount" aria-label={`${journalEntryCounts[tab.type]}件`}>{journalEntryCounts[tab.type]}</small>}</button>)}
                      </div>
                    </div>
                    <div id="study-journal-entry-panel" role="tabpanel" aria-labelledby={`study-journal-tab-${reportDetailTab}`}>
                      {reportDetailTab === "mistakes" && dailyEntries.length > 0 && <div className="studyJournalEntries">
                        {dailyEntries.map((entry) => entry.type === "mistakes" && <article key={`${entry.type}-${entry.index}`} onDoubleClick={() => setViewingReportEntry({ type: entry.type, index: entry.index })}>
                          <button type="button" aria-label="問題を削除" onClick={() => setReportMistakeItems((current) => current.filter((_, index) => index !== entry.index))}>×</button>
                          <small className="studyJournalEntryType">{reportEntryLabels[entry.type]}</small>
                          {(entry.item.subject || getUnitName(entry.item.unitId)) && <small className="studyJournalEntryMaster">{[entry.item.subject, getUnitName(entry.item.unitId)].filter(Boolean).join(" / ")}</small>}
                            <strong>{entry.item.question}</strong>
                            {entry.item.answer && <p>{entry.item.answer}</p>}
                            {(entry.item.material || entry.item.page || entry.item.reason) && <small>{[entry.item.material, entry.item.page && `${entry.item.page}ページ`, entry.item.reason].filter(Boolean).join(" ・ ")}</small>}
                            {getUnderstandingLabel(entry.item.understandingLevelId) && <span className={`studyUnderstandingLabel level-${entry.item.understandingLevelId || "none"}`}>{getUnderstandingLabel(entry.item.understandingLevelId)}</span>}
                        </article>)}
                      </div>}
                      {reportDetailTab === "mistakes" && canAddJournalEntry && <JournalCardAddButton label="問題を追加"
                        onClick={() => openReportEntry("mistakes", null, selectedDailyLectureId, true, selectedJournalUnitId)} />}
                      {reportDetailTab === "learning" && <div className="studyJournalEntries" key={`${journalLectureKey}:${selectedJournalUnitId}`}>
                        {dailyEntries.map((entry) => entry.type === "learning" && <JournalUnitNote
                          key={`${entry.createdAt}-${entry.index}`}
                          item={entry.item}
                          unitName={getUnitName(entry.item.unitId)}
                          onSave={(value) => setReportLearnedItems((current) => current.map((item, index) => index === entry.index ? { ...item, text: value } : item))}
                          onDelete={() => setReportLearnedItems((current) => current.filter((_, index) => index !== entry.index))}
                        />)}
                      </div>}
                      {reportDetailTab === "review" && <JournalCardList key={`review:${journalLectureKey}:${selectedJournalUnitId}`} addLabel="復習を追加" reorderable
                        renderForm={canAddJournalEntry ? (close) => <JournalReviewForm levels={state.understandingLevels} onCancel={close} onSave={(fields) => { addJournalReview(fields); close(); }} /> : undefined}>
                        {dailyEntries.map((entry) => entry.type === "review" && renderJournalReview(entry.item, entry.index))}
                      </JournalCardList>}
                      {reportDetailTab === "doubts" && <JournalCardList key={`doubts:${journalLectureKey}:${selectedJournalUnitId}`} addLabel="疑問点を追加"
                        renderForm={canAddJournalEntry ? (close) => <JournalDoubtForm onCancel={close} onSave={(fields) => { addJournalDoubt(fields); close(); }} /> : undefined}>
                        {dailyEntries.map((entry) => entry.type === "doubts" && <JournalDoubtItem
                          key={`${entry.createdAt}-${entry.index}`}
                          item={entry.item}
                          onSave={(fields) => setReportDoubtItems((current) => current.map((item, index) => index === entry.index ? { ...item, ...fields } : item))}
                          onDelete={() => setReportDoubtItems((current) => current.filter((_, index) => index !== entry.index))}
                        />)}
                      </JournalCardList>}
                    </div>
                  </>}
                </>}
              </div>
            </section>}
          </section>
        )}

        {section === "reflection" && <section className="studyReflectionPage">
          {reportDateControls}
          <header><div><small>REFLECTION</small><h2>振り返り</h2></div><nav role="tablist" aria-label="振り返りの期間"><button className={reflectionType === "week" ? "active" : undefined} type="button" onClick={() => selectReflectionType("week")}>週</button><button className={reflectionType === "month" ? "active" : undefined} type="button" onClick={() => selectReflectionType("month")}>月</button></nav></header>
          <div className="studyReflectionPeriod"><div><strong>{reflectionType === "week" ? "週の目標" : "月の目標"}</strong><p>{reflectionGoal || "目標は未設定です"}</p></div></div>
          <div className="studyReflectionStats"><article><span>合計学習時間</span><strong>{reflectionHours === 0 ? "0" : reflectionHours.toFixed(1)}<small>h</small></strong></article><article><span>1日の平均学習時間</span><strong>{reflectionAverageHours === 0 ? "0" : reflectionAverageHours.toFixed(1)}<small>h</small></strong></article><article><span>終わらせたコマ数</span><strong>{reflectionLectures}<small>回</small></strong></article></div>
          <details className="studyReflectionCollection" open>
            <summary>講義 <span>{reflectionLectureGroups.size}</span></summary>
            {reflectionLectureGroups.size > 0 ? <div className="studyReflectionLectureList">
              {Array.from(reflectionLectureGroups, ([key, items]) => {
                const first = items[0];
                const title = [first.subject, getLectureName(first.lectureId) || first.title || getUnitName(first.unitId)].filter(Boolean).join(" / ");
                return <details className="studyReflectionLecture" key={key}>
                  <summary><strong>{title || "講義"}</strong><time dateTime={first.date}>{displayDate(first.date)}</time></summary>
                  <div className="studyReflectionLectureNotes">
                    {items.map((item) => <article key={item.itemIndex}>
                      <div className="studyReflectionLectureNoteHeader">
                        <strong>{getUnitName(item.unitId) || item.title || "講義メモ"}</strong>
                        <button type="button" onClick={() => setViewingReportEntry({ type: "learning", index: item.itemIndex, date: item.date, item })}>詳細</button>
                      </div>
                      <div className="studyLectureMarkdownBody"><MarkdownPreview markdown={item.text} /></div>
                    </article>)}
                  </div>
                </details>;
              })}
            </div> : <p className="emptyText">講義データはありません。</p>}
          </details>
          <details className="studyReflectionCollection"><summary>未解決の疑問点 <span>{reflectionDoubts.length}</span></summary>{reflectionDoubts.length ? <div className="studyStandaloneList">{reflectionDoubts.map((item, index) => <article className="studyStandaloneRow" key={`${item.date}-${index}`} tabIndex={0} onClick={() => setViewingReportEntry({ type: "doubts", index: item.itemIndex, date: item.date, item })}><time>{displayDate(item.date)}</time>{(item.subject || getUnitName(item.unitId)) && <small>{[item.subject, getUnitName(item.unitId)].filter(Boolean).join(" / ")}</small>}<strong>Q. {item.question}</strong>{item.answer && <p>A. {item.answer}</p>}<span className="studyUnresolvedLabel">未解決</span></article>)}</div> : <p className="emptyText">未解決の疑問点はありません。</p>}</details>
          <div className="studyReflectionFields"><section className="studyReflectionChallenges"><header><strong>課題と対策</strong><span><b>課題</b><b>対策</b></span></header>{reflection.challengeActions.map((row, index) => <div key={index}><input value={row.challenge} placeholder="課題" aria-label={`課題 ${index + 1}`} onChange={(event) => updateReflection({ challengeActions: reflection.challengeActions.map((item, itemIndex) => itemIndex === index ? { ...item, challenge: event.currentTarget.value } : item) })} /><input value={row.action} placeholder="対策" aria-label={`対策 ${index + 1}`} onChange={(event) => updateReflection({ challengeActions: reflection.challengeActions.map((item, itemIndex) => itemIndex === index ? { ...item, action: event.currentTarget.value } : item) })} />{reflection.challengeActions.length > 1 && <button type="button" onClick={() => updateReflection({ challengeActions: reflection.challengeActions.filter((_, itemIndex) => itemIndex !== index) })} aria-label={`${index + 1}行目を削除`}>×</button>}</div>)}<button type="button" onClick={() => updateReflection({ challengeActions: [...reflection.challengeActions, { challenge: "", action: "" }] })}>＋ 追加</button></section><label>{reflectionType === "week" ? "来週の目標" : "来月の目標"}<input value={reflection.nextGoal} onChange={(event) => updateReflectionNextGoal(event.currentTarget.value)} /></label></div>
        </section>}

        {section === "units" && <section className="studyUnitsPage"><aside className="studyUnitsSidebar"><h2>単元</h2><nav aria-label="科目と単元">{state.subjects.map((subject) => { const expanded = expandedUnitSubjects.includes(subject); const subjectUnits = state.units.filter((unit) => unit.subject === subject); return <div className="studyUnitSubject" key={subject}><button className={expanded ? "expanded" : undefined} type="button" aria-expanded={expanded} onClick={() => setExpandedUnitSubjects((current) => current.includes(subject) ? current.filter((item) => item !== subject) : [...current, subject])}><span>{subject}</span><b aria-hidden="true">›</b></button>{expanded && subjectUnits.length > 0 && <ul>{subjectUnits.map((unit) => <li key={unit.id}><button className={selectedUnitId === unit.id ? "active" : undefined} type="button" onClick={() => { setSelectedUnitId(unit.id); setUnitDetailTab("overview"); }}>{unit.name}</button></li>)}</ul>}</div>; })}</nav></aside><div className="studyUnitsContent">{selectedUnit ? <><header><div><small>{selectedUnit.subject}</small><h2>{selectedUnit.name}</h2></div></header><nav className="studyUnitTabs" role="tablist" aria-label="単元の内容">{([ ["overview", "概要", selectedUnit.summary.trim() ? 1 : 0], ["learning", "学習", unitLearningItems.length], ["review", "復習", unitReviewItems.length], ["doubts", "疑問点", unitDoubtItems.length], ["mistakes", "問題", unitProblemItems.length] ] as const).map(([key, label, count]) => <button className={unitDetailTab === key ? "active" : undefined} type="button" role="tab" aria-selected={unitDetailTab === key} key={key} onClick={() => setUnitDetailTab(key)}>{label}<span>{count}</span></button>)}</nav><div className="studyUnitDetail">{unitDetailTab === "overview" && <textarea className="studyUnitSummary" aria-label={`${selectedUnit.name}の概要`} value={selectedUnit.summary} placeholder="この単元のまとめを入力" onChange={(event) => { const summary = event.currentTarget.value; setState((current) => ({ ...current, units: current.units.map((unit) => unit.id === selectedUnit.id ? { ...unit, summary } : unit) })); }} onInput={(event) => resizeTextarea(event.currentTarget, 220)} ref={(node) => { if (node) resizeTextarea(node, 220); }} />}{unitDetailTab === "learning" && <>{unitLearningItems.length > 0 && <div className="studyStandaloneList">{unitLearningItems.map((item, index) => <article className="studyStandaloneRow" key={`${item.date}-${index}`}><time>{displayDate(item.date)}</time>{item.text && <div className="studyLectureMarkdownBody"><MarkdownPreview markdown={item.text} /></div>}</article>)}</div>}</>}{unitDetailTab === "review" && <>{unitReviewItems.length > 0 && <div className="studyStandaloneList">{unitReviewItems.map((item, index) => <article className="studyStandaloneRow" key={`${item.date}-${index}`}><time>{displayDate(item.date)}</time><p>{item.text}</p></article>)}</div>}<button className="studyJournalEmptyAdd" type="button" onClick={() => openReportEntry("review")}><strong>＋ 追加</strong></button></>}{unitDetailTab === "doubts" && <>{unitDoubtItems.length > 0 && <div className="studyStandaloneList">{unitDoubtItems.map((item, index) => <article className={`studyStandaloneRow${item.resolved ? " resolved" : ""}`} key={`${item.date}-${index}`}><time>{displayDate(item.date)}</time><strong>Q. {item.question}</strong>{item.answer && <p>A. {item.answer}</p>}{item.resolved && <span className="studyResolvedLabel">解決済み</span>}</article>)}</div>}<button className="studyJournalEmptyAdd" type="button" onClick={() => openReportEntry("doubts")}><strong>＋ 追加</strong></button></>}{unitDetailTab === "mistakes" && <>{unitProblemItems.length > 0 && <div className="studyStandaloneList">{unitProblemItems.map((item, index) => <article className="studyStandaloneRow" key={`${item.date}-${index}`}><time>{displayDate(item.date)}</time><strong>{item.question}</strong>{item.answer && <p>{item.answer}</p>}{(item.material || item.page) && <small>{[item.material, item.page && `${item.page}ページ`].filter(Boolean).join(" ・ ")}</small>}</article>)}</div>}<button className="studyJournalEmptyAdd" type="button" onClick={() => openReportEntry("mistakes")}><strong>＋ 追加</strong></button></>}</div></> : <p className="emptyText">サイドバーから単元を選択してください。</p>}</div></section>}

        {section === "lectures" && <section className="studyUnitsPage studyLecturesPage"><aside className="studyUnitsSidebar"><h2>講義</h2><nav aria-label="科目と講義回">{state.subjects.map((subject) => { const expanded = expandedLectureSubjects.includes(subject); const lectures = lecturesWithProgress.filter((lecture) => lecture.subject === subject).sort((left, right) => left.order - right.order); if (!lectures.length) return null; const completed = lectures.filter((lecture) => lecture.completedDates.length > 0).length; return <div className="studyUnitSubject" key={subject}><button className={expanded ? "expanded" : undefined} type="button" aria-expanded={expanded} onClick={() => setExpandedLectureSubjects((current) => current.includes(subject) ? current.filter((item) => item !== subject) : [...current, subject])}><span>{subject}<small>{completed}/{lectures.length}回</small></span><b aria-hidden="true">›</b></button>{expanded && <ul>{lectures.map((lecture) => <li key={lecture.id}><button className={selectedLectureId === lecture.id ? "active" : undefined} type="button" onClick={() => { setSelectedLectureId(lecture.id); setLectureNoteMode("editor"); }}>{lecture.name}{lecture.completedDates.length > 0 && <span>✓</span>}</button></li>)}</ul>}</div>; })}</nav></aside><div className="studyUnitsContent">{selectedLecture ? <><header><div><small>{selectedLecture.subject}</small><h2>{selectedLecture.name}</h2></div><div className="studyLectureHeaderStatus"><strong>{state.lectures.filter((lecture) => lecture.subject === selectedLecture.subject && lecture.completedDates.length > 0).length}/{state.lectures.filter((lecture) => lecture.subject === selectedLecture.subject).length}回</strong><span className={selectedLecture.completedDates.length ? "studyLectureCompleted" : "studyLecturePending"}>{selectedLecture.completedDates.length ? "受講済み" : "未受講"}</span></div></header><div className="studyUnitDetail"><section className="studyLectureNote"><div className="studyJournalMarkdownTabs" role="tablist" aria-label="講義メモの表示切り替え">{reportViewModeOptions.filter(({ mode }) => mode !== "split").map(({ mode, label, icon }) => <button className={lectureNoteMode === mode ? "active" : undefined} type="button" role="tab" aria-selected={lectureNoteMode === mode} aria-label={label} title={label} key={mode} onClick={() => setLectureNoteMode(mode as "editor" | "preview")}>{icon}</button>)}</div>{lectureNoteMode === "editor" ? <textarea className="studyUnitSummary" aria-label={`${selectedLecture.name}のメモ`} value={selectedLecture.note} placeholder="講義メモを入力" onChange={(event) => { const note = event.currentTarget.value; setState((current) => ({ ...current, lectures: current.lectures.map((lecture) => lecture.id === selectedLecture.id ? { ...lecture, note } : lecture) })); }} onInput={(event) => resizeTextarea(event.currentTarget, 260)} ref={(node) => { if (node) resizeTextarea(node, 260); }} /> : <article className="studyUnitSummaryPreview"><MarkdownPreview markdown={selectedLecture.note} /></article>}</section><section className="studyLectureReports"><header><h3>日報で記録した講義</h3><span>{lectureLearningItems.length}件</span></header>{lectureLearningItems.length ? <div className="studyStandaloneList">{lectureLearningItems.map((item, index) => <article className="studyStandaloneRow" key={`${item.date}-${item.createdAt || index}`} onDoubleClick={() => setViewingReportEntry({ type: "learning", index: item.itemIndex, date: item.date, item })}><time>{displayDate(item.date)}</time>{getUnitName(item.unitId) && <small>{selectedLecture.subject} / {getUnitName(item.unitId)}</small>}<div className="studyLectureMarkdownBody"><MarkdownPreview markdown={item.text} /></div></article>)}</div> : <p className="emptyText">この講義回の日報データはありません。</p>}</section></div></> : <p className="emptyText">サイドバーから講義回を選択してください。</p>}</div></section>}

        {(section === "review" || section === "problems") && (
          <>
            {view === "list" && section === "review" && <section className="studyStandalonePage"><header><h2>復習</h2><span>{allReviewItems.length}件</span></header>{standaloneFilterBar("review")}{allReviewItems.length > 0 && <div className="studyStandaloneList">{allReviewItems.map((item, index) => <article className={`studyStandaloneRow ${reviewContentClass(item)}`} key={`${item.date}-${item.createdAt || index}`} onDoubleClick={() => { setViewingReviewContent(false); setViewingReportEntry({ type: "review", index: item.itemIndex, date: item.date, item }); }}><time>{displayDate(item.date)}</time>{(item.subject || getUnitName(item.unitId)) && <small>{[item.subject, getUnitName(item.unitId)].filter(Boolean).join(" / ")}</small>}<strong>{item.cue || "復習内容を思い出す"}</strong>{getUnderstandingLabel(item.understandingLevelId) && <span className={`studyUnderstandingLabel level-${item.understandingLevelId || "none"}`}>{getUnderstandingLabel(item.understandingLevelId)}</span>}</article>)}</div>}<button className="studyJournalEmptyAdd" type="button" onClick={() => openReportEntry("review")}><strong>＋ 追加</strong></button></section>}
            {view === "list" && section === "problems" && <section className="studyStandalonePage"><header><h2>問題</h2><span>{allProblemItems.length}件</span></header>{standaloneFilterBar("problems")}{allProblemItems.length > 0 && <div className="studyStandaloneList">{allProblemItems.map((item, index) => <article className="studyStandaloneRow" key={`${item.date}-${index}`} onDoubleClick={() => setViewingReportEntry({ type: "mistakes", index: item.itemIndex, date: item.date, item })}><time>{displayDate(item.date)}</time>{(item.subject || getUnitName(item.unitId)) && <small>{[item.subject, getUnitName(item.unitId)].filter(Boolean).join(" / ")}</small>}<strong>{item.question}</strong>{item.answer && <p>{item.answer}</p>}{(item.material || item.page || item.reason) && <small>{[item.material, item.page && `${item.page}ページ`, item.reason].filter(Boolean).join(" ・ ")}</small>}{getUnderstandingLabel(item.understandingLevelId) && <span className={`studyUnderstandingLabel level-${item.understandingLevelId || "none"}`}>{getUnderstandingLabel(item.understandingLevelId)}</span>}</article>)}</div>}<button className="studyJournalEmptyAdd" type="button" onClick={() => openReportEntry("mistakes")}><strong>＋ 追加</strong></button></section>}
            {view === "add" && <form className="studyCard studyAddForm" onSubmit={addCard}><h2>問題を追加</h2><label>カテゴリー<select name="category" defaultValue={category === "すべて" ? state.categories[0] : category}>{state.categories.map((item) => <option key={item} value={item}>{item}</option>)}</select></label><label>問題・論点名<input name="question" required /></label><div className="studyAnswerInput"><div className="studyReviewAnswerHeading"><strong>解答・要点</strong><div><button className={answerMode === "text" ? "active" : undefined} type="button" onClick={() => setAnswerMode("text")}>記述</button><button className={answerMode === "journal" ? "active" : undefined} type="button" onClick={() => setAnswerMode("journal")}>仕訳</button></div></div>{answerMode === "text" ? <textarea name="answer" /> : <JournalEditor rows={answerJournalRows} onChange={setAnswerJournalRows} />}</div><label>解き方・注意点<textarea name="notes" /></label><div className="studyReferenceFields"><label>教材<input name="material" /></label><label>ページ<input name="page" inputMode="numeric" /></label><label>問題番号<input name="problemNumber" /></label></div><button>追加して今日復習する</button></form>}
            {view === "settings" && <section className="studySettingsPage"><aside className="studySettingsSidebar">{([ ["frequency", "復習の頻度"], ["tasks", "デフォルトタスク"], ["subjects", "科目"], ["units", "単元"], ["materials", "教材"], ["levels", "理解度"], ["reasons", "間違えた理由"], ["drills", "答練"] ] as const).map(([key, label]) => <button className={studySettingsTab === key ? "active" : undefined} type="button" key={key} onClick={() => setStudySettingsTab(key)}>{label}</button>)}</aside><div className="studySettingsContent">{studySettingsTab === "frequency" ? <><div className="studySettingsHeading"><h2>復習の頻度</h2></div><div className="studyReviewTimes"><label>朝の時間<input type="time" value={state.reviewMorningTime} onChange={(event) => { const value = event.currentTarget.value; setState((current) => ({ ...current, reviewMorningTime: value })); }} /></label><label>夜の時間<input type="time" value={state.reviewEveningTime} onChange={(event) => { const value = event.currentTarget.value; setState((current) => ({ ...current, reviewEveningTime: value })); }} /></label></div><div className="studyIntervalList"><header><span>タイミング</span><span>朝</span><span>夜</span></header>{state.reviewSchedules.map((schedule) => <div key={schedule.day}><strong>{intervalLabel(schedule.day)}</strong><label><input type="checkbox" aria-label={`${intervalLabel(schedule.day)}の朝`} checked={schedule.morning} onChange={(event) => { const checked = event.currentTarget.checked; setState((current) => { const reviewSchedules = current.reviewSchedules.map((item) => item.day === schedule.day ? { ...item, morning: checked } : item); return { ...current, reviewSchedules, intervals: reviewSchedules.filter((item) => item.morning || item.evening).map((item) => item.day) }; }); }} /></label><label><input type="checkbox" aria-label={`${intervalLabel(schedule.day)}の夜`} checked={schedule.evening} onChange={(event) => { const checked = event.currentTarget.checked; setState((current) => { const reviewSchedules = current.reviewSchedules.map((item) => item.day === schedule.day ? { ...item, evening: checked } : item); return { ...current, reviewSchedules, intervals: reviewSchedules.filter((item) => item.morning || item.evening).map((item) => item.day) }; }); }} /></label></div>)}</div></> : studySettingsTab === "drills" ? <StudyDrillMaster
              drills={state.drills}
              subjects={state.subjects}
              onAdd={(items) => setState((current) => ({ ...current, drills: [...current.drills, ...items] }))}
              onSave={(item) => setState((current) => ({
                ...current,
                drills: current.drills.map((existing) => existing.id === item.id ? item : existing),
              }))}
              onRemove={(id) => setState((current) => ({ ...current, drills: current.drills.filter((item) => item.id !== id) }))}
            /> : <StudyMasterSettings state={state} section={studySettingsTab} update={(value) => setState(value)} />}</div></section>}
          </>
        )}

        {section === "doubts" && <section className="studyStandalonePage"><header><h2>疑問点</h2><span>{allDoubtItems.length}件</span></header>{standaloneFilterBar("doubts")}{allDoubtItems.length > 0 && <div className="studyStandaloneList">{allDoubtItems.map((item, index) => <article className={`studyStandaloneRow${item.resolved ? " resolved" : ""}`} key={`${item.date}-${index}`} onDoubleClick={() => setViewingReportEntry({ type: "doubts", index: item.itemIndex, date: item.date, item })}><time>{displayDate(item.date)}</time>{(item.subject || getUnitName(item.unitId)) && <small>{[item.subject, getUnitName(item.unitId)].filter(Boolean).join(" / ")}</small>}<strong>Q. {item.question}</strong>{item.answer && <p>A. {item.answer}</p>}{item.resolved && <span className="studyResolvedLabel">解決済み</span>}</article>)}</div>}<button className="studyJournalEmptyAdd" type="button" onClick={() => openReportEntry("doubts")}><strong>＋ 追加</strong></button></section>}
      </div>
    </div>

    <StudyReflectionNavPortal active={section === "reflection"} />
    <StudyLectureNavPortal active={section === "lectures"} />
    {reviewPickerOpen && <ScheduledReviewPicker sessions={reviewSessions} onCreate={() => { setReviewPickerOpen(false); setEveningReviewCreateOpen(true); }} onClose={() => setReviewPickerOpen(false)} onSelect={(session) => { setReviewSessionDate(session.date); setReviewSessionSlot(session.slot); setReviewPickerOpen(false); }} />}
    {eveningReviewCreateOpen && <EveningReviewCreateModal units={state.units} levels={state.understandingLevels} onSave={addUnitReview} onClose={() => setEveningReviewCreateOpen(false)} />}
    {reviewSessionSlot && reviewSessionDate && <ScheduledReviewWizard sessionDate={reviewSessionDate} slot={reviewSessionSlot} recall={reviewSessionRecall} lectures={reviewSessionLectures} entries={dueReviewItems} getUnitName={getUnitName} getLectureName={getLectureName} getUnitNotes={getReviewUnitNotes} onRecallChange={(value) => setState((current) => ({ ...current, reviewRecalls: { ...current.reviewRecalls, [reviewSessionKey]: value } }))} onComplete={(entry, keys) => updateScheduledReview(entry, keys, true)} onUncomplete={(entry, keys) => updateScheduledReview(entry, keys, false)} onClose={() => { setReviewSessionSlot(null); setReviewSessionDate(""); }} />}
    {section === "units" && selectedUnit && <UnitDetailPortal tab={unitDetailTab} unit={selectedUnit} summary={selectedUnit.summary} onReorder={reorderUnitReviews} items={(unitDetailTab === "learning" ? unitLearningItems : unitDetailTab === "review" ? unitReviewItems : unitDetailTab === "doubts" ? unitDoubtItems : unitDetailTab === "mistakes" ? unitProblemItems : []) as UnitReportListItem[]} levels={state.understandingLevels} onSummaryChange={(summary) => setState((current) => ({ ...current, units: current.units.map((unit) => unit.id === selectedUnit.id ? { ...unit, summary } : unit) }))} onAdd={openReportEntry} onOpen={(type, item) => { setViewingReviewContent(false); setViewingReportEntry({ type, index: item.itemIndex, date: item.date, item }); }} />}
    {viewingReportEntry && viewingReportItem && <ReportViewCopyPortal text={viewingReportCopyText} />}
    {viewingReportEntry && viewingReportItem && <ReportViewEditPortal onEdit={() => { const entry = viewingReportEntry; if (entry.date) handleReportDateChange(entry.date); setModalSubject(viewingReportItem.subject || ""); setModalMistakeReason(viewingReportItem.reason || ""); setModalMistakeReasonDetail(viewingReportItem.reasonDetail || ""); setProblemAnswerMode(viewingReportItem.answerMode === "journal" ? "journal" : "text"); setProblemAnswerJournalRows(viewingReportItem.answerJournalRows?.length ? viewingReportItem.answerJournalRows : [emptyJournalRow()]); setViewingReportEntry(null); setReportEntryModal(entry.type); setReportEntryIndex(entry.index); }} />}
    {viewingReportEntry && viewingReportItem && <ReportViewDeletePortal onDelete={deleteViewingReport} />}
    {viewingReportEntry && viewingReportItem && <ReportViewNavigationPortal canPrevious={viewingPeerIndex > 0} canNext={viewingPeerIndex >= 0 && viewingPeerIndex < viewingPeers.length - 1} onPrevious={() => moveViewingReport(-1)} onNext={() => moveViewingReport(1)} />}
    {viewingReportEntry && viewingReportItem && <ReportViewStatusPortal type={viewingReportEntry.type} item={viewingReportItem} understanding={getUnderstandingLabel(viewingReportItem.understandingLevelId)} />}
    {viewingReportEntry?.type === "review" && viewingReportItem && hasReviewContent(viewingReportItem) && <ReviewTimingPortal item={viewingReportItem as ReportReview} registeredDate={viewingReportEntry.date || reportDate} schedules={state.reviewSchedules} />}
    {view === "settings" && <><RulesSettingsTabPortal active={studySettingsTab === "rules"} onClick={() => setStudySettingsTab("rules")} /><CalendarSettingsTabPortal active={studySettingsTab === "calendar"} onClick={() => setStudySettingsTab("calendar")} /><LectureSettingsTabPortal active={studySettingsTab === "lectures"} onClick={() => setStudySettingsTab("lectures")} /></>}
    {viewingReportEntry && viewingReportItem && <div className="studyAnswerModalBackdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setViewingReportEntry(null); }}><section className="studyReportViewModal" role="dialog" aria-modal="true"><header><div><small>{viewingReportEntry.type === "learning" && viewingReportItem.kind === "unit" ? "単元" : reportEntryLabels[viewingReportEntry.type]}</small><h2>{viewingReportEntry.type === "learning" ? viewingReportItem.kind === "unit" ? getUnitName(viewingReportItem.unitId) || "単元" : viewingReportItem.title || "学習内容" : viewingReportEntry.type === "review" ? "復習" : viewingReportItem.question}</h2></div><button type="button" onClick={() => setViewingReportEntry(null)} aria-label="閉じる">×</button></header>{(viewingReportItem.subject || getUnitName(viewingReportItem.unitId)) && <small className="studyJournalEntryMaster">{[viewingReportItem.subject, getUnitName(viewingReportItem.unitId)].filter(Boolean).join(" / ")}</small>}<div className="studyReportViewBody">{viewingReportEntry.type === "learning" && viewingReportItem.text && <div className="studyLectureMarkdownBody studyLectureMarkdownView"><MarkdownPreview markdown={viewingReportItem.text} /></div>}{viewingReportEntry.type === "review" && <button className="studyReviewReveal" type="button" onClick={() => setViewingReviewContent((current) => !current)}><strong>{viewingReportItem.cue || "復習内容を思い出す"}</strong><span>{viewingReviewContent ? "隠す" : "内容を表示"}</span>{viewingReviewContent && <p>{viewingReportItem.text}</p>}</button>}{viewingReportEntry.type === "doubts" && <>{viewingReportItem.answer && <p>A. {viewingReportItem.answer}</p>}{viewingReportItem.resolved && <span className="studyResolvedLabel">解決済</span>}</>}{viewingReportEntry.type === "mistakes" && <>{viewingReportItem.answer && <p>{viewingReportItem.answer}</p>}{(viewingReportItem.material || viewingReportItem.page || viewingReportItem.reason) && <small>{[viewingReportItem.material, viewingReportItem.page && `${viewingReportItem.page}ページ`, viewingReportItem.reason, viewingReportItem.reasonDetail].filter(Boolean).join(" ・ ")}</small>}</>}</div><footer><button type="button" onClick={() => { const entry = viewingReportEntry; if (entry.date) handleReportDateChange(entry.date); setModalSubject(viewingReportItem.subject || ""); setModalMistakeReason(viewingReportItem.reason || ""); setModalMistakeReasonDetail(viewingReportItem.reasonDetail || ""); setProblemAnswerMode(viewingReportItem.answerMode === "journal" ? "journal" : "text"); setProblemAnswerJournalRows(viewingReportItem.answerJournalRows?.length ? viewingReportItem.answerJournalRows : [emptyJournalRow()]); setViewingReportEntry(null); setReportEntryModal(entry.type); setReportEntryIndex(entry.index); }}>編集</button></footer></section></div>}
    {reportEntryModal && !isJournalProblemModal && !editingReview?.unitReview && <LectureLearningFieldPortal lectures={state.lectures} subject={modalSubject} lectureId={modalLectureId} required={reportEntryModal === "learning"} locked={Boolean(lockedLectureId)} onLectureChange={setModalLectureId} />}
    {showLearningContent && <LectureContentMarkdownPortal initialValue={editingLearning?.text || ""} />}
    {reportEntryModal === "review" && <ReviewCuePortal defaultValue={editingReview?.cue || ""} />}
    {reportEntryModal === "mistakes" && modalMistakeReason === "ケアレスミス" && <MistakeDetailPortal value={modalMistakeReasonDetail} onChange={setModalMistakeReasonDetail} />}
    {reportEntryModal && <div className="studyAnswerModalBackdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) { setReportEntryModal(null); setReportEntryIndex(null); } }}><form className="studyReportEntryModal" onSubmit={addReportEntry}><header><h2>{isUnitEntry ? "単元" : reportEntryLabels[reportEntryModal]}を{reportEntryIndex === null ? "追加" : "編集"}</h2><button type="button" onClick={() => { setReportEntryModal(null); setReportEntryIndex(null); }} aria-label="閉じる">×</button></header>{isJournalProblemModal ? <>
      <input type="hidden" name="subject" value={modalSubject} />
      <input type="hidden" name="lectureId" value={modalLectureId} />
      <input type="hidden" name="unitId" value={editingMistake?.unitId || lockedUnitId} />
    </> : <div className="studyReportMasterFields"><label>科目{lockedLectureId ? <><input type="hidden" name="subject" value={modalSubject} /><input readOnly value={modalSubject} /></> : <select name="subject" value={modalSubject} onChange={(event) => setModalSubject(event.currentTarget.value)}><option value="">科目を選択</option>{state.subjects.map((subject) => <option key={subject} value={subject}>{subject}</option>)}</select>}</label>{(reportEntryModal !== "learning" || isUnitEntry) && <label>単元{lockedUnitId ? <><input type="hidden" name="unitId" value={lockedUnitId} /><input readOnly value={getUnitName(lockedUnitId)} /></> : <select name="unitId" required={isUnitEntry} defaultValue={editingUnitId} key={`${modalSubject}-${editingUnitId}`}><option value="">単元を選択</option>{state.units.filter((unit) => unit.subject === modalSubject).map((unit) => <option key={unit.id} value={unit.id}>{unit.name}</option>)}</select>}</label>}</div>}{reportEntryModal === "learning" && !isUnitEntry && <label>受講日<input type="date" name="lectureDate" defaultValue={reportDate} required /></label>}{showLearningContent && <label>内容<textarea name="text" defaultValue={editingLearning?.text || ""} onInput={(event) => resizeTextarea(event.currentTarget, 64)} /></label>}{reportEntryModal === "review" && <><label>理解度<select name="understandingLevelId" defaultValue={editingReview?.understandingLevelId || ""}><option value="">理解度を選択</option>{reportEntryLevels.map((level) => <option key={level.id} value={level.id}>{level.level}：{level.name}</option>)}</select></label><label>復習内容<textarea name="text" defaultValue={editingReview?.text || ""} required autoFocus onInput={(event) => resizeTextarea(event.currentTarget, 64)} /></label></>}{reportEntryModal === "doubts" && <><label>疑問点<textarea name="question" defaultValue={editingDoubt?.question || ""} required autoFocus onInput={(event) => resizeTextarea(event.currentTarget, 64)} /></label><label>答え<textarea name="answer" defaultValue={editingDoubt?.answer || ""} onInput={(event) => resizeTextarea(event.currentTarget, 64)} /></label><label className="studyReportResolved"><input type="checkbox" name="resolved" defaultChecked={editingDoubt?.resolved || false} />解決済</label></>}{reportEntryModal === "mistakes" && <><div className="studyReportProblemReference"><label>教材<select name="material" defaultValue={editingMaterial} key={`${modalSubject}-${editingMaterial}`}><option value="">教材を選択</option>{state.materials.filter((material) => material.subject === modalSubject).map((material) => <option key={material.id} value={material.name}>{material.name}</option>)}</select></label><label>ページ数<input name="page" inputMode="numeric" defaultValue={editingPage} placeholder="例：120" /></label></div><div className="studyReportProblemReference"><label>間違えた理由<select name="reason" defaultValue={editingMistake?.reason || ""}><option value="">理由を選択</option>{state.mistakeReasons.map((reason) => <option key={reason} value={reason}>{reason}</option>)}</select></label><label>理解度<select name="understandingLevelId" defaultValue={editingMistake?.understandingLevelId || ""}><option value="">理解度を選択</option>{reportEntryLevels.map((level) => <option key={level.id} value={level.id}>{level.level}：{level.name}</option>)}</select></label></div><label>問題<textarea name="question" defaultValue={editingMistake?.question || ""} required autoFocus onInput={(event) => resizeTextarea(event.currentTarget, 64)} /></label><div className="studyAnswerInput"><div className="studyReviewAnswerHeading"><strong>答え</strong><div><button className={problemAnswerMode === "text" ? "active" : undefined} type="button" onClick={() => setProblemAnswerMode("text")}>記述</button><button className={problemAnswerMode === "journal" ? "active" : undefined} type="button" onClick={() => setProblemAnswerMode("journal")}>仕訳</button></div></div>{problemAnswerMode === "text" ? <textarea name="answer" defaultValue={editingMistake?.answer || ""} onInput={(event) => resizeTextarea(event.currentTarget, 64)} /> : <JournalEditor rows={problemAnswerJournalRows} onChange={setProblemAnswerJournalRows} />}</div></>}<div className="studyReportModalActions">{section === "daily" && editingLearning?.lectureId && !isUnitEntry && <button className="studyLectureEditDelete" type="button" onClick={() => {
      setReportLearnedItems((current) => current.filter((_, index) => index !== reportEntryIndex));
      setReportEntryModal(null);
      setReportEntryIndex(null);
    }}>講義を削除</button>}<button type="button" onClick={() => { setReportEntryModal(null); setReportEntryIndex(null); }}>キャンセル</button><button type="submit">{reportEntryModal === "learning" ? "保存" : reportEntryIndex === null ? "登録" : "保存"}</button></div></form></div>}
    {editingCard && <div className="studyAnswerModalBackdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setEditingCardId(null); }}><section className="studyAnswerModal studyEditModal" role="dialog" aria-modal="true" aria-labelledby={`study-edit-${editingCard.id}`}><div className="studyModalHeading"><h2 id={`study-edit-${editingCard.id}`}>問題を編集</h2><button type="button" onClick={() => setEditingCardId(null)} aria-label="閉じる">×</button></div><form className="studyAddForm" onSubmit={(event) => editCard(event, editingCard.id)}><label>カテゴリー<select name="category" defaultValue={editingCard.category}>{state.categories.map((name) => <option key={name} value={name}>{name}</option>)}</select></label><label>問題・論点名<input name="question" defaultValue={editingCard.question} required /></label><div className="studyAnswerInput"><div className="studyReviewAnswerHeading"><strong>解答・要点</strong><div><button className={editAnswerMode === "text" ? "active" : undefined} type="button" onClick={() => setEditAnswerMode("text")}>記述</button><button className={editAnswerMode === "journal" ? "active" : undefined} type="button" onClick={() => setEditAnswerMode("journal")}>仕訳</button></div></div>{editAnswerMode === "text" ? <textarea name="answer" defaultValue={editingCard.answer} ref={(node) => { if (node) resizeTextarea(node); }} onInput={(event) => resizeTextarea(event.currentTarget)} /> : <JournalEditor rows={editAnswerJournalRows} onChange={setEditAnswerJournalRows} />}</div><label>解き方・注意点<textarea name="notes" defaultValue={editingCard.notes} ref={(node) => { if (node) resizeTextarea(node); }} onInput={(event) => resizeTextarea(event.currentTarget)} /></label><div className="studyReferenceFields"><label>教材<input name="material" defaultValue={editingCard.material} /></label><label>ページ<input name="page" inputMode="numeric" defaultValue={editingCard.page} /></label><label>問題番号<input name="problemNumber" defaultValue={editingCard.problemNumber} /></label></div><div className="studyEditActions"><button type="button" onClick={() => setEditingCardId(null)}>キャンセル</button><button type="submit">保存</button></div></form></section></div>}
    {openAnswerCard && <div className="studyAnswerModalBackdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setOpenAnswerCardId(null); }}><section className="studyAnswerModal" role="dialog" aria-modal="true" aria-labelledby={`study-answer-${openAnswerCard.id}`}><header><div><span>{openAnswerCard.category}</span><h2 id={`study-answer-${openAnswerCard.id}`}>{openAnswerCard.question}</h2>{openAnswerCard.source && <small>{openAnswerCard.source}</small>}</div><button type="button" onClick={() => setOpenAnswerCardId(null)} aria-label="閉じる">×</button></header><div className="studyReviewAnswerHeading"><strong>今回の回答</strong><div><button className={reviewAnswerMode === "text" ? "active" : undefined} type="button" onClick={() => setReviewAnswerMode("text")}>記述</button><button className={reviewAnswerMode === "journal" ? "active" : undefined} type="button" onClick={() => setReviewAnswerMode("journal")}>仕訳</button></div></div>{reviewAnswerMode === "text" ? <label className="studyReviewAnswer"><textarea value={reviewAnswer} onChange={(event) => setReviewAnswer(event.currentTarget.value)} onInput={(event) => resizeTextarea(event.currentTarget)} placeholder="自分の答えを入力" autoFocus /></label> : <div className="studyJournalForm">{journalRows.map((row) => <div className="studyJournalRow" key={row.id}><div><span>借方</span><input value={row.debitAccount} onChange={(event) => updateJournalRow(row.id, { debitAccount: event.currentTarget.value })} placeholder="勘定科目" /><input type="number" min="0" value={row.debitAmount} onChange={(event) => updateJournalRow(row.id, { debitAmount: event.currentTarget.value })} placeholder="金額" /></div><div><span>貸方</span><input value={row.creditAccount} onChange={(event) => updateJournalRow(row.id, { creditAccount: event.currentTarget.value })} placeholder="勘定科目" /><input type="number" min="0" value={row.creditAmount} onChange={(event) => updateJournalRow(row.id, { creditAmount: event.currentTarget.value })} placeholder="金額" /></div>{journalRows.length > 1 && <button type="button" onClick={() => setJournalRows((current) => current.filter((item) => item.id !== row.id))} aria-label="仕訳行を削除">×</button>}</div>)}<button type="button" onClick={() => setJournalRows((current) => [...current, { id: `journal-${Date.now()}`, debitAccount: "", debitAmount: "", creditAccount: "", creditAmount: "" }])}>＋ 勘定科目を追加</button></div>}{!showReferenceAnswer ? <button className="studyCheckAnswer" type="button" disabled={!currentReviewAnswer} onClick={() => setShowReferenceAnswer(true)}>解答を確認</button> : <><div className="studyAnswerModalBody">{openAnswerCard.answer.trim() && <section className="studyAnswerSection"><h3>解答・要点</h3><p>{openAnswerCard.answer}</p></section>}{openAnswerCard.notes.trim() && <section className="studyAnswerSection"><h3>解き方・注意点</h3><p>{openAnswerCard.notes}</p></section>}{!openAnswerCard.answer.trim() && !openAnswerCard.notes.trim() && <p className="emptyText">解答・注意点は未入力です。</p>}</div><div className="studyLevelButtons"><button type="button" onClick={() => review(openAnswerCard.id, 0)}>要復習</button><button type="button" onClick={() => review(openAnswerCard.id, 1)}>理解中</button><button type="button" onClick={() => review(openAnswerCard.id, 2)}>定着</button></div></>}{openAnswerCard.reviewAttempts.length > 0 && <details className="studyAttemptHistory"><summary>過去の回答 {openAnswerCard.reviewAttempts.length}件</summary><div>{[...openAnswerCard.reviewAttempts].reverse().map((attempt) => <article key={`${attempt.answeredAt}-${attempt.answer}`}><small>{displayDateTime(attempt.answeredAt)}</small><p>{attempt.answer}</p></article>)}</div></details>}</section></div>}
  </main>;
}
