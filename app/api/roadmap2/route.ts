import { normalizeRoadmap2State } from "../../../lib/roadmap2-state";
import { NextResponse } from "next/server";

import { getUserId } from "../../../lib/auth-user";
import { saveAppState } from "../../../lib/save-app-state";
import { prisma } from "../../../lib/prisma";

const roadmap2Key = "roadmap-2-v1";
const plannerKey = "focus-planner-state-v1";

function getRoadmap2Key(userId: string) {
  return `${userId}:${roadmap2Key}`;
}

function getPlannerKey(userId: string) {
  return `${userId}:${plannerKey}`;
}

export async function GET() {
  const userId = await getUserId();

  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const state = await prisma.appState.findUnique({
    where: { key: getRoadmap2Key(userId) },
  });

  return NextResponse.json({
    value: state ? JSON.parse(state.value) : null,
  });
}

type GoalMonth = { month?: number; goal?: unknown };
type GoalYear = { annualGoals?: unknown; months?: GoalMonth[] };

export const PUT = saveAppState(roadmap2Key, async (tx, userId, previous, next) => {
  const readYears = (value: unknown) => value && typeof value === "object" ? value as Record<string, GoalYear> : {};
  const years = readYears(next.years);
  const previousYears = readYears(previous.years);
  const annualChanges: Record<string, string[]> = {};
  const monthChanges: Record<string, string> = {};
  for (const [year, plan] of Object.entries(years)) {
    if (!plan || typeof plan !== "object") continue;
    const older = previousYears[year];
    if (JSON.stringify(plan.annualGoals) !== JSON.stringify(older?.annualGoals)) {
      const goals = Array.isArray(plan.annualGoals) ? plan.annualGoals.filter((goal): goal is string => typeof goal === "string").slice(0, 5) : [];
      annualChanges[year] = goals.length ? goals : [""];
    }
    if (!Array.isArray(plan.months)) continue;
    const oldMonths = new Map(Array.isArray(older?.months) ? older.months.filter(Boolean).map((month) => [month.month, month.goal]) : []);
    for (const item of plan.months) {
      if (!item || typeof item.month !== "number" || item.month < 1 || item.month > 12 || item.goal === oldMonths.get(item.month)) continue;
      monthChanges[`${year}-${String(item.month).padStart(2, "0")}`] = typeof item.goal === "string" ? item.goal : "";
    }
  }
  if (!Object.keys(annualChanges).length && !Object.keys(monthChanges).length) return;

  const plannerState = await tx.appState.findUnique({
    where: { key: getPlannerKey(userId) },
  });
  const planner = plannerState ? JSON.parse(plannerState.value) as Record<string, unknown> : {};
  const goalsByPeriod = (planner.goalsByPeriod && typeof planner.goalsByPeriod === "object" ? planner.goalsByPeriod : {}) as Record<string, Record<string, string>>;
  const yearlyGoals = { ...(goalsByPeriod.year || {}), ...Object.fromEntries(Object.entries(annualChanges).map(([year, goals]) => [year, goals.filter(Boolean).join("\n")])) };
  const monthlyGoals = { ...(goalsByPeriod.month || {}), ...monthChanges };
  const annualGoalsByPeriod = {
    ...(planner.annualGoalsByPeriod && typeof planner.annualGoalsByPeriod === "object" ? planner.annualGoalsByPeriod : {}),
    ...annualChanges,
  };

  await tx.appState.upsert({
    where: { key: getPlannerKey(userId) },
    create: {
      key: getPlannerKey(userId),
      userId,
      value: JSON.stringify({
        goalsByPeriod: { year: yearlyGoals, month: monthlyGoals, week: {} },
        annualGoalsByPeriod,
      }),
    },
    update: {
      value: JSON.stringify({
        ...planner,
        goalsByPeriod: { ...goalsByPeriod, year: yearlyGoals, month: monthlyGoals },
        annualGoalsByPeriod,
      }),
    },
  });

}, (value) => normalizeRoadmap2State(value, null));
