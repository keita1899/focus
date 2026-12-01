"use client";

import { FormEvent, useEffect, useRef, useState } from "react";

import { SignOutButton } from "./AuthControls";

type PlannerLike = Record<string, unknown> & {
  birthday?: string;
};

type SettingsClientProps = {
  initialPlannerValue: unknown;
};

const storageKey = "focus-planner-state-v1";
const defaultSubjects = ["簿記入門Ⅱ", "管理会計論入門", "財務計算", "財務理論", "管理会計論", "監査論", "企業法", "租税法", "経営学"];
const defaultLevels = [
  { id: "level-1", level: 1, name: "未理解", description: "全くわからない" },
  { id: "level-2", level: 2, name: "理解不足", description: "解説を見れば理解できる" },
  { id: "level-3", level: 3, name: "曖昧", description: "部分的に思い出せる" },
  { id: "level-4", level: 4, name: "理解済み", description: "自力で解ける・説明できる" },
  { id: "level-5", level: 5, name: "定着", description: "時間が経っても迷わず解ける・説明できる" },
];
type Material = { id: string; name: string; subject: string };
type UnderstandingLevel = { id: string; level: number; name: string; description: string };
type StudyData = Record<string, unknown> & { subjects: string[]; materials: Material[]; understandingLevels: UnderstandingLevel[] };
const normalizeStudy = (value: unknown): StudyData => {
  const source = value && typeof value === "object" ? value as Record<string, unknown> : {};
  return { ...source, subjects: Array.isArray(source.subjects) && source.subjects.length ? source.subjects.filter((item): item is string => typeof item === "string") : defaultSubjects, materials: Array.isArray(source.materials) ? source.materials as Material[] : [], understandingLevels: Array.isArray(source.understandingLevels) && source.understandingLevels.length ? source.understandingLevels as UnderstandingLevel[] : defaultLevels };
};

function normalizePlanner(value: unknown): PlannerLike {
  if (!value || typeof value !== "object") {
    return {
      birthday: "",
    };
  }

  const planner = value as PlannerLike;
  return {
    ...planner,
    birthday: planner.birthday || "",
  };
}

