const dateLabel = new Intl.DateTimeFormat("ja-JP", { year: "numeric", month: "numeric", day: "numeric" });
const monthLabel = new Intl.DateTimeFormat("ja-JP", { year: "numeric", month: "long" });

function GoalList({ goals, period }: { goals: Record<string, string>; period: "month" | "week" }) {
  const isMonth = period === "month";
  const entries = Object.entries(goals)
    .flatMap(([key, goal]) => {
      const date = new Date(`${isMonth ? `${key}-01` : key}T12:00:00`);
      if (typeof goal !== "string" || !goal.trim() || !Number.isFinite(date.getTime())) return [];
      const end = new Date(date);
      end.setDate(end.getDate() + 6);
      const label = isMonth ? monthLabel.format(date) : dateLabel.formatRange(date, end);
      return [{ key, goal, label }];
    })
    .sort((left, right) => right.key.localeCompare(left.key));

  return <section className="studyCard studyGoalList">
    <h2>{isMonth ? "月ごとの目標" : "週ごとの目標"}</h2>
    {entries.length ? <ul>
      {entries.map(({ key, goal, label }) => <li key={key}>
        <time dateTime={key}>{label}</time>
        <p>{goal}</p>
      </li>)}
    </ul> : <p className="emptyText">登録済みの目標はありません。</p>}
  </section>;
}

export function StudyGoalsPage({ monthlyGoals, weeklyGoals }: {
  monthlyGoals: Record<string, string>;
  weeklyGoals: Record<string, string>;
}) {
  return <section className="studyGoalsPage">
    <h1>目標</h1>
    <div className="studyGoalColumns">
      <GoalList goals={monthlyGoals} period="month" />
      <GoalList goals={weeklyGoals} period="week" />
    </div>
  </section>;
}
