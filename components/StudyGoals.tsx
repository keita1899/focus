import { useState } from "react";
import { InlineEditableText } from "./InlineEditableText";

type GoalPeriod = "monthlyGoals" | "weeklyGoals";

const weekLabel = (date: Date) => `${date.getMonth() + 1}/${date.getDate()}`;
const periodKey = (year: number, month: number) =>
  `${String(year).padStart(4, "0")}-${String(month + 1).padStart(2, "0")}`;

function weeksStartingIn(year: number, month: number, weekStartDay: number) {
  const start = new Date(`${periodKey(year, month)}-01T12:00:00`);
  start.setDate(1 + (weekStartDay - start.getDay() + 7) % 7);
  const keys: string[] = [];
  while (start.getMonth() === month) {
    keys.push(`${periodKey(year, month)}-${String(start.getDate()).padStart(2, "0")}`);
    start.setDate(start.getDate() + 7);
  }
  return keys;
}

function formatWeek(key: string) {
  const start = new Date(`${key}T12:00:00`);
  const end = new Date(start);
  end.setDate(end.getDate() + 6);
  return `${weekLabel(start)} – ${weekLabel(end)}`;
}

function weekStartKey(today: string, weekStartDay: number) {
  const start = new Date(`${today}T12:00:00`);
  start.setDate(start.getDate() - (start.getDay() - weekStartDay + 7) % 7);
  return `${periodKey(start.getFullYear(), start.getMonth())}-${String(start.getDate()).padStart(2, "0")}`;
}

export function StudyGoalsPage({ monthlyGoals, weeklyGoals, weekStartDay, today, onChange }: {
  monthlyGoals: Record<string, string>;
  weeklyGoals: Record<string, string>;
  weekStartDay: number;
  today: string;
  onChange: (period: GoalPeriod, key: string, value: string) => void;
}) {
  const currentYear = Number(today.slice(0, 4));
  const [year, setYear] = useState(currentYear);
  const [showPastMonths, setShowPastMonths] = useState(false);
  const months = Array.from({ length: 12 }, (_, month) => month);
  const firstVisibleMonth = year === currentYear ? Number(today.slice(5, 7)) - 1 : 0;
  const pastMonths = months.slice(0, firstVisibleMonth);
  const changeYear = (direction: -1 | 1) => {
    setYear((current) => current + direction);
    setShowPastMonths(false);
  };
  const currentWeek = weekStartKey(today, weekStartDay);
  const [expandedMonths, setExpandedMonths] = useState(() => new Set([today.slice(0, 7), currentWeek.slice(0, 7)]));
  const savedWeeks = Object.keys(weeklyGoals).filter((key) =>
    key.startsWith(`${year}-`) && /^\d{4}-\d{2}-\d{2}$/.test(key) &&
    Number.isFinite(new Date(`${key}T12:00:00`).getTime()) && weeklyGoals[key]?.trim());
  const renderMonth = (month: number) => {
    const key = periodKey(year, month);
    const label = `${month + 1}月`;
    const weeks = [...new Set([
      ...weeksStartingIn(year, month, weekStartDay),
      ...savedWeeks.filter((week) => week.startsWith(`${key}-`)),
    ])].sort();
    const isCurrentMonth = today.startsWith(key);
    return <section className={`studyCard studyGoalMonth${isCurrentMonth ? " isCurrentMonth" : ""}`} key={key}>
      <header>
        <h2><button type="button" aria-expanded={expandedMonths.has(key)} aria-controls={`study-goal-weeks-${key}`}
          onClick={() => setExpandedMonths((current) => {
            const next = new Set(current);
            if (next.has(key)) next.delete(key);
            else next.add(key);
            return next;
          })}>{label}<span aria-hidden="true">▾</span></button></h2>
        <InlineEditableText value={monthlyGoals[key] ?? ""} placeholder="月の目標を入力" ariaLabel={`${label}の目標`}
          onChange={(value) => onChange("monthlyGoals", key, value)} />
      </header>
      <ul className="studyGoalWeeks" hidden={!expandedMonths.has(key)} id={`study-goal-weeks-${key}`}>
        {weeks.map((week) => {
          const label = formatWeek(week);
          return <li key={week}>
            <time dateTime={week} aria-current={week === currentWeek ? "date" : undefined}>{label}</time>
            <InlineEditableText value={weeklyGoals[week] ?? ""} placeholder="週の目標を入力" ariaLabel={`${label}の目標`}
              onChange={(value) => onChange("weeklyGoals", week, value)} />
          </li>;
        })}
      </ul>
    </section>;
  };

  return <section className="studyGoalsPage" aria-labelledby="study-goals-title">
    <header>
      <h1 id="study-goals-title">目標</h1>
      <div className="studyHeaderDateControls">
        <button type="button" aria-label="前年" disabled={year <= 1000} onClick={() => changeYear(-1)}>‹</button>
        <strong aria-live="polite">{year}年</strong>
        <button type="button" aria-label="翌年" disabled={year >= 9999} onClick={() => changeYear(1)}>›</button>
      </div>
    </header>
    {months.slice(firstVisibleMonth).map(renderMonth)}
    {pastMonths.length > 0 && <>
      <button className="annualRoadmapPastMonthsToggle" type="button" aria-expanded={showPastMonths} aria-controls="study-past-goal-months"
        onClick={() => setShowPastMonths((current) => !current)}>
        {showPastMonths ? "過去の月を隠す" : "過去の月を見る"}
      </button>
      <div className="studyPastGoalMonths" id="study-past-goal-months" hidden={!showPastMonths}>
        {showPastMonths && pastMonths.map(renderMonth)}
      </div>
    </>}
  </section>;
}
