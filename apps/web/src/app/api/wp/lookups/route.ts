import { prisma } from "@/lib/prisma";
import { ok, fail, handleError } from "@/lib/api";
/** WordPress plugin lookup data (jobs/employers/countries/visas) behind the same API-key auth as /api/wp/interviews. */
async function wpAuth(req: Request): Promise<boolean> {
  const key = req.headers.get("x-fcai-api-key") || req.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  if (!key) return false;
  if (process.env.WORDPRESS_API_KEY && key === process.env.WORDPRESS_API_KEY) return true;
  const setting = await prisma.systemSetting.findUnique({ where: { key: "wordpressApiKey" } });
  if (setting) { try { return JSON.parse(setting.value) === key; } catch { return setting.value === key; } }
  return false;
}
export async function GET(req: Request) {
  try {
    if (!(await wpAuth(req))) return fail("Invalid WordPress API key", 401);
    const [jobs, employers, countries, visas] = await Promise.all([
      prisma.job.findMany({ where: { status: "OPEN" }, select: { id: true, title: true, occupationCategory: true, interviewType: true, interviewLanguage: true, occupation: { select: { name: true } }, employer: { select: { companyName: true } }, country: { select: { name: true } } }, take: 200 }),
      prisma.employer.findMany({ where: { status: "ACTIVE" }, select: { id: true, companyName: true }, take: 200 }),
      prisma.country.findMany({ where: { isActive: true }, select: { id: true, name: true, code: true }, take: 200 }),
      prisma.visaCategory.findMany({ where: { isActive: true }, select: { id: true, name: true, type: true }, take: 200 }),
    ]);
    return ok({ jobs, employers, countries, visas });
  } catch (e) { return handleError(e); }
}
