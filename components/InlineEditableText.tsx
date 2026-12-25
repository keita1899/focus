"use client";

import { useState } from "react";

export function InlineEditableText({ value, placeholder, ariaLabel, onChange }: { value: string; placeholder: string; ariaLabel: string; onChange: (value: string) => void }) {
  const [editing, setEditing] = useState(false);
  if (editing) return <input className="studyInlineEditInput" autoFocus aria-label={ariaLabel} value={value} placeholder={placeholder} onChange={(event) => onChange(event.currentTarget.value)} onBlur={() => setEditing(false)} onKeyDown={(event) => { if (event.key === "Enter" && !event.nativeEvent.isComposing) event.currentTarget.blur(); }} />;
  return <span className={`studyInlineEditText${value ? "" : " empty"}`} role="button" aria-label={`${ariaLabel}。 ${value || placeholder}`} tabIndex={0} title="ダブルクリックで編集" onDoubleClick={() => setEditing(true)} onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); setEditing(true); } }}>{value || placeholder}</span>;
}
