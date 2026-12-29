"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";

const openLecturesStorageKey = "study-english-open-lectures";

type LectureOption = { id: string; name: string; subject: string; order: number };

export type StudyEnglishEntry = {
  id: string;
  subject: string;
  lectureId: string;
  lectureName: string;
  english: string;
  japanese: string;
};

function EnglishTranslation({ text }: { text: string }) {
  const [visible, setVisible] = useState(false);
  const label = visible ? "日本語訳を隠す" : "日本語訳を表示";
  return <div className="studyEnglishTranslation">
    <button type="button" aria-expanded={visible} aria-label={label} title={label} onClick={() => setVisible((current) => !current)}>
      <svg aria-hidden="true" viewBox="0 0 20 20"><path d="M5 3h7l3 3v11H5zM12 3v4h3M8 10h4M8 13h4" /></svg>
    </button>
    {visible && <p lang="ja">{text}</p>}
  </div>;
}

function EnglishEntryModal({ subjects, lectures, entry, lastLecture, initialSubject, onSave, onClose }: {
  subjects: string[];
  lectures: LectureOption[];
  entry?: StudyEnglishEntry;
  lastLecture?: LectureOption;
  initialSubject: string;
  onSave: (entry: StudyEnglishEntry) => void;
  onClose: () => void;
}) {
  const storedLecture = entry && { id: entry.lectureId, name: entry.lectureName, subject: entry.subject, order: 0 };
  const initialLecture = entry ? lectures.find((lecture) => lecture.id === entry.lectureId) ?? storedLecture : lastLecture;
  const [subject, setSubject] = useState(initialLecture?.subject ?? initialSubject);
  const [lectureId, setLectureId] = useState(initialLecture?.id ?? "");
  const [english, setEnglish] = useState(entry?.english ?? "");
  const [japanese, setJapanese] = useState(entry?.japanese ?? "");
  const dialogRef = useRef<HTMLDialogElement>(null);
  const englishInputRef = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    const dialog = dialogRef.current;
    dialog?.showModal();
    englishInputRef.current?.focus();
    return () => dialog?.close();
  }, []);

  const availableLectures = storedLecture && !lectures.some((lecture) => lecture.id === storedLecture.id)
    ? [...lectures, storedLecture] : lectures;
  const availableSubjects = Array.from(new Set([...subjects, initialLecture?.subject ?? initialSubject])).filter(Boolean);
  const subjectLectures = availableLectures.filter((lecture) => lecture.subject === subject).sort((left, right) => left.order - right.order);
  const selectedLecture = subjectLectures.find((lecture) => lecture.id === lectureId);
  const canSave = Boolean(selectedLecture && english.trim() && japanese.trim());
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!selectedLecture || !canSave) return;
    onSave({
      id: entry?.id ?? crypto.randomUUID(),
      subject,
      lectureId,
      lectureName: selectedLecture.name,
      english: english.trim(),
      japanese: japanese.trim(),
    });
  };

  return <dialog className="studyEnglishModal" ref={dialogRef} aria-labelledby="study-english-modal-title"
    onCancel={(event) => { event.preventDefault(); onClose(); }}>
    <form className="studyCard studyAddForm" onSubmit={submit} onKeyDown={(event) => {
      if (event.key !== "Enter" || !event.metaKey || event.repeat || event.nativeEvent.isComposing) return;
      event.preventDefault();
      if (canSave) event.currentTarget.requestSubmit();
    }}>
      <h2 id="study-english-modal-title">{entry ? "英語データを編集" : "英語データを追加"}</h2>
      <div className="studyEnglishFields">
        <label>科目
          <select value={subject} required onChange={(event) => { setSubject(event.currentTarget.value); setLectureId(""); }}>
            <option value="">科目を選択</option>
            {availableSubjects.map((name) => <option key={name}>{name}</option>)}
          </select>
        </label>
        <label>講義
          <select value={lectureId} required disabled={!subjectLectures.length} onChange={(event) => setLectureId(event.currentTarget.value)}>
            <option value="">{subject && !subjectLectures.length ? "登録済みの講義なし" : "講義を選択"}</option>
            {subjectLectures.map((lecture) => <option key={lecture.id} value={lecture.id}>{lecture.name}</option>)}
          </select>
        </label>
        <label>英語・英文<textarea lang="en" ref={englishInputRef} required value={english} onChange={(event) => setEnglish(event.currentTarget.value)} /></label>
        <label>日本語訳<textarea lang="ja" required value={japanese} onChange={(event) => setJapanese(event.currentTarget.value)} /></label>
      </div>
      <div className="studyReportModalActions">
        <button type="button" onClick={onClose}>キャンセル</button>
        <button type="submit" aria-keyshortcuts="Meta+Enter" disabled={!canSave}>保存</button>
      </div>
    </form>
  </dialog>;
}

