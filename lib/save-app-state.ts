import { NextResponse } from "next/server";
import { getUserId } from "./auth-user";
import { prisma } from "./prisma";
import type { Prisma } from "./generated/prisma/client";
import { applyStateChanges, StateConflict, type StateChange } from "./state-changes";

type SavedState = Parameters<typeof applyStateChanges>[0];

export async function readStateChanges(request: Request): Promise<StateChange[]> {
  const payload = await request.json().catch(() => null);
  if (!Array.isArray(payload?.changes) || !payload.changes.every((change: unknown) =>
    typeof change === "object" && change !== null && "key" in change &&
    typeof change.key === "string" && "before" in change && "after" in change)) {
    throw new StateConflict();
  }
  return payload.changes;
}

export async function saveStateTransaction(save: (tx: Prisma.TransactionClient) => Promise<void>) {
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      await prisma.$transaction(save, { isolationLevel: "Serializable" });
      return NextResponse.json({ ok: true });
    } catch (error) {
      if (error instanceof StateConflict) break;
      if (!(error instanceof Error && "code" in error && (error.code === "P2034" || error.code === "P2002"))) throw error;
    }
  }
  return NextResponse.json({ error: "Another session changed this data" }, { status: 409 });
}

export function saveAppState(
  name: string,
  sync?: (tx: Prisma.TransactionClient, userId: string, previous: SavedState, next: SavedState) => Promise<void>,
  normalize?: (value: SavedState) => unknown,
  applyChanges = applyStateChanges,
) {
  return async (request: Request) => {
    const userId = await getUserId();
    if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const key = `${userId}:${name}`;

    let changes: StateChange[];
    try {
      changes = await readStateChanges(request);
    } catch (error) {
      if (!(error instanceof StateConflict)) throw error;
      return NextResponse.json({ error: "Reload the page before saving" }, { status: 409 });
    }

    return saveStateTransaction(async (tx) => {
      const saved = await tx.appState.findUnique({ where: { key }, select: { value: true } });
      const raw: SavedState = saved ? JSON.parse(saved.value) : {};
      const previous: SavedState = normalize ? JSON.parse(JSON.stringify(normalize(raw))) : raw;
      const next = applyChanges(previous, changes);
      const value = JSON.stringify(next);
      if (value === saved?.value || changes.length === 0) return;
      await tx.appState.upsert({ where: { key }, create: { key, userId, value }, update: { value } });
      await sync?.(tx, userId, previous, next);
    });
  };
}
