"use client";

import { normalizeAnnualRoadmap } from "../lib/annual-roadmap";
import { createAppStateSaver } from "../lib/app-state-saver";

import {
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useSortableList } from "./SortableList";
import AnnualRoadmapClient from "./AnnualRoadmapClient";
import { withTaskDateWeekday } from "../lib/task-date";

type GoalKey = "year" | "month" | "week";
type GoalMap = Record<GoalKey, string>;
type PeriodGoalMap = Record<GoalKey, Record<string, string>>;
type GoalCompletionMap = Record<GoalKey, Record<string, boolean>>;
type PeriodOffsets = Record<GoalKey, number>;
type HomeTab =
  | "today"
  | "tasks"
  | "habits"
  | "vision"
  | "roadmap";
type ScheduledInboxBucket = "today" | "week" | "month";
type RoadmapTaskKind = "mustDo" | "chores" | "other";
type RoadmapScheduledTask = {
  id: string;
  title: string;
  scheduledDate: string;
  scheduledTime?: string;
  parentTitle?: string;
  kind: RoadmapTaskKind;
  children?: Array<{ id: string; title: string; done: boolean; scheduledDate?: string; scheduledTime?: string }>;
};

type PriorityTask = {
  id: string;
  title: string;
  done: boolean;
  scheduledDate?: string;
  scheduledTime?: string;
  projectName?: string;
};

type DailyGroupKey = string;

type DailyPattern = string;

type DailyTask = {
  id: string;
  title: string;
  time: string;
  weekday: number;
  pattern: DailyPattern;
  completedDates: string[];
};

type DailyTaskGroup = {
  key: DailyGroupKey;
  pattern: DailyPattern;
  title: string;
  startTime: string;
  endTime: string;
  theme: string;
  tasks: DailyTask[];
};

type CurrentTaskEntry =
  | { source: "daily"; time: string; group: DailyTaskGroup; task: DailyTask }
  | { source: "inbox"; time: string; task: PriorityTask };

type TodayThemeTaskGroup = {
  key: DailyGroupKey;
  tasks: PriorityTask[];
};

type WeeklyTask = {
  id: string;
  title: string;
  weekday: number;
  completedWeeks: string[];
};

type MonthlyTask = {
  id: string;
  title: string;
  dayOfMonth: number;
  completedMonths: string[];
};

type Habit = { id: string; title: string; completedDates: string[] };

type AchievementTask = {
  id: string;
  title: string;
  done: boolean;
  parentId?: string;
  year: number;
  weekKey: string;
};

type PlannerState = {
  goals: GoalMap;
  goalsByPeriod: PeriodGoalMap;
  annualGoalsByPeriod: Record<string, string[]>;
  goalCompletionByPeriod: GoalCompletionMap;
  annualGoalCompletionByPeriod: Record<string, boolean[]>;
  birthday: string;
  achievementTasks: AchievementTask[];
  todayTasks: PriorityTask[];
  todayThemeTaskGroups: TodayThemeTaskGroup[];
  inboxTasks: PriorityTask[];
  dailyTaskGroups: DailyTaskGroup[];
  dailyScheduleNames: Record<DailyPattern, string>;
  dailyPatternByWeekday: Record<number, DailyPattern>;
  weeklyTasks: WeeklyTask[];
  monthlyTasks: MonthlyTask[];
  habits: Habit[];
  vision: Vision;
};

type Vision = {
  goal: string;
  shortExamMonth: string;
  essayExamMonth: string;
  reasons: string[];
  rules: string[];
  future: string;
  showAfterTime: string;
  lastConfirmedDate: string;
};

type StoredPlannerState = Partial<PlannerState>;

type TaskEditTarget =
  | { kind: "achievement"; id: string }
  | { kind: "today"; id: string }
  | { kind: "inbox"; id: string }
  | { kind: "weekly"; id: string }
  | { kind: "monthly"; id: string }
  | { kind: "daily"; id: string }
  | { kind: "daily-theme"; id: DailyGroupKey }
  | null;

type HomeClientProps = {
  initialPlannerValue: StoredPlannerState | null;
  initialAnnualRoadmapValue: unknown;
};

const plannerStorageKey = "focus-planner-state-v1";
const achievementExpandedStorageKey = "focus-achievement-expanded-v1";
const homeTabStorageKey = "focus-home-tab-v1";
const dailyPatternStorageKey = "focus-daily-pattern-v1";
const currentYear = new Date().getFullYear();
const weekdayOrder = [1, 2, 3, 4, 5, 6, 0] as const;
const weekdayLabels: Record<number, string> = {
  0: "日",
  1: "月",
  2: "火",
  3: "水",
  4: "木",
  5: "金",
  6: "土",
};

const defaultDailyPatternByWeekday: Record<number, DailyPattern> = {
  0: "holiday",
  1: "work",
  2: "work",
  3: "work",
  4: "work",
  5: "work",
  6: "holiday",
};

const dailyGroupDefinitions: Array<Pick<DailyTaskGroup, "key" | "title" | "startTime" | "endTime">> = [
  { key: "beforeBreakfast", title: "朝食前", startTime: "06:00", endTime: "09:00" },
  { key: "beforeLunch", title: "昼食前", startTime: "09:00", endTime: "12:00" },
  { key: "beforeDinner", title: "昼食後", startTime: "12:00", endTime: "19:00" },
  { key: "afterDinner", title: "夕食後", startTime: "19:00", endTime: "23:00" },
];

const dailyPatterns: DailyPattern[] = ["work", "holiday"];
const defaultShortExamDate = "2027-12-12";
const defaultEssayExamDate = "2028-08-18";

function resizeVisionTextarea(textarea: HTMLTextAreaElement) {
  textarea.style.height = "auto";
  textarea.style.height = `${textarea.scrollHeight}px`;
}

function getDailyGroupPatternKey(pattern: DailyPattern, key: DailyGroupKey) {
  return `${pattern}-${key}`;
}

function createDefaultDailyTaskGroups() {
  return dailyPatterns.flatMap((pattern) =>
    dailyGroupDefinitions.map((definition) => ({
      key: getDailyGroupPatternKey(pattern, definition.key),
      pattern,
      title: definition.title,
      startTime: definition.startTime,
      endTime: definition.endTime,
      theme: "",
      tasks: [],
    })),
  );
}

const initialState: PlannerState = {
  goals: {
    year: "収益性のある個人プロダクトを1つ公開する",
    month: "",
    week: "",
  },
  goalsByPeriod: {
    year: {},
    month: {},
    week: {},
  },
  annualGoalsByPeriod: {},
  goalCompletionByPeriod: { year: {}, month: {}, week: {} },
  annualGoalCompletionByPeriod: {},
  birthday: "",
  achievementTasks: [],
  todayTasks: [],
  todayThemeTaskGroups: createDefaultDailyTaskGroups().map(({ key }) => ({
    key,
    tasks: [],
  })),
  inboxTasks: [],
  dailyTaskGroups: createDefaultDailyTaskGroups(),
  dailyScheduleNames: { work: "仕事", holiday: "休日" },
  dailyPatternByWeekday: defaultDailyPatternByWeekday,
  weeklyTasks: [],
  monthlyTasks: [],
  habits: [],
  vision: { goal: "", shortExamMonth: defaultShortExamDate, essayExamMonth: defaultEssayExamDate, reasons: ["", "", "", "", ""], rules: ["", "", "", "", ""], future: "", showAfterTime: "00:00", lastConfirmedDate: "" },
};

function VisionPanel({ vision, editing, onEdit, onChange, onConfirm }: { vision: Vision; editing: boolean; onEdit: () => void; onChange: (value: Vision) => void; onConfirm?: () => void }) {
  const circledNumbers = ["①", "②", "③", "④", "⑤"];
  const futureRows = vision.future.split(/\r?\n/);
  const futureItems = futureRows.map((item) => item.trim()).filter(Boolean);
  const updateFuture = (rows: string[]) => onChange({ ...vision, future: rows.join("\n") });
  const examDate = (value: string) => new Intl.DateTimeFormat("ja-JP", { year: "numeric", month: "long", day: "numeric", weekday: "short" }).format(new Date(`${value}T00:00:00`));
  const daysUntil = (value: string) => { const today = new Date(); today.setHours(0, 0, 0, 0); const remaining = Math.ceil((new Date(`${value}T00:00:00`).getTime() - today.getTime()) / 86_400_000); return remaining >= 0 ? `あと${remaining.toLocaleString()}日` : `${Math.abs(remaining).toLocaleString()}日前`; };
  if (editing) return <section className="visionPanel"><header><h2>ビジョン</h2><button type="button" onClick={onEdit}>表示に戻る</button></header><div className="visionForm">
    <label>目標<textarea className="visionAutoResizeTextarea" rows={1} value={vision.goal} ref={(textarea) => { if (textarea) resizeVisionTextarea(textarea); }} onInput={(event) => resizeVisionTextarea(event.currentTarget)} onChange={(event) => onChange({ ...vision, goal: event.currentTarget.value })} /></label>
    <div className="visionExamRow"><label>短答式試験<input type="date" value={vision.shortExamMonth} onChange={(event) => onChange({ ...vision, shortExamMonth: event.currentTarget.value })} /></label><label>論文式試験<input type="date" value={vision.essayExamMonth} onChange={(event) => onChange({ ...vision, essayExamMonth: event.currentTarget.value })} /></label></div>
    <fieldset><legend>会計士になれたら手に入るもの</legend>{vision.reasons.map((reason, index) => <label key={index}><span>{circledNumbers[index]}</span><textarea value={reason} onChange={(event) => onChange({ ...vision, reasons: vision.reasons.map((item, itemIndex) => itemIndex === index ? event.currentTarget.value : item) })} /></label>)}</fieldset>
    <fieldset><legend>5つのルール</legend>{vision.rules.map((rule, index) => <label key={index}><span>{circledNumbers[index]}</span><textarea value={rule} onChange={(event) => onChange({ ...vision, rules: vision.rules.map((item, itemIndex) => itemIndex === index ? event.currentTarget.value : item) })} /></label>)}</fieldset>
    <fieldset className="visionFutureFields">
      <legend>実現したい未来</legend>
      {futureRows.map((item, index) => <div className="visionFutureRow" key={index}>
        <input type="text" value={item} aria-label={`実現したい未来 ${index + 1}`}
          onChange={(event) => updateFuture(futureRows.map((row, rowIndex) => rowIndex === index ? event.currentTarget.value : row))} />
        <button type="button" aria-label={`実現したい未来 ${index + 1}を削除`}
          onClick={() => updateFuture(futureRows.filter((_, rowIndex) => rowIndex !== index))}>×</button>
      </div>)}
      <button type="button" onClick={() => updateFuture([...futureRows, ""])}>＋ 項目を追加</button>
    </fieldset>
    <label className="visionTimeField">毎日表示する時間<input type="time" value={vision.showAfterTime} onChange={(event) => onChange({ ...vision, showAfterTime: event.currentTarget.value })} /></label>
  </div></section>;
  const text = (value: string) => value.trim() || "未設定";
  return <section className="visionPanel visionDisplay"><header><h2>ビジョン</h2><button type="button" onClick={onEdit}>編集</button></header><section className="visionGoal"><h3>目標</h3><p>{text(vision.goal)}</p></section><div className="visionExamRow visionExamDisplay"><section><h3>短答式試験</h3><p>{examDate(vision.shortExamMonth)}</p><strong>{daysUntil(vision.shortExamMonth)}</strong></section><section><h3>論文式試験</h3><p>{examDate(vision.essayExamMonth)}</p><strong>{daysUntil(vision.essayExamMonth)}</strong></section></div><section><h3>会計士になれたら手に入るもの</h3><ul className="visionNumberedList">{vision.reasons.map((reason, index) => <li key={index}><span>{circledNumbers[index]}</span>{text(reason)}</li>)}</ul></section><section><h3>5つのルール</h3><ul className="visionNumberedList">{vision.rules.map((rule, index) => <li key={index}><span>{circledNumbers[index]}</span>{text(rule)}</li>)}</ul></section><section className="visionFuture"><h3>実現したい未来</h3>{futureItems.length > 0 ? <ul>{futureItems.map((item, index) => <li key={index}>{item}</li>)}</ul> : <p>未設定</p>}</section>{onConfirm && <button className="visionConfirmButton" type="button" onClick={onConfirm}>確認した</button>}</section>;
}

function getAchievementYearLabel(offset: number) {
  return `${currentYear + offset}年`;
}

function getWeekdayLabel(weekday: number) {
  return `${weekdayLabels[weekday]}曜日`;
}

function formatTimeLabel(time: string) {
  return time.replace(/^0(\d:)/, "$1");
}

function useCurrentTime() {
  const [currentTime, setCurrentTime] = useState(() => new Date());

  useEffect(() => {
    const timerId = window.setInterval(() => setCurrentTime(new Date()), 1_000);
    return () => window.clearInterval(timerId);
  }, []);

  return currentTime;
}

