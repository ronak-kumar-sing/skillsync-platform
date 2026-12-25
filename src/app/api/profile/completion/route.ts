import { NextRequest, NextResponse } from 'next/server';
import { ProfileService } from '@/services/profile.service';
import { verifyAuthToken } from '@/lib/middleware';
import { errorResponse } from '@/lib/api-errors';

/**
 * GET /api/profile/completion - Get profile completion status
 */
export async function GET(request: NextRequest) {
  try {
    const authResult = await verifyAuthToken(request);
    if (!authResult) {
      return NextResponse.json(
        { error: 'Authentication required' },
        { status: 401 }
      );
    }

    const completionStatus = await ProfileService.getProfileCompletionStatus(authResult.user.id);

    return NextResponse.json({
      success: true,
      data: completionStatus,
    });
  } catch (error) {
    console.error('Profile completion status error:', error);

    return errorResponse(error, 'Failed to get profile completion status');
  }
}