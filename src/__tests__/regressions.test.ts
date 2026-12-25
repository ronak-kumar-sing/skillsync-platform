/**
 * One block per bug that was reproduced and fixed, so it cannot come back.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const db = vi.hoisted(() => {
  const model = () => ({
    findUnique: vi.fn(),
    findFirst: vi.fn(),
    findMany: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    updateMany: vi.fn(),
    count: vi.fn(),
    aggregate: vi.fn(),
  });
  return { user: model(), userStats: model(), userSkill: model(), session: model() };
});

vi.mock('@/lib/prisma', () => ({ default: db, prisma: db }));
vi.mock('@/lib/redis', () => ({ default: { set: vi.fn(), del: vi.fn() } }));
vi.mock('@/services/queue-manager.service', () => ({
  QueueManagerService: { isQueued: vi.fn(), addToQueue: vi.fn(), removeFromQueue: vi.fn() },
}));
vi.mock('@/services/matching.service', () => ({ MatchingService: { findMatch: vi.fn() } }));
vi.mock('@/services/achievement.service', () => ({
  AchievementService: { checkAndAwardAchievements: vi.fn().mockResolvedValue([]) },
}));

const SESSION = '507f1f77bcf86cd799439011';
const user = {
  id: 'u1',
  email: 'a@example.com',
  username: 'alex',
  isVerified: true,
  avatarUrl: null,
  timezone: 'UTC',
};

beforeEach(() => {
  vi.clearAllMocks();
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('passwords', () => {
  it('are not rewritten by request sanitizing', async () => {
    const { sanitizeRequestBody } = await import('@/lib/middleware');
    const password = `Aa1!<b>"quoted"'pw`;

    const body = sanitizeRequestBody({ password, newPassword: password, username: '<b>alex</b>' });

    expect(body).toEqual({ password, newPassword: password, username: 'alex' });
  });
});

describe('tokens', () => {
  it('rejects a password reset token used as a login token', async () => {
    const auth = await import('@/lib/auth');

    const reset = auth.generatePasswordResetToken('u1', 'a@example.com');

    expect(auth.verifyAccessToken(reset)).toBeNull();
    expect(auth.verifyPasswordResetToken(reset)).toMatchObject({ userId: 'u1' });
  });

  it('refuses to sign with a built-in secret in production', async () => {
    const auth = await import('@/lib/auth');
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('JWT_SECRET', '');

    expect(() => auth.generateAccessToken(user)).toThrow('JWT_SECRET must be set');
  });
});

describe('ending a session', () => {
  const session = { id: SESSION, initiatorId: 'u1', partnerId: 'u2', status: 'active' };
  const complete = async (userId: string) => {
    const { SessionService } = await import('@/services/session.service');
    return SessionService.completeSession({ sessionId: SESSION, userId, rating: 5 });
  };

  it('is refused for someone who was not in it', async () => {
    db.session.findUnique.mockResolvedValue(session);

    await expect(complete('outsider')).rejects.toMatchObject({ status: 404 });
    expect(db.session.update).not.toHaveBeenCalled();
    expect(db.session.updateMany).not.toHaveBeenCalled();
  });

  it('cancels a session nobody joined, without counting it', async () => {
    db.session.findUnique.mockResolvedValue({ ...session, status: 'scheduled' });

    const result = await complete('u1');

    expect(db.session.update).toHaveBeenCalledWith({
      where: { id: SESSION },
      data: expect.objectContaining({ status: 'cancelled' }),
    });
    expect(result.updatedStats).toBeNull();
    expect(db.userStats.update).not.toHaveBeenCalled();
  });

  it('counts the session once when both people end it together', async () => {
    db.session.findUnique.mockResolvedValue({ ...session, startTime: new Date() });
    db.session.updateMany.mockResolvedValue({ count: 0 }); // the other request won

    const result = await complete('u2');

    expect(result.updatedStats).toBeNull();
    expect(db.userStats.update).not.toHaveBeenCalled();
    expect(db.session.update).toHaveBeenCalledWith({
      where: { id: SESSION },
      data: { ratingPartner: 5 },
    });
  });
});

describe('matching creates a session', () => {
  const request = {
    userId: 'u1',
    preferredSkills: ['React'],
    sessionType: 'learning' as const,
    maxDuration: 60,
    urgency: 'medium' as const,
  };

  const load = async () => ({
    match: (await import('@/services/match-session.service')).MatchSessionService,
    queue: (await import('@/services/queue-manager.service')).QueueManagerService as any,
    matching: (await import('@/services/matching.service')).MatchingService as any,
    redis: (await import('@/lib/redis')).default as any,
  });

  it('stores the session and takes both people out of the queue', async () => {
    const { match, queue, matching, redis } = await load();
    db.session.findFirst.mockResolvedValue(null);
    db.session.create.mockResolvedValue({ id: SESSION });
    queue.isQueued.mockResolvedValue(true);
    matching.findMatch.mockResolvedValue({ partnerId: 'u2' });
    redis.set.mockResolvedValue('OK');

    await expect(match.findOrCreate(request)).resolves.toEqual({ sessionId: SESSION, partnerId: 'u2' });

    expect(queue.removeFromQueue.mock.calls).toEqual([['u1'], ['u2']]);
    expect(redis.del).toHaveBeenCalledWith('match:lock:u1', 'match:lock:u2');
  });

  it('gives the waiting partner the same session', async () => {
    const { match, matching } = await load();
    db.session.findFirst.mockResolvedValue({ id: SESSION, initiatorId: 'u2', partnerId: 'u1' });

    await expect(match.findOrCreate(request)).resolves.toEqual({ sessionId: SESSION, partnerId: 'u2' });

    expect(matching.findMatch).not.toHaveBeenCalled();
    expect(db.session.create).not.toHaveBeenCalled();
  });

  it('does not create a second session while the partner is being matched', async () => {
    const { match, queue, matching, redis } = await load();
    db.session.findFirst.mockResolvedValue(null);
    queue.isQueued.mockResolvedValue(true);
    matching.findMatch.mockResolvedValue({ partnerId: 'u2' });
    redis.set.mockResolvedValueOnce('OK').mockResolvedValueOnce(null);

    await expect(match.findOrCreate(request)).resolves.toBeNull();

    expect(db.session.create).not.toHaveBeenCalled();
    expect(redis.del).toHaveBeenCalledWith('match:lock:u1');
  });
});

describe('video call rooms', () => {
  const scheduled = { id: SESSION, initiatorId: 'u1', partnerId: 'u2', status: 'scheduled' };

  // Just enough of a Socket.IO socket and namespace to drive the handlers
  const connect = async (userId: string, others: string[] = []) => {
    const { registerCallRoom } = await import('@/lib/call-signaling');
    const rooms = new Set<string>();
    const toRoom = vi.fn();
    const toNamespace = vi.fn();
    let filter: (event: [string, any], next: () => void) => void = () => {};
    let join: (data: { sessionId?: string }) => Promise<void> = async () => {};

    const socket = {
      data: { userId },
      rooms,
      use: (fn: typeof filter) => { filter = fn; },
      on: (_event: string, handler: typeof join) => { join = handler; },
      join: async (name: string) => { rooms.add(name); },
      to: () => ({ emit: toRoom }),
      emit: vi.fn(),
    };
    const namespace = {
      in: () => ({
        fetchSockets: async () => [userId, ...others].map(id => ({ data: { userId: id } })),
      }),
      to: () => ({ emit: toNamespace }),
    };

    registerCallRoom(namespace as any, socket as any);
    const relayed = (event: [string, any]) => {
      const next = vi.fn();
      filter(event, next);
      return next.mock.calls.length === 1;
    };

    return { socket, join: (id: string) => join({ sessionId: id }), relayed, toNamespace };
  };

  it('does not let an outsider join or send into a call', async () => {
    db.session.findFirst.mockResolvedValue(null);
    const call = await connect('outsider');

    await call.join(SESSION);

    expect(call.socket.rooms.size).toBe(0);
    expect(call.socket.emit).toHaveBeenCalledWith('session_error', expect.anything());
    expect(call.relayed(['offer', { sessionId: SESSION }])).toBe(false);
  });

  it('waits for both people before starting the call', async () => {
    db.session.findFirst.mockResolvedValue(scheduled);
    const call = await connect('u1');

    await call.join(SESSION);

    expect(call.relayed(['offer', { sessionId: SESSION }])).toBe(true);
    expect(call.toNamespace).not.toHaveBeenCalled();
    expect(db.session.update).not.toHaveBeenCalled();
  });

  it('marks the session active and signals ready when the partner arrives', async () => {
    db.session.findFirst.mockResolvedValue(scheduled);
    const call = await connect('u2', ['u1']);

    await call.join(SESSION);

    expect(db.session.update).toHaveBeenCalledWith({
      where: { id: SESSION },
      data: expect.objectContaining({ status: 'active' }),
    });
    expect(call.toNamespace).toHaveBeenCalledWith('session_ready', { sessionId: SESSION });
  });
});

describe('shared code editor', () => {
  it('applies the changes the other person sends', async () => {
    const { applyCodeChanges } = await import('@/hooks/useCollaboration');
    const base = 'const a = 1;\nconst b = 2;';
    const at = (startLine: number, startColumn: number, endLine = startLine, endColumn = startColumn) =>
      ({ startLine, startColumn, endLine, endColumn });

    expect(applyCodeChanges(base, [{ type: 'insert', text: '0', ...at(0, 11) }] as any))
      .toBe('const a = 10;\nconst b = 2;');
    expect(applyCodeChanges(base, [{ type: 'replace', text: '3', ...at(1, 10, 1, 11) }] as any))
      .toBe('const a = 1;\nconst b = 3;');
    expect(applyCodeChanges(base, [{ type: 'delete', text: '', ...at(0, 12, 1, 12) }] as any))
      .toBe('const a = 1;');
  });
});

describe('learning analytics', () => {
  it('returns what the analytics page and the progress tracker both read', async () => {
    db.userStats.findUnique.mockResolvedValue(null);
    db.userSkill.findMany.mockResolvedValue([]);
    db.session.findMany.mockResolvedValue([{
      initiatorId: 'other',
      startTime: new Date(Date.now() - 60_000),
      durationMinutes: 30,
      sessionType: 'teaching', // the other person taught, so this user learned
      ratingInitiator: 4,
      ratingPartner: null,
      topics: ['React'],
    }]);
    const auth = await import('@/lib/auth');
    const { GET } = await import('@/app/api/dashboard/analytics/route');
    const { NextRequest } = await import('next/server');

    const response = await GET(new NextRequest('http://localhost/api/dashboard/analytics?timeframe=month', {
      headers: { authorization: `Bearer ${auth.generateAccessToken(user)}` },
    }));
    const { analytics } = await response.json();

    expect(analytics).toMatchObject({
      totalSessions: 1,
      totalMinutesLearned: 30,
      averageRating: 4,
      skillsLearned: 1,
      skillsTaught: 0,
      totalSessionsThisWeek: 1,
      weeklyProgress: [{ sessions: 1, minutes: 30, rating: 4 }],
      skillBreakdown: [{ skill: 'React', sessionsCount: 1, hoursSpent: 0.5 }],
      monthlyGoals: { sessions: { current: 1 }, skills: { current: 1 }, minutes: { current: 30 } },
    });
  });
});

describe('video call setup', () => {
  it('leaves TURN out until it is fully configured, so calls can start', async () => {
    const { turnServers } = await import('@/services/webrtc.service');
    const urls = ['turn:turn.example.com:3478', undefined];

    expect(turnServers({ urls: [undefined, ''] })).toEqual([]);
    expect(turnServers({ urls, username: '', credential: '' })).toEqual([]);
    expect(turnServers({ urls, username: 'u', credential: 'c' })).toEqual([
      { urls: ['turn:turn.example.com:3478'], username: 'u', credential: 'c' },
    ]);
  });
});

describe('navigation', () => {
  it('only links to pages that exist', async () => {
    const { existsSync } = await import('node:fs');
    const { sidebarItems } = await import('@/components/layout/Sidebar');
    const { defaultMobileNavItems } = await import('@/components/layout/MobileNavigation');

    const links = [...sidebarItems, ...defaultMobileNavItems].map(item => item.href);

    expect(links.filter(href => !existsSync(`src/app${href}/page.tsx`))).toEqual([]);
  });
});

describe('query sanitizing', () => {
  it('keeps operator arrays as arrays', async () => {
    const { NoSQLInjectionPrevention } = await import('@/lib/input-validation');

    const query = NoSQLInjectionPrevention.sanitizeMongoQuery({
      status: { $in: ['scheduled', 'active'] },
      name: { $where: 'sleep(1000)' },
    });

    expect(query).toEqual({ status: { $in: ['scheduled', 'active'] }, name: {} });
    expect(Array.isArray(query.status.$in)).toBe(true);
  });
});

describe('dashboard average rating', () => {
  it('ignores a rating that was never given', async () => {
    db.user.count.mockResolvedValue(2);
    db.session.count.mockResolvedValue(1);
    db.userSkill.count.mockResolvedValue(0);
    db.session.findMany.mockResolvedValue([]);
    db.session.aggregate.mockResolvedValue({
      _sum: { ratingInitiator: 5, ratingPartner: null },
      _count: { ratingInitiator: 1, ratingPartner: 0 },
    });
    const auth = await import('@/lib/auth');
    const { GET } = await import('@/app/api/dashboard/stats/route');
    const { NextRequest } = await import('next/server');

    const response = await GET(new NextRequest('http://localhost/api/dashboard/stats', {
      headers: { authorization: `Bearer ${auth.generateAccessToken(user)}` },
    }));
    const body = await response.json();

    expect(body.stats.averageRating).toBe(5);
  });
});
