"use client";

import { type FormEvent, useState } from "react";
import { StudyDeleteButton } from "./StudyDeleteConfirmation";
import { nextStudyRounds } from "../lib/study-rounds";

const drillKinds = {
  check: "確認テスト",
  regular: "レギュラー答練",
  short: "短答レギュラー答練",
} as const;

type DrillKind = keyof typeof drillKinds;
const kindOptions = Object.keys(drillKinds) as DrillKind[];
const reviewRounds = [1, 2, 3] as const;

type DrillMistake = { id: string; problem: string; mistake: string; reason: string; action: string };
type DrillResult = { score: number; maxScore: number | null; mistakes: DrillMistake[] };

export type StudyDrill = {
  id: string;
  kind: DrillKind;
  round: number;
  subject: string;
  result?: DrillResult;
  reflection?: string;
  heldOn?: string;
  completedReviews?: (typeof reviewRounds)[number][];
};

export function normalizeStudyDrills(value: unknown): StudyDrill[] {
  if (!Array.isArray(value)) return [];
  return (value as StudyDrill[]).filter((item) => item && typeof item.id === "string"
    && kindOptions.includes(item.kind) && Number.isSafeInteger(item.round) && item.round > 0
    && typeof item.subject === "string");
}

function DrillKindPicker({ kind, onSelect }: { kind: DrillKind; onSelect: (kind: DrillKind) => void }) {
  return <div className="studyDrillKinds" role="group" aria-label="答練の種類">
    {kindOptions.map((key) => <button key={key} type="button" aria-pressed={kind === key} onClick={() => onSelect(key)}>{drillKinds[key]}</button>)}
  </div>;
}

function groupDrillsBySubject(items: StudyDrill[]) {
  const subjects = new Map<string, StudyDrill[]>();
  for (const item of items) {
    const rounds = subjects.get(item.subject) ?? [];
    rounds.push(item);
    subjects.set(item.subject, rounds);
  }
  for (const rounds of subjects.values()) rounds.sort((left, right) => left.round - right.round);
  return subjects;
}

function DrillActionIcon({ action }: { action: "edit" | "delete" }) {
  return <svg aria-hidden="true" viewBox="0 0 24 24">
    <path d={action === "edit" ? "m4 16-1 5 5-1L20 8l-4-4L4 16Zm10-10 4 4" : "M4 7h16M9 7V4h6v3m3 0-1 13H7L6 7m4 4v5m4-5v5"} />
  </svg>;
}

function createEmptyMistake(): DrillMistake {
  return { id: crypto.randomUUID(), problem: "", mistake: "", reason: "", action: "" };
}

