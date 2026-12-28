import { NextResponse } from "next/server";

import { getUserId } from "../../../lib/auth-user";
import { saveAppState } from "../../../lib/save-app-state";
import { prisma } from "../../../lib/prisma";

const notesKey = "simple-notes-v1";

function getNotesKey(userId: string) {
  return `${userId}:${notesKey}`;
}

export async function GET() {
  const userId = await getUserId();

  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const state = await prisma.appState.findUnique({
    where: { key: getNotesKey(userId) },
  });

  return NextResponse.json({
    value: state ? JSON.parse(state.value) : null,
  });
}

export const PUT = saveAppState(notesKey);
