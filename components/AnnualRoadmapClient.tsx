"use client";

import { FormEvent, Fragment, useEffect, useRef, useState } from "react";

type RoadmapTask = { id: string; title: string; children: RoadmapTask[]; scheduledDate?: string; scheduledTime?: string; done?: boolean };
type MonthPlan = { theme: string; mustDo: RoadmapTask[]; chores: RoadmapTask[]; other: RoadmapTask[] };
type YearPlan = { title: string; themes: string[]; months: Record<string, MonthPlan> };
type RoadmapState = { years: Record<string, YearPlan> };
type TaskKind = "mustDo" | "chores" | "other";

const monthLabels = Array.from({ length: 12 }, (_, index) => `${index + 1}月`);
const taskLabels: Record<TaskKind, string> = { mustDo: "やるべきこと", chores: "その他のタスク", other: "その他" };

function createTask(title = ""): RoadmapTask { return { id: `roadmap-task-${Date.now()}-${Math.random().toString(16).slice(2)}`, title, children: [] }; }
function createMonthPlan(): MonthPlan { return { theme: "", mustDo: [createTask()], chores: [createTask()], other: [createTask()] }; }
function createYearPlan(): YearPlan { return { title: "", themes: ["", "", ""], months: Object.fromEntries(monthLabels.map((_, index) => [String(index + 1), createMonthPlan()])) }; }
function normalizeState(value: unknown, currentYear: number): RoadmapState {
  const source = value && typeof value === "object" ? value as Partial<RoadmapState> : {};
  const years: Record<string, YearPlan> = {};
  Object.entries(source.years || {}).forEach(([year, raw]) => {
    const plan = raw && typeof raw === "object" ? raw as Partial<YearPlan> : {};
    const rawMonths = plan.months && typeof plan.months === "object" ? plan.months : {};
    years[year] = {
      title: typeof plan.title === "string" ? plan.title : "",
      themes: Array.from({ length: 3 }, (_, index) => Array.isArray(plan.themes) && typeof plan.themes[index] === "string" ? plan.themes[index] : ""),
      months: Object.fromEntries(monthLabels.map((_, index) => {
        const rawMonth = rawMonths[String(index + 1)] as Partial<MonthPlan> | undefined;
        const tasks = (kind: TaskKind) => Array.isArray(rawMonth?.[kind]) ? rawMonth![kind]!.map((task, taskIndex) => {
          if (typeof task === "string") return { id: `legacy-${year}-${index}-${taskIndex}`, title: task, children: [] };
          const item = task as Partial<RoadmapTask>;
          return { id: typeof item.id === "string" ? item.id : `task-${year}-${index}-${taskIndex}`, title: typeof item.title === "string" ? item.title : "", scheduledDate: typeof item.scheduledDate === "string" ? item.scheduledDate : undefined, scheduledTime: typeof item.scheduledTime === "string" ? item.scheduledTime : undefined, done: Boolean(item.done), children: Array.isArray(item.children) ? item.children.map((child, childIndex) => { const childItem = child as Partial<RoadmapTask>; return { id: typeof childItem.id === "string" ? childItem.id : `child-${year}-${index}-${taskIndex}-${childIndex}`, title: typeof childItem.title === "string" ? childItem.title : "", scheduledDate: typeof childItem.scheduledDate === "string" ? childItem.scheduledDate : undefined, scheduledTime: typeof childItem.scheduledTime === "string" ? childItem.scheduledTime : undefined, done: Boolean(childItem.done), children: [] }; }) : [] };
        }) : [createTask()];
        const mustDo = tasks("mustDo"); const chores = tasks("chores"); const other = tasks("other");
        return [String(index + 1), { theme: typeof rawMonth?.theme === "string" ? rawMonth.theme : "", mustDo: mustDo.length ? mustDo : [createTask()], chores: chores.length ? chores : [createTask()], other: other.length ? other : [createTask()] }];
      })),
    };
  });
  if (!years[String(currentYear)]) years[String(currentYear)] = createYearPlan();
  return { years };
}

