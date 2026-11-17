import { adminContext, failure, json, LearningError } from '@/lib/learning/server';
import { provider } from '@/lib/ai/provider';
import { buildAdminOverview, rollingIstWindowStart, summarizeQuestionBank } from '@/lib/admin/overview.mjs';

export async function GET(request: Request) {
  try {
    const { db } = await adminContext(request);
    const now = new Date();
    const windowDays = 7;
    const windowStartIso = rollingIstWindowStart(windowDays, now);

    const [
      approvedStudents,
      approvedNewInWindow,
      pendingStudents,
      restrictedStudents,
      totalRegistered,
      completedBattles,
      forfeitedBattles,
      activeBattles,
      approvedQuestionsCount,
      draftQuestionsCount,
      retiredQuestionsCount,
      approvedQuestionSubjects,
      subjectsList,
      publishedSubjects,
      publishedResources,
      openFeedback,
      openCommunityReports,
    ] = await Promise.all([
      db.from('profiles').select('id', { count: 'exact', head: true }).eq('status', 'approved'),
      db
        .from('profiles')
        .select('id', { count: 'exact', head: true })
        .eq('status', 'approved')
        .gte('created_at', windowStartIso),
      db.from('profiles').select('id', { count: 'exact', head: true }).eq('status', 'pending'),
      db.from('profiles').select('id', { count: 'exact', head: true }).in('status', ['suspended', 'banned']),
      db.from('profiles').select('id', { count: 'exact', head: true }),
      db.from('ranked_battles').select('id', { count: 'exact', head: true }).eq('status', 'completed'),
      db.from('ranked_battles').select('id', { count: 'exact', head: true }).eq('status', 'forfeited'),
      db.from('ranked_battles').select('id', { count: 'exact', head: true }).in('status', ['waiting', 'active']),
      db.from('battle_bank').select('id', { count: 'exact', head: true }).eq('status', 'approved'),
      db.from('battle_bank').select('id', { count: 'exact', head: true }).eq('status', 'draft'),
      db.from('battle_bank').select('id', { count: 'exact', head: true }).eq('status', 'retired'),
      db.from('battle_bank').select('subject_id').eq('status', 'approved').limit(2000),
      db.from('subjects').select('id,name,code').limit(200),
      db.from('subjects').select('id', { count: 'exact', head: true }).eq('status', 'published'),
      db.from('resources').select('id', { count: 'exact', head: true }).eq('status', 'published'),
      db.from('student_feedback').select('id', { count: 'exact', head: true }).in('status', ['new', 'review']),
      db.from('hub_reports').select('id', { count: 'exact', head: true }).eq('status', 'open'),
    ]);

    const checks = [
      approvedStudents,
      approvedNewInWindow,
      pendingStudents,
      restrictedStudents,
      totalRegistered,
      completedBattles,
      forfeitedBattles,
      activeBattles,
      approvedQuestionsCount,
      draftQuestionsCount,
      retiredQuestionsCount,
      approvedQuestionSubjects,
      subjectsList,
      publishedSubjects,
      publishedResources,
      openFeedback,
      openCommunityReports,
    ];

    if (checks.some((result) => result.error)) {
      throw new LearningError(503, 'Admin overview statistics could not be loaded from the database.');
    }

    const questionBank = summarizeQuestionBank({
      approved: approvedQuestionsCount.count ?? 0,
      draft: draftQuestionsCount.count ?? 0,
      retired: retiredQuestionsCount.count ?? 0,
      approvedRows: approvedQuestionSubjects.data ?? [],
      subjects: subjectsList.data ?? [],
    });

    const overview = buildAdminOverview({
      now,
      windowDays,
      windowStartIso,
      students: {
        approvedTotal: approvedStudents.count ?? 0,
        approvedNewInWindow: approvedNewInWindow.count ?? 0,
        pendingTotal: pendingStudents.count ?? 0,
        restrictedTotal: restrictedStudents.count ?? 0,
        totalRegistered: totalRegistered.count ?? 0,
      },
      battles: {
        completed: completedBattles.count ?? 0,
        forfeited: forfeitedBattles.count ?? 0,
        activeOrWaiting: activeBattles.count ?? 0,
      },
      questionBank,
      operations: {
        publishedSubjects: publishedSubjects.count ?? 0,
        publishedResources: publishedResources.count ?? 0,
        openFeedback: openFeedback.count ?? 0,
        openCommunityReports: openCommunityReports.count ?? 0,
      },
      providerName: provider(),
    });

    return json(overview);
  } catch (error) {
    return failure(error);
  }
}
