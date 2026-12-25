import { NextRequest, NextResponse } from 'next/server';
import { verifyAccessToken } from '@/lib/auth';
import prisma from '@/lib/prisma';

const WEEKLY_SESSION_GOAL = 5;
const MONTHLY_GOALS = { sessions: 12, skills: 3, minutes: 1200 };
const DAY_MS = 24 * 60 * 60 * 1000;
const WEEK_MS = 7 * DAY_MS;
const TIMEFRAME_DAYS: Record<string, number> = { week: 7, month: 30, quarter: 91, year: 365 };

/**
 * GET /api/dashboard/analytics - Learning analytics for the signed-in user.
 * Every number is computed from the user's own sessions and skills. The
 * response serves both UserProgressTracker (the `...ThisWeek` fields) and the
 * /analytics page, which can narrow its totals with ?timeframe=.
 */
export async function GET(request: NextRequest) {
  try {
    const token = request.headers.get('authorization')?.replace('Bearer ', '');
    if (!token) {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
    }

    const decoded = verifyAccessToken(token);
    if (!decoded) {
      return NextResponse.json({ error: 'Invalid token' }, { status: 401 });
    }

    const userId = decoded.userId;

    const [userStats, completedSessions, userSkills] = await Promise.all([
      prisma.userStats.findUnique({ where: { userId } }),
      prisma.session.findMany({
        where: {
          OR: [{ initiatorId: userId }, { partnerId: userId }],
          status: 'completed',
        },
        select: {
          initiatorId: true,
          startTime: true,
          durationMinutes: true,
          sessionType: true,
          ratingInitiator: true,
          ratingPartner: true,
          topics: true,
        },
        orderBy: { startTime: 'desc' },
      }),
      prisma.userSkill.findMany({
        where: { userId },
        include: { skill: { select: { id: true, name: true, category: true } } },
      }),
    ]);

    const weekStart = Date.now() - WEEK_MS;
    const thisWeek = completedSessions.filter((s) => s.startTime.getTime() >= weekStart);

    type Completed = (typeof completedSessions)[number];
    const minutes = (list: Completed[]) => list.reduce((sum, s) => sum + (s.durationMinutes ?? 0), 0);
    // The rating a user received is the one their partner gave.
    const average = (list: Completed[]) => {
      const ratings = list
        .map((s) => (s.initiatorId === userId ? s.ratingPartner : s.ratingInitiator))
        .filter((r): r is number => r !== null);
      return ratings.length ? ratings.reduce((sum, r) => sum + r, 0) / ratings.length : 0;
    };
    // sessionType is the initiator's view, so it flips for the partner.
    const topicsAs = (list: Completed[], role: 'learning' | 'teaching') => {
      const opposite = role === 'learning' ? 'teaching' : 'learning';
      return new Set(
        list
          .filter((s) => s.sessionType === (s.initiatorId === userId ? role : opposite))
          .flatMap((s) => s.topics)
      ).size;
    };

    const timeframe = new URL(request.url).searchParams.get('timeframe') ?? '';
    const days = TIMEFRAME_DAYS[timeframe];
    const since = (ms: number) => completedSessions.filter((s) => s.startTime.getTime() >= Date.now() - ms);
    const inRange = days ? since(days * DAY_MS) : completedSessions;
    const lastMonth = since(30 * DAY_MS);

    // Newest first, and only weeks that had a session
    const weeklyProgress = Array.from({ length: Math.ceil((days ?? 365) / 7) }, (_, index) => {
      const end = Date.now() - index * WEEK_MS;
      const list = inRange.filter(
        (s) => s.startTime.getTime() <= end && s.startTime.getTime() > end - WEEK_MS
      );
      return {
        week: new Date(end - WEEK_MS).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
        sessions: list.length,
        minutes: minutes(list),
        rating: average(list),
      };
    }).filter((week) => week.sessions > 0);

    const skillBreakdown = [...new Set(inRange.flatMap((s) => s.topics))].map((skill) => {
      const list = inRange.filter((s) => s.topics.includes(skill));
      return {
        skill,
        sessionsCount: list.length,
        averageRating: average(list),
        hoursSpent: minutes(list) / 60,
        lastPracticed: list[0].startTime,
      };
    }).sort((a, b) => b.sessionsCount - a.sessionsCount);

    const skillProgress = userSkills.map(({ skill, proficiencyLevel }) => {
      const sessions = completedSessions.filter((s) => s.topics.includes(skill.name));
      return {
        id: skill.id,
        name: skill.name,
        category: skill.category,
        currentLevel: proficiencyLevel,
        targetLevel: Math.min(proficiencyLevel + 1, 5),
        progress: proficiencyLevel * 20,
        sessionsCount: sessions.length,
        lastPracticed: sessions[0]?.startTime,
      };
    });

    const analytics = {
      totalSessionsThisWeek: thisWeek.length,
      totalMinutesThisWeek: minutes(thisWeek),
      averageRating: average(inRange),
      skillsImproved: new Set(thisWeek.flatMap((s) => s.topics)).size,
      currentStreak: userStats?.currentStreak ?? 0,
      longestStreak: userStats?.longestStreak ?? 0,
      weeklyGoalProgress: Math.min(
        100,
        Math.round((thisWeek.length / WEEKLY_SESSION_GOAL) * 100)
      ),
      skillProgress,
      totalSessions: inRange.length,
      totalMinutesLearned: minutes(inRange),
      skillsLearned: topicsAs(inRange, 'learning'),
      skillsTaught: topicsAs(inRange, 'teaching'),
      weeklyProgress,
      skillBreakdown,
      monthlyGoals: {
        sessions: { target: MONTHLY_GOALS.sessions, current: lastMonth.length },
        skills: { target: MONTHLY_GOALS.skills, current: topicsAs(lastMonth, 'learning') },
        minutes: { target: MONTHLY_GOALS.minutes, current: minutes(lastMonth) },
      },
    };

    return NextResponse.json({ success: true, analytics });
  } catch (error) {
    console.error('Error getting user analytics:', error);
    return NextResponse.json({ error: 'Failed to get user analytics' }, { status: 500 });
  }
}