function saveRoadmap(value: string) { return fetch("/api/annual-roadmap", { method: "PUT", headers: { "Content-Type": "application/json" }, body: value, keepalive: true }).catch(() => undefined); }

function sortTasksBySchedule(tasks: RoadmapTask[]) {
  return [...tasks].sort((left, right) => {
    if (Boolean(left.done) !== Boolean(right.done)) return left.done ? 1 : -1;
    const leftSchedule = left.scheduledDate ? `${left.scheduledDate}T${left.scheduledTime || "23:59"}` : "9999-12-31T23:59";
    const rightSchedule = right.scheduledDate ? `${right.scheduledDate}T${right.scheduledTime || "23:59"}` : "9999-12-31T23:59";
    return leftSchedule.localeCompare(rightSchedule);
  });
}

function isEmptyTask(task: RoadmapTask) {
  return !task.title.trim() && !task.scheduledDate && !task.scheduledTime && !task.children.length;
}

function TaskAddControl({ controlKey, activeKey, label, placeholder, onOpen, onAdd }: { controlKey: string; activeKey: string | null; label: string; placeholder: string; onOpen: (key: string) => void; onAdd: (title: string, schedule: Pick<RoadmapTask, "scheduledDate" | "scheduledTime">) => void }) {
  const [title, setTitle] = useState("");
  const [scheduledDate, setScheduledDate] = useState("");
  const [scheduledTime, setScheduledTime] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const value = title.trim();
    if (!value) return;
    onAdd(value, { scheduledDate: scheduledDate || undefined, scheduledTime: scheduledDate && scheduledTime ? scheduledTime : undefined });
    setTitle("");
    setScheduledDate("");
    setScheduledTime("");
    requestAnimationFrame(() => inputRef.current?.focus());
  };

  if (activeKey !== controlKey) return <button className="annualRoadmapAddTask" type="button" data-roadmap-add-trigger onClick={() => onOpen(controlKey)}>＋ {label}</button>;
  return <form className="annualRoadmapAddForm" data-roadmap-add-form onSubmit={submit}>
    <input ref={inputRef} autoFocus value={title} onChange={(event) => setTitle(event.currentTarget.value)} placeholder={placeholder} aria-label={placeholder} />
    <input type="date" value={scheduledDate} onChange={(event) => setScheduledDate(event.currentTarget.value)} aria-label={`${placeholder}の日付`} />
    <input type="time" value={scheduledTime} disabled={!scheduledDate} onChange={(event) => setScheduledTime(event.currentTarget.value)} aria-label={`${placeholder}の時刻`} />
    <button type="submit">追加</button>
  </form>;
}

