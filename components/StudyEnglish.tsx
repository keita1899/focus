"use client";

import { useState, type FormEvent } from "react";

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

export function StudyEnglishPage({ subjects, lectures, entries, onAdd }: {
  subjects: string[];
  lectures: LectureOption[];
  entries: StudyEnglishEntry[];
  onAdd: (entry: StudyEnglishEntry) => void;
}) {
  const [subject, setSubject] = useState("");
  const [lectureId, setLectureId] = useState("");
  const [english, setEnglish] = useState("");
  const [japanese, setJapanese] = useState("");
  const subjectLectures = lectures.filter((lecture) => lecture.subject === subject).sort((left, right) => left.order - right.order);
  const selectedLecture = subjectLectures.find((lecture) => lecture.id === lectureId);
  const canSave = Boolean(selectedLecture && english.trim() && japanese.trim());
  const entriesByLecture = new Map<string, StudyEnglishEntry[]>();
  // Study state stores the newest entry first.
  for (const entry of [...entries].reverse()) {
    const group = entriesByLecture.get(entry.lectureId);
    if (group) group.push(entry);
    else entriesByLecture.set(entry.lectureId, [entry]);
  }

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!selectedLecture || !canSave) return;
    onAdd({
      id: crypto.randomUUID(),
      subject,
      lectureId,
      lectureName: selectedLecture.name,
      english: english.trim(),
      japanese: japanese.trim(),
    });
    setEnglish("");
    setJapanese("");
  };

  return <section className="studyEnglishPage">
    <form className="studyCard studyAddForm" onSubmit={submit} onKeyDown={(event) => {
      if (event.key !== "Enter" || !event.metaKey || event.repeat || event.nativeEvent.isComposing) return;
      event.preventDefault();
      if (canSave) event.currentTarget.requestSubmit();
    }}>
      <h2>英語対策</h2>
      <div className="studyEnglishFields">
        <label>科目
          <select value={subject} required onChange={(event) => { setSubject(event.currentTarget.value); setLectureId(""); }}>
            <option value="">科目を選択</option>
            {subjects.map((name) => <option key={name}>{name}</option>)}
          </select>
        </label>
        <label>講義
          <select value={lectureId} required disabled={!subjectLectures.length} onChange={(event) => setLectureId(event.currentTarget.value)}>
            <option value="">{subject && !subjectLectures.length ? "登録済みの講義なし" : "講義を選択"}</option>
            {subjectLectures.map((lecture) => <option key={lecture.id} value={lecture.id}>{lecture.name}</option>)}
          </select>
        </label>
        <label>英語・英文<textarea lang="en" required value={english} onChange={(event) => setEnglish(event.currentTarget.value)} /></label>
        <label>日本語訳<textarea lang="ja" required value={japanese} onChange={(event) => setJapanese(event.currentTarget.value)} /></label>
      </div>
      <button type="submit" aria-keyshortcuts="Meta+Enter" disabled={!canSave}>保存</button>
    </form>
    {entries.length > 0 && <ul className="studyEnglishEntries" aria-label="保存済みの英語と日本語訳">
      {Array.from(entriesByLecture, ([id, group]) => {
        const lecture = lectures.find((item) => item.id === id);
        return <li className="studyCard" key={id}>
          <details className="studyEnglishLecture" open>
            <summary>{lecture?.subject ?? group[0].subject} / {lecture?.name ?? group[0].lectureName}</summary>
            <ul className="studyEnglishLectureEntries">
              {group.map((entry) => <li className="studyEnglishFields" key={entry.id}>
                <p lang="en">{entry.english}</p>
                <EnglishTranslation text={entry.japanese} />
              </li>)}
            </ul>
          </details>
        </li>;
      })}
    </ul>}
  </section>;
}
