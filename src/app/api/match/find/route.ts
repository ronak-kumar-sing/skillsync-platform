import { NextRequest, NextResponse } from 'next/server';
import { verifyAccessToken } from '@/lib/auth';
import { validateMatchingRequest } from '@/lib/matching-config';
import { MatchSessionService } from '@/services/match-session.service';

/**
 * POST /api/match/find - Look for a partner. Clients poll this while waiting.
 * Returns `match: null` until a session exists for the signed-in user.
 */
export async function POST(request: NextRequest) {
  try {
    const token = request.headers.get('authorization')?.replace('Bearer ', '');
    if (!token) {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
    }

    const decoded = verifyAccessToken(token);
    if (!decoded) {
      return NextResponse.json({ error: 'Invalid token' }, { status: 401 });
    }

    const body = await request.json();
    const matchingRequest = {
      // The user is whoever holds the token, never a value from the body
      userId: decoded.userId,
      preferredSkills: body.preferredSkills || [],
      sessionType: body.sessionType,
      maxDuration: body.maxDuration || 60,
      urgency: body.urgency || 'medium',
    };

    const validation = validateMatchingRequest(matchingRequest);
    if (!validation.isValid) {
      return NextResponse.json(
        { error: 'Validation failed', details: validation.errors },
        { status: 400 }
      );
    }

    const match = await MatchSessionService.findOrCreate(matchingRequest);

    return NextResponse.json({ success: true, match });
  } catch (error) {
    console.error('Error finding match:', error);
    return NextResponse.json({ error: 'Failed to find match' }, { status: 500 });
  }
}