function localDateValue(offset = 0) {
  const value = new Date();
  value.setDate(value.getDate() + offset);
  const year = value.getFullYear();
  const month = String(value.getMonth() + 1).padStart(2, "0");
  const day = String(value.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function formatScheduleLabel(date?: string, time?: string) {
  if (!date) return "";
  if (date === localDateValue()) return `今日${time ? ` ${time}` : ""}`;
  if (date === localDateValue(1)) return `明日${time ? ` ${time}` : ""}`;
  const [, month, day] = date.split("-");
  return `${Number(month)}/${Number(day)}${time ? ` ${time}` : ""}`;
}

function formatDateHeading(value?: string) {
  if (!value) return "日付未設定";
  return new Intl.DateTimeFormat("ja-JP", { month: "long", day: "numeric", weekday: "short" }).format(new Date(`${value}T00:00:00`));
}

function isPastSchedule(date?: string) {
  return Boolean(date && date < localDateValue());
}

function isTodaySchedule(date?: string) {
  return date === localDateValue();
}

function TaskSchedulePicker({ task, isOpen, onOpenChange, onChange }: { task: RoadmapTask; isOpen: boolean; onOpenChange: (open: boolean) => void; onChange: (value: Partial<RoadmapTask>) => void }) {
  const pickerRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!isOpen) return;
    const closeOnOutsideClick = (event: PointerEvent) => {
      if (!pickerRef.current?.contains(event.target as Node)) onOpenChange(false);
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") onOpenChange(false);
    };
    document.addEventListener("pointerdown", closeOnOutsideClick);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOnOutsideClick);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [isOpen, onOpenChange]);

  const chooseDate = (scheduledDate?: string) => {
    onChange(scheduledDate ? { scheduledDate } : { scheduledDate, scheduledTime: undefined });
    onOpenChange(false);
  };

  return <>{task.scheduledDate && <h4 className="annualRoadmapDateHeading" data-roadmap-date-heading={task.scheduledDate}>{formatDateHeading(task.scheduledDate)}</h4>}<div className="roadmapSchedulePicker" ref={pickerRef}>
    <button className={`roadmapScheduleTrigger${isPastSchedule(task.scheduledDate) ? " isOverdue" : isTodaySchedule(task.scheduledDate) ? " isToday" : ""}`} type="button" aria-label={`${task.title || "タスク"}の予定を設定`} aria-expanded={isOpen} onClick={() => onOpenChange(!isOpen)}>
      <svg aria-hidden="true" viewBox="0 0 24 24"><path d="M7 3v3M17 3v3M4 9h16M5 5h14a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1Z" /></svg>
      {task.scheduledDate && <span>{formatScheduleLabel(task.scheduledDate, task.scheduledTime)}</span>}
    </button>
    {isOpen && <div className="roadmapScheduleMenu">
      <button type="button" onClick={() => chooseDate(localDateValue())}>今日</button>
      <button type="button" onClick={() => chooseDate(localDateValue(1))}>明日</button>
      <button type="button" onClick={() => chooseDate(undefined)}>未定</button>
      <label>日付を選択<input type="date" value={task.scheduledDate || ""} onChange={(event) => onChange({ scheduledDate: event.currentTarget.value || undefined })} /></label>
      <label className="roadmapScheduleTime">時間<input type="time" value={task.scheduledTime || ""} disabled={!task.scheduledDate} onChange={(event) => onChange({ scheduledTime: event.currentTarget.value || undefined })} /></label>
      {task.scheduledDate && <button type="button" className="roadmapScheduleClear" onClick={() => chooseDate(undefined)}>日付と時間を削除</button>}
    </div>}
  </div></>;
}

