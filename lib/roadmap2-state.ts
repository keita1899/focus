type Roadmap2Month = {
  month: number;
  goal: string;
};

export type Roadmap2Year = {
  annualGoals: string[];
  months: Roadmap2Month[];
};

export type Roadmap2State = {
  selectedYear: number;
  years: Record<string, Roadmap2Year>;
};

type PlannerGoals = {
  goalsByPeriod?: { month?: Record<string, string> };
  annualGoalsByPeriod?: Record<string, string[]>;
};

export const monthLabels = Array.from({ length: 12 }, (_, index) => `${index + 1}月`);

export function createMonth(month: number): Roadmap2Month {
  return { month, goal: "" };
}

export function createYearPlan(): Roadmap2Year {
  return {
    annualGoals: [""],
    months: Array.from({ length: 12 }, (_, index) => createMonth(index + 1)),
  };
}

function createInitialRoadmap2State(): Roadmap2State {
  const year = new Date().getFullYear();
  return { selectedYear: year, years: { [String(year)]: createYearPlan() } };
}

function normalizeMonth(value: unknown, month: number): Roadmap2Month {
  const source = value && typeof value === "object" ? (value as Partial<Roadmap2Month>) : {};
  return {
    month,
    goal: typeof source.goal === "string" ? source.goal : "",
  };
}

function normalizeYearPlan(value: unknown): Roadmap2Year {
  const source = value && typeof value === "object" ? (value as { annualGoals?: unknown; annualGoal?: unknown; months?: unknown }) : {};
  const rawGoals = Array.isArray(source.annualGoals)
    ? source.annualGoals.filter((goal): goal is string => typeof goal === "string")
    : typeof source.annualGoal === "string"
      ? [source.annualGoal]
      : [];
  const rawMonths = Array.isArray(source.months) ? source.months : [];

  return {
    annualGoals: (rawGoals.length ? rawGoals : [""]).slice(0, 5),
    months: Array.from({ length: 12 }, (_, index) => {
      const month = index + 1;
      const existing = rawMonths.find(
        (item) => item && typeof item === "object" && (item as Partial<Roadmap2Month>).month === month,
      );
      return normalizeMonth(existing, month);
    }),
  };
}

export function normalizeRoadmap2State(value: unknown, plannerValue: unknown): Roadmap2State {
  const fallback = createInitialRoadmap2State();
  const source = value && typeof value === "object" ? (value as Partial<Roadmap2State>) : {};
  const selectedYear = typeof source.selectedYear === "number" && Number.isInteger(source.selectedYear)
    ? source.selectedYear
    : fallback.selectedYear;
  const rawYears = source.years && typeof source.years === "object" ? source.years : {};
  const years = Object.fromEntries(
    Object.entries(rawYears).map(([year, plan]) => [year, normalizeYearPlan(plan)]),
  );
  const planner = plannerValue && typeof plannerValue === "object" ? plannerValue as PlannerGoals : {};

  Object.entries(planner.annualGoalsByPeriod || {}).forEach(([year, goals]) => {
    const plan = years[year] || createYearPlan();
    years[year] = { ...plan, annualGoals: (goals.length ? goals : [""]).slice(0, 5) };
  });
  Object.entries(planner.goalsByPeriod?.month || {}).forEach(([monthKey, goal]) => {
    const [year, monthValue] = monthKey.split("-");
    const month = Number(monthValue);
    if (!Number.isInteger(month) || month < 1 || month > 12) return;
    const plan = years[year] || createYearPlan();
    years[year] = {
      ...plan,
      months: plan.months.map((item) => item.month === month ? { ...item, goal } : item),
    };
  });

  if (!years[String(selectedYear)]) years[String(selectedYear)] = createYearPlan();
  return { selectedYear, years };
}
