"use client";

import { type FormEvent, type ReactNode, useState } from "react";

const drillKinds = {
  check: "確認テスト",
  regular: "レギュラー答練",
  short: "短答レギュラー答練",
} as const;

type DrillKind = keyof typeof drillKinds;
const kindOptions = Object.keys(drillKinds) as DrillKind[];

type DrillMistake = { id: string; problem: string; mistake: string; reason: string; action: string };
type DrillResult = { score: number; maxScore: number | null; mistakes: DrillMistake[] };

export type StudyDrill = {
  id: string;
  kind: DrillKind;
  round: number;
  subject: string;
  result?: DrillResult;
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

function DrillRounds({ items, renderItem }: { items: StudyDrill[]; renderItem: (item: StudyDrill) => ReactNode }) {
  const rounds = new Map<number, StudyDrill[]>();
  for (const item of items) {
    const round = rounds.get(item.round) ?? [];
    round.push(item);
    rounds.set(item.round, round);
  }

  return [...rounds.entries()].sort(([left], [right]) => left - right).map(([round, entries]) => (
    <section className="studyDrillRound" key={round}>
      <h3>第{round}回</h3>
      <ul>{entries.map((item) => <li key={item.id}>{renderItem(item)}</li>)}</ul>
    </section>
  ));
}

export function StudyDrillMaster({ drills, subjects, onSave, onRemove }: {
  drills: StudyDrill[];
  subjects: string[];
  onSave: (item: StudyDrill) => void;
  onRemove: (id: string) => void;
}) {
  const [kind, setKind] = useState<DrillKind>("check");
  const [editingId, setEditingId] = useState("");
  const [error, setError] = useState("");
  const editing = drills.find((item) => item.id === editingId);
  const availableSubjects = [...new Set([...subjects, editing?.subject ?? ""].filter((subject) => subject.trim()))];
  const visibleDrills = drills.filter((item) => item.kind === kind);

  function saveDrill(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const nextKind = form.get("kind") as DrillKind;
    const round = Number(form.get("round"));
    const subject = String(form.get("subject") ?? "");
    if (!kindOptions.includes(nextKind) || !Number.isSafeInteger(round) || round < 1 || !availableSubjects.includes(subject)) return;

    if (drills.some((item) => item.id !== editingId && item.kind === nextKind && item.round === round && item.subject === subject)) {
      setError("同じ種類・回・科目の答練が登録されています。");
      return;
    }

    onSave({ ...editing, id: editing?.id ?? crypto.randomUUID(), kind: nextKind, round, subject });
    setKind(nextKind);
    setEditingId("");
    setError("");
    event.currentTarget.reset();
  }

  return <section className="studyDrillMaster" aria-labelledby="study-drill-master-title">
    <h3 id="study-drill-master-title">答練マスター</h3>
    <DrillKindPicker kind={kind} onSelect={(nextKind) => { setKind(nextKind); setEditingId(""); setError(""); }} />
    <form className="studyDrillMasterForm" key={`${kind}:${editingId}`} onSubmit={saveDrill} onChange={() => setError("")}>
      {editing ? <label>種類<select name="kind" defaultValue={editing.kind}>
        {kindOptions.map((key) => <option key={key} value={key}>{drillKinds[key]}</option>)}
      </select></label> : <input type="hidden" name="kind" value={kind} />}
      <label>回<input name="round" type="number" min="1" step="1" placeholder="1" defaultValue={editing?.round} required /></label>
      <label>科目<select name="subject" defaultValue={editing?.subject ?? ""} required>
        <option value="" disabled>科目を選択</option>
        {availableSubjects.map((subject) => <option key={subject}>{subject}</option>)}
      </select></label>
      <div className="studyDrillActions">
        {editing && <button type="button" onClick={() => { setEditingId(""); setError(""); }}>取り消し</button>}
        <button className="studyDrillPrimary" type="submit" disabled={!availableSubjects.length}>{editing ? "保存" : "追加"}</button>
      </div>
      {error && <p className="studyDrillError" role="alert">{error}</p>}
    </form>
    {!availableSubjects.length && <p className="emptyText">先に設定の「科目」で科目を追加してください。</p>}
    <DrillRounds items={visibleDrills} renderItem={(item) => <div className="studyDrillMasterRow">
      <span>{item.subject}</span>
      <div className="studyDrillActions">
        <button type="button" aria-label={`第${item.round}回 ${item.subject}を編集`} onClick={() => { setEditingId(item.id); setError(""); }}>編集</button>
        <button type="button" aria-label={`第${item.round}回 ${item.subject}を削除`} onClick={() => {
          const message = item.result ? "答練と保存した結果を削除しますか？" : "この答練を削除しますか？";
          if (!window.confirm(message)) return;
          onRemove(item.id);
          if (editingId === item.id) setEditingId("");
          setError("");
        }}>削除</button>
      </div>
    </div>} />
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

function DrillResultEditor({ result, onSave, onCancel }: {
  result?: DrillResult;
  onSave: (result: DrillResult) => void;
  onCancel: () => void;
}) {
  const [mistakes, setMistakes] = useState(result?.mistakes ?? []);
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
    {mistakes.map((item, index) => <fieldset className="studyDrillMistake" key={item.id}>
      <legend>間違えた問題 {index + 1}</legend>
      <div className="studyDrillProblemField">
        <label>問題番号<input required value={item.problem} onChange={(event) => updateMistake(item.id, "problem", event.currentTarget.value)} placeholder="例：問2（3）" /></label>
        <button type="button" aria-label={`間違えた問題 ${index + 1}を削除`} onClick={() => setMistakes((current) => current.filter((entry) => entry.id !== item.id))}>削除</button>
      </div>
      {mistakeFields.map(([field, label]) => <label key={field}>{label}<textarea rows={2} value={item[field]} onChange={(event) => updateMistake(item.id, field, event.currentTarget.value)} /></label>)}
    </fieldset>)}
    <button className="studyDrillAddProblem" type="button" onClick={() => {
      const id = crypto.randomUUID();
      setMistakes((current) => [...current, { id, problem: "", mistake: "", reason: "", action: "" }]);
    }}>＋ 問題を追加</button>
    {error && <p className="studyDrillError" role="alert">{error}</p>}
    <div className="studyDrillActions">
      <button type="button" onClick={onCancel}>取り消し</button>
      <button className="studyDrillPrimary" type="submit">保存</button>
    </div>
  </form>;
}

export function StudyDrillsPage({ drills, onResultChange }: {
  drills: StudyDrill[];
  onResultChange: (id: string, result: StudyDrill["result"]) => void;
}) {
  const [kind, setKind] = useState<DrillKind>(() => kindOptions.find((option) => drills.some((item) => item.kind === option)) ?? "check");
  const [selectedId, setSelectedId] = useState("");
  const [editing, setEditing] = useState(false);
  const visibleDrills = drills.filter((item) => item.kind === kind);
  const selected = visibleDrills.find((item) => item.id === selectedId);

  return <section className="studyDrillsPage" aria-labelledby="study-drills-title">
    <h1 id="study-drills-title">答練</h1>
    <DrillKindPicker kind={kind} onSelect={(nextKind) => {
      if (kind === nextKind) return;
      setKind(nextKind);
      setSelectedId("");
      setEditing(false);
    }} />
    {visibleDrills.length === 0 ? <p className="emptyText">設定の「答練」で{drillKinds[kind]}の回と科目を追加してください。</p> :
      <div className="studyDrillLayout">
        <nav className="studyDrillList" aria-label="答練の回と科目">
          <DrillRounds items={visibleDrills} renderItem={(item) => <button type="button" aria-pressed={selectedId === item.id} onClick={() => {
            if (selectedId === item.id) return;
            setSelectedId(item.id);
            setEditing(!item.result);
          }}><span>{item.subject}</span><small>{item.result ? scoreLabel(item.result) : "未記録"}</small></button>} />
        </nav>
        <div className="studyDrillDetail">
          {!selected ? <p className="emptyText">記録する答練を選択してください。</p> : <>
            <header>
              <h2>第{selected.round}回 {selected.subject}</h2>
              {!editing && <button type="button" onClick={() => setEditing(true)}>{selected.result ? "編集" : "結果を記録"}</button>}
            </header>
            {editing ? <DrillResultEditor key={selected.id} result={selected.result} onCancel={() => setEditing(false)} onSave={(result) => {
              onResultChange(selected.id, result);
              setEditing(false);
            }} /> : selected.result && <>
              <p className="studyDrillScore">{scoreLabel(selected.result)}</p>
              <h3>間違えた問題</h3>
              {selected.result.mistakes.length ? selected.result.mistakes.map((item) => <article className="studyDrillMistake" key={item.id}>
                <h4>{item.problem}</h4>
                <dl>{mistakeFields.map(([field, label]) => <div key={field}><dt>{label}</dt><dd>{item[field] || "未入力"}</dd></div>)}</dl>
              </article>) : <p className="emptyText">記録された問題はありません。</p>}
              <div className="studyDrillActions"><button type="button" onClick={() => {
                if (window.confirm("得点と間違えた問題の記録を削除しますか？")) onResultChange(selected.id, undefined);
              }}>記録を削除</button></div>
            </>}
          </>}
        </div>
      </div>}
  </section>;
}