const goalLabels: Record<GoalKey, string> = {
  year: "今年の目標",
  month: "今月の目標",
  week: "今週の目標",
};
function createId(prefix: string) {
  return `${prefix}-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function formatMonthDay(date: Date) {
  return `${date.getMonth() + 1}/${date.getDate()}`;
}

function getDateForWeekday(weekday: number) {
  const date = getWeekStartDate();
  date.setDate(date.getDate() + ((weekday + 6) % 7));
  return date;
}

function formatDateKey(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function getRoadmapScheduledTasks(value: unknown): RoadmapScheduledTask[] {
  if (!value || typeof value !== "object") return [];
  const years = (value as { years?: Record<string, { months?: Record<string, { mustDo?: unknown[]; chores?: unknown[]; other?: unknown[] }> }> }).years;
  if (!years) return [];
  const items: RoadmapScheduledTask[] = [];
  Object.values(years).forEach((year) => Object.values(year.months || {}).forEach((month) => {
    const visit = (entry: unknown, kind: RoadmapTaskKind, parentTitle?: string, parentScheduledDate?: string) => {
      if (!entry || typeof entry !== "object") return;
      const task = entry as { id?: unknown; title?: unknown; scheduledDate?: unknown; scheduledTime?: unknown; done?: unknown; children?: unknown[] };
      const scheduledDate = typeof task.scheduledDate === "string" ? task.scheduledDate : "";
      if (!task.done && typeof task.id === "string" && typeof task.title === "string" && scheduledDate && scheduledDate !== parentScheduledDate) items.push({
        id: task.id,
        title: task.title,
        scheduledDate,
        scheduledTime: typeof task.scheduledTime === "string" ? task.scheduledTime : undefined,
        parentTitle,
        kind,
        children: parentTitle ? undefined : task.children?.flatMap((child) => {
          if (!child || typeof child !== "object") return [];
          const item = child as { id?: unknown; title?: unknown; done?: unknown; scheduledDate?: unknown; scheduledTime?: unknown };
          return typeof item.id === "string" && typeof item.title === "string"
            ? [{ id: item.id, title: item.title, done: Boolean(item.done), scheduledDate: typeof item.scheduledDate === "string" ? item.scheduledDate : scheduledDate, scheduledTime: typeof item.scheduledTime === "string" ? item.scheduledTime : undefined }]
            : [];
        }),
      });
      task.children?.forEach((child) => visit(child, kind, typeof task.title === "string" ? task.title : parentTitle, scheduledDate));
    };
    month.mustDo?.forEach((task) => visit(task, "mustDo"));
    month.chores?.forEach((task) => visit(task, "chores"));
    month.other?.forEach((task) => visit(task, "other"));
  }));
  return items.sort((left, right) => left.scheduledDate.localeCompare(right.scheduledDate) || (left.scheduledTime || "99:99").localeCompare(right.scheduledTime || "99:99"));
}

function sortInboxTasksBySchedule(tasks: PriorityTask[]) {
  return [...tasks].sort((first, second) => {
    const firstSchedule = first.scheduledDate
      ? `${first.scheduledDate}T${first.scheduledTime || "23:59"}`
      : "9999-12-31T23:59";
    const secondSchedule = second.scheduledDate
      ? `${second.scheduledDate}T${second.scheduledTime || "23:59"}`
      : "9999-12-31T23:59";
    return firstSchedule.localeCompare(secondSchedule);
  });
}

function getTodayLabel() {
  const today = new Date();
  return `${today.getFullYear()}年${today.getMonth() + 1}月${today.getDate()}日`;
}

function GoalTextField({ ariaLabel, className, placeholder, value, onChange }: { ariaLabel: string; className: string; placeholder: string; value: string; onChange: (value: string) => void }) {
  const [isEditing, setIsEditing] = useState(false);
  if (isEditing) return <input className={className} aria-label={ariaLabel} placeholder={placeholder} autoFocus value={value} onChange={(event) => onChange(event.currentTarget.value)} onBlur={() => setIsEditing(false)} onKeyDown={(event) => { if (event.key === "Enter" && !event.nativeEvent.isComposing) event.currentTarget.blur(); }} />;
  return <div className={`${className} goalTextDisplay${value ? "" : " isEmpty"}`} role="button" tabIndex={0} aria-label={`${ariaLabel}を編集`} onClick={() => setIsEditing(true)} onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") setIsEditing(true); }}>{value || placeholder}</div>;
}

function WeeklyGoalField({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const [isEditing, setIsEditing] = useState(false);
  if (isEditing) return <input className="todayWeeklyGoalInput" aria-label="週間目標" autoFocus value={value} onChange={(event) => onChange(event.currentTarget.value)} onBlur={() => setIsEditing(false)} onKeyDown={(event) => { if (event.key === "Enter" && !event.nativeEvent.isComposing) event.currentTarget.blur(); }} />;
  return <div className="todayWeeklyGoalText" role="textbox" aria-label="週間目標。ダブルクリックで編集" aria-readonly="true" tabIndex={0} onDoubleClick={() => setIsEditing(true)} onKeyDown={(event) => { if (event.key === "Enter") setIsEditing(true); }}>{value || " "}</div>;
}

function isValidTimeValue(value: unknown): value is string {
  return typeof value === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
}

function createEmptyDailyTaskTitleMap() {
  return createDefaultDailyTaskGroups().reduce<Record<DailyGroupKey, string>>(
    (map, group) => ({
      ...map,
      [group.key]: "",
    }),
    {} as Record<DailyGroupKey, string>,
  );
}

function createEmptyTodayThemeTaskTitleMap() {
  return createDefaultDailyTaskGroups().reduce<Record<DailyGroupKey, string>>(
    (map, group) => ({
      ...map,
      [group.key]: "",
    }),
    {} as Record<DailyGroupKey, string>,
  );
}

function getDailyGroupKeyFromTime(time: unknown): DailyGroupKey {
  if (!isValidTimeValue(time)) return "beforeBreakfast";
  if (time < "11:00") return "beforeBreakfast";
  if (time < "15:00") return "beforeLunch";
  if (time < "20:00") return "beforeDinner";
  return "afterDinner";
}

function normalizeDailyTask(task: Partial<DailyTask>, index: number): DailyTask {
  return {
    id: task.id || `daily-task-${index + 1}`,
    title: task.title || "",
    time: isValidTimeValue(task.time) ? task.time : "09:00",
    weekday: typeof task.weekday === "number" && task.weekday >= 0 && task.weekday <= 6
      ? task.weekday
      : new Date().getDay(),
    pattern: typeof task.pattern === "string" && task.pattern
      ? task.pattern
      : ((typeof task.weekday === "number" ? task.weekday : new Date().getDay()) === 0 || (typeof task.weekday === "number" ? task.weekday : new Date().getDay()) === 6 ? "holiday" : "work"),
    completedDates: Array.isArray(task.completedDates)
      ? task.completedDates.filter(
          (date): date is string => typeof date === "string",
        )
      : [],
  };
}

function normalizeDailyTaskGroups(
  value: StoredPlannerState & {
    dailyTaskGroups?: unknown;
    dailyTasks?: Array<Partial<DailyTask> & { time?: string }>;
  },
) {
  const fallbackGroups = Object.fromEntries(
    createDefaultDailyTaskGroups().map((group) => [group.key, group]),
  ) as Record<DailyGroupKey, DailyTaskGroup>;

  if (Array.isArray(value.dailyTaskGroups)) {
    value.dailyTaskGroups.forEach((group, groupIndex) => {
      const item = group as Partial<DailyTaskGroup>;
      if (!item.key) return;
      const pattern = typeof item.pattern === "string" && item.pattern ? item.pattern : "work";
      const isLegacyGroup = typeof item.pattern !== "string" || !item.pattern;
      const key = isLegacyGroup ? getDailyGroupPatternKey(pattern, item.key) : item.key;
      const fallback = fallbackGroups[key] || {
        key,
        pattern,
        title: "新しいグループ",
        startTime: "09:00",
        endTime: "10:00",
        theme: "",
        tasks: [],
      };
      const tasks = Array.isArray(item.tasks)
        ? item.tasks.map((task, taskIndex) =>
            normalizeDailyTask(task, groupIndex * 100 + taskIndex),
          )
        : [];
      fallbackGroups[key] = {
        key,
        pattern,
        title: typeof item.title === "string" ? item.title : fallback.title,
        startTime: isValidTimeValue((item as { startTime?: unknown }).startTime)
          ? (item as { startTime: string }).startTime
          : isValidTimeValue((item as { time?: unknown }).time)
            ? (item as { time: string }).time
            : fallback.startTime,
        endTime: isValidTimeValue((item as { endTime?: unknown }).endTime)
          ? (item as { endTime: string }).endTime
          : fallback.endTime,
        theme: typeof item.theme === "string" ? item.theme : "",
        tasks,
      };

      if (isLegacyGroup) {
        const holidayTasks = tasks.filter((task) => task.pattern === "holiday");
        if (holidayTasks.length > 0) {
          const holidayKey = getDailyGroupPatternKey("holiday", item.key);
          fallbackGroups[holidayKey] = {
            ...fallbackGroups[holidayKey],
            key: holidayKey,
            pattern: "holiday",
            title: typeof item.title === "string" ? item.title : fallback.title,
            startTime: fallbackGroups[key].startTime,
            endTime: fallbackGroups[key].endTime,
            theme: typeof item.theme === "string" ? item.theme : "",
            tasks: holidayTasks,
          };
        }
      }
    });

    return Object.values(fallbackGroups);
  }

  if (Array.isArray(value.dailyTasks)) {
    value.dailyTasks.forEach((task, index) => {
      const normalizedTask = normalizeDailyTask(task, index);
      const groupKey = getDailyGroupPatternKey(
        normalizedTask.pattern,
        getDailyGroupKeyFromTime(task.time),
      );
      fallbackGroups[groupKey].tasks.push(normalizedTask);
    });
  }

  return Object.values(fallbackGroups);
}

function normalizeTodayThemeTaskGroups(
  value: StoredPlannerState & {
    todayThemeTaskGroups?: unknown;
    todayTasks?: PriorityTask[];
    priorities?: PriorityTask[];
  },
) {
  const fallbackGroups = Object.fromEntries(
    createDefaultDailyTaskGroups().map((group) => [group.key, { key: group.key, tasks: [] }]),
  ) as Record<DailyGroupKey, TodayThemeTaskGroup>;

  if (Array.isArray(value.todayThemeTaskGroups)) {
    value.todayThemeTaskGroups.forEach((group, groupIndex) => {
      const item = group as Partial<TodayThemeTaskGroup>;
      if (!item.key) return;
      const key = item.key.startsWith("work-") || item.key.startsWith("holiday-")
        ? item.key
        : getDailyGroupPatternKey("work", item.key);
      if (!fallbackGroups[key]) {
        fallbackGroups[key] = { key, tasks: [] };
      }
      fallbackGroups[key] = {
        key,
        tasks: Array.isArray(item.tasks)
          ? item.tasks
              .filter((task): task is PriorityTask => Boolean(task))
              .map((task, taskIndex) => ({
                id: task.id || `today-theme-task-${groupIndex + 1}-${taskIndex + 1}`,
                title: task.title || "",
                done: false,
                projectName: task.projectName || undefined,
              }))
          : [],
      };
    });

    return Object.values(fallbackGroups);
  }

  const legacyTodayTasks = Array.isArray(value.todayTasks)
    ? value.todayTasks
    : Array.isArray(value.priorities)
      ? value.priorities
      : [];

  fallbackGroups[getDailyGroupPatternKey("work", "beforeBreakfast")].tasks = legacyTodayTasks
    .filter((task) => !task.done)
    .map((task, index) => ({
      id: task.id || `today-theme-task-${index + 1}`,
      title: task.title || "",
      done: false,
      projectName: task.projectName || undefined,
    }));

  return Object.values(fallbackGroups);
}

function startOfDay(date: Date) {
  const nextDate = new Date(date);
  nextDate.setHours(0, 0, 0, 0);
  return nextDate;
}

function getDaysUntil(date: Date) {
  const oneDay = 24 * 60 * 60 * 1000;
  return Math.max(
    0,
    Math.ceil((startOfDay(date).getTime() - startOfDay(new Date()).getTime()) / oneDay),
  );
}

function getRemainingDaysInPeriod(nextPeriodStart: Date) {
  return Math.max(0, getDaysUntil(nextPeriodStart) - 1);
}

function getRemainingDaysInMonth(date: Date, fromFirstDay = false) {
  const lastDay = new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate();
  return Math.max(0, lastDay - (fromFirstDay ? 1 : date.getDate()));
}

function getWeekStartDate(offset = 0) {
  const today = new Date();
  const day = today.getDay();
  const distanceFromMonday = day === 0 ? -6 : 1 - day;
  const monday = new Date(today);
  monday.setHours(0, 0, 0, 0);
  monday.setDate(today.getDate() + distanceFromMonday + offset * 7);
  return monday;
}

function getWeekRangeLabel(offset = 0) {
  const monday = getWeekStartDate(offset);
  const sunday = new Date(monday);
  sunday.setDate(monday.getDate() + 6);

  return `${formatMonthDay(monday)}~${formatMonthDay(sunday)}`;
}

function getCurrentWeekKey() {
  return formatDateKey(getWeekStartDate(0));
}

function getWeeklySlotKey(weekKey: string, weekday: number) {
  return `${weekKey}-${weekday}`;
}

function getCurrentMonthKey() {
  const today = new Date();
  const year = today.getFullYear();
  const month = String(today.getMonth() + 1).padStart(2, "0");
  return `${year}-${month}`;
}

function getMonthlySlotKey(monthKey: string, dayOfMonth: number) {
  return `${monthKey}-${dayOfMonth}`;
}

function getPeriodInfo(offsets: PeriodOffsets) {
  const today = new Date();
  const yearDate = new Date(today);
  yearDate.setFullYear(today.getFullYear() + offsets.year);

  const monthDate = new Date(today);
  monthDate.setMonth(today.getMonth() + offsets.month);

  const nextYearDate = new Date(yearDate.getFullYear() + 1, 0, 1);
  const nextWeekDate = getWeekStartDate(offsets.week + 1);

  return {
    labels: {
      year: `${yearDate.getFullYear()}年`,
      month: `${monthDate.getMonth() + 1}月`,
      week: getWeekRangeLabel(offsets.week),
    },
    keys: {
      year: String(yearDate.getFullYear()),
      month: `${monthDate.getFullYear()}-${String(monthDate.getMonth() + 1).padStart(2, "0")}`,
      week: formatDateKey(getWeekStartDate(offsets.week)),
    },
    remainingDays: {
      year: getRemainingDaysInPeriod(nextYearDate),
      month: getRemainingDaysInMonth(monthDate, offsets.month !== 0),
      week: offsets.week === 0 ? getRemainingDaysInPeriod(nextWeekDate) : 7,
    },
  };
}

function getGoalLabel(key: GoalKey, offset: number, periodLabel: string) {
  if (offset === 0) return goalLabels[key];

  if (key === "week") {
    if (offset === -1) return "先週の目標";
    if (offset === 1) return "来週の目標";
    return `${periodLabel}の目標`;
  }

  if (key === "month") {
    if (offset === -1) return "先月の目標";
    if (offset === 1) return "来月の目標";
    return `${periodLabel}の目標`;
  }

  if (offset === -1) return "去年の目標";
  if (offset === 1) return "来年の目標";
  return `${periodLabel}の目標`;
}

function getAgeInfo(birthday: string) {
  if (!birthday) return null;
  const [birthYear, birthMonth, birthDay] = birthday.split("-").map(Number);
  if (!birthYear || !birthMonth || !birthDay) return null;

  const today = startOfDay(new Date());
  const birthdayThisYear = new Date(
    today.getFullYear(),
    birthMonth - 1,
    birthDay,
  );
  const hasHadBirthday = birthdayThisYear.getTime() <= today.getTime();
  const age = today.getFullYear() - birthYear - (hasHadBirthday ? 0 : 1);
  const nextBirthday = new Date(
    today.getFullYear() + (hasHadBirthday ? 1 : 0),
    birthMonth - 1,
    birthDay,
  );

  return {
    age,
    nextAge: age + 1,
    daysUntilNextAge: getDaysUntil(nextBirthday),
  };
}

function prunePlannerCompletionState(
  planner: PlannerState,
  nextTodayKey: string,
  nextWeekKey: string,
  nextMonthKey: string,
) {
  let hasChanges = false;

  const nextDailyTaskGroups = planner.dailyTaskGroups.map((group) => {
    let groupChanged = false;
    const nextTasks = group.tasks.map((task) => {
      const nextCompletedDates = task.completedDates.filter(
        (date) => date === nextTodayKey,
      );
      if (nextCompletedDates.length !== task.completedDates.length) {
        groupChanged = true;
      }
      return nextCompletedDates.length === task.completedDates.length
        ? task
        : { ...task, completedDates: nextCompletedDates };
    });

    if (!groupChanged) return group;
    hasChanges = true;
    return { ...group, tasks: nextTasks };
  });

  const nextWeeklyTasks = planner.weeklyTasks.map((task) => {
    const nextCompletedWeeks = task.completedWeeks.filter((slot) =>
      slot.startsWith(`${nextWeekKey}-`),
    );
    if (nextCompletedWeeks.length === task.completedWeeks.length) {
      return task;
    }
    hasChanges = true;
    return { ...task, completedWeeks: nextCompletedWeeks };
  });

  const nextMonthlyTasks = planner.monthlyTasks.map((task) => {
    const nextCompletedMonths = task.completedMonths.filter((slot) =>
      slot.startsWith(`${nextMonthKey}-`),
    );
    if (nextCompletedMonths.length === task.completedMonths.length) {
      return task;
    }
    hasChanges = true;
    return { ...task, completedMonths: nextCompletedMonths };
  });

  if (!hasChanges) return planner;

  return {
    ...planner,
    dailyTaskGroups: nextDailyTaskGroups,
    weeklyTasks: nextWeeklyTasks,
    monthlyTasks: nextMonthlyTasks,
  };
}

function normalizePlanner(value: StoredPlannerState): PlannerState {
  const legacyValue = value as StoredPlannerState & {
    priorities?: PriorityTask[];
    achievementTasks?: AchievementTask[];
    dailyTasks?: DailyTask[];
    dailyTaskGroups?: DailyTaskGroup[];
    dailyScheduleNames?: Record<string, string>;
    dailyPatternByWeekday?: Partial<Record<number, DailyPattern>>;
    weeklyTasks?: WeeklyTask[];
    monthlyTasks?: MonthlyTask[];
    habits?: Habit[];
    inboxTasks?: PriorityTask[];
  };
  const rawAchievementTasks = Array.isArray(legacyValue.achievementTasks)
    ? legacyValue.achievementTasks
    : initialState.achievementTasks;
  const rawTodayTasks = Array.isArray(value.todayTasks)
    ? value.todayTasks
    : Array.isArray(legacyValue.priorities)
      ? legacyValue.priorities
      : initialState.todayTasks;
  const rawInboxTasks = Array.isArray(legacyValue.inboxTasks)
    ? legacyValue.inboxTasks
    : initialState.inboxTasks;
  const rawWeeklyTasks = Array.isArray(legacyValue.weeklyTasks)
    ? legacyValue.weeklyTasks
    : initialState.weeklyTasks;
  const rawMonthlyTasks = Array.isArray(legacyValue.monthlyTasks)
    ? legacyValue.monthlyTasks
    : initialState.monthlyTasks;
  const rawHabits = Array.isArray(legacyValue.habits) ? legacyValue.habits : initialState.habits;
  const fallbackWeekday = new Date().getDay();
  const fallbackMonthDay = new Date().getDate();
  const currentPeriodInfo = getPeriodInfo({ year: 0, month: 0, week: 0 });
  const storedGoalsByPeriod = value.goalsByPeriod || initialState.goalsByPeriod;
  const obsoleteWeeklyGoal = "核となる画面と保存機能を完成させる";
  const goalsByPeriod: PeriodGoalMap = {
    year: { ...storedGoalsByPeriod.year },
    month: { ...storedGoalsByPeriod.month },
    week: Object.fromEntries(
      Object.entries(storedGoalsByPeriod.week || {}).filter(([, goal]) => goal !== obsoleteWeeklyGoal),
    ),
  };
  const storedAnnualGoals =
    value.annualGoalsByPeriod && typeof value.annualGoalsByPeriod === "object"
      ? value.annualGoalsByPeriod
      : {};
  const annualGoalsByPeriod = Object.fromEntries(
    Object.entries(storedAnnualGoals).map(([year, goals]) => [
      year,
      Array.isArray(goals)
        ? goals.filter((goal): goal is string => typeof goal === "string").slice(0, 5)
        : [],
    ]),
  );
  const storedGoalCompletion: GoalCompletionMap =
    value.goalCompletionByPeriod && typeof value.goalCompletionByPeriod === "object"
      ? value.goalCompletionByPeriod
      : {} as GoalCompletionMap;
  const goalCompletionByPeriod: GoalCompletionMap = {
    year: { ...(storedGoalCompletion.year || {}) },
    month: { ...(storedGoalCompletion.month || {}) },
    week: { ...(storedGoalCompletion.week || {}) },
  };
  const storedAnnualGoalCompletion =
    value.annualGoalCompletionByPeriod && typeof value.annualGoalCompletionByPeriod === "object"
      ? value.annualGoalCompletionByPeriod
      : {};
  const annualGoalCompletionByPeriod = Object.fromEntries(
    Object.entries(storedAnnualGoalCompletion).map(([year, completed]) => [
      year,
      Array.isArray(completed) ? completed.map(Boolean).slice(0, 5) : [],
    ]),
  );

  (["year", "month"] as const).forEach((key) => {
    const periodKey = currentPeriodInfo.keys[key];
    if (!goalsByPeriod[key][periodKey]) {
      goalsByPeriod[key][periodKey] =
        value.goals?.[key] || initialState.goals[key];
    }
  });

  Object.entries(goalsByPeriod.year).forEach(([year, goal]) => {
    if (!annualGoalsByPeriod[year]) annualGoalsByPeriod[year] = [goal || ""];
  });
  const currentYearKey = currentPeriodInfo.keys.year;
  if (!annualGoalsByPeriod[currentYearKey]) annualGoalsByPeriod[currentYearKey] = [""];

  const normalizedDailyGroups = normalizeDailyTaskGroups(legacyValue);
  const dailyScheduleNames = { ...initialState.dailyScheduleNames, ...(legacyValue.dailyScheduleNames && typeof legacyValue.dailyScheduleNames === "object" ? legacyValue.dailyScheduleNames : {}) };
  const availableDailyPatterns = new Set([...Object.keys(dailyScheduleNames), ...normalizedDailyGroups.map((group) => group.pattern)]);

  return {
    goals: {
      ...initialState.goals,
      ...value.goals,
      week: value.goals?.week === obsoleteWeeklyGoal ? "" : value.goals?.week ?? "",
    },
    goalsByPeriod,
    annualGoalsByPeriod,
    goalCompletionByPeriod,
    annualGoalCompletionByPeriod,
    birthday: typeof value.birthday === "string" ? value.birthday : "",
    achievementTasks: rawAchievementTasks.map((task, index) => ({
      id: task.id || `achievement-task-${index + 1}`,
      title: task.title || "",
      done: Boolean(task.done),
      parentId: task.parentId || undefined,
      year: typeof task.year === "number" ? task.year : currentYear,
      weekKey: typeof task.weekKey === "string" && task.weekKey ? task.weekKey : currentPeriodInfo.keys.week,
    })),
    todayTasks: rawTodayTasks
      .filter((task) => !task.done)
      .map((task, index) => ({
        id: task.id || `today-task-${index + 1}`,
        title: task.title || "",
        done: false,
        projectName: task.projectName || undefined,
      })),
    todayThemeTaskGroups: normalizeTodayThemeTaskGroups(legacyValue),
    inboxTasks: rawInboxTasks
      .filter((task) => !task.done)
      .map((task, index) => ({
        id: task.id || `inbox-task-${index + 1}`,
        title: task.title || "",
        done: false,
        scheduledDate: typeof task.scheduledDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(task.scheduledDate)
          ? task.scheduledDate
          : undefined,
        scheduledTime: isValidTimeValue(task.scheduledTime) ? task.scheduledTime : undefined,
        projectName: task.projectName || undefined,
      })),
    dailyTaskGroups: normalizedDailyGroups,
    dailyScheduleNames,
    dailyPatternByWeekday: weekdayOrder.reduce<Record<number, DailyPattern>>(
      (patterns, weekday) => ({
        ...patterns,
        [weekday]: availableDailyPatterns.has(String(legacyValue.dailyPatternByWeekday?.[weekday]))
          ? String(legacyValue.dailyPatternByWeekday?.[weekday])
          : defaultDailyPatternByWeekday[weekday],
      }),
      {} as Record<number, DailyPattern>,
    ),
    weeklyTasks: rawWeeklyTasks.map((task, index) => ({
      id: task.id || `weekly-task-${index + 1}`,
      title: task.title || "",
      weekday: (() => {
        const legacyTask = task as {
          weekday?: unknown;
          weekdays?: unknown[];
        };
        if (
          typeof legacyTask.weekday === "number" &&
          Number.isInteger(legacyTask.weekday) &&
          legacyTask.weekday >= 0 &&
          legacyTask.weekday <= 6
        ) {
          return legacyTask.weekday;
        }
        const legacyWeekday = legacyTask.weekdays?.[0];
        if (
          typeof legacyWeekday === "number" &&
          Number.isInteger(legacyWeekday) &&
          legacyWeekday >= 0 &&
          legacyWeekday <= 6
        ) {
          return legacyWeekday;
        }
        return fallbackWeekday;
      })(),
      completedWeeks: (() => {
        const legacyTask = task as {
          completedWeeks?: unknown[];
          completedSlots?: unknown[];
        };
        if (Array.isArray(legacyTask.completedWeeks)) {
          return legacyTask.completedWeeks.filter(
            (slot): slot is string => typeof slot === "string",
          );
        }
        if (Array.isArray(legacyTask.completedSlots)) {
          return legacyTask.completedSlots.filter(
            (slot): slot is string => typeof slot === "string",
          );
        }
        return [];
      })(),
    })),
    monthlyTasks: rawMonthlyTasks.map((task, index) => {
      const legacyTask = task as {
        dayOfMonth?: unknown;
        day?: unknown;
        completedMonths?: unknown[];
        completedSlots?: unknown[];
      };
      const dayOfMonth =
        typeof legacyTask.dayOfMonth === "number" &&
        Number.isInteger(legacyTask.dayOfMonth) &&
        legacyTask.dayOfMonth >= 1 &&
        legacyTask.dayOfMonth <= 31
          ? legacyTask.dayOfMonth
          : typeof legacyTask.day === "number" &&
              Number.isInteger(legacyTask.day) &&
              legacyTask.day >= 1 &&
              legacyTask.day <= 31
            ? legacyTask.day
            : fallbackMonthDay;
      const completedMonths = Array.isArray(legacyTask.completedMonths)
        ? legacyTask.completedMonths.filter(
            (slot): slot is string => typeof slot === "string",
          )
        : Array.isArray(legacyTask.completedSlots)
          ? legacyTask.completedSlots.filter(
              (slot): slot is string => typeof slot === "string",
            )
          : [];
      return {
        id: task.id || `monthly-task-${index + 1}`,
        title: task.title || "",
        dayOfMonth,
        completedMonths,
      };
    }),
    habits: rawHabits.map((habit, index) => ({
      id: typeof habit.id === "string" ? habit.id : `habit-${index + 1}`,
      title: typeof habit.title === "string" ? habit.title : "",
      completedDates: Array.isArray(habit.completedDates) ? habit.completedDates.filter((value): value is string => typeof value === "string") : [],
    })),
    vision: (() => {
      const vision = (value.vision && typeof value.vision === "object" ? value.vision : initialState.vision) as Partial<Vision> & { softSkills?: string[] | string };
      return {
        goal: typeof vision.goal === "string" ? vision.goal : "",
        shortExamMonth: typeof vision.shortExamMonth === "string" && /^\d{4}-\d{2}-\d{2}$/.test(vision.shortExamMonth) ? vision.shortExamMonth : defaultShortExamDate,
        essayExamMonth: typeof vision.essayExamMonth === "string" && /^\d{4}-\d{2}-\d{2}$/.test(vision.essayExamMonth) ? vision.essayExamMonth : defaultEssayExamDate,
        reasons: Array.from({ length: 5 }, (_, index) => Array.isArray(vision.reasons) && typeof vision.reasons[index] === "string" ? vision.reasons[index] : ""),
        rules: Array.from({ length: 5 }, (_, index) => Array.isArray(vision.rules) && typeof vision.rules[index] === "string" ? vision.rules[index] : Array.isArray(vision.softSkills) && typeof vision.softSkills[index] === "string" ? vision.softSkills[index] : index === 0 && typeof vision.softSkills === "string" ? vision.softSkills : ""),
        future: typeof vision.future === "string" ? vision.future : "",
        showAfterTime: typeof vision.showAfterTime === "string" ? vision.showAfterTime : "00:00",
        lastConfirmedDate: typeof vision.lastConfirmedDate === "string" ? vision.lastConfirmedDate : "",
      };
    })(),
  };
}

export default function HomeClient({
  initialPlannerValue,
  initialAnnualRoadmapValue,
}: HomeClientProps) {
  const [annualRoadmapValue, setAnnualRoadmapValue] = useState<unknown>(() => normalizeAnnualRoadmap(initialAnnualRoadmapValue));
  const [roadmapSaver] = useState(() => createAppStateSaver("/api/annual-roadmap", annualRoadmapValue));
  useEffect(() => { void roadmapSaver.save(annualRoadmapValue); }, [roadmapSaver, annualRoadmapValue]);
  const [roadmapTaskModalId, setRoadmapTaskModalId] = useState<string | null>(null);
  const [roadmapChildDraft, setRoadmapChildDraft] = useState("");
  const [roadmapChildFormOpen, setRoadmapChildFormOpen] = useState(false);
  const [todayRoadmapChildDrafts, setTodayRoadmapChildDrafts] = useState<Record<string, string>>({});
  const [todayRoadmapChildFormId, setTodayRoadmapChildFormId] = useState<string | null>(null);
  const completeRoadmapTask = (id: string) => setAnnualRoadmapValue((current: unknown) => {
    const next = JSON.parse(JSON.stringify(current)) as { years?: Record<string, { months?: Record<string, Record<string, unknown>> }> };
    Object.values(next.years || {}).forEach((year) => Object.values(year.months || {}).forEach((month) => {
      const removeCompleted = (tasks: unknown, root = true): unknown[] => Array.isArray(tasks) ? tasks.filter((task) => !root || !task || typeof task !== "object" || (task as { id?: string }).id !== id).map((task) => { if (!task || typeof task !== "object") return task; const currentTask = task as { id?: string; done?: boolean; children?: unknown[] }; return { ...currentTask, ...(root || currentTask.id !== id ? {} : { done: !currentTask.done }), children: removeCompleted(currentTask.children, false) }; }) : [];
      month.mustDo = removeCompleted(month.mustDo);
      month.chores = removeCompleted(month.chores);
      month.other = removeCompleted(month.other);
    }));
    return next;
  });
  const toggleRoadmapTaskDone = (id: string) => setAnnualRoadmapValue((current: unknown) => {
    const next = JSON.parse(JSON.stringify(current)) as { years?: Record<string, { months?: Record<string, Record<string, unknown>> }> };
    Object.values(next.years || {}).forEach((year) => Object.values(year.months || {}).forEach((month) => {
      const toggleTasks = (tasks: unknown): unknown[] => Array.isArray(tasks) ? tasks.map((task) => {
        if (!task || typeof task !== "object") return task;
        const currentTask = task as { id?: string; done?: boolean; children?: unknown[] };
        return { ...currentTask, ...(currentTask.id === id ? { done: !currentTask.done } : {}), children: toggleTasks(currentTask.children) };
      }) : [];
      month.mustDo = toggleTasks(month.mustDo);
      month.chores = toggleTasks(month.chores);
      month.other = toggleTasks(month.other);
    }));
    return next;
  });
  const updateRoadmapTaskSchedule = (id: string, scheduledDate: string) => setAnnualRoadmapValue((current: unknown) => {
    const next = JSON.parse(JSON.stringify(current)) as { years?: Record<string, { months?: Record<string, Record<string, unknown>> }> };
    Object.values(next.years || {}).forEach((year) => Object.values(year.months || {}).forEach((month) => {
      const updateTasks = (tasks: unknown): unknown[] => Array.isArray(tasks) ? tasks.map((task) => {
        if (!task || typeof task !== "object") return task;
        const currentTask = task as { id?: string; children?: unknown[] };
        return { ...currentTask, ...(currentTask.id === id ? { scheduledDate } : {}), children: updateTasks(currentTask.children) };
      }) : [];
      month.mustDo = updateTasks(month.mustDo);
      month.chores = updateTasks(month.chores);
      month.other = updateTasks(month.other);
    }));
    return next;
  });
  const updateRoadmapTaskTime = (id: string, scheduledTime: string) => setAnnualRoadmapValue((current: unknown) => {
    const next = JSON.parse(JSON.stringify(current)) as { years?: Record<string, { months?: Record<string, Record<string, unknown>> }> };
    Object.values(next.years || {}).forEach((year) => Object.values(year.months || {}).forEach((month) => {
      const updateTasks = (tasks: unknown): unknown[] => Array.isArray(tasks) ? tasks.map((task) => {
        if (!task || typeof task !== "object") return task;
        const currentTask = task as { id?: string; children?: unknown[] };
        return { ...currentTask, ...(currentTask.id === id ? { scheduledTime: scheduledTime || undefined } : {}), children: updateTasks(currentTask.children) };
      }) : [];
      month.mustDo = updateTasks(month.mustDo);
      month.chores = updateTasks(month.chores);
      month.other = updateTasks(month.other);
    }));
    return next;
  });
  const updateRoadmapTaskTitle = (id: string, title: string) => setAnnualRoadmapValue((current: unknown) => {
    const next = JSON.parse(JSON.stringify(current)) as { years?: Record<string, { months?: Record<string, Record<string, unknown>> }> };
    Object.values(next.years || {}).forEach((year) => Object.values(year.months || {}).forEach((month) => {
      const updateTasks = (tasks: unknown): unknown[] => Array.isArray(tasks) ? tasks.map((task) => {
        if (!task || typeof task !== "object") return task;
        const currentTask = task as { id?: string; children?: unknown[] };
        return { ...currentTask, ...(currentTask.id === id ? { title } : {}), children: updateTasks(currentTask.children) };
      }) : [];
      month.mustDo = updateTasks(month.mustDo);
      month.chores = updateTasks(month.chores);
      month.other = updateTasks(month.other);
    }));
    return next;
  });
  const addRoadmapChildTask = (parentId: string, title: string) => setAnnualRoadmapValue((current: unknown) => {
    const next = JSON.parse(JSON.stringify(current)) as { years?: Record<string, { months?: Record<string, Record<string, unknown>> }> };
    Object.values(next.years || {}).forEach((year) => Object.values(year.months || {}).forEach((month) => {
      const addChild = (tasks: unknown): unknown[] => Array.isArray(tasks) ? tasks.map((task) => {
        if (!task || typeof task !== "object") return task;
        const currentTask = task as { id?: string; children?: unknown[] };
        return { ...currentTask, children: currentTask.id === parentId ? [...(currentTask.children || []), { id: `roadmap-task-${Date.now()}-${Math.random().toString(16).slice(2)}`, title, scheduledDate: todayKey, children: [] }] : addChild(currentTask.children) };
      }) : [];
      month.mustDo = addChild(month.mustDo);
      month.chores = addChild(month.chores);
      month.other = addChild(month.other);
    }));
    return next;
  });
  const [todayKey, setTodayKey] = useState(() => formatDateKey(new Date()));
  const [planner, setPlanner] = useState<PlannerState>(() =>
    initialPlannerValue ? normalizePlanner(initialPlannerValue) : initialState,
  );
  const habitOrder = useSortableList(planner.habits.map(({ id }) => ({ key: id, groupId: "habits" })), (_, keys) => {
    setPlanner((current) => {
      const habitsById = new Map(current.habits.map((habit) => [habit.id, habit]));
      const ordered = keys.flatMap((id) => {
        const habit = habitsById.get(id);
        return habit ? [habit] : [];
      });
      const sortedIds = new Set(keys);
      let index = 0;
      return { ...current, habits: current.habits.map((habit) => sortedIds.has(habit.id) ? ordered[index++] : habit) };
    });
  });
  const [plannerSaver] = useState(() => createAppStateSaver("/api/planner", planner));
  const [isReady, setIsReady] = useState(Boolean(initialPlannerValue));
  const hasStartedPlannerSavingRef = useRef(false);
  const isPlannerSavingRef = useRef(false);
  const pendingPlannerSaveRef = useRef<string | null>(null);
  const [collapsedTodayDailyGroups, setCollapsedTodayDailyGroups] = useState<Record<string, boolean>>({});
  const [editingTaskTarget, setEditingTaskTarget] =
    useState<TaskEditTarget>(null);
  const [newAchievementTitle, setNewAchievementTitle] = useState("");
  const [newAchievementChildTitles, setNewAchievementChildTitles] = useState<
    Record<string, string>
  >({});
  const [expandedAchievementParents, setExpandedAchievementParents] = useState<
    Record<string, boolean>
  >(() => {
    if (typeof window === "undefined") return {};

    try {
      const stored = window.localStorage.getItem(achievementExpandedStorageKey);
      if (!stored) return {};
      const parsed = JSON.parse(stored) as Record<string, boolean>;
      return Object.fromEntries(
        Object.entries(parsed).filter(([, value]) => Boolean(value)),
      );
    } catch {
      return {};
    }
  });
  const [newDailyTaskTitles, setNewDailyTaskTitles] = useState(() =>
    createEmptyDailyTaskTitleMap(),
  );
  const [newDailyTaskTimes, setNewDailyTaskTimes] = useState<Record<DailyGroupKey, string>>({});
  const [newDailyGroupTitle, setNewDailyGroupTitle] = useState("");
  const [newDailyGroupStartTime, setNewDailyGroupStartTime] = useState("09:00");
  const [newDailyGroupEndTime, setNewDailyGroupEndTime] = useState("10:00");
  const [newDailyGroupTheme, setNewDailyGroupTheme] = useState("");
  const [isDailyGroupModalOpen, setIsDailyGroupModalOpen] = useState(false);
  const [newTodayThemeTaskTitles, setNewTodayThemeTaskTitles] = useState(() =>
    createEmptyTodayThemeTaskTitleMap(),
  );
  const [newWeeklyTaskTitle, setNewWeeklyTaskTitle] = useState("");
  const [selectedWeeklyWeekday, setSelectedWeeklyWeekday] = useState(
    () => new Date().getDay(),
  );
  const [selectedDailyPattern, setSelectedDailyPattern] = useState<DailyPattern>("work");
  const [newDailyScheduleName, setNewDailyScheduleName] = useState("");
  const [copyDailyScheduleFrom, setCopyDailyScheduleFrom] = useState<DailyPattern>("work");
  const [newMonthlyTaskTitle, setNewMonthlyTaskTitle] = useState("");
  const [scheduledInboxDrafts, setScheduledInboxDrafts] = useState<Record<ScheduledInboxBucket, { title: string; date: string; time: string }>>({
    today: { title: "", date: "", time: "" },
    week: { title: "", date: "", time: "" },
    month: { title: "", date: "", time: "" },
  });
  const [openScheduledInboxForm, setOpenScheduledInboxForm] = useState<ScheduledInboxBucket | null>(null);
  const [selectedMonthlyDay, setSelectedMonthlyDay] = useState(
    () => new Date().getDate(),
  );
  const [selectedHomeTab, setSelectedHomeTab] =
    useState<HomeTab>("today");
  const [habitMonthOffset, setHabitMonthOffset] = useState(0);
  const [newHabitTitle, setNewHabitTitle] = useState("");
  const [visionEditing, setVisionEditing] = useState(false);
  const [visionOpen, setVisionOpen] = useState(false);
  const [todayWeekOffset, setTodayWeekOffset] = useState(0);
  const [periodOffsets, setPeriodOffsets] = useState<PeriodOffsets>({
    year: 0,
    month: 0,
    week: 0,
  });
  const periodInfo = getPeriodInfo(periodOffsets);
  const periodLabels = periodInfo.labels;
  const periodKeys = periodInfo.keys;
  const remainingDays = periodInfo.remainingDays;
  const currentWeekKey = getCurrentWeekKey();
  const currentMonthKey = getCurrentMonthKey();
  const todayWeekKey = formatDateKey(getWeekStartDate(todayWeekOffset));
  const todayWeekLabel = getWeekRangeLabel(todayWeekOffset);
  const habitNow = new Date();
  const habitMonth = new Date(habitNow.getFullYear(), habitNow.getMonth() + habitMonthOffset, 1);
  const habitMonthDays = new Date(habitMonth.getFullYear(), habitMonth.getMonth() + 1, 0).getDate();
  const habitMonthLabel = `${habitMonth.getFullYear()}年${habitMonth.getMonth() + 1}月`;
  const dailyTaskGroupsByTime = useMemo(
    () => [...planner.dailyTaskGroups].sort((first, second) => first.startTime.localeCompare(second.startTime)),
    [planner.dailyTaskGroups],
  );
  const currentTime = useCurrentTime();
  const todayDailyPattern = planner.dailyPatternByWeekday[currentTime.getDay()];
  const currentTimeValue = `${String(currentTime.getHours()).padStart(2, "0")}:${String(currentTime.getMinutes()).padStart(2, "0")}`;
  const availableDailyTasks = dailyTaskGroupsByTime
    .filter((group) => group.pattern === todayDailyPattern)
    .flatMap((group) => group.tasks.map((task) => ({ group, task })))
    .filter(({ task }) => task.pattern === todayDailyPattern && !task.completedDates.includes(todayKey))
    .sort((first, second) => first.task.time.localeCompare(second.task.time));
  const currentTaskCandidates: CurrentTaskEntry[] = [
    ...availableDailyTasks.map(({ group, task }) => ({ source: "daily" as const, time: task.time, group, task })),
    ...planner.inboxTasks
      .filter((task) => task.scheduledDate === todayKey && isValidTimeValue(task.scheduledTime))
      .map((task) => ({ source: "inbox" as const, time: task.scheduledTime!, task })),
  ];
  const compareCurrentTasks = (first: CurrentTaskEntry, second: CurrentTaskEntry) =>
    first.time.localeCompare(second.time) || (first.source === "inbox" ? -1 : 1);
  const currentOrPreviousTasks = currentTaskCandidates.filter((task) => task.time <= currentTimeValue);
  const currentTaskEntry = currentOrPreviousTasks.length
    ? [...currentOrPreviousTasks].sort((first, second) => compareCurrentTasks(second, first))[0]
    : [...currentTaskCandidates].sort(compareCurrentTasks)[0];
  const weekStart = getWeekStartDate();
  const weekEnd = new Date(weekStart);
  weekEnd.setDate(weekStart.getDate() + 6);
  const weekStartKey = formatDateKey(weekStart);
  const weekEndKey = formatDateKey(weekEnd);
  const isInboxTaskOverdue = (task: PriorityTask) => {
    if (!task.scheduledDate) return false;
    if (task.scheduledDate < todayKey) return true;
    return task.scheduledDate === todayKey && Boolean(task.scheduledTime) && task.scheduledTime! < currentTimeValue;
  };
  const sortedInboxTasks = sortInboxTasksBySchedule(planner.inboxTasks);
  const scheduledInboxTasks = sortedInboxTasks.filter((task) => task.scheduledDate);
  const todayInboxTasks = scheduledInboxTasks.filter((task) => task.scheduledDate === todayKey && !isInboxTaskOverdue(task));
  const currentWeekday = currentTime.getDay();
  const currentWeekdayIndex = (currentWeekday + 6) % 7;
  const currentDayOfMonth = currentTime.getDate();
  const overdueWeeklyTasks = planner.weeklyTasks.filter(
    (task) =>
      (task.weekday + 6) % 7 < currentWeekdayIndex &&
      !task.completedWeeks.includes(getWeeklySlotKey(currentWeekKey, task.weekday)),
  );
  const overdueMonthlyTasks = planner.monthlyTasks.filter(
    (task) =>
      task.dayOfMonth < currentDayOfMonth &&
      !task.completedMonths.includes(getMonthlySlotKey(currentMonthKey, task.dayOfMonth)),
  );
  const overdueInboxTasks = scheduledInboxTasks.filter(isInboxTaskOverdue);
  const roadmapScheduledTasks = getRoadmapScheduledTasks(annualRoadmapValue);
  const isRoadmapTaskOverdue = (task: RoadmapScheduledTask) => task.scheduledDate < todayKey || (task.scheduledDate === todayKey && Boolean(task.scheduledTime) && task.scheduledTime! < currentTimeValue);
  const overdueRoadmapTasks = roadmapScheduledTasks.filter(isRoadmapTaskOverdue);
  const todayRoadmapTasks = roadmapScheduledTasks.filter((task) => task.scheduledDate === todayKey && !isRoadmapTaskOverdue(task));
  const roadmapModalTask = roadmapTaskModalId ? roadmapScheduledTasks.find((task) => task.id === roadmapTaskModalId) : undefined;
  const hasOverdueTasks = overdueWeeklyTasks.length + overdueMonthlyTasks.length + overdueInboxTasks.length + overdueRoadmapTasks.length > 0;
  const todayWeeklySlotKey = getWeeklySlotKey(currentWeekKey, currentWeekday);
  const todayWeeklyTasks = planner.weeklyTasks.filter(
    (task) => task.weekday === currentWeekday && !task.completedWeeks.includes(todayWeeklySlotKey),
  );
  const todayMonthlyTasks = planner.monthlyTasks.filter((task) => task.dayOfMonth === currentDayOfMonth);
  const hasTodaySideTasks = hasOverdueTasks || todayWeeklyTasks.length > 0 || todayMonthlyTasks.length > 0;
  const homeTabs: Array<{ key: HomeTab; label: string }> = [
    { key: "today", label: "今日" },
    { key: "roadmap", label: "ロードマップ" },
    { key: "tasks", label: "タスク" },
    { key: "habits", label: "習慣" },
    { key: "vision", label: "ビジョン" },
  ];
  const showTodayTab = selectedHomeTab === "today";
  const showTasksTab = selectedHomeTab === "tasks";
  const showHabitsTab = selectedHomeTab === "habits";
  const showVisionTab = selectedHomeTab === "vision";
  const showRoadmapTab = selectedHomeTab === "roadmap";

  useEffect(() => {
    try {
      const storedTab = window.localStorage.getItem(homeTabStorageKey);
      if (
        storedTab === "today" ||
        storedTab === "tasks" || storedTab === "habits" || storedTab === "vision" || storedTab === "roadmap"
      ) {
        setSelectedHomeTab(storedTab);
      } else if (storedTab === "inbox" || storedTab === "recurring") {
        setSelectedHomeTab("tasks");
      }
    } catch {
      return;
    }
  }, []);

  useEffect(() => {
    try {
      window.localStorage.setItem(homeTabStorageKey, selectedHomeTab);
    } catch {
      return;
    }
  }, [selectedHomeTab]);

  useEffect(() => {
    const showVisionWhenDue = () => {
      const current = new Date();
      const currentDate = formatDateKey(current);
      const currentTime = `${String(current.getHours()).padStart(2, "0")}:${String(current.getMinutes()).padStart(2, "0")}`;
      if (planner.vision.lastConfirmedDate !== currentDate && currentTime >= planner.vision.showAfterTime) setVisionOpen(true);
    };
    showVisionWhenDue();
    const intervalId = window.setInterval(showVisionWhenDue, 60_000);
    return () => window.clearInterval(intervalId);
  }, [planner.vision.lastConfirmedDate, planner.vision.showAfterTime]);

  useEffect(() => {
    try {
      const storedPattern = window.localStorage.getItem(dailyPatternStorageKey);
      if (storedPattern && planner.dailyScheduleNames[storedPattern]) setSelectedDailyPattern(storedPattern);
    } catch {
      return;
    }
  }, [planner.dailyScheduleNames]);

  useEffect(() => {
    try {
      window.localStorage.setItem(dailyPatternStorageKey, selectedDailyPattern);
    } catch {
      return;
    }
  }, [selectedDailyPattern]);

  useEffect(() => {
    let timeoutId: number | null = null;

    const scheduleNextTick = () => {
      const now = new Date();
      const nextMidnight = new Date(now);
      nextMidnight.setHours(24, 0, 0, 0);

      timeoutId = window.setTimeout(() => {
        setTodayKey(formatDateKey(new Date()));
        setSelectedMonthlyDay(new Date().getDate());
        scheduleNextTick();
      }, Math.max(0, nextMidnight.getTime() - now.getTime()));
    };

    scheduleNextTick();
    return () => {
      if (timeoutId !== null) window.clearTimeout(timeoutId);
    };
  }, []);

  useEffect(() => {
    setPlanner((current) =>
      prunePlannerCompletionState(
        current,
        todayKey,
        currentWeekKey,
        currentMonthKey,
      ),
    );
  }, [currentMonthKey, currentWeekKey, todayKey]);

  useEffect(() => {
    if (initialPlannerValue) return;

    async function migrateLocalPlanner() {
      const stored = window.localStorage.getItem(plannerStorageKey);
      if (!stored) return;

      try {
        const nextPlanner = normalizePlanner(
          JSON.parse(stored) as StoredPlannerState,
        );
        setPlanner(nextPlanner);
        if (await plannerSaver.save(nextPlanner)) window.localStorage.removeItem(plannerStorageKey);
      } catch {
        setPlanner(initialState);
      }
    }

    migrateLocalPlanner().finally(() => setIsReady(true));
  }, [initialPlannerValue]);

  useEffect(() => {
    if (!isReady) return;
    if (!hasStartedPlannerSavingRef.current) {
      hasStartedPlannerSavingRef.current = true;
      return;
    }

    const value = JSON.stringify(planner);
    pendingPlannerSaveRef.current = value;
    if (isPlannerSavingRef.current) return;
    isPlannerSavingRef.current = true;
    void (async () => {
      while (pendingPlannerSaveRef.current) {
        const nextValue = pendingPlannerSaveRef.current;
        pendingPlannerSaveRef.current = null;
        await plannerSaver.save(JSON.parse(nextValue));
      }
      isPlannerSavingRef.current = false;
    })();
  }, [isReady, planner]);

  useEffect(() => () => {
    if (pendingPlannerSaveRef.current) void plannerSaver.save(JSON.parse(pendingPlannerSaveRef.current));
  }, []);

  useEffect(() => {
    document
      .querySelectorAll<HTMLTextAreaElement>(
        ".taskList textarea",
      )
      .forEach((textarea) => {
        textarea.style.height = "auto";
        textarea.style.height = `${textarea.scrollHeight}px`;
      });
  }, [planner, expandedAchievementParents]);

  useEffect(() => {
    try {
      window.localStorage.setItem(
        achievementExpandedStorageKey,
        JSON.stringify(expandedAchievementParents),
      );
    } catch {
      // Ignore storage failures.
    }
  }, [expandedAchievementParents]);

  const achievementParents = planner.achievementTasks.filter(
    (task) => !task.parentId && task.weekKey === periodKeys.week,
  );
  const achievementChildrenByParent = planner.achievementTasks.reduce<
    Record<string, AchievementTask[]>
  >((groups, task) => {
    if (!task.parentId || task.weekKey !== periodKeys.week) return groups;
    return {
      ...groups,
      [task.parentId]: [...(groups[task.parentId] || []), task],
    };
  }, {});

  function taskEditKey(target: Exclude<TaskEditTarget, null>) {
    return `${target.kind}:${target.id}`;
  }

  function isTaskBeingEdited(target: Exclude<TaskEditTarget, null>) {
    return (
      editingTaskTarget !== null &&
      taskEditKey(editingTaskTarget) === taskEditKey(target)
    );
  }

  function beginTaskEdit(target: Exclude<TaskEditTarget, null>) {
    setEditingTaskTarget(target);
  }

  function finishTaskEdit(target: Exclude<TaskEditTarget, null>) {
    setEditingTaskTarget((current) =>
      current !== null && taskEditKey(current) === taskEditKey(target)
        ? null
        : current,
    );
  }

  function handleTaskEditKeyDown(
    event: {
      key: string;
      preventDefault: () => void;
      currentTarget: { blur: () => void };
      nativeEvent?: { isComposing?: boolean };
      isComposing?: boolean;
    },
  ) {
    if (event.isComposing || event.nativeEvent?.isComposing) {
      return;
    }

    if (event.key === "Enter") {
      event.preventDefault();
      event.currentTarget.blur();
    }
  }

  function addAchievementTask(parentId?: string) {
    const title = parentId
      ? newAchievementChildTitles[parentId]?.trim()
      : newAchievementTitle.trim();
    if (!title) return;

    setPlanner((current) => ({
      ...current,
      achievementTasks: [
        ...current.achievementTasks,
        {
          id: createId("achievement-task"),
          title,
          done: false,
          parentId,
          year: currentYear,
          weekKey: periodKeys.week,
        },
      ],
    }));

    if (parentId) {
      setExpandedAchievementParents((current) => ({
        ...current,
        [parentId]: true,
      }));
      setNewAchievementChildTitles((current) => ({
        ...current,
        [parentId]: "",
      }));
      return;
    }

    setNewAchievementTitle("");
  }

  function updateAchievementTaskTitle(id: string, title: string) {
    setPlanner((current) => ({
      ...current,
      achievementTasks: current.achievementTasks.map((task) =>
        task.id === id ? { ...task, title } : task,
      ),
    }));
  }

  function toggleAchievementTask(id: string) {
    setPlanner((current) => ({
      ...current,
      achievementTasks: current.achievementTasks.map((task) =>
        task.id === id ? { ...task, done: !task.done } : task,
      ),
    }));
  }

  function removeAchievementTask(id: string) {
    setPlanner((current) => ({
      ...current,
      achievementTasks: current.achievementTasks.filter(
        (task) => task.id !== id && task.parentId !== id,
      ),
    }));
    setExpandedAchievementParents((current) => {
      const next = { ...current };
      delete next[id];
      return next;
    });
    setNewAchievementChildTitles((current) => {
      const { [id]: _removed, ...rest } = current;
      return rest;
    });
  }

  function toggleAchievementChildren(parentId: string) {
    setExpandedAchievementParents((current) => ({
      ...current,
      [parentId]: !current[parentId],
    }));
  }

  function updateNewAchievementChildTitle(parentId: string, title: string) {
    setNewAchievementChildTitles((current) => ({
      ...current,
      [parentId]: title,
    }));
  }

  function updateTodayTaskTitle(id: string, title: string) {
    setPlanner((current) => ({
      ...current,
      todayTasks: current.todayTasks.map((task) =>
        task.id === id ? { ...task, title } : task,
      ),
    }));
  }

  function completeTodayTask(id: string) {
    setPlanner((current) => ({
      ...current,
      todayTasks: current.todayTasks.filter((task) => task.id !== id),
    }));
  }

  function renderAchievementTask(
    task: AchievementTask,
    isChild = false,
    isParent = false,
  ) {
    const editTarget = { kind: "achievement", id: task.id } as const;
    const isEditing = isTaskBeingEdited(editTarget);
    const titleLabel = isChild ? "最優先タスクの行動" : "今週の最優先タスク";
    return (
      <article
        className={
          task.done
            ? isParent
              ? "taskItem achievementItem achievementParentItem done"
              : "taskItem achievementItem done"
            : isParent
              ? "taskItem achievementItem achievementParentItem"
              : "taskItem achievementItem"
        }
        key={task.id}
      >
        <button
          className="checkButton"
          type="button"
          onClick={() => toggleAchievementTask(task.id)}
          aria-label={`${task.title || "無題の最優先タスク"}の完了を切り替え`}
        >
          ✓
        </button>
        {isEditing ? (
          <textarea
            aria-label={titleLabel}
            value={task.title}
            onChange={(event) =>
              updateAchievementTaskTitle(task.id, event.target.value)
            }
            onKeyDown={handleTaskEditKeyDown}
            onBlur={() => finishTaskEdit(editTarget)}
            rows={1}
          />
        ) : (
          <div
            className="taskTitleView"
            role="textbox"
            aria-label={titleLabel}
            aria-readonly="true"
            tabIndex={0}
            onDoubleClick={() => beginTaskEdit(editTarget)}
          >
            {task.title || " "}
          </div>
        )}
        <button
          className="iconButton"
          type="button"
          onClick={() => removeAchievementTask(task.id)}
            aria-label={`${task.title || "無題の最優先タスク"}を削除`}
        >
          ×
        </button>
        {isParent && (
          <button
            className={
              expandedAchievementParents[task.id] ?? false
                ? "achievementDisclosure expanded"
                : "achievementDisclosure"
            }
            type="button"
            onClick={() => toggleAchievementChildren(task.id)}
            aria-expanded={expandedAchievementParents[task.id] ?? false}
            aria-label={`${task.title || "最優先タスク"}の行動を開閉`}
            title="開閉"
          >
            ⌄
          </button>
        )}
      </article>
    );
  }

  function renderAchievementGroup(task: AchievementTask) {
    const children = achievementChildrenByParent[task.id] || [];
    const isExpanded = expandedAchievementParents[task.id] ?? false;
    return (
      <div className="achievementGroup" key={task.id}>
        {renderAchievementTask(task, false, true)}
        {children.length > 0 && isExpanded && (
          <div className="achievementChildren">
            {children.map((child) => renderAchievementTask(child, true))}
          </div>
        )}
        {isExpanded && (
          <form
            className="achievementGhostForm"
            onSubmit={(event) => {
              event.preventDefault();
              addAchievementTask(task.id);
            }}
          >
            <input
              aria-label={`${task.title || "達成項目"}の子項目を追加`}
              placeholder="このタスクの次の行動を追加"
              value={newAchievementChildTitles[task.id] || ""}
              onChange={(event) =>
                updateNewAchievementChildTitle(task.id, event.target.value)
              }
            />
            <button type="submit" aria-label="子項目を追加" title="追加">
              +
            </button>
          </form>
        )}
      </div>
    );
  }

  function updateGoal(key: GoalKey, value: string) {
    const periodKey = periodKeys[key];
    setPlanner((current) => ({
      ...current,
      goalsByPeriod: {
        ...current.goalsByPeriod,
        [key]: {
          ...current.goalsByPeriod[key],
          [periodKey]: value,
        },
      },
    }));
  }

  function updateTodayWeeklyGoal(value: string) {
    setPlanner((current) => ({
      ...current,
      goalsByPeriod: {
        ...current.goalsByPeriod,
        week: { ...current.goalsByPeriod.week, [todayWeekKey]: value },
      },
    }));
  }

  function updateAnnualGoal(index: number, value: string) {
    const yearKey = periodKeys.year;
    setPlanner((current) => {
      const currentGoals = [...(current.annualGoalsByPeriod[yearKey] || []), "", "", ""].slice(0, 3);
      const nextGoals = currentGoals.map((goal, goalIndex) =>
        goalIndex === index ? value : goal,
      );
      return {
        ...current,
        annualGoalsByPeriod: {
          ...current.annualGoalsByPeriod,
          [yearKey]: nextGoals,
        },
        goalsByPeriod: {
          ...current.goalsByPeriod,
          year: {
            ...current.goalsByPeriod.year,
            [yearKey]: nextGoals.filter(Boolean).join("\n"),
          },
        },
      };
    });
  }

  function removeAnnualGoal(index: number) {
    const yearKey = periodKeys.year;
    setPlanner((current) => {
      const currentGoals = [...(current.annualGoalsByPeriod[yearKey] || []), "", "", ""].slice(0, 3);
      const normalizedGoals = currentGoals.map((goal, goalIndex) => goalIndex === index ? "" : goal);
      return {
        ...current,
        annualGoalsByPeriod: {
          ...current.annualGoalsByPeriod,
          [yearKey]: normalizedGoals,
        },
        goalsByPeriod: {
          ...current.goalsByPeriod,
          year: {
            ...current.goalsByPeriod.year,
            [yearKey]: normalizedGoals.filter(Boolean).join("\n"),
          },
        },
      };
    });
  }

  function toggleAnnualGoalCompletion(index: number) {
    const yearKey = periodKeys.year;
    setPlanner((current) => {
      const currentCompletion = current.annualGoalCompletionByPeriod[yearKey] || [];
      const nextCompletion = [...currentCompletion];
      nextCompletion[index] = !nextCompletion[index];
      return {
        ...current,
        annualGoalCompletionByPeriod: {
          ...current.annualGoalCompletionByPeriod,
          [yearKey]: nextCompletion,
        },
      };
    });
  }

  function toggleGoalCompletion(key: Exclude<GoalKey, "year">) {
    const periodKey = periodKeys[key];
    setPlanner((current) => ({
      ...current,
      goalCompletionByPeriod: {
        ...current.goalCompletionByPeriod,
        [key]: {
          ...current.goalCompletionByPeriod[key],
          [periodKey]: !current.goalCompletionByPeriod[key][periodKey],
        },
      },
    }));
  }

  function changePeriod(key: GoalKey, direction: -1 | 1) {
    setPeriodOffsets((current) => ({
      ...current,
      [key]: current[key] + direction,
    }));
  }

  function openScheduledInboxTaskForm(bucket: ScheduledInboxBucket) {
    const defaults: Record<ScheduledInboxBucket, string> = {
      today: todayKey,
      week: weekEndKey,
      month: formatDateKey(new Date(currentTime.getFullYear(), currentTime.getMonth() + 1, 0)),
    };
    setScheduledInboxDrafts((current) => ({
      ...current,
      [bucket]: { ...current[bucket], date: current[bucket].date || defaults[bucket] },
    }));
    setOpenScheduledInboxForm(bucket);
  }

  function addScheduledInboxTask(bucket: ScheduledInboxBucket) {
    const draft = scheduledInboxDrafts[bucket];
    const title = draft.title.trim();
    if (!title || !draft.date) return;
    setPlanner((current) => ({
      ...current,
      inboxTasks: [
        ...current.inboxTasks,
        { id: createId("inbox-task"), title, done: false, scheduledDate: draft.date, scheduledTime: draft.time || undefined },
      ],
    }));
    setScheduledInboxDrafts((current) => ({ ...current, [bucket]: { title: "", date: "", time: current[bucket].time } }));
    setOpenScheduledInboxForm(null);
  }

  function completeInboxTask(id: string) {
    setPlanner((current) => ({
      ...current,
      inboxTasks: current.inboxTasks.filter((task) => task.id !== id),
    }));
  }

  function updateInboxTaskSchedule(id: string, scheduledDate: string) {
    if (!scheduledDate) return;
    setPlanner((current) => ({
      ...current,
      inboxTasks: current.inboxTasks.map((task) => task.id === id ? { ...task, scheduledDate } : task),
    }));
  }

  function updateInboxTaskTitle(id: string, title: string) {
    setPlanner((current) => ({ ...current, inboxTasks: current.inboxTasks.map((task) => task.id === id ? { ...task, title } : task) }));
  }

  function updateNewDailyTaskTitle(groupKey: DailyGroupKey, title: string) {
    setNewDailyTaskTitles((current) => ({
      ...current,
      [groupKey]: title,
    }));
  }

  function updateNewTodayThemeTaskTitle(groupKey: DailyGroupKey, title: string) {
    setNewTodayThemeTaskTitles((current) => ({
      ...current,
      [groupKey]: title,
    }));
  }

  function addTodayThemeTask(groupKey: DailyGroupKey) {
    const title = (newTodayThemeTaskTitles[groupKey] || "").trim();
    if (!title) return;
    setPlanner((current) => ({
      ...current,
      todayThemeTaskGroups: current.todayThemeTaskGroups.map((group) =>
        group.key === groupKey
          ? {
              ...group,
              tasks: [
                ...group.tasks,
                {
                  id: createId("today-theme-task"),
                  title,
                  done: false,
                },
              ],
            }
          : group,
      ),
    }));
    updateNewTodayThemeTaskTitle(groupKey, "");
  }

  function updateTodayThemeTaskTitle(groupKey: DailyGroupKey, id: string, title: string) {
    setPlanner((current) => ({
      ...current,
      todayThemeTaskGroups: current.todayThemeTaskGroups.map((group) =>
        group.key === groupKey
          ? {
              ...group,
              tasks: group.tasks.map((task) =>
                task.id === id ? { ...task, title } : task,
              ),
            }
          : group,
      ),
    }));
  }

  function completeTodayThemeTask(groupKey: DailyGroupKey, id: string) {
    setPlanner((current) => ({
      ...current,
      todayThemeTaskGroups: current.todayThemeTaskGroups.map((group) =>
        group.key === groupKey
          ? {
              ...group,
              tasks: group.tasks.filter((task) => task.id !== id),
            }
          : group,
      ),
    }));
  }

  function removeTodayThemeTask(groupKey: DailyGroupKey, id: string) {
    completeTodayThemeTask(groupKey, id);
  }

  function addDailyTask(groupKey: DailyGroupKey) {
    const title = (newDailyTaskTitles[groupKey] || "").trim();
    const time = newDailyTaskTimes[groupKey] || "09:00";
    if (!title || !isValidTimeValue(time)) return;
    setPlanner((current) => ({
      ...current,
      dailyTaskGroups: current.dailyTaskGroups.map((group) =>
        group.key === groupKey
          ? {
              ...group,
              tasks: [
                ...group.tasks,
                {
                  id: createId("daily-task"),
                  title,
                  time,
                  weekday: new Date().getDay(),
                  pattern: group.pattern,
                  completedDates: [],
                },
              ],
            }
          : group,
      ),
    }));
    updateNewDailyTaskTitle(groupKey, "");
  }

  function addFlatDailyTask() {
    const formGroup = dailyTaskGroupsByTime.find((group) => group.pattern === selectedDailyPattern);
    if (!formGroup) return;
    const title = (newDailyTaskTitles[formGroup.key] || "").trim();
    const time = newDailyTaskTimes[formGroup.key] || "09:00";
    if (!title || !isValidTimeValue(time)) return;
    const targetGroup = dailyTaskGroupsByTime.find((group) => group.pattern === selectedDailyPattern && group.startTime <= time && time < group.endTime) || formGroup;
    setPlanner((current) => ({
      ...current,
      dailyTaskGroups: current.dailyTaskGroups.map((group) => group.key === targetGroup.key ? {
        ...group,
        tasks: [...group.tasks, { id: createId("daily-task"), title, time, weekday: new Date().getDay(), pattern: selectedDailyPattern, completedDates: [] }],
      } : group),
    }));
    updateNewDailyTaskTitle(formGroup.key, "");
  }

  function addDailySchedule() {
    const name = newDailyScheduleName.trim();
    if (!name || Object.keys(planner.dailyScheduleNames).length >= 7) return;
    const pattern = `schedule-${Date.now()}`;
    const sourceGroups = planner.dailyTaskGroups.filter((group) => group.pattern === copyDailyScheduleFrom);
    const copiedGroups = sourceGroups.map((group) => {
      const key = getDailyGroupPatternKey(pattern, group.key.split("-").slice(1).join("-") || createId("daily-group"));
      return { ...group, key, pattern, tasks: group.tasks.map((task) => ({ ...task, id: createId("daily-task"), pattern, completedDates: [] })) };
    });
    setPlanner((current) => ({ ...current, dailyScheduleNames: { ...current.dailyScheduleNames, [pattern]: name }, dailyTaskGroups: [...current.dailyTaskGroups, ...copiedGroups], todayThemeTaskGroups: [...current.todayThemeTaskGroups, ...copiedGroups.map((group) => ({ key: group.key, tasks: [] }))] }));
    setSelectedDailyPattern(pattern);
    setNewDailyScheduleName("");
  }

  function addWeeklyTask() {
    const title = newWeeklyTaskTitle.trim();
    if (!title) return;
    setPlanner((current) => ({
      ...current,
      weeklyTasks: [
        ...current.weeklyTasks,
        {
          id: createId("weekly-task"),
          title,
          weekday: selectedWeeklyWeekday,
          completedWeeks: [],
        },
      ],
    }));
    setNewWeeklyTaskTitle("");
  }

  function addMonthlyTask() {
    const title = newMonthlyTaskTitle.trim();
    if (!title) return;
    setPlanner((current) => ({
      ...current,
      monthlyTasks: [
        ...current.monthlyTasks,
        {
          id: createId("monthly-task"),
          title,
          dayOfMonth: selectedMonthlyDay,
          completedMonths: [],
        },
      ],
    }));
    setNewMonthlyTaskTitle("");
  }

  function addHabit() {
    const title = newHabitTitle.trim();
    if (!title) return;
    setPlanner((current) => ({ ...current, habits: [...current.habits, { id: createId("habit"), title, completedDates: [] }] }));
    setNewHabitTitle("");
  }

  function toggleHabit(habitId: string, dateKey: string) {
    if (dateKey > todayKey) return;
    setPlanner((current) => ({
      ...current,
      habits: current.habits.map((habit) => habit.id === habitId ? {
        ...habit,
        completedDates: habit.completedDates.includes(dateKey) ? habit.completedDates.filter((value) => value !== dateKey) : [...habit.completedDates, dateKey],
      } : habit),
    }));
  }

  function removeHabit(id: string) {
    setPlanner((current) => ({ ...current, habits: current.habits.filter((habit) => habit.id !== id) }));
  }

  function updateDailyTaskGroupTheme(groupKey: DailyGroupKey, theme: string) {
    setPlanner((current) => ({
      ...current,
      dailyTaskGroups: current.dailyTaskGroups.map((group) =>
        group.key === groupKey ? { ...group, theme } : group,
      ),
    }));
  }

  function updateDailyTaskGroup(groupKey: DailyGroupKey, value: Partial<Pick<DailyTaskGroup, "title" | "startTime" | "endTime" | "theme">>) {
    setPlanner((current) => ({
      ...current,
      dailyTaskGroups: current.dailyTaskGroups.map((group) =>
        group.key === groupKey ? { ...group, ...value } : group,
      ),
    }));
  }

  function addDailyTaskGroup() {
    const title = newDailyGroupTitle.trim();
    if (!title || !isValidTimeValue(newDailyGroupStartTime) || !isValidTimeValue(newDailyGroupEndTime)) return;
    const key = getDailyGroupPatternKey(selectedDailyPattern, createId("daily-group"));
    setPlanner((current) => ({
      ...current,
      dailyTaskGroups: [...current.dailyTaskGroups, { key, pattern: selectedDailyPattern, title, startTime: newDailyGroupStartTime, endTime: newDailyGroupEndTime, theme: newDailyGroupTheme, tasks: [] }],
      todayThemeTaskGroups: [...current.todayThemeTaskGroups, { key, tasks: [] }],
    }));
    setNewDailyTaskTitles((current) => ({ ...current, [key]: "" }));
    setNewDailyGroupTitle("");
    setNewDailyGroupTheme("");
    setIsDailyGroupModalOpen(false);
  }

  function removeDailyTaskGroup(groupKey: DailyGroupKey) {
    setPlanner((current) => ({
      ...current,
      dailyTaskGroups: current.dailyTaskGroups.filter((group) => group.key !== groupKey),
      todayThemeTaskGroups: current.todayThemeTaskGroups.filter((group) => group.key !== groupKey),
    }));
  }

  function setDailyPatternForWeekday(weekday: number) {
    setPlanner((current) => ({
      ...current,
      dailyPatternByWeekday: {
        ...current.dailyPatternByWeekday,
        [weekday]: selectedDailyPattern,
      },
    }));
  }

  function updateDailyTaskTitle(groupKey: DailyGroupKey, id: string, title: string) {
    setPlanner((current) => ({
      ...current,
      dailyTaskGroups: current.dailyTaskGroups.map((group) =>
        group.key === groupKey
          ? {
              ...group,
              tasks: group.tasks.map((task) =>
                task.id === id ? { ...task, title } : task,
              ),
            }
          : group,
      ),
    }));
  }

  function updateDailyTaskTime(groupKey: DailyGroupKey, id: string, time: string) {
    setPlanner((current) => ({
      ...current,
      dailyTaskGroups: current.dailyTaskGroups.map((group) =>
        group.key === groupKey
          ? { ...group, tasks: group.tasks.map((task) => task.id === id ? { ...task, time } : task) }
          : group,
      ),
    }));
  }

  function toggleDailyTask(groupKey: DailyGroupKey, id: string) {
    setPlanner((current) => ({
      ...current,
      dailyTaskGroups: current.dailyTaskGroups.map((group) =>
        group.key === groupKey
          ? {
              ...group,
              tasks: group.tasks.map((task) => {
                if (task.id !== id) return task;
                const isCompleted = task.completedDates.includes(todayKey);
                return {
                  ...task,
                  completedDates: isCompleted
                    ? task.completedDates.filter((date) => date !== todayKey)
                    : [...task.completedDates, todayKey],
                };
              }),
            }
          : group,
      ),
    }));
  }

  function removeDailyTask(groupKey: DailyGroupKey, id: string) {
    setPlanner((current) => ({
      ...current,
      dailyTaskGroups: current.dailyTaskGroups.map((group) =>
        group.key === groupKey
          ? {
              ...group,
              tasks: group.tasks.filter((task) => task.id !== id),
            }
          : group,
      ),
    }));
  }

  function updateWeeklyTaskTitle(id: string, title: string) {
    setPlanner((current) => ({
      ...current,
      weeklyTasks: current.weeklyTasks.map((task) =>
        task.id === id ? { ...task, title } : task,
      ),
    }));
  }

  function toggleSelectedWeeklyWeekday(weekday: number) {
    setSelectedWeeklyWeekday(weekday);
  }

  function toggleWeeklyTask(id: string, weekday = selectedWeeklyWeekday) {
    setPlanner((current) => ({
      ...current,
      weeklyTasks: current.weeklyTasks.map((task) => {
        if (task.id !== id) return task;
        if (task.weekday !== weekday) return task;
        const weeklySlotKey = getWeeklySlotKey(currentWeekKey, weekday);
        const isCompleted = task.completedWeeks.includes(weeklySlotKey);
        return {
          ...task,
          completedWeeks: isCompleted
            ? task.completedWeeks.filter((slot) => slot !== weeklySlotKey)
            : [...task.completedWeeks, weeklySlotKey],
        };
      }),
    }));
  }

  function removeWeeklyTask(id: string) {
    setPlanner((current) => ({
      ...current,
      weeklyTasks: current.weeklyTasks.filter((task) => task.id !== id),
    }));
  }

  function updateMonthlyTaskTitle(id: string, title: string) {
    setPlanner((current) => ({
      ...current,
      monthlyTasks: current.monthlyTasks.map((task) =>
        task.id === id ? { ...task, title } : task,
      ),
    }));
  }

  function toggleSelectedMonthlyDay(dayOfMonth: number) {
    setSelectedMonthlyDay(dayOfMonth);
  }

  function toggleMonthlyTask(id: string, dayOfMonth = selectedMonthlyDay) {
    setPlanner((current) => ({
      ...current,
      monthlyTasks: current.monthlyTasks.map((task) => {
        if (task.id !== id) return task;
        if (task.dayOfMonth !== dayOfMonth) return task;
        const monthlySlotKey = getMonthlySlotKey(currentMonthKey, dayOfMonth);
        const isCompleted = task.completedMonths.includes(monthlySlotKey);
        return {
          ...task,
          completedMonths: isCompleted
            ? task.completedMonths.filter((slot) => slot !== monthlySlotKey)
            : [...task.completedMonths, monthlySlotKey],
        };
      }),
    }));
  }

  function removeMonthlyTask(id: string) {
    setPlanner((current) => ({
      ...current,
      monthlyTasks: current.monthlyTasks.filter((task) => task.id !== id),
    }));
  }

  function renderWeekdayToggles(
    selectedWeekday: number,
    onToggle: (weekday: number) => void,
  ) {
    return (
      <div className="weekdayToggleRow">
        {weekdayOrder.map((weekday) => {
          const isActive = selectedWeekday === weekday;
          return (
            <button
              key={weekday}
              className={isActive ? "weekdayToggle active" : "weekdayToggle"}
              type="button"
              onClick={() => onToggle(weekday)}
              aria-pressed={isActive}
              aria-label={getWeekdayLabel(weekday)}
            >
              {weekdayLabels[weekday]}
            </button>
          );
        })}
      </div>
    );
  }

  function renderDailyPatternWeekdayToggles() {
    return (
      <div className="weekdayToggleRow" aria-label={`${planner.dailyScheduleNames[selectedDailyPattern] || "スケジュール"}を適用する曜日`}>
        {weekdayOrder.map((weekday) => {
          const isActive = planner.dailyPatternByWeekday[weekday] === selectedDailyPattern;
          return (
            <button
              key={weekday}
              className={isActive ? "weekdayToggle active" : "weekdayToggle"}
              type="button"
              onClick={() => setDailyPatternForWeekday(weekday)}
              aria-pressed={isActive}
              aria-label={`${getWeekdayLabel(weekday)}に${planner.dailyScheduleNames[selectedDailyPattern] || "スケジュール"}を適用`}
            >
              {weekdayLabels[weekday]}
            </button>
          );
        })}
      </div>
    );
  }

  function renderMonthdayToggles(
    selectedDay: number,
    onToggle: (dayOfMonth: number) => void,
  ) {
    const monthDays = Array.from({ length: 31 }, (_, index) => index + 1);
    return (
      <div className="monthdayToggleRow">
        {monthDays.map((day) => {
          const isActive = selectedDay === day;
          return (
            <button
              key={day}
              className={isActive ? "monthdayToggle active" : "monthdayToggle"}
              type="button"
              onClick={() => onToggle(day)}
              aria-pressed={isActive}
              aria-label={`${day}日`}
            >
              {day}
            </button>
          );
        })}
      </div>
    );
  }

  function renderDailyTaskGroup(group: DailyTaskGroup, pattern: DailyPattern) {
    const groupLabel = group.title || "無題のグループ";
    const tasks = group.tasks
      .filter((task) => task.pattern === pattern)
      .sort((first, second) => first.time.localeCompare(second.time));

    return (
      <section className="dailyGroupCard" key={group.key} aria-label={`${groupLabel}の毎日タスク`}>
        <div className="sectionHeader dailyGroupHeader">
          <input className="dailyGroupTitleInput" aria-label="グループ名" value={group.title} onChange={(event) => updateDailyTaskGroup(group.key, { title: event.currentTarget.value })} />
          <button className="iconButton dailyGroupDeleteButton" type="button" onClick={() => removeDailyTaskGroup(group.key)} aria-label={`${groupLabel}を削除`}>×</button>
        </div>
        <div className="dailyGroupMetaFields"><div className="dailyGroupNameTimeFields"><input type="time" aria-label={`${groupLabel}の開始時刻`} value={group.startTime} onChange={(event) => updateDailyTaskGroup(group.key, { startTime: event.currentTarget.value })} /><span>〜</span><input type="time" aria-label={`${groupLabel}の終了時刻`} value={group.endTime} onChange={(event) => updateDailyTaskGroup(group.key, { endTime: event.currentTarget.value })} /></div><input aria-label={`${groupLabel}のテーマ`} placeholder="テーマ" value={group.theme} onChange={(event) => updateDailyTaskGroup(group.key, { theme: event.currentTarget.value })} /></div>
        <form
          className="taskForm dailyTaskForm"
          onSubmit={(event) => {
            event.preventDefault();
            addDailyTask(group.key);
          }}
        >
          <input className="dailyTaskTimeInput" aria-label={`${groupLabel}のタスク時刻`} type="time" value={newDailyTaskTimes[group.key] || "09:00"} onChange={(event) => { const time = event.currentTarget.value; setNewDailyTaskTimes((current) => ({ ...current, [group.key]: time })); }} />
          <input
            aria-label={`${groupLabel}の毎日タスクを追加`}
            value={newDailyTaskTitles[group.key] || ""}
            onChange={(event) => updateNewDailyTaskTitle(group.key, event.target.value)}
          />
          <button
            className="recurringAddButton"
            type="submit"
            aria-label={`${groupLabel}の毎日タスクを追加`}
          >
            +
          </button>
        </form>
        <div className="taskList">
          {tasks.length === 0 && (
            <p className="emptyText">タスクはありません。</p>
          )}
          {tasks.map((task) => {
            const editTarget = { kind: "daily", id: task.id } as const;
            const isEditing = isTaskBeingEdited(editTarget);
            return (
              <article
                className="taskItem dailyItem noCompletion"
                key={task.id}
              >
                <input className="dailyTaskTimeInput" aria-label={`${task.title || "タスク"}の時刻`} type="time" value={task.time} onChange={(event) => updateDailyTaskTime(group.key, task.id, event.currentTarget.value)} />
                {isEditing ? (
                  <textarea
                    aria-label="毎日のタスク"
                    value={task.title}
                    onChange={(event) =>
                      updateDailyTaskTitle(group.key, task.id, event.target.value)
                    }
                    onKeyDown={handleTaskEditKeyDown}
                    onBlur={() => finishTaskEdit(editTarget)}
                    rows={1}
                  />
                ) : (
                  <div
                    className="taskTitleView"
                    role="textbox"
                    aria-label="毎日のタスク"
                    aria-readonly="true"
                    tabIndex={0}
                    onDoubleClick={() => beginTaskEdit(editTarget)}
                  >
                    {task.title || " "}
                  </div>
                )}
                <button
                  className="iconButton"
                  type="button"
                  onClick={() => removeDailyTask(group.key, task.id)}
                  aria-label={`${task.title || "無題のタスク"}を削除`}
                >
                  ×
                </button>
              </article>
            );
          })}
        </div>
      </section>
    );
  }

  function renderFlatDailyTask(group: DailyTaskGroup, task: DailyTask) {
    const editTarget = { kind: "daily", id: task.id } as const;
    const isEditing = isTaskBeingEdited(editTarget);
    return <article className="taskItem dailyItem noCompletion" key={task.id}>
      <input className="dailyTaskTimeInput" aria-label={`${task.title || "タスク"}の時刻`} type="time" value={task.time} onChange={(event) => updateDailyTaskTime(group.key, task.id, event.currentTarget.value)} />
      {isEditing ? <textarea aria-label="毎日のタスク" value={task.title} onChange={(event) => updateDailyTaskTitle(group.key, task.id, event.target.value)} onKeyDown={handleTaskEditKeyDown} onBlur={() => finishTaskEdit(editTarget)} rows={1} /> : <div className="taskTitleView" role="textbox" aria-label="毎日のタスク" aria-readonly="true" tabIndex={0} onDoubleClick={() => beginTaskEdit(editTarget)}>{task.title || " "}</div>}
      <button className="iconButton" type="button" onClick={() => removeDailyTask(group.key, task.id)} aria-label={`${task.title || "無題のタスク"}を削除`}>×</button>
    </article>;
  }

  function renderTodayDailyGroup(group: DailyTaskGroup) {
    const groupLabel = group.title || "無題のグループ";
    const todayThemeGroup =
      planner.todayThemeTaskGroups.find((item) => item.key === group.key) || null;
    const todayPattern = planner.dailyPatternByWeekday[new Date().getDay()];
    const tasks = group.tasks
      .filter((task) => task.pattern === todayPattern)
      .sort((first, second) => first.time.localeCompare(second.time));
    const isCollapsed = Boolean(collapsedTodayDailyGroups[group.key]);

    return (
      <section
        className={`dailyGroupCard ${`dailyGroupTone-${group.key}`}${isCollapsed ? " isCollapsed" : ""}`}
        key={group.key}
        aria-label={`${groupLabel}の今日のタスク`}
      >
        <button
          className="sectionHeader dailyGroupHeader dailyGroupToggle"
          type="button"
          aria-expanded={!isCollapsed}
          onClick={() => setCollapsedTodayDailyGroups((current) => ({ ...current, [group.key]: !current[group.key] }))}
        >
          <span><strong>{groupLabel}</strong> <span className="dailyGroupTime">{formatTimeLabel(group.startTime)}〜{formatTimeLabel(group.endTime)}</span></span>
          <span className="dailyGroupHeaderRight"><span className="sectionMeta">{group.theme || "テーマ未設定"}</span><span className="dailyGroupChevron" aria-hidden="true">⌃</span></span>
        </button>
        {!isCollapsed && <div className="taskList">
          {(!todayThemeGroup || todayThemeGroup.tasks.length === 0) && tasks.length === 0 && (
            <p className="emptyText">タスクはありません。</p>
          )}
          {todayThemeGroup?.tasks.map((task) => {
            const editTarget = { kind: "today", id: task.id } as const;
            const isEditing = isTaskBeingEdited(editTarget);
            return (
              <article className="taskItem dailyItem dailyOneoffItem" key={task.id}>
                <button
                  className="checkButton"
                  type="button"
                  onClick={() => completeTodayThemeTask(group.key, task.id)}
                  aria-label={`${task.title || "無題のタスク"}を完了`}
                >
                  ✓
                </button>
                {isEditing ? (
                  <textarea
                    aria-label="今日の通常タスク"
                    value={task.title}
                    onChange={(event) =>
                      updateTodayThemeTaskTitle(group.key, task.id, event.target.value)
                    }
                    onKeyDown={handleTaskEditKeyDown}
                    onBlur={() => finishTaskEdit(editTarget)}
                    rows={1}
                  />
                ) : (
                  <div
                    className="taskTitleView"
                    role="textbox"
                    aria-label="今日の通常タスク"
                    aria-readonly="true"
                    tabIndex={0}
                    onDoubleClick={() => beginTaskEdit(editTarget)}
                  >
                    {task.title || " "}
                  </div>
                )}
                <button
                  className="iconButton"
                  type="button"
                  onClick={() => removeTodayThemeTask(group.key, task.id)}
                  aria-label={`${task.title || "無題のタスク"}を削除`}
                >
                  ×
                </button>
              </article>
            );
          })}
          {tasks.map((task) => {
            const isCompleted = task.completedDates.includes(todayKey);
            const isCurrentTask = currentTaskEntry?.source === "daily" && currentTaskEntry.task.id === task.id;
            const editTarget = { kind: "daily", id: task.id } as const;
            const isEditing = isTaskBeingEdited(editTarget);
            return (
              <article
                className={`${isCompleted ? "taskItem done dailyItem" : "taskItem dailyItem"}${isCurrentTask ? " isCurrentTask" : ""}`}
                key={task.id}
              >
                <button
                  className="checkButton"
                  type="button"
                  onClick={() => toggleDailyTask(group.key, task.id)}
                  aria-label={`${task.title || "無題のタスク"}の完了を切り替え`}
                >
                  ✓
                </button>
                {isEditing ? (
                  <textarea
                    aria-label="毎日のタスク"
                    value={task.title}
                    onChange={(event) =>
                      updateDailyTaskTitle(group.key, task.id, event.target.value)
                    }
                    onKeyDown={handleTaskEditKeyDown}
                    onBlur={() => finishTaskEdit(editTarget)}
                    rows={1}
                  />
                ) : (
                  <div
                    className="taskTitleView recurringTaskTitleView"
                    role="textbox"
                    aria-label="毎日のタスク"
                    aria-readonly="true"
                    tabIndex={0}
                    onDoubleClick={() => beginTaskEdit(editTarget)}
                  >
                    <span className="recurringInlineBadge" aria-label="繰り返し">↻</span>
                    <span className="dailyTaskTimeBadge">{formatTimeLabel(task.time)}</span>
                    <span>{task.title || " "}</span>
                  </div>
                )}
                <button
                  className="iconButton"
                  type="button"
                  onClick={() => removeDailyTask(group.key, task.id)}
                  aria-label={`${task.title || "無題のタスク"}を削除`}
                >
                  ×
                </button>
              </article>
            );
          })}
        </div>}
      </section>
    );
  }

  function renderWeeklyTask(
    task: WeeklyTask,
    activeWeekday = selectedWeeklyWeekday,
    showCompletion = true,
  ) {
    const editTarget = { kind: "weekly", id: task.id } as const;
    const isEditing = isTaskBeingEdited(editTarget);
    const activeWeeklySlotKey = getWeeklySlotKey(currentWeekKey, activeWeekday);
    const isTodayScheduled = task.weekday === activeWeekday;
    const isCompleted = showCompletion && task.completedWeeks.includes(activeWeeklySlotKey);
    return (
      <article
        className={isCompleted ? `taskItem done weeklyItem${showCompletion ? "" : " noCompletion"}` : `taskItem weeklyItem${showCompletion ? "" : " noCompletion"}`}
        key={task.id}
      >
        {showCompletion && <button
          className="checkButton"
          type="button"
          onClick={() => toggleWeeklyTask(task.id, activeWeekday)}
          disabled={!isTodayScheduled}
          aria-label={
            isTodayScheduled
              ? `${task.title || "無題のタスク"}を今週分完了`
              : `${task.title || "無題のタスク"}は今日は対象外`
          }
        >
          ✓
        </button>}
        {isEditing ? (
          <textarea
            aria-label="毎週やること"
            value={task.title}
            onChange={(event) =>
              updateWeeklyTaskTitle(task.id, event.target.value)
            }
            onKeyDown={handleTaskEditKeyDown}
            onBlur={() => finishTaskEdit(editTarget)}
            rows={1}
          />
        ) : (
          <div
            className="taskTitleView"
            role="textbox"
            aria-label="毎週やること"
            aria-readonly="true"
            tabIndex={0}
            onDoubleClick={() => beginTaskEdit(editTarget)}
          >
            {showCompletion && <span className="weeklyTaskDate">{formatMonthDay(getDateForWeekday(task.weekday))}（{weekdayLabels[task.weekday]}）</span>}
            <span>{task.title || " "}</span>
          </div>
        )}
        <button
          className="iconButton"
          type="button"
          onClick={() => removeWeeklyTask(task.id)}
          aria-label={`${task.title || "無題のタスク"}を削除`}
        >
          ×
        </button>
        <div className="weeklyItemWeekdays">
          <span className="weeklyItemDayBadge">{getWeekdayLabel(task.weekday)}</span>
        </div>
      </article>
    );
  }

  function renderMonthlyTask(
    task: MonthlyTask,
    activeDayOfMonth = selectedMonthlyDay,
    showCompletion = true,
  ) {
    const editTarget = { kind: "monthly", id: task.id } as const;
    const isEditing = isTaskBeingEdited(editTarget);
    const activeMonthlySlotKey = getMonthlySlotKey(currentMonthKey, activeDayOfMonth);
    const isTodayScheduled = task.dayOfMonth === activeDayOfMonth;
    const isCompleted = task.completedMonths.includes(activeMonthlySlotKey);
    return (
      <article
        className={isCompleted ? `taskItem done monthlyItem${showCompletion ? "" : " noCompletion"}` : `taskItem monthlyItem${showCompletion ? "" : " noCompletion"}`}
        key={task.id}
      >
        {showCompletion && <button
          className="checkButton"
          type="button"
          onClick={() => toggleMonthlyTask(task.id, activeDayOfMonth)}
          disabled={!isTodayScheduled}
          aria-label={
            isTodayScheduled
              ? `${task.title || "無題のタスク"}を今月分完了`
              : `${task.title || "無題のタスク"}は選択中の日付の対象外`
          }
        >
          ✓
        </button>}
        {isEditing ? (
          <textarea
            aria-label="毎月やること"
            value={task.title}
            onChange={(event) =>
              updateMonthlyTaskTitle(task.id, event.target.value)
            }
            onKeyDown={handleTaskEditKeyDown}
            onBlur={() => finishTaskEdit(editTarget)}
            rows={1}
          />
        ) : (
          <div
            className="taskTitleView"
            role="textbox"
            aria-label="毎月やること"
            aria-readonly="true"
            tabIndex={0}
            onDoubleClick={() => beginTaskEdit(editTarget)}
          >
            {task.title || " "}
          </div>
        )}
        <button
          className="iconButton"
          type="button"
          onClick={() => removeMonthlyTask(task.id)}
          aria-label={`${task.title || "無題のタスク"}を削除`}
        >
          ×
        </button>
        <div className="monthlyItemDays">
          <span className="monthlyItemDayBadge">{task.dayOfMonth}日</span>
        </div>
      </article>
    );
  }

  function renderTodaySchedule(scheduledDate: string, scheduledTime?: string, onDateChange?: (value: string) => void) {
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    const label = scheduledDate === todayKey ? "今日" : scheduledDate === formatDateKey(tomorrow) ? "明日" : scheduledDate.slice(5).replace("-", "/");
    const dateLabel = withTaskDateWeekday(label, scheduledDate);
    const todayClass = scheduledDate === todayKey ? " isToday" : "";
    return <div className="scheduledInboxMeta">
      {onDateChange ? <label className={`scheduledInboxDate scheduledInboxDateEditor${todayClass}`}><svg aria-hidden="true" viewBox="0 0 24 24"><path d="M7 3v3M17 3v3M4 9h16M5 5h14a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1Z" /></svg><span>{dateLabel}</span><input type="date" value={scheduledDate} onChange={(event) => onDateChange(event.currentTarget.value)} aria-label="実行日を変更" /></label> : <time className={`scheduledInboxDate${todayClass}`} dateTime={scheduledDate}><svg aria-hidden="true" viewBox="0 0 24 24"><path d="M7 3v3M17 3v3M4 9h16M5 5h14a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1Z" /></svg><span>{dateLabel}</span></time>}
      {scheduledTime && <time className="scheduledInboxTime" dateTime={scheduledTime}>{formatTimeLabel(scheduledTime)}</time>}
    </div>;
  }

  function renderScheduledInboxTask(task: PriorityTask) {
    return (
      <article className={`taskItem scheduledInboxTask${isInboxTaskOverdue(task) ? " taskItemImportant" : ""}${currentTaskEntry?.source === "inbox" && currentTaskEntry.task.id === task.id ? " isCurrentTask" : ""}`} key={task.id}>
        <button
          className="checkButton"
          type="button"
          onClick={() => completeInboxTask(task.id)}
          aria-label={`${task.title || "無題のタスク"}を完了`}
        />
        <div className="taskTitleView todayEditableTaskTitle" contentEditable suppressContentEditableWarning role="textbox" aria-label="タスク名" title="クリックして編集" onBlur={(event) => updateInboxTaskTitle(task.id, event.currentTarget.textContent?.trim() || task.title)}>{task.title || " "}</div>
        {task.scheduledDate && renderTodaySchedule(task.scheduledDate, task.scheduledTime, (value) => updateInboxTaskSchedule(task.id, value))}
      </article>
    );
  }

  function renderTodayRoadmapTask(task: RoadmapScheduledTask) {
    return <article className="todayRoadmapTaskGroup" key={task.id}>
      <div className="taskItem scheduledInboxTask todayRoadmapTask">
        <button className="checkButton" type="button" onClick={() => completeRoadmapTask(task.id)} aria-label={`${task.title || "無題のタスク"}を完了`} />
        <button className="taskTitleView todayRoadmapTaskOpen" type="button" onClick={() => { setRoadmapTaskModalId(task.id); setRoadmapChildFormOpen(false); }}><span>{task.title || "無題のタスク"}</span>{task.parentTitle && <small className="todayRoadmapParentTitle">{task.parentTitle}</small>}</button>
        {renderTodaySchedule(task.scheduledDate, task.scheduledTime, (value) => updateRoadmapTaskSchedule(task.id, value))}
      </div>
      {task.children && task.children.length > 0 && <div className="todayRoadmapChildren">{task.children.map((child) => <div className={`todayRoadmapChild${child.done ? " done" : ""}`} key={child.id}><button className="checkButton" type="button" onClick={() => toggleRoadmapTaskDone(child.id)} aria-label={`${child.title || "無題の子タスク"}の完了を切り替え`}>{child.done ? "✓" : ""}</button><button className="todayRoadmapChildTitle" type="button" onClick={() => { setRoadmapTaskModalId(task.id); setRoadmapChildFormOpen(false); }}>{child.title || "無題の子タスク"}</button>{renderTodaySchedule(child.scheduledDate || task.scheduledDate, child.scheduledTime, (value) => updateRoadmapTaskSchedule(child.id, value))}</div>)}{todayRoadmapChildFormId === task.id ? <form className="todayRoadmapChildAdd" onSubmit={(event) => { event.preventDefault(); const title = (todayRoadmapChildDrafts[task.id] || "").trim(); if (!title) return; addRoadmapChildTask(task.id, title); setTodayRoadmapChildDrafts((current) => ({ ...current, [task.id]: "" })); setTodayRoadmapChildFormId(null); }}><input autoFocus value={todayRoadmapChildDrafts[task.id] || ""} onChange={(event) => setTodayRoadmapChildDrafts((current) => ({ ...current, [task.id]: event.currentTarget.value }))} placeholder="子タスク" aria-label={`${task.title}の子タスク`} /><button type="submit">追加</button></form> : <button className="annualRoadmapAddTask todayRoadmapChildAddTrigger" type="button" onClick={() => setTodayRoadmapChildFormId(task.id)}>＋ 子タスクを追加</button>}</div>}
    </article>;
  }

  function renderScheduledInboxEmptyState(bucket: ScheduledInboxBucket, label: string) {
    const draft = scheduledInboxDrafts[bucket];
    if (openScheduledInboxForm !== bucket) {
      return <button className="emptyScheduleButton" type="button" onClick={() => openScheduledInboxTaskForm(bucket)}>タスクはありません。</button>;
    }

    return <form className="scheduledInboxAddForm" onSubmit={(event) => { event.preventDefault(); addScheduledInboxTask(bucket); }}>
      <input aria-label={`${label}のタスク名`} placeholder="タスク名" value={draft.title} onChange={(event) => setScheduledInboxDrafts((current) => ({ ...current, [bucket]: { ...current[bucket], title: event.target.value } }))} autoFocus />
      <input aria-label={`${label}の実行日`} type="date" value={draft.date} onChange={(event) => setScheduledInboxDrafts((current) => ({ ...current, [bucket]: { ...current[bucket], date: event.target.value } }))} />
      <input aria-label={`${label}の実行時刻`} type="time" value={draft.time} onChange={(event) => setScheduledInboxDrafts((current) => ({ ...current, [bucket]: { ...current[bucket], time: event.target.value } }))} />
      <button type="submit">追加</button>
    </form>;
  }

  return (
    <main className="shell homeShell">
      <section className="homeColumns" aria-label="今日の管理">
        <section className="homeColumn goalColumn" aria-label="目標">
          <div className="goalNest">
            <section className="goalPanel goalYearPanel">
              <div className="goalHeading">
                <span>
                  年間目標
                </span>
                <span className="periodSwitcher">
                  <button
                    type="button"
                    onClick={() => changePeriod("year", -1)}
                    aria-label="年の目標を前へ"
                  >
                    &lt;
                  </button>
                  <span className="periodMeta">
                    <time>{periodLabels.year}</time>
                    <span>残り{remainingDays.year}日</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => changePeriod("year", 1)}
                    aria-label="年の目標を次へ"
                  >
                    &gt;
                  </button>
                </span>
              </div>
              <div className="homeAnnualGoalList">
                {[...(planner.annualGoalsByPeriod[periodKeys.year] || []), "", "", ""].slice(0, 3).map((goal, index) => (
                  <div className="homeAnnualGoalRow" key={`${periodKeys.year}-${index}`}>
                    <span aria-hidden="true">{index + 1}.</span>
                    <button
                      className={`checkButton${planner.annualGoalCompletionByPeriod[periodKeys.year]?.[index] ? " checked" : ""}`}
                      type="button"
                      onClick={() => toggleAnnualGoalCompletion(index)}
                      aria-label={`年の目標 ${index + 1}の完了を切り替え`}
                    >✓</button>
                    <GoalTextField
                      className="goalLineInput"
                      ariaLabel={`年の目標 ${index + 1}`}
                      placeholder={`${getGoalLabel("year", periodOffsets.year, periodLabels.year)}を入力してください`}
                      value={goal}
                      onChange={(value) => updateAnnualGoal(index, value)}
                    />
                    <button className="iconButton" type="button" onClick={() => removeAnnualGoal(index)} aria-label={`年の目標 ${index + 1}を削除`}>×</button>
                  </div>
                ))}
              </div>
            </section>
            <div className="goalSecondaryColumn">
              <section className="goalPanel goalMonthPanel">
                <div className="goalHeading">
                  <span>
                    {getGoalLabel(
                      "month",
                      periodOffsets.month,
                      periodLabels.month,
                    )}
                  </span>
                  <span className="periodSwitcher">
                    <button
                      type="button"
                      onClick={() => changePeriod("month", -1)}
                      aria-label="月の目標を前へ"
                    >
                      &lt;
                    </button>
                    <span className="periodMeta">
                      <time>{periodLabels.month}</time>
                      <span>残り{remainingDays.month}日</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => changePeriod("month", 1)}
                      aria-label="月の目標を次へ"
                    >
                      &gt;
                    </button>
                  </span>
                </div>
                <div className="goalInputRow">
                  <button className={`checkButton${planner.goalCompletionByPeriod.month[periodKeys.month] ? " checked" : ""}`} type="button" onClick={() => toggleGoalCompletion("month")} aria-label="月の目標の完了を切り替え">✓</button>
                  <GoalTextField
                    className="goalLineInput"
                    ariaLabel="月の目標"
                    placeholder={`${getGoalLabel("month", periodOffsets.month, periodLabels.month)}を入力してください`}
                    value={planner.goalsByPeriod.month[periodKeys.month] || ""}
                    onChange={(value) => updateGoal("month", value)}
                  />
                </div>
              </section>
                <section className="goalPanel goalWeekPanel">
                  <div className="goalHeading">
                    <span>
                      {getGoalLabel(
                        "week",
                        periodOffsets.week,
                        periodLabels.week,
                      )}
                    </span>
                    <span className="periodSwitcher">
                      <button
                        type="button"
                        onClick={() => changePeriod("week", -1)}
                        aria-label="週の目標を前へ"
                      >
                        &lt;
                      </button>
                      <span className="periodMeta">
                        <time>{periodLabels.week}</time>
                        <span>残り{remainingDays.week}日</span>
                      </span>
                      <button
                        type="button"
                        onClick={() => changePeriod("week", 1)}
                        aria-label="週の目標を次へ"
                      >
                        &gt;
                      </button>
                    </span>
                  </div>
                  <div className="goalInputRow">
                    <button className={`checkButton${planner.goalCompletionByPeriod.week[periodKeys.week] ? " checked" : ""}`} type="button" onClick={() => toggleGoalCompletion("week")} aria-label="週の目標の完了を切り替え">✓</button>
                    <GoalTextField
                      className="goalWeekInput"
                      ariaLabel="週の目標"
                      placeholder={`${getGoalLabel("week", periodOffsets.week, periodLabels.week)}を入力してください`}
                      value={planner.goalsByPeriod.week[periodKeys.week] || ""}
                      onChange={(value) => updateGoal("week", value)}
                    />
                  </div>
                </section>
            </div>
            <section className="goalTaskPanel" aria-label="今週の最優先タスク">
              <div className="sectionHeader">
                <div>
                  <h3>今週の最優先タスク</h3>
                  <p>{planner.goalsByPeriod.week[periodKeys.week] || "今週の目標を入力すると、ここに達成のためのタスクを整理できます。"}</p>
                </div>
              </div>
              <form className="taskForm goalTaskCreateForm" onSubmit={(event) => { event.preventDefault(); addAchievementTask(); }}>
                <input aria-label="今週の最優先タスクを追加" placeholder="今週、前に進めるタスク" value={newAchievementTitle} onChange={(event) => setNewAchievementTitle(event.target.value)} />
                <button type="submit" aria-label="今週の最優先タスクを追加">＋</button>
              </form>
              <div className="taskList">
                {achievementParents.length === 0 ? <p className="emptyText">最優先タスクはありません。</p> : achievementParents.map(renderAchievementGroup)}
              </div>
            </section>
          </div>
        </section>

        <section className="homeColumn homeTabWorkspace" aria-label="タスクの切り替え">
          <div className="tabList homeTabList" role="tablist" aria-label="タブ切り替え">
            {homeTabs.map((tab) => {
              const isActive = selectedHomeTab === tab.key;
              return (
                <button
                  key={tab.key}
                  className={isActive ? "tabButton active" : "tabButton"}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => setSelectedHomeTab(tab.key)}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          {showTodayTab && (
            <section className="homeTabPanel todayLayout" aria-label="今日のタスク">
              <section className={`todayWeeklyGoal${todayWeekOffset === 0 ? " isCurrentWeek" : ""}`} aria-label={`${todayWeekLabel}の週間目標`}>
                <header className="todayWeeklyGoalHeader">
                  <button type="button" onClick={() => setTodayWeekOffset((current) => current - 1)} aria-label="前の週の週間目標">&lt;</button>
                  <div><h2>週間目標</h2><time>{todayWeekLabel}</time></div>
                  <button type="button" onClick={() => setTodayWeekOffset((current) => current + 1)} aria-label="次の週の週間目標">&gt;</button>
                </header>
                <WeeklyGoalField key={todayWeekKey} value={planner.goalsByPeriod.week[todayWeekKey] || ""} onChange={updateTodayWeeklyGoal} />
              </section>
              <div className={`todayTaskLayout${hasTodaySideTasks ? "" : " isSingleColumn"}`} aria-label="今日のタスク">
                {todayRoadmapTasks.length > 0 && <section className="todayTaskSection todayTaskTodaySection" aria-label="今日やること">
                  <div className="sectionHeader"><h3>今日やること</h3></div>
                  <div className="todayCategorizedTasks">
                    {([ ["mustDo", "やるべきこと"], ["chores", "その他のタスク"] ] as const).map(([kind, label]) => {
                      const tasks = todayRoadmapTasks.filter((task) => task.kind === kind);
                      if (!tasks.length) return null;
                      return <section className="todayTaskCategory" key={kind} aria-label={label}>
                        <h4>{label}</h4>
                        <div className="taskList">
                          {tasks.map(renderTodayRoadmapTask)}
                        </div>
                      </section>;
                    })}
                  </div>
                </section>}

                {hasTodaySideTasks && <aside className="todayTaskColumn" aria-label="期限切れと繰り返しタスク">
                  {hasOverdueTasks && (
                    <section className="todayOverdueSection" aria-label="期限切れタスク">
                      <div className="sectionHeader"><h3>期限切れタスク</h3></div>
                      <div className="taskList">
                        {overdueWeeklyTasks.map((task) => renderWeeklyTask(task, task.weekday))}
                        {overdueMonthlyTasks.map((task) => renderMonthlyTask(task, task.dayOfMonth))}
                        {overdueInboxTasks.map(renderScheduledInboxTask)}
                        {overdueRoadmapTasks.map((task) => <article className="taskItem scheduledInboxTask todayRoadmapTask" key={task.id}><button className="checkButton" type="button" onClick={() => completeRoadmapTask(task.id)} aria-label={`${task.title || "無題のタスク"}を完了`} /><div className="taskTitleView"><span>{task.title || "無題のタスク"}</span>{task.parentTitle && <small className="todayRoadmapParentTitle">{task.parentTitle}</small>}</div>{renderTodaySchedule(task.scheduledDate, task.scheduledTime, (value) => updateRoadmapTaskSchedule(task.id, value))}</article>)}
                      </div>
                    </section>
                  )}
                  {todayWeeklyTasks.length > 0 && <section className="weeklySection" aria-label="毎週のタスク">
                    <div className="sectionHeader"><h3>毎週のタスク</h3><span className="sectionMeta">{getWeekdayLabel(new Date().getDay())}</span></div>
                    <div className="taskList">{todayWeeklyTasks.map((task) => renderWeeklyTask(task, currentWeekday))}</div>
                  </section>}
                  {todayMonthlyTasks.length > 0 && <section className="monthlySection" aria-label="毎月のタスク">
                    <div className="sectionHeader"><h3>毎月のタスク</h3><span className="sectionMeta">{new Date().getDate()}日</span></div>
                    <div className="taskList">{todayMonthlyTasks.map((task) => renderMonthlyTask(task, currentDayOfMonth))}</div>
                  </section>}
                </aside>}
              </div>
            </section>
          )}

          {showTasksTab && (
            <section className="homeTabPanel recurringColumn" aria-label="繰り返しタスク">
              <div className="recurringGrid" aria-label="繰り返しタスクの編集">
                <section className="dailySectionCard recurringDailySection" aria-label="毎日のスケジュール">
                  <div className="sectionHeader dailyPatternHeader">
                    <h3>毎日のスケジュール</h3>
                    <div className="dailyPatternTabs" role="tablist" aria-label="毎日タスクのパターン">
                      {Object.entries(planner.dailyScheduleNames).map(([pattern, name]) => <button className={selectedDailyPattern === pattern ? "active" : undefined} type="button" role="tab" aria-selected={selectedDailyPattern === pattern} key={pattern} onClick={() => setSelectedDailyPattern(pattern)}>{name}</button>)}
                    </div>
                  </div>
                  {Object.keys(planner.dailyScheduleNames).length < 7 && <form className="dailyScheduleCreateForm" onSubmit={(event) => { event.preventDefault(); addDailySchedule(); }}><input value={newDailyScheduleName} onChange={(event) => setNewDailyScheduleName(event.currentTarget.value)} placeholder="新しいスケジュール名" aria-label="新しいスケジュール名" /><label>コピー元<select value={copyDailyScheduleFrom} onChange={(event) => setCopyDailyScheduleFrom(event.currentTarget.value)}>{Object.entries(planner.dailyScheduleNames).map(([pattern, name]) => <option value={pattern} key={pattern}>{name}</option>)}</select></label><button type="submit">スケジュールを作成</button></form>}
                  {renderDailyPatternWeekdayToggles()}
                  <form className="taskForm dailyTaskForm flatDailyTaskForm" onSubmit={(event) => { event.preventDefault(); addFlatDailyTask(); }}>
                    <input className="dailyTaskTimeInput" aria-label="毎日のスケジュール時刻" type="time" value={newDailyTaskTimes[dailyTaskGroupsByTime.find((group) => group.pattern === selectedDailyPattern)?.key || ""] || "09:00"} onChange={(event) => { const key = dailyTaskGroupsByTime.find((group) => group.pattern === selectedDailyPattern)?.key; const time = event.currentTarget.value; if (key) setNewDailyTaskTimes((current) => ({ ...current, [key]: time })); }} />
                    <input aria-label="毎日のタスクを追加" placeholder="毎日のタスク" value={newDailyTaskTitles[dailyTaskGroupsByTime.find((group) => group.pattern === selectedDailyPattern)?.key || ""] || ""} onChange={(event) => { const key = dailyTaskGroupsByTime.find((group) => group.pattern === selectedDailyPattern)?.key; if (key) updateNewDailyTaskTitle(key, event.target.value); }} />
                    <button className="recurringAddButton" type="submit" aria-label="毎日のタスクを追加">+</button>
                  </form>
                  <div className="taskList flatDailyTaskList">
                    {dailyTaskGroupsByTime.filter((group) => group.pattern === selectedDailyPattern).flatMap((group) => group.tasks.filter((task) => task.pattern === selectedDailyPattern).map((task) => ({ group, task }))).length === 0 && <p className="emptyText">毎日のスケジュールはありません。</p>}
                    {dailyTaskGroupsByTime.filter((group) => group.pattern === selectedDailyPattern).flatMap((group) => group.tasks.filter((task) => task.pattern === selectedDailyPattern).map((task) => ({ group, task }))).sort((first, second) => first.task.time.localeCompare(second.task.time)).map(({ group, task }) => renderFlatDailyTask(group, task))}
                  </div>
                </section>

                <div className="recurringStack">
                  <section className="weeklySection" aria-label="毎週のタスク">
                    <div className="sectionHeader">
                      <h3>毎週のタスク</h3>
                    </div>
                    <form
                      className="taskForm weeklyTaskForm"
                      onSubmit={(event) => {
                        event.preventDefault();
                        addWeeklyTask();
                      }}
                    >
                      <input
                        aria-label="毎週のタスクを追加"
                        placeholder="毎週のタスク"
                        value={newWeeklyTaskTitle}
                        onChange={(event) => setNewWeeklyTaskTitle(event.target.value)}
                      />
                      <button
                        className="recurringAddButton"
                        type="submit"
                        aria-label="毎週のタスクを追加"
                      >
                        +
                      </button>
                      <div className="weeklyTaskFormWeekdays">
                        {renderWeekdayToggles(
                          selectedWeeklyWeekday,
                          toggleSelectedWeeklyWeekday,
                        )}
                      </div>
                    </form>
                    <div className="taskList">
                      {planner.weeklyTasks.filter((task) => task.weekday === selectedWeeklyWeekday).length === 0 && (
                        <p className="emptyText">毎週のタスクはありません。</p>
                      )}
                      {planner.weeklyTasks
                        .filter((task) => task.weekday === selectedWeeklyWeekday)
                        .map((task) =>
                          renderWeeklyTask(task, selectedWeeklyWeekday, false),
                        )}
                    </div>
                  </section>

                  <section className="monthlySection" aria-label="毎月のタスク">
                    <div className="sectionHeader">
                      <h3>毎月のタスク</h3>
                    </div>
                    <form
                      className="taskForm monthlyTaskForm"
                      onSubmit={(event) => {
                        event.preventDefault();
                        addMonthlyTask();
                      }}
                    >
                      <input
                        aria-label="毎月のタスクを追加"
                        placeholder="毎月のタスク"
                        value={newMonthlyTaskTitle}
                        onChange={(event) => setNewMonthlyTaskTitle(event.target.value)}
                      />
                      <button
                        className="recurringAddButton"
                        type="submit"
                        aria-label="毎月のタスクを追加"
                      >
                        +
                      </button>
                      <div className="monthlyTaskFormDays">
                        {renderMonthdayToggles(
                          selectedMonthlyDay,
                          toggleSelectedMonthlyDay,
                        )}
                      </div>
                    </form>
                    <div className="taskList">
                      {planner.monthlyTasks.filter((task) => task.dayOfMonth === selectedMonthlyDay).length === 0 && (
                        <p className="emptyText">毎月のタスクはありません。</p>
                      )}
                      {planner.monthlyTasks
                        .filter((task) => task.dayOfMonth === selectedMonthlyDay)
                        .map((task) =>
                          renderMonthlyTask(task, selectedMonthlyDay, false),
                        )}
                    </div>
                  </section>
                </div>
              </div>
            </section>
          )}
          {showHabitsTab && (
            <section className="homeTabPanel habitPanel" aria-label="習慣チェック表">
              <header className="habitHeader">
                <div className="habitMonthSwitcher"><button type="button" onClick={() => setHabitMonthOffset((value) => value - 1)} aria-label="前の月">&lt;</button><h2>{habitMonthLabel}</h2><button type="button" onClick={() => setHabitMonthOffset((value) => value + 1)} aria-label="次の月">&gt;</button></div>
                <button className="habitPrintButton" type="button" onClick={() => window.print()}>印刷</button>
              </header>
              <form className="habitAddForm" onSubmit={(event) => { event.preventDefault(); addHabit(); }}><input value={newHabitTitle} onChange={(event) => setNewHabitTitle(event.currentTarget.value)} placeholder="習慣名" aria-label="習慣名" /><button type="submit">追加</button></form>
              <div className="habitTableScroll">
                <table className="habitTable"><thead><tr><th>習慣</th>{Array.from({ length: habitMonthDays }, (_, index) => <th key={index + 1}>{index + 1}</th>)}</tr></thead><tbody data-sort-order-list>
                  {planner.habits.length === 0 ? <tr><td className="habitEmpty" colSpan={habitMonthDays + 1}>習慣を追加してください。</td></tr> : planner.habits.map((habit) => <tr key={habit.id} {...habitOrder.card(habit.id)}><th scope="row">{habitOrder.handle(habit.id, habit.title || "習慣")}<span>{habit.title}</span><button className="habitDelete" type="button" onClick={() => removeHabit(habit.id)} aria-label={`${habit.title}を削除`}>×</button></th>{Array.from({ length: habitMonthDays }, (_, index) => { const day = index + 1; const dateKey = formatDateKey(new Date(habitMonth.getFullYear(), habitMonth.getMonth(), day)); const checked = habit.completedDates.includes(dateKey); const disabled = dateKey > todayKey; return <td key={day}><button className={checked ? "checked" : undefined} type="button" disabled={disabled} onClick={() => toggleHabit(habit.id, dateKey)} aria-label={`${habit.title} ${day}日${checked ? "のチェックを外す" : "をチェック"}`} /></td>; })}</tr>)}</tbody></table>
              </div>
            </section>
          )}
          {showVisionTab && <VisionPanel vision={planner.vision} editing={visionEditing} onEdit={() => setVisionEditing((current) => !current)} onChange={(vision) => setPlanner((current) => ({ ...current, vision }))} />}
          {showRoadmapTab && <AnnualRoadmapClient initialValue={annualRoadmapValue} birthday={planner.birthday} onStateChange={setAnnualRoadmapValue} />}

        </section>
      </section>

      {isDailyGroupModalOpen && (
        <div className="dailyGroupModalBackdrop" role="presentation">
          <form className="dailyGroupCreateModal" onSubmit={(event) => { event.preventDefault(); addDailyTaskGroup(); }}>
            <h2>グループを追加</h2>
            <div className="dailyGroupNameTimeFields"><input aria-label="グループ名" placeholder="グループ名" value={newDailyGroupTitle} onChange={(event) => setNewDailyGroupTitle(event.currentTarget.value)} autoFocus /><input aria-label="開始時刻" type="time" value={newDailyGroupStartTime} onChange={(event) => setNewDailyGroupStartTime(event.currentTarget.value)} /><span>〜</span><input aria-label="終了時刻" type="time" value={newDailyGroupEndTime} onChange={(event) => setNewDailyGroupEndTime(event.currentTarget.value)} /></div>
            <input aria-label="テーマ" placeholder="テーマ" value={newDailyGroupTheme} onChange={(event) => setNewDailyGroupTheme(event.currentTarget.value)} />
            <div className="dailyGroupModalActions"><button type="button" onClick={() => setIsDailyGroupModalOpen(false)}>キャンセル</button><button type="submit">追加</button></div>
          </form>
        </div>
      )}
      {visionOpen && <div className="visionModalBackdrop"><div className="visionModal" role="dialog" aria-modal="true" aria-label="今日のビジョン"><VisionPanel vision={planner.vision} editing={false} onEdit={() => { setVisionOpen(false); setSelectedHomeTab("vision"); setVisionEditing(true); }} onChange={() => undefined} onConfirm={() => { setPlanner((current) => ({ ...current, vision: { ...current.vision, lastConfirmedDate: formatDateKey(new Date()) } })); setVisionOpen(false); }} /></div></div>}
      {roadmapTaskModalId && roadmapModalTask && <div className="normalTaskModalBackdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setRoadmapTaskModalId(null); }}><section className="normalTaskModal" role="dialog" aria-modal="true" aria-label="タスクを編集"><header><strong>{roadmapModalTask.kind === "mustDo" ? "やるべきこと" : "その他のタスク"}</strong><button type="button" onClick={() => setRoadmapTaskModalId(null)} aria-label="閉じる">×</button></header><div className="normalTaskModalGrid"><div className="normalTaskModalMain"><div className="normalTaskModalTitle"><label className="normalTaskModalComplete"><input type="checkbox" checked={false} onChange={() => { completeRoadmapTask(roadmapModalTask.id); setRoadmapTaskModalId(null); }} /><span className="srOnly">完了</span></label><input autoFocus value={roadmapModalTask.title} aria-label="タスク名" onChange={(event) => updateRoadmapTaskTitle(roadmapModalTask.id, event.currentTarget.value)} /></div><section className="normalTaskModalChildren">{roadmapChildFormOpen ? <form className="annualRoadmapAddForm" onSubmit={(event) => { event.preventDefault(); const title = roadmapChildDraft.trim(); if (!title) return; addRoadmapChildTask(roadmapModalTask.id, title); setRoadmapChildDraft(""); }}><input autoFocus value={roadmapChildDraft} onChange={(event) => setRoadmapChildDraft(event.currentTarget.value)} placeholder="子タスク" aria-label="子タスク" /><button type="submit">追加</button></form> : <button className="annualRoadmapAddTask" type="button" onClick={() => setRoadmapChildFormOpen(true)}>＋ 子タスクを追加</button>}{roadmapModalTask.children && roadmapModalTask.children.length > 0 && <div className="normalTaskModalChildList">{roadmapModalTask.children.map((child) => <div className="normalTaskModalChild" key={child.id}><input type="checkbox" checked={false} onChange={() => completeRoadmapTask(child.id)} aria-label={`${child.title}を完了`} /><input value={child.title} onChange={(event) => updateRoadmapTaskTitle(child.id, event.currentTarget.value)} /><input type="date" value={child.scheduledDate || roadmapModalTask.scheduledDate} onChange={(event) => updateRoadmapTaskSchedule(child.id, event.currentTarget.value)} /></div>)}</div>}</section></div><aside className="normalTaskModalSchedule"><label><span>日付</span><input type="date" value={roadmapModalTask.scheduledDate} onChange={(event) => updateRoadmapTaskSchedule(roadmapModalTask.id, event.currentTarget.value)} /></label><label><span>時刻</span><input type="time" disabled={!roadmapModalTask.scheduledDate} value={roadmapModalTask.scheduledTime || ""} onChange={(event) => updateRoadmapTaskTime(roadmapModalTask.id, event.currentTarget.value)} /></label></aside></div></section></div>}
    </main>
  );
}
