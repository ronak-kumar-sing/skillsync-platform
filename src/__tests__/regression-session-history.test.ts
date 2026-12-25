/**
 * Searching session history used to add the search terms to the same OR as the
 * "is this my session" check, so any match returned other people's sessions.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const sessions = [
  { id: 'mine', initiatorId: 'me', partnerId: 'alex', status: 'completed', topics: ['React'], feedbackInitiator: 'Nice', feedbackPartner: null },
  { id: 'mine-other-topic', initiatorId: 'alex', partnerId: 'me', status: 'completed', topics: ['Go'], feedbackInitiator: null, feedbackPartner: null },
  { id: 'theirs', initiatorId: 'sam', partnerId: 'alex', status: 'completed', topics: ['React'], feedbackInitiator: 'React private note', feedbackPartner: null },
];

// A small stand-in for the Prisma filters this query uses
function matches(row: Record<string, any>, where: Record<string, any>): boolean {
  return Object.entries(where).every(([key, rule]) => {
    if (key === 'OR') return rule.some((clause: any) => matches(row, clause));
    if (key === 'AND') return rule.every((clause: any) => matches(row, clause));
    if (rule && typeof rule === 'object') {
      if ('hasSome' in rule) return rule.hasSome.some((value: string) => row[key]?.includes(value));
      if ('contains' in rule) return String(row[key] ?? '').toLowerCase().includes(rule.contains.toLowerCase());
    }
    return row[key] === rule;
  });
}

vi.mock('@/lib/prisma', () => ({
  default: {
    session: {
      findMany: vi.fn(async ({ where }) => sessions.filter(row => matches(row, where))),
      count: vi.fn(async ({ where }) => sessions.filter(row => matches(row, where)).length),
    },
  },
}));

describe('session history search', () => {
  let search: (term: string, extra?: Record<string, unknown>) => Promise<string[]>;

  beforeEach(async () => {
    const { SessionAnalyticsService } = await import('@/services/session-analytics.service');
    search = async (term, extra = {}) => {
      const result = await SessionAnalyticsService.getSessionHistory('me', {
        page: 1,
        limit: 20,
        search: term,
        sessionType: '',
        partnerId: '',
        topics: [],
        ...extra,
      });
      expect(result.total).toBe(result.sessions.length);
      return result.sessions.map(session => session.id);
    };
  });

  it('only returns sessions the user took part in', async () => {
    expect(await search('React')).toEqual(['mine']);
  });

  it('does not leak private feedback from other sessions', async () => {
    expect(await search('private note')).toEqual([]);
  });

  it('keeps the partner filter while searching', async () => {
    expect(await search('Go', { partnerId: 'alex' })).toEqual(['mine-other-topic']);
  });
});
