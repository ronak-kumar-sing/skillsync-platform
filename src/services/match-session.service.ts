import prisma from '@/lib/prisma';
import redis from '@/lib/redis';
import { MatchingService, MatchingRequest } from './matching.service';
import { QueueManagerService } from './queue-manager.service';

// How long a freshly matched session is handed back to the waiting partner
const PENDING_WINDOW_MS = 5 * 60 * 1000;
const LOCK_SECONDS = 10;

export interface MatchedSession {
  sessionId: string;
  partnerId: string;
}

/**
 * Turns a queue match into a session both users can join.
 *
 * Each waiting user polls `findOrCreate`. Whoever finds a partner first creates
 * the session; the partner receives the same session on their next poll.
 */
export class MatchSessionService {
  static async findOrCreate(request: MatchingRequest): Promise<MatchedSession | null> {
    const { userId } = request;

    const pending = await this.findPending(userId);
    if (pending) return pending;

    if (!(await QueueManagerService.isQueued(userId))) {
      await QueueManagerService.addToQueue(request);
    }

    const match = await MatchingService.findMatch(request);
    if (!match) return null;

    return this.createSession(request, match.partnerId);
  }

  /** A session this user was matched into and has not started yet */
  static async findPending(userId: string): Promise<MatchedSession | null> {
    const session = await prisma.session.findFirst({
      where: {
        OR: [{ initiatorId: userId }, { partnerId: userId }],
        status: 'scheduled',
        createdAt: { gte: new Date(Date.now() - PENDING_WINDOW_MS) },
      },
      orderBy: { createdAt: 'desc' },
    });
    if (!session) return null;

    return {
      sessionId: session.id,
      partnerId: session.initiatorId === userId ? session.partnerId : session.initiatorId,
    };
  }

  private static async createSession(
    request: MatchingRequest,
    partnerId: string
  ): Promise<MatchedSession | null> {
    const { userId } = request;
    // Lock both users, so two polls arriving together cannot create two
    // sessions, or match one person twice.
    const locked: string[] = [];
    try {
      for (const id of [userId, partnerId]) {
        const key = `match:lock:${id}`;
        if ((await redis.set(key, userId, 'EX', LOCK_SECONDS, 'NX')) !== 'OK') return null;
        locked.push(key);
      }

      // Either side may have been matched while we were scoring candidates
      const pending = await this.findPending(userId);
      if (pending) return pending;
      if (!(await QueueManagerService.isQueued(partnerId))) return null;

      const session = await prisma.session.create({
        data: {
          initiatorId: userId,
          partnerId,
          startTime: new Date(),
          sessionType: request.sessionType,
          topics: request.preferredSkills,
          status: 'scheduled',
        },
      });

      await QueueManagerService.removeFromQueue(userId);
      await QueueManagerService.removeFromQueue(partnerId);

      return { sessionId: session.id, partnerId };
    } finally {
      if (locked.length) await redis.del(...locked);
    }
  }
}
