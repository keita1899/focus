import { NextResponse } from "next/server";
import { getUserId } from "../../../lib/auth-user";
import { prisma } from "../../../lib/prisma";
import { applyStudyStateChanges, StudyStateConflict, type StudyStateChange } from "../../../lib/study-state-changes";

const keyName = "cpa-study-v1";

function isChange(change: unknown): change is StudyStateChange {
  return typeof change === "object" && change !== null && "key" in change &&
    typeof change.key === "string" && "before" in change && "after" in change;
}

export async function PUT(request: Request) {
  const userId = await getUserId();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const payload = await request.json().catch(() => null);
  if (!Array.isArray(payload?.changes) || !payload.changes.every(isChange)) {
    return NextResponse.json({ error: "Reload the page before saving" }, { status: 409 });
  }

  const key = `${userId}:${keyName}`;
  for (let attempt = 0; attempt < 5; attempt++) {
    const saved = await prisma.appState.findUnique({ where: { key }, select: { value: true } });
    let value: string;
    try {
      value = JSON.stringify(applyStudyStateChanges(saved ? JSON.parse(saved.value) : {}, payload.changes));
    } catch (error) {
      if (!(error instanceof StudyStateConflict)) throw error;
      return NextResponse.json({ error: "Study data was changed in another session" }, { status: 409 });
    }
    if (value === saved?.value) return NextResponse.json({ ok: true });

    const result = saved
      ? await prisma.appState.updateMany({ where: { key, value: saved.value }, data: { value } })
      : await prisma.appState.createMany({ data: { key, userId, value }, skipDuplicates: true });
    if (result.count) return NextResponse.json({ ok: true });
  }

  return NextResponse.json({ error: "Study data is being saved in another session" }, { status: 409 });
}
