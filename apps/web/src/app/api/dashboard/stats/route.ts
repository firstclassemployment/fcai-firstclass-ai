import { prisma } from "@/lib/prisma";
import { ok, handleError, guard } from "@/lib/api";
export async function GET() {
  try {
    await guard("dashboard:view");
    const [applicants, interviews, pending, completed, inProgress, needingReview, employers, countries, jobs, avg, byStatus, recent, upcoming] = await Promise.all([
      prisma.applicant.count(),
      prisma.interview.count(),
      prisma.interview.count({ where: { status: { in: ["PENDING","LINK_GENERATED","NOT_STARTED","INVITATION_SENT"] } } }),
      prisma.interview.count({ where: { status: { in: ["COMPLETED","REVIEWED"] } } }),
      prisma.interview.count({ where: { status: { in: ["STARTED","IN_PROGRESS"] } } }),
      prisma.interview.count({ where: { status: "COMPLETED" } }),
      prisma.employer.count({ where: { status: "ACTIVE" } }),
      prisma.country.count({ where: { isActive: true } }),
      prisma.job.count({ where: { status: "OPEN" } }),
      prisma.interview.aggregate({ _avg: { overallScore: true } }),
      prisma.interview.groupBy({ by: ["status"], _count: { _all: true } }),
      prisma.interview.findMany({ take: 8, orderBy: { createdAt: "desc" }, include: { applicant: { select: { fullName: true } }, employer: { select: { companyName: true } }, country: { select: { name: true } } } }),
      prisma.interview.findMany({ take: 8, where: { scheduledAt: { gte: new Date() } }, orderBy: { scheduledAt: "asc" }, include: { applicant: { select: { fullName: true } } } }),
    ]);
    const scored = await prisma.interview.findMany({ where: { overallScore: { not: null } }, select: { overallScore: true } });
    const successful = scored.filter(s => (s.overallScore || 0) >= 60).length;
    const recentApplicants = await prisma.applicant.findMany({ take: 6, orderBy: { createdAt: "desc" }, select: { id: true, fullName: true, applicantCode: true, applyingPosition: true, createdAt: true } });
    const notifications = await prisma.notification.findMany({ take: 10, orderBy: { createdAt: "desc" } });
    return ok({
      applicants, interviews, pending, completed, inProgress, needingReview, employers, countries, jobs,
      averageScore: avg._avg.overallScore ? Math.round(avg._avg.overallScore * 10) / 10 : null,
      successfulMock: successful, byStatus, recent: (recent as any[]).map(({ tokenHash, ...r }: any) => r), upcoming: (upcoming as any[]).map(({ tokenHash, ...r }: any) => r), recentApplicants, notifications,
    });
  } catch (e) { return handleError(e); }
}
