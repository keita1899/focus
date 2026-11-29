"use client";

import { FormEvent, KeyboardEvent as ReactKeyboardEvent, ReactElement, useEffect, useMemo, useRef, useState } from "react";
import {
  ChecklistItem,
  MarkdownPreview,
  normalizeOrderedListAfterDeletion,
  normalizeOrderedListAt,
} from "./MarkdownMemoClient";

type Level = 0 | 1 | 2;
type ReviewAttempt = { answeredAt: string; answer: string };
type JournalRow = { id: string; debitAccount: string; debitAmount: string; creditAccount: string; creditAmount: string };
type Card = { id: string; question: string; answer: string; answerMode: "text" | "journal"; answerJournalRows: JournalRow[]; notes: string; source: string; material: string; page: string; problemNumber: string; category: string; dueDate: string; level: Level; lastReviewed?: string; createdAt: string; reviewAttempts: ReviewAttempt[] };
type Doubt = { id: string; text: string; createdAt: string };
type DailyReport = { date: string; learned: string; minutes: number };
type State = { intervals: number[]; categories: string[]; cards: Card[]; doubts: Doubt[]; reports: DailyReport[] };
type SortOrder = "newest" | "oldest";
type LevelFilter = "all" | "0" | "1" | "2";
type DailyTab = "report" | "review" | "doubts";
type ReportViewMode = "editor" | "preview" | "split";

const defaultCategories = ["未分類"];
const defaults: State = { intervals: [0, 1, 3, 7, 30], categories: defaultCategories, cards: [], doubts: [], reports: [] };
const choices = [0, 1, 3, 7, 30];
const levelLabels: Record<Level, string> = { 0: "要復習", 1: "理解中", 2: "定着" };
const intervalLabel = (value: number) => value === 0 ? "当日" : value === 1 ? "翌日" : value === 3 ? "3日後" : value === 7 ? "1週間後" : "1か月後";
const date = (offset = 0) => { const value = new Date(); value.setDate(value.getDate() + offset); return value.toISOString().slice(0, 10); };
const now = () => new Date().toISOString();
const displayDate = (value: string) => new Intl.DateTimeFormat("ja-JP", { year: "numeric", month: "short", day: "numeric" }).format(new Date(value));
const displayDateTime = (value: string) => new Intl.DateTimeFormat("ja-JP", { year: "numeric", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" }).format(new Date(value));
const resizeTextarea = (target: HTMLTextAreaElement, minHeight = 0) => {
  target.style.height = "auto";
  target.style.height = `${Math.max(minHeight, target.scrollHeight)}px`;
};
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
  const doubts = Array.isArray(source.doubts) ? source.doubts.filter((item): item is Doubt => Boolean(item) && typeof item.id === "string" && typeof item.text === "string").map((item) => ({ ...item, createdAt: item.createdAt || now() })) : [];
  const reports = Array.isArray(source.reports) ? source.reports.filter((item): item is DailyReport => Boolean(item) && typeof item.date === "string").map((item) => ({ date: item.date.slice(0, 10), learned: typeof item.learned === "string" ? item.learned : "", minutes: typeof item.minutes === "number" && Number.isFinite(item.minutes) ? Math.max(0, item.minutes) : 0 })) : [];
  return {
    intervals: Array.isArray(source.intervals) && source.intervals.length ? source.intervals.filter((item): item is number => typeof item === "number").sort((left, right) => left - right) : defaults.intervals,
    categories: categories.length ? categories : defaultCategories,
    cards,
    doubts,
    reports,
  };
}

function save(value: State) { return fetch("/api/study", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(value), keepalive: true }).catch(() => undefined); }

