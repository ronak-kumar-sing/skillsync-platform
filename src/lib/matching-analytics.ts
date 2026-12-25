/**
 * Analytics and performance monitoring for the matching algorithm
 */

import prisma from './prisma';

export interface MatchingMetrics {
  totalMatches: number;
  successfulMatches: number;
  averageMatchTime: number;
  averageCompatibilityScore: number;
  matchSuccessRate: number;
  topSkillCategories: Array<{ category: string; count: number }>;
  averageSessionRating: number;
  userRetentionRate: number;
}

export interface MatchingPerformanceData {
  timestamp: Date;
  userId: string;
  matchFound: boolean;
  compatibilityScore?: number;
  matchTimeMs: number;
  queuePosition?: number;
  sessionCompleted?: boolean;
  sessionRating?: number;
}

export class MatchingAnalytics {
  /**
   * Record matching attempt performance data
   */
  static async recordMatchingAttempt(data: MatchingPerformanceData): Promise<void> {
    // In a real implementation, this would store to a dedicated analytics table
    // For now, we'll use console logging and could extend to store in database
    console.log('Matching Analytics:', {
      timestamp: data.timestamp,
      userId: data.userId,
      matchFound: data.matchFound,
      compatibilityScore: data.compatibilityScore,
      matchTimeMs: data.matchTimeMs,
      queuePosition: data.queuePosition,
    });

    // TODO: Store in analytics database table for production use
  }

  /**
   * Get comprehensive matching metrics for the platform
   */
  static async getMatchingMetrics(
    startDate?: Date,
    endDate?: Date
  ): Promise<MatchingMetrics> {
    const dateFilter = {
      ...(startDate && { gte: startDate }),
      ...(endDate && { lte: endDate }),
    };

    // Get total sessions (matches that resulted in sessions)
    const sessions = await prisma.session.findMany({
      where: {
        createdAt: dateFilter,
      },
      include: {
        initiator: {
          include: {
            userSkills: {
              include: {
                skill: true,
              },
            },
          },
        },
        partner: {
          include: {
            userSkills: {
              include: {
                skill: true,
              },
            },
          },
        },
      },
    });

    const totalMatches = sessions.length;
    const successfulMatches = sessions.filter(s => s.status === 'completed').length;

    // Calculate average session ratings
    const ratingsData = sessions
      .filter(s => s.status === 'completed')
      .flatMap(s => [s.ratingInitiator, s.ratingPartner])
      .filter(rating => rating !== null) as number[];

    const averageSessionRating = ratingsData.length > 0
      ? ratingsData.reduce((sum, rating) => sum + rating, 0) / ratingsData.length
      : 0;

    // Get skill categories from sessions
    const skillCategories = new Map<string, number>();
    sessions.forEach(session => {
      session.initiator.userSkills.forEach(userSkill => {
        const category = userSkill.skill.category;
        skillCategories.set(category, (skillCategories.get(category) || 0) + 1);
      });
      session.partner.userSkills.forEach(userSkill => {
        const category = userSkill.skill.category;
        skillCategories.set(category, (skillCategories.get(category) || 0) + 1);
      });
    });

    const topSkillCategories = Array.from(skillCategories.entries())
      .map(([category, count]) => ({ category, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 10);

    // Calculate user retention (users who had multiple sessions)
    const userSessionCounts = new Map<string, number>();
    sessions.forEach(session => {
      userSessionCounts.set(
        session.initiatorId,
        (userSessionCounts.get(session.initiatorId) || 0) + 1
      );
      userSessionCounts.set(
        session.partnerId,
        (userSessionCounts.get(session.partnerId) || 0) + 1
      );
    });

    const totalUsers = userSessionCounts.size;
    const retainedUsers = Array.from(userSessionCounts.values()).filter(count => count > 1).length;
    const userRetentionRate = totalUsers > 0 ? retainedUsers / totalUsers : 0;

    return {
      totalMatches,
      successfulMatches,
      averageMatchTime: 0, // Would need to track this separately
      averageCompatibilityScore: 0, // Would need to track this separately
      matchSuccessRate: totalMatches > 0 ? successfulMatches / totalMatches : 0,
      topSkillCategories,
      averageSessionRating,
      userRetentionRate,
    };
  }
}
