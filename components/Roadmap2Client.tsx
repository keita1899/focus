"use client";

import { createAppStateSaver } from "../lib/app-state-saver";

import { useEffect, useMemo, useRef, useState } from "react";

import { createMonth, createYearPlan, monthLabels, normalizeRoadmap2State, type Roadmap2State, type Roadmap2Year } from "../lib/roadmap2-state";

type Roadmap2ClientProps = {
  initialValue: unknown;
  initialPlannerValue: unknown;
  embedded?: boolean;
};

export default function Roadmap2Client({ initialValue, initialPlannerValue, embedded = false }: Roadmap2ClientProps) {
  const [roadmap, setRoadmap] = useState<Roadmap2State>(() => normalizeRoadmap2State(initialValue, initialPlannerValue));
  const [saver] = useState(() => createAppStateSaver("/api/roadmap2", roadmap));
  const [selectedMonth, setSelectedMonth] = useState(() => new Date().getMonth() + 1);
  const [isComposing, setIsComposing] = useState(false);
  const hasMountedRef = useRef(false);
  const pendingSaveRef = useRef<string | null>(null);
  const isSavingRef = useRef(false);

  const activeYearKey = String(roadmap.selectedYear);
  const activeYear = useMemo(() => roadmap.years[activeYearKey] || createYearPlan(), [activeYearKey, roadmap.years]);
  const selectedMonthPlan = useMemo(
    () => activeYear.months.find((month) => month.month === selectedMonth) || createMonth(selectedMonth),
    [activeYear.months, selectedMonth],
  );
  const today = new Date();
  const isPastMonth = (month: number) => roadmap.selectedYear < today.getFullYear() || (roadmap.selectedYear === today.getFullYear() && month < today.getMonth() + 1);

  useEffect(() => {
    if (!hasMountedRef.current) {
      hasMountedRef.current = true;
      return;
    }
    if (isComposing) return;
    pendingSaveRef.current = JSON.stringify(roadmap);
    if (isSavingRef.current) return;
    isSavingRef.current = true;
    void (async () => {
      while (pendingSaveRef.current) {
        const value = pendingSaveRef.current;
        pendingSaveRef.current = null;
        await saver.save(JSON.parse(value));
      }
      isSavingRef.current = false;
    })();
  }, [isComposing, roadmap]);

  function ensureYear(year: number) {
    setRoadmap((current) => ({
      selectedYear: year,
      years: current.years[String(year)] ? current.years : { ...current.years, [String(year)]: createYearPlan() },
    }));
  }

  function updateActiveYear(updater: (current: Roadmap2Year) => Roadmap2Year) {
    setRoadmap((current) => ({
      ...current,
      years: { ...current.years, [String(current.selectedYear)]: updater(current.years[String(current.selectedYear)] || createYearPlan()) },
    }));
  }

  function updateAnnualGoal(index: number, value: string) {
    updateActiveYear((current) => ({
      ...current,
      annualGoals: current.annualGoals.map((goal, goalIndex) => goalIndex === index ? value : goal),
    }));
  }

  function addAnnualGoal() {
    updateActiveYear((current) => current.annualGoals.length >= 5 ? current : { ...current, annualGoals: [...current.annualGoals, ""] });
  }

  function removeAnnualGoal(index: number) {
    updateActiveYear((current) => {
      const annualGoals = current.annualGoals.filter((_, goalIndex) => goalIndex !== index);
      return { ...current, annualGoals: annualGoals.length ? annualGoals : [""] };
    });
  }

  function updateMonthGoal(month: number, goal: string) {
    updateActiveYear((current) => ({
      ...current,
      months: current.months.map((item) => item.month === month ? { ...item, goal } : item),
    }));
  }

  return (
    <section className={embedded ? "roadmap2Page roadmap2Embedded" : "shell roadmap2Page"}>
      <section className="roadmapHeader roadmap2Header" aria-label="年間ロードマップ">
        <h1>年間ロードマップ</h1>
      </section>

      <section className="roadmap2AnnualCard" aria-label="年間目標">
        <header className="sectionHeader roadmap2AnnualHeader">
          <h2>年間目標</h2>
          <div className="roadmap2YearSwitcher" aria-label="年の切り替え">
            <button type="button" onClick={() => ensureYear(roadmap.selectedYear - 1)} aria-label="前年へ">&lt;</button>
            <strong>{roadmap.selectedYear}年</strong>
            <button type="button" onClick={() => ensureYear(roadmap.selectedYear + 1)} aria-label="翌年へ">&gt;</button>
          </div>
        </header>
        <div className="roadmap2AnnualGoalList">
          {activeYear.annualGoals.map((goal, index) => (
            <div className="roadmap2AnnualGoalRow" key={`${activeYearKey}-${index}`}>
              <span aria-hidden="true">{index + 1}.</span>
              <input
                aria-label={`年間目標 ${index + 1}`}
                placeholder="この年を通して達成したいこと"
                value={goal}
                onChange={(event) => updateAnnualGoal(index, event.target.value)}
                onCompositionStart={() => setIsComposing(true)}
                onCompositionEnd={(event) => { setIsComposing(false); updateAnnualGoal(index, event.currentTarget.value); }}
              />
              <button type="button" className="roadmap2RemoveButton" onClick={() => removeAnnualGoal(index)} aria-label={`年間目標 ${index + 1}を削除`}>×</button>
            </div>
          ))}
        </div>
        {activeYear.annualGoals.length < 5 && <button type="button" className="roadmap2AnnualAddButton" onClick={addAnnualGoal}>＋ 目標を追加</button>}
      </section>

      <nav className="roadmap2MonthPicker" aria-label="月を選択">
        {monthLabels.map((label, index) => {
          const month = index + 1;
          return <button type="button" key={month} className={selectedMonth === month ? "isActive" : isPastMonth(month) ? "isPast" : undefined} aria-pressed={selectedMonth === month} onClick={() => setSelectedMonth(month)}>{label}</button>;
        })}
      </nav>

      <section className="roadmap2SelectedMonth roadmap2MonthCard" aria-label={`${selectedMonth}月`}>
        <header className="roadmap2MonthHeader"><h2>{monthLabels[selectedMonth - 1]}</h2></header>
        <div className="roadmap2GoalRow">
          <label className="roadmap2GoalLabel" htmlFor={`roadmap2-goal-${roadmap.selectedYear}-${selectedMonth}`}>月間目標</label>
          <input
            id={`roadmap2-goal-${roadmap.selectedYear}-${selectedMonth}`}
            className="roadmap2GoalInput"
            aria-label="月間目標"
            placeholder={`${selectedMonth}月の目標`}
            value={selectedMonthPlan.goal}
            onChange={(event) => updateMonthGoal(selectedMonth, event.target.value)}
            onCompositionStart={() => setIsComposing(true)}
            onCompositionEnd={(event) => { setIsComposing(false); updateMonthGoal(selectedMonth, event.currentTarget.value); }}
          />
        </div>
      </section>
    </section>
  );
}
