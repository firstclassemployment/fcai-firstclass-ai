import { prisma } from "../prisma";

// Pinned questions are stored as a JSON id list in SystemSetting (key "pinnedQuestions")
// so pinning works on every database (SQLite/Postgres/MySQL) with no schema migration.
// Pinned = always included in new interviews (after the introduction), for every type.
const KEY = "pinnedQuestions";

export async function getPinnedQuestionIds(): Promise<string[]> {
  try {
    const row = await prisma.systemSetting.findUnique({ where: { key: KEY } });
    if (!row) return [];
    const parsed = JSON.parse(row.value);
    return Array.isArray(parsed) ? parsed.filter((x: any) => typeof x === "string") : [];
  } catch {
    return [];
  }
}

export async function setPinnedQuestionIds(ids: string[]): Promise<string[]> {
  const clean = Array.from(new Set(ids.filter(Boolean)));
  await prisma.systemSetting.upsert({
    where: { key: KEY },
    update: { value: JSON.stringify(clean) },
    create: { key: KEY, value: JSON.stringify(clean) },
  });
  return clean;
}

export async function setQuestionPinned(questionId: string, pinned: boolean): Promise<boolean> {
  const current = await getPinnedQuestionIds();
  const next = pinned ? (current.includes(questionId) ? current : [...current, questionId]) : current.filter((id) => id !== questionId);
  await setPinnedQuestionIds(next);
  return pinned;
}

export async function removePinnedQuestion(questionId: string): Promise<void> {
  const current = await getPinnedQuestionIds();
  if (current.includes(questionId)) await setPinnedQuestionIds(current.filter((id) => id !== questionId));
}