export default function SettingsClient({ initialPlannerValue }: SettingsClientProps) {
  const [planner, setPlanner] = useState<PlannerLike>(() =>
    normalizePlanner(initialPlannerValue),
  );
  const [isReady, setIsReady] = useState(initialPlannerValue !== null);
  const [study, setStudyState] = useState<StudyData>(() => normalizeStudy(null));
  const setStudy = (value: StudyData | ((current: StudyData) => StudyData)) => setStudyState(typeof value === "function" ? value(study) : value);
  const studyLoaded = useRef(false);

  useEffect(() => {
    if (initialPlannerValue !== null) return;

    async function loadPlanner() {
      try {
        const response = await fetch("/api/planner", { cache: "no-store" });
        const data = (await response.json()) as { value: unknown };
        if (data.value) {
          setPlanner(normalizePlanner(data.value));
          return;
        }

        const stored = window.localStorage.getItem(storageKey);
        if (!stored) return;
        const nextPlanner = normalizePlanner(JSON.parse(stored));
        setPlanner(nextPlanner);
        await fetch("/api/planner", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(nextPlanner),
        });
        window.localStorage.removeItem(storageKey);
      } catch {
        const stored = window.localStorage.getItem(storageKey);
        if (!stored) {
          setPlanner({ birthday: "" });
          return;
        }
        try {
          setPlanner(normalizePlanner(JSON.parse(stored)));
        } catch {
          setPlanner({ birthday: "" });
        }
      }
    }

    loadPlanner().finally(() => setIsReady(true));
  }, [initialPlannerValue]);

  useEffect(() => {
    if (isReady) {
      fetch("/api/planner", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(planner),
      }).catch(() => undefined);
    }
  }, [isReady, planner]);

  useEffect(() => {
    fetch("/api/study", { cache: "no-store" }).then((response) => response.json()).then((data: { value?: unknown }) => setStudy(normalizeStudy(data.value))).catch(() => undefined).finally(() => { studyLoaded.current = true; });
  }, []);

  useEffect(() => {
    if (!studyLoaded.current) return;
    fetch("/api/study", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(study), keepalive: true }).catch(() => undefined);
  }, [study]);

  const addSubject = (event: FormEvent<HTMLFormElement>) => { event.preventDefault(); const form = new FormData(event.currentTarget); const name = String(form.get("subject") || "").trim(); if (!name || study.subjects.includes(name)) return; setStudy((current) => ({ ...current, subjects: [...current.subjects, name] })); event.currentTarget.reset(); };
  const addMaterial = (event: FormEvent<HTMLFormElement>) => { event.preventDefault(); const form = new FormData(event.currentTarget); const name = String(form.get("material") || "").trim(); const subject = String(form.get("subject") || ""); if (!name) return; setStudy((current) => ({ ...current, materials: [...current.materials, { id: `material-${Date.now()}`, name, subject }] })); event.currentTarget.reset(); };
  const addLevel = (event: FormEvent<HTMLFormElement>) => { event.preventDefault(); const form = new FormData(event.currentTarget); const name = String(form.get("name") || "").trim(); if (!name) return; setStudy((current) => ({ ...current, understandingLevels: [...current.understandingLevels, { id: `level-${Date.now()}`, level: Math.max(1, Number(form.get("level")) || current.understandingLevels.length + 1), name, description: String(form.get("description") || "").trim() }] })); event.currentTarget.reset(); };

  return (
    <main className="shell settingsPage">
      <section className="settingsHeader" aria-label="設定">
        <div>
          <h1>Settings</h1>
        </div>
      </section>

      <section className="settingsPanel" aria-label="プロフィール設定">
        <label>
          <span>誕生日</span>
          <input
            type="date"
            value={planner.birthday || ""}
            onChange={(event) =>
              setPlanner((current) => ({
                ...current,
                birthday: event.target.value,
              }))
            }
          />
        </label>
        <div className="settingsActions">
          <SignOutButton />
        </div>
      </section>

      <section className="settingsPanel masterSettings" aria-label="マスターデータ設定">
        <div className="settingsPanelHeader"><h2>マスターデータ</h2><span>追加・編集・削除した内容は学習データに保存されます。</span></div>
        <section className="masterSection"><h3>科目</h3><div className="masterRows">{study.subjects.map((subject, index) => <div className="masterRow" key={`${subject}-${index}`}><input value={subject} onChange={(event) => setStudy((current) => ({ ...current, subjects: current.subjects.map((item, itemIndex) => itemIndex === index ? event.currentTarget.value : item), materials: current.materials.map((material) => material.subject === subject ? { ...material, subject: event.currentTarget.value } : material) }))} /><button type="button" onClick={() => setStudy((current) => ({ ...current, subjects: current.subjects.filter((_, itemIndex) => itemIndex !== index), materials: current.materials.map((material) => material.subject === subject ? { ...material, subject: "" } : material) }))}>削除</button></div>)}</div><form className="masterAddForm" onSubmit={addSubject}><input name="subject" placeholder="科目名" required /><button>追加</button></form></section>
        <section className="masterSection"><h3>教材（科目に紐づく教材）</h3><div className="masterRows">{study.materials.map((material) => <div className="masterRow masterMaterialRow" key={material.id}><input value={material.name} onChange={(event) => setStudy((current) => ({ ...current, materials: current.materials.map((item) => item.id === material.id ? { ...item, name: event.currentTarget.value } : item) }))} /><select value={material.subject} onChange={(event) => setStudy((current) => ({ ...current, materials: current.materials.map((item) => item.id === material.id ? { ...item, subject: event.currentTarget.value } : item) }))}><option value="">科目未設定</option>{study.subjects.map((subject) => <option key={subject}>{subject}</option>)}</select><button type="button" onClick={() => setStudy((current) => ({ ...current, materials: current.materials.filter((item) => item.id !== material.id) }))}>削除</button></div>)}</div><form className="masterAddForm masterMaterialRow" onSubmit={addMaterial}><input name="material" placeholder="教材名" required /><select name="subject" defaultValue=""><option value="">科目を選択</option>{study.subjects.map((subject) => <option key={subject}>{subject}</option>)}</select><button>追加</button></form></section>
        <section className="masterSection"><h3>理解度</h3><div className="masterRows">{study.understandingLevels.map((level) => <div className="masterRow masterLevelRow" key={level.id}><input type="number" min="1" value={level.level} aria-label="段階" onChange={(event) => setStudy((current) => ({ ...current, understandingLevels: current.understandingLevels.map((item) => item.id === level.id ? { ...item, level: Number(event.currentTarget.value) } : item) }))} /><input value={level.name} aria-label="理解度名" onChange={(event) => setStudy((current) => ({ ...current, understandingLevels: current.understandingLevels.map((item) => item.id === level.id ? { ...item, name: event.currentTarget.value } : item) }))} /><input value={level.description} aria-label="説明" onChange={(event) => setStudy((current) => ({ ...current, understandingLevels: current.understandingLevels.map((item) => item.id === level.id ? { ...item, description: event.currentTarget.value } : item) }))} /><button type="button" onClick={() => setStudy((current) => ({ ...current, understandingLevels: current.understandingLevels.filter((item) => item.id !== level.id) }))}>削除</button></div>)}</div><form className="masterAddForm masterLevelRow" onSubmit={addLevel}><input name="level" type="number" min="1" placeholder="番号" required /><input name="name" placeholder="理解度名" required /><input name="description" placeholder="説明" /><button>追加</button></form></section>
      </section>

    </main>
  );
}
