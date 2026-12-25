import { NextRequest, NextResponse } from 'next/server';
import { verifyAccessToken } from '@/lib/auth';
import prisma from '@/lib/prisma';

/**
 * GET /api/sessions/[sessionId] - What the call page needs about a session.
 * Only the two participants can read it.
 */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ sessionId: string }> }
) {
  const token = request.headers.get('authorization')?.replace('Bearer ', '');
  const decoded = token ? verifyAccessToken(token) : null;
  if (!decoded) {
    return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
  }

  const { sessionId } = await params;
  // A malformed id would make Prisma throw; treat it as not found
  const session = /^[a-f0-9]{24}$/i.test(sessionId)
    ? await prisma.session.findFirst({
        where: {
          id: sessionId,
          OR: [{ initiatorId: decoded.userId }, { partnerId: decoded.userId }],
        },
        include: {
          initiator: { select: { username: true } },
          partner: { select: { username: true } },
        },
      })
    : null;

  if (!session) {
    return NextResponse.json({ error: 'Session not found' }, { status: 404 });
  }

  const isInitiator = session.initiatorId === decoded.userId;
  return NextResponse.json({
    success: true,
    session: {
      id: session.id,
      status: session.status,
      sessionType: session.sessionType,
      topics: session.topics,
      isInitiator,
      partnerName: isInitiator ? session.partner.username : session.initiator.username,
    },
  });
}