export function StudyDrillMaster({ drills, subjects, onAdd, onSave, onRemove }: {
  drills: StudyDrill[];
  subjects: string[];
  onAdd: (items: StudyDrill[]) => void;
  onSave: (item: StudyDrill) => void;
  onRemove: (id: string) => void;
}) {
  const [kind, setKind] = useState<DrillKind>("check");
  const [subject, setSubject] = useState("");
  const [editingId, setEditingId] = useState("");
  const [error, setError] = useState("");
  const editing = drills.find((item) => item.id === editingId);
  const bySubject = groupDrillsBySubject(drills.filter((item) => item.kind === kind));
  const availableSubjects = [...new Set([...subjects, ...bySubject.keys()].filter((name) => name.trim()))];
  const selectedSubject = availableSubjects.includes(subject) ? subject : availableSubjects[0] ?? "";
  const visibleDrills = bySubject.get(selectedSubject) ?? [];

  function addRounds(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const count = Number(new FormData(event.currentTarget).get("count"));
    if (!selectedSubject || !Number.isInteger(count) || count < 1 || count > 999) return;
    onAdd(nextStudyRounds(visibleDrills.map((item) => item.round), count).map((round) => ({
      id: crypto.randomUUID(), kind, round, subject: selectedSubject,
    })));
    event.currentTarget.reset();
  }

  function saveDrill(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editing) return;
    const form = new FormData(event.currentTarget);
    const nextKind = form.get("kind") as DrillKind;
    const round = Number(form.get("round"));
    const subject = String(form.get("subject") ?? "");
    if (!kindOptions.includes(nextKind) || !Number.isSafeInteger(round) || round < 1 || !availableSubjects.includes(subject)) return;

    if (drills.some((item) => item.id !== editingId && item.kind === nextKind && item.round === round && item.subject === subject)) {
      setError("同じ種類・回・科目の答練が登録されています。");
      return;
    }

    onSave({ ...editing, kind: nextKind, round, subject });
    setKind(nextKind);
    setSubject(subject);
    setEditingId("");
    setError("");
  }

  return <section className="studyDrillMaster" aria-labelledby="study-drill-master-title">
    <h3 id="study-drill-master-title">答練マスター</h3>
    <DrillKindPicker kind={kind} onSelect={(nextKind) => { setKind(nextKind); setEditingId(""); setError(""); }} />
    {availableSubjects.length === 0 ? <p className="emptyText">先に設定の「科目」で科目を追加してください。</p> : <div className="studyMaterialMaster">
      <nav aria-label="答練の科目">
        {availableSubjects.map((name) => <button className={selectedSubject === name ? "active" : undefined} key={name} type="button" aria-pressed={selectedSubject === name} onClick={() => {
          setSubject(name);
          setEditingId("");
          setError("");
        }}>{name}</button>)}
      </nav>
      <div>
        {visibleDrills.map((item) => <div className="studyDrillMasterRow" key={item.id}>
          <span>第{item.round}回</span>
          <div className="studyDrillActions">
            <button className="studyDrillIconButton" type="button" title="編集" aria-label={`第${item.round}回 ${item.subject}を編集`}
              onClick={() => { setEditingId(item.id); setError(""); }}>
              <DrillActionIcon action="edit" />
            </button>
            <StudyDeleteButton className="studyDrillIconButton" title="削除" aria-label={`第${item.round}回 ${item.subject}を削除`}
              message={item.result || item.heldOn || item.completedReviews?.length || item.reflection?.trim()
                ? "答練と保存した記録を削除しますか？" : "この答練を削除しますか？"}
              onDelete={() => {
                onRemove(item.id);
                if (editingId === item.id) setEditingId("");
                setError("");
              }}>
              <DrillActionIcon action="delete" />
            </StudyDeleteButton>
          </div>
        </div>)}
        {editing ? <form className="studyDrillMasterForm" key={editing.id} onSubmit={saveDrill} onChange={() => setError("")}>
          <label>種類<select name="kind" defaultValue={editing.kind}>
            {kindOptions.map((key) => <option key={key} value={key}>{drillKinds[key]}</option>)}
          </select></label>
          <label>科目<select name="subject" defaultValue={editing.subject} required>
            {availableSubjects.map((name) => <option key={name}>{name}</option>)}
          </select></label>
          <label>回<input name="round" type="number" min="1" step="1" defaultValue={editing.round} required /></label>
          <div className="studyDrillActions">
            <button type="button" onClick={() => { setEditingId(""); setError(""); }}>取り消し</button>
            <button className="studyDrillPrimary" type="submit">保存</button>
          </div>
          {error && <p className="studyDrillError" role="alert">{error}</p>}
        </form> : <form className="studyDrillMasterForm" key={`${kind}:${selectedSubject}`} onSubmit={addRounds}>
          <label>追加する回数<input name="count" type="number" min="1" max="999" step="1" required /></label>
          <div className="studyDrillActions"><button className="studyDrillPrimary" type="submit">作成</button></div>
        </form>}
      </div>
    </div>}
  </section>;
}

const mistakeFields = [
  ["mistake", "どう間違えたか"],
  ["reason", "なぜ間違えたか"],
  ["action", "どう対策するか"],
] as const;

function scoreLabel({ score, maxScore }: DrillResult) {
  return maxScore === null ? `${score}点` : `${score} / ${maxScore}点`;
}