export default function StudyClient({ initialValue }: { initialValue: unknown }) {
  const [state, setState] = useState(() => normalize(initialValue));
  const [view, setView] = useState<"list" | "add" | "settings">("list");
  const [section, setSection] = useState<"daily" | "review" | "doubts">("daily");
  const [dailyTab, setDailyTab] = useState<DailyTab>("report");
  const [reportDate, setReportDate] = useState(date());
  const initialSelectedReport = state.reports.find((report) => report.date === reportDate);
  const [reportLearned, setReportLearned] = useState(() => initialSelectedReport?.learned || "");
  const [reportMinutes, setReportMinutes] = useState(() => initialSelectedReport?.minutes ? String(initialSelectedReport.minutes) : "");
  const [reportViewMode, setReportViewMode] = useState<ReportViewMode>("split");
  const [reportSaved, setReportSaved] = useState(false);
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

  useEffect(() => { if (!mounted.current) { mounted.current = true; return; } void save(state); }, [state]);
  useEffect(() => {
    const openSettings = () => { setSection("review"); setView("settings"); };
    window.addEventListener("open-study-settings", openSettings);
    return () => window.removeEventListener("open-study-settings", openSettings);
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

  const handleReportDateChange = (nextDate: string) => {
    setReportDate(nextDate);
    const nextReport = state.reports.find((report) => report.date === nextDate);
    setReportLearned(nextReport?.learned || "");
    setReportMinutes(nextReport?.minutes ? String(nextReport.minutes) : "");
    setReportSaved(false);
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
    setState((current) => ({ ...current, doubts: [...current.doubts, { id: `doubt-${Date.now()}`, text, createdAt: now() }] }));
    event.currentTarget.reset();
  };

  const saveReport = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const report: DailyReport = { date: reportDate, learned: reportLearned.trim(), minutes: Math.max(0, Number(reportMinutes) || 0) };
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
    setState((current) => ({ ...current, doubts: [...current.doubts, { id: `doubt-${Date.now()}`, text, createdAt: `${reportDate}T12:00:00.000Z` }] }));
    event.currentTarget.reset();
  };

  return <main className="studyShell">
    <header><div><p>公認会計士</p><h1>学習モード</h1></div><div className="studyHeaderActions"><strong>今日の復習 {due.length}件</strong>{section === "review" && <button type="button" onClick={() => setView(view === "add" ? "list" : "add")}>{view === "add" ? "一覧へ戻る" : "＋ 問題を追加"}</button>}</div></header>

    <div className="studyLayout">
      <aside className="studySidebar">
        <nav className="studyNavList" aria-label="学習メニュー">
          <button type="button" className={section === "daily" ? "active" : undefined} onClick={() => { setSection("daily"); setView("list"); }}>日報</button>
          <button type="button" className={section === "review" ? "active" : undefined} onClick={() => { setSection("review"); setView("list"); }}>復習一覧</button>
          <button type="button" className={section === "doubts" ? "active" : undefined} onClick={() => { setSection("doubts"); setView("list"); }}>疑問点一覧</button>
        </nav>

        {section === "review" && (
          <div className="studySidebarCategories">
            <div className="studyCategoryList">
              <button className={category === "すべて" ? "active" : undefined} onClick={() => setCategory("すべて")}>すべて</button>
              {state.categories.map((item) => <div className={`studyCategoryItem${category === item ? " active" : ""}`} key={item}><button type="button" onClick={() => setCategory(item)}>{item}</button><button className="studyCategoryDelete" type="button" onClick={() => removeCategory(item)} aria-label={`${item}を削除`}>×</button></div>)}
            </div>
            <form className="studyCategoryForm" onSubmit={addCategory}><div><input id="new-study-category" value={newCategory} onChange={(event) => setNewCategory(event.currentTarget.value)} placeholder="カテゴリー名" aria-label="新しいカテゴリー名" /><button type="submit" aria-label="カテゴリーを追加">＋</button></div></form>
          </div>
        )}
      </aside>

      <div className="studyMain">
        {section === "daily" && (
          <section className="studyDaily">
            <div className="studyDailyHeading">
              <h2>学習日報</h2>
              <label>日付<input type="date" value={reportDate} onChange={(event) => handleReportDateChange(event.currentTarget.value)} /></label>
            </div>

            <div className="studySectionTabs" role="tablist" aria-label="その日の記録">
              <button type="button" role="tab" aria-selected={dailyTab === "report"} className={dailyTab === "report" ? "active" : undefined} onClick={() => setDailyTab("report")}>日報</button>
              <button type="button" role="tab" aria-selected={dailyTab === "review"} className={dailyTab === "review" ? "active" : undefined} onClick={() => setDailyTab("review")}>復習 ({reportCards.length})</button>
              <button type="button" role="tab" aria-selected={dailyTab === "doubts"} className={dailyTab === "doubts" ? "active" : undefined} onClick={() => setDailyTab("doubts")}>疑問点 ({reportDoubts.length})</button>
            </div>

            {dailyTab === "report" && (
              <form className="studyCard studyDailyReportForm" onSubmit={saveReport}>
                <div className="studyReportToolbar">
                  <span>今日学んだこと</span>
                  <div className="notesViewTabs studyReportViewTabs" role="tablist" aria-label="表示モード">
                    {reportViewModeOptions.map((option) => (
                      <button
                        className={reportViewMode === option.mode ? "active" : ""}
                        type="button"
                        role="tab"
                        aria-label={option.label}
                        aria-selected={reportViewMode === option.mode}
                        key={option.mode}
                        onClick={() => setReportViewMode(option.mode)}
                        title={option.label}
                      >
                        {option.icon}
                      </button>
                    ))}
                  </div>
                </div>

                <div className={`studyReportEditorGrid studyReportEditorGrid-${reportViewMode}`}>
                  {reportViewMode !== "preview" && (
                    <textarea
                      ref={reportTextareaRef}
                      name="learned"
                      aria-label="今日学んだこと"
                      value={reportLearned}
                      placeholder="理解できた論点、気づき、次に意識すること"
                      onKeyDown={handleReportMarkdownKeyDown}
                      onChange={(event) => {
                        resizeTextarea(event.currentTarget, 220);
                        const normalized = normalizeOrderedListAfterDeletion(
                          reportLearned,
                          event.target.value,
                          event.currentTarget.selectionStart,
                        );
                        setReportLearned(normalized.markdown);
                        setReportSaved(false);
                        requestAnimationFrame(() => {
                          event.currentTarget.setSelectionRange(
                            normalized.cursorPosition,
                            normalized.cursorPosition,
                          );
                        });
                      }}
                    />
                  )}
                  {reportViewMode !== "editor" && (
                    <article className="notesPreview studyReportPreview" aria-label="プレビュー">
                      {reportLearned.trim() ? (
                        <MarkdownPreview markdown={reportLearned} onToggleChecklist={toggleReportChecklist} />
                      ) : (
                        <p className="studyReportPreviewPlaceholder">プレビューがここに表示されます</p>
                      )}
                    </article>
                  )}
                </div>

                <div className="studyDailyReportFooter">
                  <label className="studyMinutesLabel">
                    <span>勉強時間（分）</span>
                    <input
                      name="minutes"
                      type="number"
                      min="0"
                      step="5"
                      value={reportMinutes}
                      onChange={(event) => {
                        setReportMinutes(event.currentTarget.value);
                        setReportSaved(false);
                      }}
                      placeholder="例：120"
                    />
                  </label>
                  <div className="studyReportSaveActions">
                    {reportSaved && <span className="studyReportSavedStatus">保存しました</span>}
                    <button className="studyReportSaveButton" type="submit">保存</button>
                  </div>
                </div>
              </form>
            )}

            {dailyTab === "review" && (
              <section className="studyCard studyDailyAdd">
                <div><h3>復習に追加</h3><span>{reportCards.length}件</span></div>
                <form onSubmit={addDailyCard}>
                  <select name="category" aria-label="カテゴリー">{state.categories.map((item) => <option key={item}>{item}</option>)}</select>
                  <input name="question" placeholder="問題・論点名" required />
                  <button type="submit">追加</button>
                </form>
                {reportCards.length === 0 ? (
                  <p className="emptyText">この日に追加された復習はありません。</p>
                ) : (
                  <ul className="studyDailyItemList">
                    {reportCards.map((item) => (
                      <li key={item.id}>
                        <div>
                          <small>{item.category}</small>
                          <span>{item.question}</span>
                        </div>
                        <div className="studyDailyItemActions">
                          <button type="button" onClick={() => openReview(item.id)}>復習</button>
                          <button type="button" className="delete" onClick={() => removeCard(item.id)} aria-label={`${item.question}を削除`}>×</button>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            )}

            {dailyTab === "doubts" && (
              <section className="studyCard studyDailyAdd studyDailyAddDoubt">
                <div><h3>疑問点に追加</h3><span>{reportDoubts.length}件</span></div>
                <form onSubmit={addDailyDoubt}>
                  <input name="doubt" placeholder="わからないこと" required />
                  <button type="submit">追加</button>
                </form>
                {reportDoubts.length === 0 ? (
                  <p className="emptyText">この日に追加された疑問点はありません。</p>
                ) : (
                  <ul className="studyDailyItemList">
                    {reportDoubts.map((item) => (
                      <li key={item.id}>
                        <span>{item.text}</span>
                        <div className="studyDailyItemActions">
                          <button type="button" className="delete" onClick={() => setState((current) => ({ ...current, doubts: current.doubts.filter((doubt) => doubt.id !== item.id) }))} aria-label="疑問点を削除">×</button>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            )}
          </section>
        )}

        {section === "review" && (
          <>
            {view === "list" && <section className="studyQuestionSection"><div className="studyQuestionHeading"><h2>{category}</h2><span>{visible.length}件</span></div><div className="studyListControls"><label>並び順<select value={sortOrder} onChange={(event) => setSortOrder(event.currentTarget.value as SortOrder)}><option value="newest">新しい順</option><option value="oldest">古い順</option></select></label><label>理解度<select value={levelFilter} onChange={(event) => setLevelFilter(event.currentTarget.value as LevelFilter)}><option value="all">すべて</option><option value="0">要復習</option><option value="1">理解中</option><option value="2">定着</option></select></label></div>{visible.length === 0 ? <p className="emptyText">条件に合う問題はありません。</p> : <div className="studyQuestionGrid">{visibleGroups.map((group) => <section className="studyDateGroup" key={group.date}><div className="studyDateDivider"><span>{displayDate(`${group.date}T00:00:00`)}</span></div>{group.cards.map((item) => <article className="studyCard studyQuestionCard" key={item.id}><div className="studyQuestionCardActions"><button type="button" onClick={() => openEdit(item)} aria-label={`${item.question}を編集`}><svg aria-hidden="true" viewBox="0 0 24 24"><path d="m4 20 4.5-1 10-10a2.1 2.1 0 0 0-3-3l-10 10L4 20Z"/><path d="m14 7 3 3"/></svg></button><button type="button" onClick={() => removeCard(item.id)} aria-label={`${item.question}を削除`}>×</button></div><div className="studyCardMeta"><span>{item.category}</span><span className={`studyLevel level-${item.level}`}>{levelLabels[item.level]}</span><small>作成日 {displayDate(item.createdAt)}</small></div><h3>{item.question}</h3>{item.source && <small>{item.source}</small>}<button className="studyReveal" type="button" onClick={() => openReview(item.id)}>復習する</button></article>)}</section>)}</div>}</section>}
            {view === "add" && <form className="studyCard studyAddForm" onSubmit={addCard}><h2>問題を追加</h2><label>カテゴリー<select name="category" defaultValue={category === "すべて" ? state.categories[0] : category}>{state.categories.map((item) => <option key={item} value={item}>{item}</option>)}</select></label><label>問題・論点名<input name="question" required /></label><div className="studyAnswerInput"><div className="studyReviewAnswerHeading"><strong>解答・要点</strong><div><button className={answerMode === "text" ? "active" : undefined} type="button" onClick={() => setAnswerMode("text")}>記述</button><button className={answerMode === "journal" ? "active" : undefined} type="button" onClick={() => setAnswerMode("journal")}>仕訳</button></div></div>{answerMode === "text" ? <textarea name="answer" /> : <JournalEditor rows={answerJournalRows} onChange={setAnswerJournalRows} />}</div><label>解き方・注意点<textarea name="notes" /></label><div className="studyReferenceFields"><label>教材<input name="material" /></label><label>ページ<input name="page" inputMode="numeric" /></label><label>問題番号<input name="problemNumber" /></label></div><button>追加して今日復習する</button></form>}
            {view === "settings" && <section className="studyCard"><div className="studySettingsHeading"><h2>復習の頻度</h2><button type="button" onClick={() => setView("list")}>閉じる</button></div><div className="studyIntervalList">{choices.map((item) => <label key={item}><input type="checkbox" checked={state.intervals.includes(item)} disabled={state.intervals.length === 1 && state.intervals.includes(item)} onChange={() => setState((current) => ({ ...current, intervals: current.intervals.includes(item) ? current.intervals.filter((value) => value !== item) : [...current.intervals, item].sort((left, right) => left - right) }))} />{intervalLabel(item)}</label>)}</div></section>}
          </>
        )}

        {section === "doubts" && (
          <section className="studyDoubts">
            <div className="studyQuestionHeading"><h2>疑問点</h2><span>{state.doubts.length}件</span></div>
            <form className="studyCard studyDoubtForm" onSubmit={addDoubt}><textarea name="doubt" placeholder="わからないことを入力" required onInput={(event) => resizeTextarea(event.currentTarget)} /><button type="submit">追加</button></form>
            <div className="studyListControls"><label>並び順<select value={sortOrder} onChange={(event) => setSortOrder(event.currentTarget.value as SortOrder)}><option value="newest">新しい順</option><option value="oldest">古い順</option></select></label></div>
            {sortedDoubts.length === 0 ? <p className="emptyText">疑問点はまだありません。</p> : <div className="studyDoubtList">{sortedDoubts.map((item) => <article className="studyCard studyDoubtCard" key={item.id}><button type="button" onClick={() => setState((current) => ({ ...current, doubts: current.doubts.filter((doubt) => doubt.id !== item.id) }))} aria-label="疑問点を削除">×</button><p>{item.text}</p><small>{displayDateTime(item.createdAt)}</small></article>)}</div>}
          </section>
        )}
      </div>
    </div>

    {editingCard && <div className="studyAnswerModalBackdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setEditingCardId(null); }}><section className="studyAnswerModal studyEditModal" role="dialog" aria-modal="true" aria-labelledby={`study-edit-${editingCard.id}`}><div className="studyModalHeading"><h2 id={`study-edit-${editingCard.id}`}>問題を編集</h2><button type="button" onClick={() => setEditingCardId(null)} aria-label="閉じる">×</button></div><form className="studyAddForm" onSubmit={(event) => editCard(event, editingCard.id)}><label>カテゴリー<select name="category" defaultValue={editingCard.category}>{state.categories.map((name) => <option key={name} value={name}>{name}</option>)}</select></label><label>問題・論点名<input name="question" defaultValue={editingCard.question} required /></label><div className="studyAnswerInput"><div className="studyReviewAnswerHeading"><strong>解答・要点</strong><div><button className={editAnswerMode === "text" ? "active" : undefined} type="button" onClick={() => setEditAnswerMode("text")}>記述</button><button className={editAnswerMode === "journal" ? "active" : undefined} type="button" onClick={() => setEditAnswerMode("journal")}>仕訳</button></div></div>{editAnswerMode === "text" ? <textarea name="answer" defaultValue={editingCard.answer} ref={(node) => { if (node) resizeTextarea(node); }} onInput={(event) => resizeTextarea(event.currentTarget)} /> : <JournalEditor rows={editAnswerJournalRows} onChange={setEditAnswerJournalRows} />}</div><label>解き方・注意点<textarea name="notes" defaultValue={editingCard.notes} ref={(node) => { if (node) resizeTextarea(node); }} onInput={(event) => resizeTextarea(event.currentTarget)} /></label><div className="studyReferenceFields"><label>教材<input name="material" defaultValue={editingCard.material} /></label><label>ページ<input name="page" inputMode="numeric" defaultValue={editingCard.page} /></label><label>問題番号<input name="problemNumber" defaultValue={editingCard.problemNumber} /></label></div><div className="studyEditActions"><button type="button" onClick={() => setEditingCardId(null)}>キャンセル</button><button type="submit">保存</button></div></form></section></div>}
    {openAnswerCard && <div className="studyAnswerModalBackdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setOpenAnswerCardId(null); }}><section className="studyAnswerModal" role="dialog" aria-modal="true" aria-labelledby={`study-answer-${openAnswerCard.id}`}><header><div><span>{openAnswerCard.category}</span><h2 id={`study-answer-${openAnswerCard.id}`}>{openAnswerCard.question}</h2>{openAnswerCard.source && <small>{openAnswerCard.source}</small>}</div><button type="button" onClick={() => setOpenAnswerCardId(null)} aria-label="閉じる">×</button></header><div className="studyReviewAnswerHeading"><strong>今回の回答</strong><div><button className={reviewAnswerMode === "text" ? "active" : undefined} type="button" onClick={() => setReviewAnswerMode("text")}>記述</button><button className={reviewAnswerMode === "journal" ? "active" : undefined} type="button" onClick={() => setReviewAnswerMode("journal")}>仕訳</button></div></div>{reviewAnswerMode === "text" ? <label className="studyReviewAnswer"><textarea value={reviewAnswer} onChange={(event) => setReviewAnswer(event.currentTarget.value)} onInput={(event) => resizeTextarea(event.currentTarget)} placeholder="自分の答えを入力" autoFocus /></label> : <div className="studyJournalForm">{journalRows.map((row) => <div className="studyJournalRow" key={row.id}><div><span>借方</span><input value={row.debitAccount} onChange={(event) => updateJournalRow(row.id, { debitAccount: event.currentTarget.value })} placeholder="勘定科目" /><input type="number" min="0" value={row.debitAmount} onChange={(event) => updateJournalRow(row.id, { debitAmount: event.currentTarget.value })} placeholder="金額" /></div><div><span>貸方</span><input value={row.creditAccount} onChange={(event) => updateJournalRow(row.id, { creditAccount: event.currentTarget.value })} placeholder="勘定科目" /><input type="number" min="0" value={row.creditAmount} onChange={(event) => updateJournalRow(row.id, { creditAmount: event.currentTarget.value })} placeholder="金額" /></div>{journalRows.length > 1 && <button type="button" onClick={() => setJournalRows((current) => current.filter((item) => item.id !== row.id))} aria-label="仕訳行を削除">×</button>}</div>)}<button type="button" onClick={() => setJournalRows((current) => [...current, { id: `journal-${Date.now()}`, debitAccount: "", debitAmount: "", creditAccount: "", creditAmount: "" }])}>＋ 勘定科目を追加</button></div>}{!showReferenceAnswer ? <button className="studyCheckAnswer" type="button" disabled={!currentReviewAnswer} onClick={() => setShowReferenceAnswer(true)}>解答を確認</button> : <><div className="studyAnswerModalBody">{openAnswerCard.answer.trim() && <section className="studyAnswerSection"><h3>解答・要点</h3><p>{openAnswerCard.answer}</p></section>}{openAnswerCard.notes.trim() && <section className="studyAnswerSection"><h3>解き方・注意点</h3><p>{openAnswerCard.notes}</p></section>}{!openAnswerCard.answer.trim() && !openAnswerCard.notes.trim() && <p className="emptyText">解答・注意点は未入力です。</p>}</div><div className="studyLevelButtons"><button type="button" onClick={() => review(openAnswerCard.id, 0)}>要復習</button><button type="button" onClick={() => review(openAnswerCard.id, 1)}>理解中</button><button type="button" onClick={() => review(openAnswerCard.id, 2)}>定着</button></div></>}{openAnswerCard.reviewAttempts.length > 0 && <details className="studyAttemptHistory"><summary>過去の回答 {openAnswerCard.reviewAttempts.length}件</summary><div>{[...openAnswerCard.reviewAttempts].reverse().map((attempt) => <article key={`${attempt.answeredAt}-${attempt.answer}`}><small>{displayDateTime(attempt.answeredAt)}</small><p>{attempt.answer}</p></article>)}</div></details>}</section></div>}
  </main>;
}
