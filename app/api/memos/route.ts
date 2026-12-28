import { NextResponse } from "next/server";

import { getUserId } from "../../../lib/auth-user";
import { readStateChanges, saveStateTransaction } from "../../../lib/save-app-state";
import { applyStateChanges, StateConflict } from "../../../lib/state-changes";
import { prisma } from "../../../lib/prisma";

type MemoPayload = {
  id?: string;
  markdown?: string;
  title?: string;
  viewMode?: string;
};

export async function GET() {
  const userId = await getUserId();

  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const memos = await prisma.memoBlock.findMany({
    where: { userId },
    orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
  });

  return NextResponse.json({
    value: memos.map((memo) => ({
      id: memo.id,
      title: memo.title,
      markdown: memo.markdown,
      viewMode: memo.viewMode,
    })),
  });
}

export async function PUT(request: Request) {
  const userId = await getUserId();

  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let changes;
  try {
    changes = await readStateChanges(request);
  } catch (error) {
    if (!(error instanceof StateConflict)) throw error;
    return NextResponse.json({ error: "Reload the page before saving" }, { status: 409 });
  }

  return saveStateTransaction(async (tx) => {
    const current = await tx.memoBlock.findMany({
      where: { userId },
      orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
      select: { id: true, title: true, markdown: true, viewMode: true },
    });
    const { blocks } = applyStateChanges({ blocks: current }, changes);
    if (!Array.isArray(blocks)) throw new StateConflict();
    const memos = blocks as MemoPayload[];
    const ids = memos.flatMap((memo) => memo.id ? [memo.id] : []);
    await tx.memoBlock.deleteMany({ where: { userId, id: { notIn: ids } } });
    const existing = new Set(current.map((memo) => memo.id));
    for (const [index, memo] of memos.entries()) {
      const data = {
        title: memo.title || "ロードマップ",
        markdown: memo.markdown || "",
        viewMode: memo.viewMode === "split" || memo.viewMode === "memo" ? memo.viewMode : "preview",
        sortOrder: index,
      };
      if (memo.id && existing.has(memo.id)) await tx.memoBlock.updateMany({ where: { userId, id: memo.id }, data });
      else await tx.memoBlock.create({ data: { ...data, id: memo.id, userId } });
    }
  });
}