function DrillResultEditor({ result, initialMistake, onSave, onCancel }: {
  result?: DrillResult;
  initialMistake?: DrillMistake;
  onSave: (result: DrillResult) => void;
  onCancel: () => void;
}) {
  const [mistakes, setMistakes] = useState(() => [...(result?.mistakes ?? []), ...(initialMistake ? [initialMistake] : [])]);
  const [error, setError] = useState("");

  function updateMistake(id: string, field: keyof Omit<DrillMistake, "id">, value: string) {
    setMistakes((current) => current.map((item) => item.id === id ? { ...item, [field]: value } : item));
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const score = Number(form.get("score"));
    const maxScore = form.get("maxScore") === "" ? null : Number(form.get("maxScore"));
    if (maxScore !== null && score > maxScore) {
      setError("得点は満点以下で入力してください。");
      return;
    }
    const entries = mistakes.map((item) => ({ ...item, problem: item.problem.trim(), mistake: item.mistake.trim(), reason: item.reason.trim(), action: item.action.trim() }));
    if (entries.some((item) => !item.problem)) {
      setError("間違えた問題の問題番号を入力してください。");
      return;
    }
    onSave({ score, maxScore, mistakes: entries });
  }

  return <form className="studyDrillEditor" onSubmit={submit} onChange={() => setError("")}>
    <div className="studyDrillScoreFields">
      <label>得点<input name="score" type="number" min="0" step="any" defaultValue={result?.score} required /></label>
      <label>満点（任意）<input name="maxScore" type="number" min="0" step="any" defaultValue={result?.maxScore ?? ""} /></label>
    </div>
    <h3>間違えた問題</h3>
    {mistakes.length === 0 && <p className="emptyText">記録された問題はありません。</p>}
    {mistakes.map((item, index) => <fieldset className="studyDrillMistake" key={item.id}>
      <legend>間違えた問題 {index + 1}</legend>
      <div className="studyDrillProblemField">
        <label>問題番号<input required value={item.problem} onChange={(event) => updateMistake(item.id, "problem", event.currentTarget.value)} placeholder="例：問2（3）" /></label>
        <StudyDeleteButton aria-label={`間違えた問題 ${index + 1}を削除`} message="この問題の記録を削除しますか？" onDelete={() => setMistakes((current) => current.filter((entry) => entry.id !== item.id))}>削除</StudyDeleteButton>
      </div>
      {mistakeFields.map(([field, label]) => <label key={field}>{label}<textarea rows={2} value={item[field]} onChange={(event) => updateMistake(item.id, field, event.currentTarget.value)} /></label>)}
    </fieldset>)}
    <button className="studyDrillAddProblem" type="button" onClick={() => {
      const item = createEmptyMistake();
      setMistakes((current) => [...current, item]);
    }}>＋ 問題を追加</button>
    {error && <p className="studyDrillError" role="alert">{error}</p>}
    <div className="studyDrillActions">
      <button type="button" onClick={onCancel}>取り消し</button>
      <button className="studyDrillPrimary" type="submit">保存</button>
    </div>
  </form>;
}

