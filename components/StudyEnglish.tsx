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
    <form className="studyCard studyAddForm" onSubmit={submit}>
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
        <label>日本語訳<textarea required value={japanese} onChange={(event) => setJapanese(event.currentTarget.value)} /></label>
      </div>
      <button type="submit" disabled={!canSave}>保存</button>
    </form>
    {entries.length > 0 && <ul className="studyEnglishEntries" aria-label="保存済みの英語と日本語訳">
      {entries.map((entry) => {
        const lecture = lectures.find((item) => item.id === entry.lectureId);
        return <li className="studyCard" key={entry.id}>
          <small>{lecture?.subject ?? entry.subject} / {lecture?.name ?? entry.lectureName}</small>
          <div className="studyEnglishFields">
            <p lang="en">{entry.english}</p>
            <p>{entry.japanese}</p>
          </div>
        </li>;
      })}
    </ul>}
  </section>;
}
