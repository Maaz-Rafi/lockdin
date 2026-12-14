import { adminContext, failure, json, LearningError } from '@/lib/learning/server';
import { provider } from '@/lib/ai/provider';
import {
  buildAdminOverview,
  optionalTableQueryState,
  rollingIstWindowStart,
  summarizeQuestionBank,
} from '@/lib/admin/overview.mjs';
import { PRESENCE_STALE_MS, summarizePresenceSnapshots } from '@/lib/presence/logic.mjs';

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
      subjectsList,
      publishedSubjects,
      publishedResources,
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
      db.from('subjects').select('id,name,code').limit(200),
      db.from('subjects').select('id', { count: 'exact', head: true }).eq('status', 'published'),
      db.from('resources').select('id', { count: 'exact', head: true }).eq('status', 'published'),
    ]);

    const presenceCutoffIso = new Date(now.getTime() - PRESENCE_STALE_MS).toISOString();
    const [battleResults, questionResults, feedbackResults, communityResults, presenceResults, liveSessionResult] = await Promise.all([
      Promise.all([
        db.from('ranked_battles').select('id', { count: 'exact', head: true }).eq('status', 'completed'),
        db.from('ranked_battles').select('id', { count: 'exact', head: true }).eq('status', 'forfeited'),
        db.from('ranked_battles').select('id', { count: 'exact', head: true }).in('status', ['waiting', 'active']),
      ]),
      Promise.all([
        db.from('battle_bank').select('id', { count: 'exact', head: true }).eq('status', 'approved'),
        db.from('battle_bank').select('id', { count: 'exact', head: true }).eq('status', 'draft'),
        db.from('battle_bank').select('id', { count: 'exact', head: true }).eq('status', 'retired'),
        db.from('battle_bank').select('subject_id').eq('status', 'approved').limit(2000),
      ]),
      Promise.all([
        db.from('student_feedback').select('id', { count: 'exact', head: true }).in('status', ['new', 'review']),
      ]),
      Promise.all([
        db.from('hub_reports').select('id', { count: 'exact', head: true }).eq('status', 'open'),
      ]),
      Promise.all([
        db
          .from('presence_snapshots')
          .select('snapshot_at,active_count')
          .gte('snapshot_at', windowStartIso)
          .order('snapshot_at', { ascending: true })
          .limit(3000),
      ]),
      db
        .from('student_presence_sessions')
        .select('presence_key', { count: 'exact', head: true })
        .eq('is_active', true)
        .gte('last_seen_at', presenceCutoffIso),
    ]);

    const coreChecks = [
      approvedStudents,
      approvedNewInWindow,
      pendingStudents,
      restrictedStudents,
      totalRegistered,
      subjectsList,
      publishedSubjects,
      publishedResources,
    ];

    if (coreChecks.some((result) => result.error)) {
      throw new LearningError(503, 'Admin overview statistics could not be loaded from the database.');
    }

    const availability = {
      battles: optionalTableQueryState(battleResults, 'ranked_battles'),
      questionBank: optionalTableQueryState(questionResults, 'battle_bank'),
      feedback: optionalTableQueryState(feedbackResults, 'student_feedback'),
      communityReports: optionalTableQueryState(communityResults, 'hub_reports'),
      presence: optionalTableQueryState(presenceResults, 'presence_snapshots'),
    };
    if (Object.values(availability).some((state) => state === 'error')) {
      throw new LearningError(503, 'Admin overview statistics could not be loaded from the database.');
    }

    const [completedBattles, forfeitedBattles, activeBattles] = battleResults;
    const [approvedQuestionsCount, draftQuestionsCount, retiredQuestionsCount, approvedQuestionSubjects] = questionResults;
    const [openFeedback] = feedbackResults;
    const [openCommunityReports] = communityResults;
    const [snapshotRows] = presenceResults;
    const presenceSummary =
      availability.presence === 'available'
        ? {
            ...summarizePresenceSnapshots(snapshotRows.data ?? [], now),
            liveNow: liveSessionResult.error ? null : Number(liveSessionResult.count ?? 0),
          }
        : {
            available: false,
            totalSnapshots: 0,
            peakToday: null,
            latestCount: null,
            latestAt: null,
            liveNow: null,
            hourly: [],
          };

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
      availability,
      providerName: provider(),
    });

    return json({ ...overview, presence: presenceSummary });
  } catch (error) {
    return failure(error);
  }
}