export default function AnnualRoadmapClient({ initialValue, birthday = "", onStateChange }: { initialValue: unknown; birthday?: string; onStateChange?: (value: unknown) => void }) {
  const currentYear = new Date().getFullYear();
  const [selectedYear, setSelectedYear] = useState(currentYear);
  const [roadmap, setRoadmap] = useState(() => normalizeState(initialValue, currentYear));
  const [openMonths, setOpenMonths] = useState<Record<string, boolean>>(() => ({ [String(new Date().getMonth() + 1)]: true }));
  const [editingThemeMonth, setEditingThemeMonth] = useState<string | null>(null);
  const [showPastMonths, setShowPastMonths] = useState(false);
  const [collapsedParents, setCollapsedParents] = useState<Record<string, boolean>>({});
  const [openScheduleTaskId, setOpenScheduleTaskId] = useState<string | null>(null);
  const [openTaskFormKey, setOpenTaskFormKey] = useState<string | null>(null);
  const [taskModal, setTaskModal] = useState<{ month: string; kind: TaskKind; id: string } | null>(null);
  const roadmapRef = useRef(roadmap); roadmapRef.current = roadmap;
  const isSavingRef = useRef(false);
  const pendingRef = useRef<string | null>(null);
  const yearPlan = roadmap.years[String(selectedYear)] || createYearPlan();
  const birthYear = Number(birthday.slice(0, 4));
  const age = birthYear ? selectedYear - birthYear : null;
  const currentMonth = new Date().getMonth() + 1;
  const orderedMonths = selectedYear === currentYear
    ? Array.from({ length: 12 }, (_, index) => ((currentMonth - 1 + index) % 12) + 1)
    : Array.from({ length: 12 }, (_, index) => index + 1);
  const visibleMonths = selectedYear === currentYear && !showPastMonths
    ? orderedMonths.slice(0, 13 - currentMonth)
    : orderedMonths;

  useEffect(() => {
    if (!openTaskFormKey) return;
    const closeOnOutsideClick = (event: PointerEvent) => {
      const target = event.target as Element;
      if (!target.closest("[data-roadmap-add-form]") && !target.closest("[data-roadmap-add-trigger]")) setOpenTaskFormKey(null);
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpenTaskFormKey(null);
    };
    document.addEventListener("pointerdown", closeOnOutsideClick);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOnOutsideClick);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [openTaskFormKey]);

  useEffect(() => {
    document.querySelectorAll<HTMLElement>(".annualRoadmapTaskGroup").forEach((group) => {
      const displayedDates = new Set<string>();
      group.querySelectorAll<HTMLElement>("[data-roadmap-date-heading]").forEach((heading) => {
        const scheduledDate = heading.dataset.roadmapDateHeading || "";
        heading.hidden = displayedDates.has(scheduledDate);
        displayedDates.add(scheduledDate);
      });
    });
  }, [roadmap, selectedYear, openMonths]);

  function enqueue(value: string) {
    if (pendingRef.current === value) return;
    pendingRef.current = value;
    if (isSavingRef.current) return;
    isSavingRef.current = true;
    void (async () => {
      while (pendingRef.current) {
        const nextValue = pendingRef.current;
        pendingRef.current = null;
        await saveRoadmap(nextValue);
      }
      isSavingRef.current = false;
    })();
  }
  function update(updater: (current: RoadmapState) => RoadmapState) {
    const next = updater(roadmapRef.current); roadmapRef.current = next; setRoadmap(next); onStateChange?.(next); enqueue(JSON.stringify(next));
  }
  useEffect(() => () => enqueue(JSON.stringify(roadmapRef.current)), []);
  function changeYear(direction: -1 | 1) {
    const nextYear = selectedYear + direction; setSelectedYear(nextYear);
    setOpenMonths(nextYear === currentYear ? { [String(currentMonth)]: true } : {});
    setEditingThemeMonth(null);
    setShowPastMonths(false);
    update((current) => current.years[String(nextYear)] ? current : { ...current, years: { ...current.years, [String(nextYear)]: createYearPlan() } });
  }
  function updateYear(value: Partial<YearPlan>) { update((current) => ({ ...current, years: { ...current.years, [String(selectedYear)]: { ...yearPlan, ...value } } })); }
  function updateMonth(month: string, value: Partial<MonthPlan>) { update((current) => ({ ...current, years: { ...current.years, [String(selectedYear)]: { ...yearPlan, months: { ...yearPlan.months, [month]: { ...yearPlan.months[month], ...value } } } } })); }
  function updateRootTask(month: string, kind: TaskKind, id: string, value: Partial<RoadmapTask>) {
    const scheduledDate = "scheduledDate" in value ? value.scheduledDate : undefined;
    const targetYear = scheduledDate ? Number(scheduledDate.slice(0, 4)) : selectedYear;
    const targetMonth = scheduledDate ? String(Number(scheduledDate.slice(5, 7))) : month;
    const shouldMove = Boolean(scheduledDate && Number.isInteger(targetYear) && targetMonth !== "0" && (targetYear !== selectedYear || targetMonth !== month));

    if (!shouldMove) {
      updateMonth(month, { [kind]: yearPlan.months[month][kind].map((task) => task.id === id ? { ...task, ...value } : task) });
      return;
    }

    update((current) => {
      const sourceYearKey = String(selectedYear);
      const targetYearKey = String(targetYear);
      const sourceYear = current.years[sourceYearKey] || createYearPlan();
      const task = sourceYear.months[month][kind].find((item) => item.id === id);
      if (!task) return current;

      const years = { ...current.years };
      const nextSourceTasks = sourceYear.months[month][kind].filter((item) => item.id !== id);
      const nextSourceYear = {
        ...sourceYear,
        months: {
          ...sourceYear.months,
          [month]: { ...sourceYear.months[month], [kind]: nextSourceTasks.length ? nextSourceTasks : [createTask()] },
        },
      };
      years[sourceYearKey] = nextSourceYear;

      const destinationYear = targetYearKey === sourceYearKey ? nextSourceYear : years[targetYearKey] || createYearPlan();
      const destinationMonth = destinationYear.months[targetMonth];
      const destinationTasks = destinationMonth[kind].filter((item) => !isEmptyTask(item));
      years[targetYearKey] = {
        ...destinationYear,
        months: {
          ...destinationYear.months,
          [targetMonth]: { ...destinationMonth, [kind]: [...destinationTasks, { ...task, ...value }] },
        },
      };
      return { ...current, years };
    });
    setOpenMonths((current) => ({ ...current, [targetMonth]: true }));
    if (targetYear !== selectedYear) {
      setSelectedYear(targetYear);
      setShowPastMonths(false);
    } else if (targetYear === currentYear && Number(targetMonth) < currentMonth) {
      setShowPastMonths(true);
    }
  }
  function updateTask(month: string, kind: Exclude<TaskKind, "mustDo">, id: string, value: Partial<RoadmapTask>) { if ("done" in value) { removeTask(month, kind, id); return; } updateRootTask(month, kind, id, value); }
  function addTask(month: string, kind: Exclude<TaskKind, "mustDo">, title: string, schedule: Pick<RoadmapTask, "scheduledDate" | "scheduledTime"> = {}) { updateMonth(month, { [kind]: [...yearPlan.months[month][kind], { ...createTask(title), ...schedule }] }); }
  function removeTask(month: string, kind: Exclude<TaskKind, "mustDo">, id: string) { const tasks = yearPlan.months[month][kind].filter((task) => task.id !== id); updateMonth(month, { [kind]: tasks.length ? tasks : [createTask()] }); }
  function updateMustDo(month: string, id: string, value: Partial<RoadmapTask>, parentId?: string) { if ("done" in value && !parentId) { removeMustDo(month, id); return; } if (!parentId) { updateRootTask(month, "mustDo", id, value); return; } const tasks = yearPlan.months[month].mustDo.map((task) => task.id === parentId ? { ...task, children: task.children.map((child) => child.id === id ? { ...child, ...value } : child) } : task); updateMonth(month, { mustDo: tasks }); }
  function addMustDo(month: string, title: string, parentId?: string, schedule: Pick<RoadmapTask, "scheduledDate" | "scheduledTime"> = {}) { const nextTask = { ...createTask(title), ...schedule }; const tasks = parentId ? yearPlan.months[month].mustDo.map((task) => task.id === parentId ? { ...task, children: [...task.children, nextTask] } : task) : [...yearPlan.months[month].mustDo, nextTask]; updateMonth(month, { mustDo: tasks }); if (parentId) setCollapsedParents((current) => ({ ...current, [parentId]: false })); }
  function removeMustDo(month: string, id: string, parentId?: string) { const tasks = parentId ? yearPlan.months[month].mustDo.map((task) => task.id === parentId ? { ...task, children: task.children.filter((child) => child.id !== id) } : task) : yearPlan.months[month].mustDo.filter((task) => task.id !== id); updateMonth(month, { mustDo: tasks.length ? tasks : [createTask()] }); }
  function updateChildTask(month: string, kind: TaskKind, parentId: string, id: string, value: Partial<RoadmapTask>) { const tasks = yearPlan.months[month][kind].map((task) => task.id === parentId ? { ...task, children: task.children.map((child) => child.id === id ? { ...child, ...value } : child) } : task); updateMonth(month, { [kind]: tasks }); }
  function addChildTask(month: string, kind: TaskKind, parentId: string, title: string, schedule: Pick<RoadmapTask, "scheduledDate" | "scheduledTime"> = {}) { const nextTask = { ...createTask(title), ...schedule }; const tasks = yearPlan.months[month][kind].map((task) => task.id === parentId ? { ...task, children: [...task.children, nextTask] } : task); updateMonth(month, { [kind]: tasks }); setCollapsedParents((current) => ({ ...current, [parentId]: false })); }
  function removeChildTask(month: string, kind: TaskKind, parentId: string, id: string) { const tasks = yearPlan.months[month][kind].map((task) => task.id === parentId ? { ...task, children: task.children.filter((child) => child.id !== id) } : task); updateMonth(month, { [kind]: tasks }); }
  function taskGroup(month: string, kind: TaskKind) {
    if (kind === "mustDo") {
      const tasks = sortTasksBySchedule(yearPlan.months[month].mustDo.filter((task) => !isEmptyTask(task)));
      return <section className="annualRoadmapTaskGroup annualRoadmapMustDoGroup" key={kind}><h3>{taskLabels[kind]}</h3>{tasks.map((task) => {
        const collapsed = collapsedParents[task.id] ?? true;
        const scheduleKey = `${selectedYear}-${month}-${kind}-root-${task.id}`;
        const completedChildren = task.children.filter((child) => child.done).length;
        const childFormKey = `${selectedYear}-${month}-${kind}-child-${task.id}`;
        return <div className="annualRoadmapParentTask" key={task.id}><div className={`annualRoadmapTask annualRoadmapScheduledTask${task.done ? " done" : ""}`}><button className="roadmapTaskCompleteButton" type="button" onClick={() => updateMustDo(month, task.id, { done: !task.done })} aria-label={`${task.title || "やるべきこと"}の完了を切り替え`} />{task.children.length > 0 ? <span className="annualRoadmapChildCount">{completedChildren}/{task.children.length}</span> : <span aria-hidden="true" />}<button className="annualRoadmapTaskOpen" type="button" onClick={() => setTaskModal({ month, kind, id: task.id })}>{task.title || "やるべきこと"}</button><TaskSchedulePicker task={task} isOpen={openScheduleTaskId === scheduleKey} onOpenChange={(open) => setOpenScheduleTaskId(open ? scheduleKey : null)} onChange={(value) => updateMustDo(month, task.id, value)} /><span aria-hidden="true" /></div>{task.children.length > 0 && <div className="annualRoadmapChildTasks">{sortTasksBySchedule(task.children).map((child) => { const childScheduleKey = `${scheduleKey}-child-${child.id}`; return <div className={`annualRoadmapTask annualRoadmapScheduledTask${child.done ? " done" : ""}`} key={child.id}><button className="roadmapTaskCompleteButton" type="button" onClick={() => updateChildTask(month, kind, task.id, child.id, { done: !child.done })} aria-label={`${child.title || "子タスク"}の完了を切り替え`} /><span aria-hidden="true" /><button className="annualRoadmapTaskOpen" type="button" onClick={() => setTaskModal({ month, kind, id: task.id })}>{child.title || "子タスク"}</button><TaskSchedulePicker task={child} isOpen={openScheduleTaskId === childScheduleKey} onOpenChange={(open) => setOpenScheduleTaskId(open ? childScheduleKey : null)} onChange={(value) => updateChildTask(month, kind, task.id, child.id, value)} /><span aria-hidden="true" /></div>; })}</div>}</div>;
      })}<TaskAddControl controlKey={`${selectedYear}-${month}-${kind}-root`} activeKey={openTaskFormKey} label="タスクを追加" placeholder="やるべきこと" onOpen={setOpenTaskFormKey} onAdd={(title, schedule) => addMustDo(month, title, undefined, schedule)} /></section>;
    }
    const tasks = sortTasksBySchedule(yearPlan.months[month][kind].filter((task) => !isEmptyTask(task)));
    const formKey = `${selectedYear}-${month}-${kind}-root`;
    return <section className="annualRoadmapTaskGroup" key={kind}><h3>{taskLabels[kind]}</h3>{tasks.map((task) => { const scheduleKey = `${selectedYear}-${month}-${kind}-root-${task.id}`; return <div className="annualRoadmapParentTask" key={task.id}><div className={`annualRoadmapTask annualRoadmapScheduledTask${task.done ? " done" : ""}`}><button className="roadmapTaskCompleteButton" type="button" onClick={() => updateTask(month, kind, task.id, { done: !task.done })} aria-label={`${task.title || taskLabels[kind]}の完了を切り替え`} /><span aria-hidden="true" /><button className="annualRoadmapTaskOpen" type="button" onClick={() => setTaskModal({ month, kind, id: task.id })}>{task.title || taskLabels[kind]}</button><TaskSchedulePicker task={task} isOpen={openScheduleTaskId === scheduleKey} onOpenChange={(open) => setOpenScheduleTaskId(open ? scheduleKey : null)} onChange={(value) => updateRootTask(month, kind, task.id, value)} /><span aria-hidden="true" /></div>{task.children.length > 0 && <div className="annualRoadmapChildTasks">{sortTasksBySchedule(task.children).map((child) => { const childScheduleKey = `${scheduleKey}-child-${child.id}`; return <div className={`annualRoadmapTask annualRoadmapScheduledTask${child.done ? " done" : ""}`} key={child.id}><button className="roadmapTaskCompleteButton" type="button" onClick={() => updateChildTask(month, kind, task.id, child.id, { done: !child.done })} aria-label={`${child.title || "子タスク"}の完了を切り替え`} /><span aria-hidden="true" /><button className="annualRoadmapTaskOpen" type="button" onClick={() => setTaskModal({ month, kind, id: task.id })}>{child.title || "子タスク"}</button><TaskSchedulePicker task={child} isOpen={openScheduleTaskId === childScheduleKey} onOpenChange={(open) => setOpenScheduleTaskId(open ? childScheduleKey : null)} onChange={(value) => updateChildTask(month, kind, task.id, child.id, value)} /><span aria-hidden="true" /></div>; })}</div>}</div>; })}<TaskAddControl controlKey={formKey} activeKey={openTaskFormKey} label="タスクを追加" placeholder={taskLabels[kind]} onOpen={setOpenTaskFormKey} onAdd={(title, schedule) => addTask(month, kind, title, schedule)} /></section>;
  }

  const modalTask = taskModal ? yearPlan.months[taskModal.month]?.[taskModal.kind].find((task) => task.id === taskModal.id) : undefined;
  const updateModalTask = (value: Partial<RoadmapTask>) => {
    if (!taskModal) return;
    updateRootTask(taskModal.month, taskModal.kind, taskModal.id, value);
  };

  return <main className="shell roadmapPage annualRoadmapPage">
    <section className="annualRoadmapForm"><div className="annualRoadmapTitleRow"><label className="annualRoadmapTitleField"><input aria-label="年間ロードマップのタイトル" value={yearPlan.title} placeholder="この年のロードマップ" onChange={(event) => updateYear({ title: event.target.value })} /></label><div className="annualRoadmapToolbar"><div className="annualRoadmapYearSwitcher"><button type="button" onClick={() => changeYear(-1)} aria-label="前年へ">&lt;</button><strong>{selectedYear}年</strong>{age !== null && <span>{age}歳</span>}<button type="button" onClick={() => changeYear(1)} aria-label="翌年へ">&gt;</button></div></div></div><fieldset><legend>年間テーマ</legend>{yearPlan.themes.map((theme, index) => <label className="annualRoadmapThemeItem" key={index}><span aria-hidden="true" /><input value={theme} placeholder={`テーマ ${index + 1}`} onChange={(event) => { const themes = [...yearPlan.themes]; themes[index] = event.target.value; updateYear({ themes }); }} /></label>)}</fieldset></section>
    <div className="annualRoadmapMonths">{visibleMonths.map((monthNumber) => { const month = String(monthNumber); const label = `${month}月`; const plan = yearPlan.months[month]; const isOpen = Boolean(openMonths[month]); const isCurrentMonth = selectedYear === currentYear && monthNumber === currentMonth; const isCompletedMonthsStart = selectedYear === currentYear && monthNumber === 1 && currentMonth !== 1; const isEditingTheme = editingThemeMonth === month; return <Fragment key={month}><section className={`annualRoadmapMonth${isCompletedMonthsStart ? " isCompletedMonthsStart" : ""}`}><div className={`annualRoadmapMonthHeader${isCurrentMonth ? " isCurrentMonth" : ""}`} aria-current={isCurrentMonth ? "date" : undefined}><button className="annualRoadmapMonthToggle" type="button" onClick={() => setOpenMonths((current) => ({ ...current, [month]: !isOpen }))} aria-label={`${label}を${isOpen ? "閉じる" : "開く"}`} aria-expanded={isOpen}>{isOpen ? "⌃" : "⌄"}</button><div className="annualRoadmapMonthTheme" onDoubleClick={() => setEditingThemeMonth(month)}><strong>{label}</strong>{isEditingTheme ? <input autoFocus value={plan.theme} onChange={(event) => updateMonth(month, { theme: event.target.value })} onBlur={() => setEditingThemeMonth(null)} onKeyDown={(event) => { if (event.key === "Enter" && !event.nativeEvent.isComposing) event.currentTarget.blur(); }} aria-label={`${label}の月間テーマ`} /> : plan.theme && <span>{plan.theme}</span>}</div></div>{isOpen && <div className="annualRoadmapMonthBody">{taskGroup(month, "mustDo")}{taskGroup(month, "chores")}</div>}</section>{selectedYear === currentYear && monthNumber === 12 && currentMonth !== 1 && <button className="annualRoadmapPastMonthsToggle" type="button" onClick={() => setShowPastMonths((current) => !current)} aria-expanded={showPastMonths}>{showPastMonths ? "過去の月を隠す" : "過去の月を見る"}</button>}</Fragment>; })}</div>
    {taskModal && modalTask && <div className="normalTaskModalBackdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setTaskModal(null); }}><section className="normalTaskModal" role="dialog" aria-modal="true" aria-label="タスクを編集"><header><strong>{taskLabels[taskModal.kind]}</strong><button type="button" onClick={() => setTaskModal(null)} aria-label="閉じる">×</button></header><div className="normalTaskModalGrid"><div className="normalTaskModalMain"><div className="normalTaskModalTitle"><label className="normalTaskModalComplete"><input type="checkbox" checked={Boolean(modalTask.done)} onChange={(event) => updateModalTask({ done: event.currentTarget.checked })} /><span className="srOnly">完了</span></label><input autoFocus value={modalTask.title} aria-label="タスク名" onChange={(event) => updateModalTask({ title: event.currentTarget.value })} /></div><section className="normalTaskModalChildren"><TaskAddControl controlKey={`modal-child-${modalTask.id}`} activeKey={openTaskFormKey} label="子タスクを追加" placeholder="子タスク" onOpen={setOpenTaskFormKey} onAdd={(title, schedule) => addChildTask(taskModal.month, taskModal.kind, modalTask.id, title, schedule)} />{modalTask.children.length > 0 && <div className="normalTaskModalChildList">{modalTask.children.map((child) => <div className="normalTaskModalChild" key={child.id}><input type="checkbox" checked={Boolean(child.done)} onChange={(event) => updateChildTask(taskModal.month, taskModal.kind, modalTask.id, child.id, { done: event.currentTarget.checked })} aria-label={`${child.title}の完了`} /><input value={child.title} onChange={(event) => updateChildTask(taskModal.month, taskModal.kind, modalTask.id, child.id, { title: event.currentTarget.value })} /><input type="date" value={child.scheduledDate || ""} onChange={(event) => updateChildTask(taskModal.month, taskModal.kind, modalTask.id, child.id, { scheduledDate: event.currentTarget.value || undefined })} /><button type="button" onClick={() => removeChildTask(taskModal.month, taskModal.kind, modalTask.id, child.id)} aria-label="子タスクを削除">×</button></div>)}</div>}</section></div><aside className="normalTaskModalSchedule"><label><span>日付</span><input type="date" value={modalTask.scheduledDate || ""} onChange={(event) => updateModalTask({ scheduledDate: event.currentTarget.value || undefined, scheduledTime: event.currentTarget.value ? modalTask.scheduledTime : undefined })} /></label><label><span>時刻</span><input type="time" disabled={!modalTask.scheduledDate} value={modalTask.scheduledTime || ""} onChange={(event) => updateModalTask({ scheduledTime: event.currentTarget.value || undefined })} /></label></aside></div><footer><button type="button" className="normalTaskModalDelete" onClick={() => { taskModal.kind === "mustDo" ? removeMustDo(taskModal.month, modalTask.id) : removeTask(taskModal.month, taskModal.kind, modalTask.id); setTaskModal(null); }}>削除</button></footer></section></div>}
  </main>;
}