export function StudyEnglishPage({ subjects, lectures, entries, onSave }: {
  subjects: string[];
  lectures: LectureOption[];
  entries: StudyEnglishEntry[];
  onSave: (entry: StudyEnglishEntry) => void;
}) {
  const [editor, setEditor] = useState<StudyEnglishEntry | "new" | null>(null);
  const [lastLectureId, setLastLectureId] = useState("");
  const [subjectFilter, setSubjectFilter] = useState("");
  const [openLectures, setOpenLectures] = useState<Set<string> | null>(null);
  useEffect(() => {
    try {
      const stored: unknown = JSON.parse(window.localStorage.getItem(openLecturesStorageKey) ?? "[]");
      setOpenLectures(new Set(Array.isArray(stored) ? stored.filter((id): id is string => typeof id === "string") : []));
    } catch {
      setOpenLectures(new Set());
    }
  }, []);
  useEffect(() => {
    if (!openLectures) return;
    try {
      window.localStorage.setItem(openLecturesStorageKey, JSON.stringify([...openLectures]));
    } catch {
      // The accordion still works when browser storage is unavailable.
    }
  }, [openLectures]);
  const lecturesById = new Map(lectures.map((lecture) => [lecture.id, lecture]));
  const entrySubject = (entry: StudyEnglishEntry) => lecturesById.get(entry.lectureId)?.subject ?? entry.subject;
  const subjectOptions = Array.from(new Set([...subjects, ...lectures.map((lecture) => lecture.subject), ...entries.map(entrySubject)])).filter(Boolean);
  const selectedSubject = subjectOptions.includes(subjectFilter)
    ? subjectFilter
    : entries[0] ? entrySubject(entries[0]) || subjectOptions[0] || "" : subjectOptions[0] || "";
  const entriesByLecture = new Map<string, StudyEnglishEntry[]>();
  // Study state stores the newest entry first.
  for (const entry of [...entries].reverse()) {
    if (entrySubject(entry) !== selectedSubject) continue;
    const group = entriesByLecture.get(entry.lectureId);
    if (group) group.push(entry);
    else entriesByLecture.set(entry.lectureId, [entry]);
  }

  return <section className="studyUnitsPage studyEnglishPage">
    <aside className="studyUnitsSidebar">
      <h2>科目</h2>
      <nav aria-label="英語対策の科目">
        {subjectOptions.map((name) => <div className="studyUnitSubject" key={name}>
          <button type="button" aria-pressed={selectedSubject === name} onClick={() => setSubjectFilter(name)}>{name}</button>
        </div>)}
      </nav>
    </aside>
    <div className="studyUnitsContent">
      <header className="studyEnglishHeader">
        <h2>英語対策</h2>
        <button className="studyCreateLecture" type="button" aria-keyshortcuts="T" onClick={() => setEditor("new")}>＋ 追加</button>
      </header>
      {editor && <EnglishEntryModal subjects={subjects} lectures={lectures} entry={editor === "new" ? undefined : editor}
        initialSubject={selectedSubject} lastLecture={lectures.find((lecture) => lecture.id === lastLectureId && lecture.subject === selectedSubject)} onClose={() => setEditor(null)}
        onSave={(entry) => { onSave(entry); setLastLectureId(entry.lectureId); setSubjectFilter(entry.subject); setEditor(null); }} />}

      {entriesByLecture.size > 0 ? <ul className="studyEnglishEntries" aria-label="保存済みの英語と日本語訳">
        {Array.from(entriesByLecture, ([id, group]) => {
          const lecture = lecturesById.get(id);
          return <li className="studyCard" key={id}>
            <details className="studyEnglishLecture" open={openLectures?.has(id) ?? false} onToggle={(event) => {
              const open = event.currentTarget.open;
              setOpenLectures((current) => {
                if ((current?.has(id) ?? false) === open) return current;
                const next = new Set(current);
                if (open) next.add(id);
                else next.delete(id);
                return next;
              });
            }}>
              <summary>{lecture?.subject ?? group[0].subject} / {lecture?.name ?? group[0].lectureName}</summary>
              <ul className="studyEnglishLectureEntries">
                {group.map((entry) => <li className="studyEnglishFields studyEnglishEditableEntry" key={entry.id} tabIndex={0} aria-label="ダブルクリックまたは Enter で編集"
                  onDoubleClick={(event) => { if (!(event.target instanceof Element) || !event.target.closest("button")) setEditor(entry); }}
                  onKeyDown={(event) => {
                    if (event.target !== event.currentTarget || event.key !== "Enter") return;
                    event.preventDefault();
                    setEditor(entry);
                  }}>
                  <p lang="en">{entry.english}</p>
                  <EnglishTranslation text={entry.japanese} />
                </li>)}
              </ul>
            </details>
          </li>;
        })}
      </ul> : <p className="emptyText">保存済みの英語データはありません。</p>}
    </div>
  </section>;
}