export function StudyDrillsPage({ drills, onChange }: {
  drills: StudyDrill[];
  onChange: (id: string, changes: Pick<StudyDrill, "result" | "heldOn" | "completedReviews" | "reflection">) => void;
}) {
  const [kind, setKind] = useState<DrillKind>(() => kindOptions.find((option) => drills.some((item) => item.kind === option)) ?? "check");
  const [selectedId, setSelectedId] = useState("");
  const [editing, setEditing] = useState(false);
  const [initialMistake, setInitialMistake] = useState<DrillMistake>();
  function closeEditor() {
    setEditing(false);
    setInitialMistake(undefined);
  }
  const visibleDrills = drills.filter((item) => item.kind === kind);
  const selected = visibleDrills.find((item) => item.id === selectedId);
  const completedReviews = selected?.completedReviews ?? [];

  return <section className="studyDrillsPage" aria-labelledby="study-drills-title">
    <h1 id="study-drills-title">答練</h1>
    <DrillKindPicker kind={kind} onSelect={(nextKind) => {
      if (kind === nextKind) return;
      setKind(nextKind);
      setSelectedId("");
      closeEditor();
    }} />
    {visibleDrills.length === 0 ? <p className="emptyText">設定の「答練」で科目を選び、{drillKinds[kind]}の回を作成してください。</p> :
      <div className="studyDrillLayout">
        <nav className="studyDrillList" aria-label="答練の科目と回">
          {Array.from(groupDrillsBySubject(visibleDrills), ([subject, rounds]) => <details className="studyDrillSubject" key={subject} open>
            <summary>{subject}</summary>
            <ul>{rounds.map((item) => <li key={item.id}><button type="button" aria-pressed={selectedId === item.id} onClick={() => {
              if (selectedId === item.id) return;
              setSelectedId(item.id);
              setInitialMistake(undefined);
              setEditing(!item.result);
            }}><span>第{item.round}回</span><small>{item.result ? scoreLabel(item.result) : "未記録"}</small></button></li>)}</ul>
          </details>)}
        </nav>
        <div className="studyDrillDetail">
          {!selected ? <p className="emptyText">記録する答練を選択してください。</p> : <>
            <header>
              <div className="studyDrillTitle">
                <h2>{selected.subject} 第{selected.round}回</h2>
                {selected.result && <span className="studyDrillScore">{scoreLabel(selected.result)}</span>}
              </div>
              {!editing && <div className="studyDrillActions">
                {selected.result ? <>
                  <button className="studyDrillIconButton" type="button" title="編集" aria-label="答練の結果を編集" onClick={() => setEditing(true)}>
                    <DrillActionIcon action="edit" />
                  </button>
                  <StudyDeleteButton className="studyDrillIconButton" title="削除" aria-label="答練の結果を削除"
                    message="得点と間違えた問題の記録を削除しますか？" onDelete={() => onChange(selected.id, { result: undefined })}>
                    <DrillActionIcon action="delete" />
                  </StudyDeleteButton>
                </> : <button type="button" onClick={() => setEditing(true)}>結果を記録</button>}
              </div>}
            </header>
            <div className="studyDrillProgress">
              <label>実施日<input type="date" value={selected.heldOn ?? ""} onChange={(event) => onChange(selected.id, { heldOn: event.currentTarget.value || undefined })} /></label>
              <fieldset>
                <legend>復習</legend>
                {reviewRounds.map((round) => <label key={round}>
                  <input type="checkbox" checked={completedReviews.includes(round)} onChange={(event) => onChange(selected.id, {
                    completedReviews: event.currentTarget.checked ? [...completedReviews, round] : completedReviews.filter((item) => item !== round),
                  })} />
                  復習{round}回目
                </label>)}
              </fieldset>
            </div>
            <label className="studyDrillReflection">振り返り
              <textarea rows={3} value={typeof selected.reflection === "string" ? selected.reflection : ""}
                onChange={(event) => onChange(selected.id, { reflection: event.currentTarget.value })} />
            </label>
            {editing ? <DrillResultEditor key={selected.id} result={selected.result} initialMistake={initialMistake} onCancel={closeEditor} onSave={(result) => {
              onChange(selected.id, { result });
              closeEditor();
            }} /> : <>
              <h3>間違えた問題</h3>
              {selected.result?.mistakes.length ? selected.result.mistakes.map((item) => <article className="studyDrillMistake" key={item.id}>
                <h4>{item.problem}</h4>
                <dl>{mistakeFields.map(([field, label]) => <div key={field}><dt>{label}</dt><dd>{item[field] || "未入力"}</dd></div>)}</dl>
              </article>) : <p className="emptyText">記録された問題はありません。</p>}
              <button className="studyDrillAddProblem" type="button" onClick={() => {
                setInitialMistake(createEmptyMistake());
                setEditing(true);
              }}>＋ 問題を追加</button>
            </>}
          </>}
        </div>
      </div>}
  </section>;
}
