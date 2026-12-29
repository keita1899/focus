import { StudyDeleteButton } from "./StudyDeleteConfirmation";

export type LectureTask = { id: string; title: string; daysAfter: number };
export type SubjectLectureTasks = Record<string, string | LectureTask[]>;

export function normalizeSubjectLectureTasks(value: unknown): SubjectLectureTasks {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const entries: [string, string | LectureTask[]][] = [];
  for (const [subject, tasks] of Object.entries(value)) {
    if (typeof tasks === "string") entries.push([subject, tasks]);
    else if (Array.isArray(tasks)) {
      entries.push([subject, tasks.filter((task): task is LectureTask => task &&
        typeof task.id === "string" && typeof task.title === "string" &&
        Number.isSafeInteger(task.daysAfter) && task.daysAfter >= 0)]);
    }
  }
  return Object.fromEntries(entries);
}

export function getSubjectLectureTasks(source: SubjectLectureTasks, subject: string): LectureTask[] {
  if (!Object.hasOwn(source, subject)) return [];
  const tasks = source[subject];
  if (typeof tasks !== "string") return tasks;
  return tasks.split("\n").flatMap((line, index) =>
    line.trim() ? [{ id: `legacy-${index}`, title: line.trim(), daysAfter: 0 }] : []);
}

export function LectureTaskButton({ task, done, onToggle }: { task: LectureTask; done: boolean; onToggle: () => void }) {
  return <button type="button" aria-pressed={done} onClick={onToggle}>
    <span className="studyJournalLectureStepCheck" aria-hidden="true">{done ? "✓" : ""}</span>
    <span className="studyJournalLectureStepTitle">{task.title}</span>
  </button>;
}

export function LectureTaskSettings({ tasks, onChange }: {
  tasks: LectureTask[];
  onChange: (tasks: LectureTask[]) => void;
}) {
  function updateTask(id: string, changes: Partial<LectureTask>) {
    onChange(tasks.map((task) => task.id === id ? { ...task, ...changes } : task));
  }

  return <div className="studyLectureTaskSettings">
    {[false, true].map((later) => {
      const label = later ? "後日" : "当日";
      const group = tasks.filter((task) => (task.daysAfter > 0) === later);
      return <fieldset key={label}>
        <legend>{label}</legend>
        {group.map((task, index) => <div className="studyLectureTaskSettingRow" key={task.id}>
          <input value={task.title} aria-label={`${label}のタスク ${index + 1}`}
            placeholder={later ? "例：例題を解き直す" : "例：講義視聴"}
            onChange={(event) => updateTask(task.id, { title: event.currentTarget.value })} />
          {later && <label>
            <input type="number" min="1" step="1" defaultValue={task.daysAfter} aria-label={`タスク ${index + 1} は何日後か`}
              onChange={(event) => {
                const daysAfter = event.currentTarget.valueAsNumber;
                if (Number.isSafeInteger(daysAfter) && daysAfter > 0) updateTask(task.id, { daysAfter });
              }} onBlur={(event) => { event.currentTarget.value = String(task.daysAfter); }} />日後
          </label>}
          <StudyDeleteButton aria-label={`${task.title || label + "のタスク"}を削除`}
            message="この講義タスクを設定から削除しますか？"
            onDelete={() => onChange(tasks.filter((item) => item.id !== task.id))}>×</StudyDeleteButton>
        </div>)}
        <button type="button" onClick={() => onChange([...tasks, { id: crypto.randomUUID(), title: "", daysAfter: later ? 1 : 0 }])}>
          ＋ {label}のタスクを追加
        </button>
      </fieldset>;
    })}
  </div>;
}
