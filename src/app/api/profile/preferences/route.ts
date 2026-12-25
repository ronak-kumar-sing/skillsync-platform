import { NextRequest, NextResponse } from 'next/server';
import { ProfileService } from '@/services/profile.service';
import { validateRequest, updatePreferencesSchema } from '@/lib/validation';
import { verifyAuthToken } from '@/lib/middleware';
import { UpdatePreferencesRequest } from '@/types';
import { errorResponse } from '@/lib/api-errors';

/**
 * PUT /api/profile/preferences - Update user preferences
 */
export async function PUT(request: NextRequest) {
  try {
    const authResult = await verifyAuthToken(request);
    if (!authResult) {
      return NextResponse.json(
        { error: 'Authentication required' },
        { status: 401 }
      );
    }

    const body = await request.json();
    const validation = validateRequest<UpdatePreferencesRequest>(updatePreferencesSchema, body);

    if (!validation.isValid) {
      return NextResponse.json(
        { error: 'Validation failed', details: validation.errors },
        { status: 400 }
      );
    }

    await ProfileService.updatePreferences(authResult.user.id, validation.data!);

    return NextResponse.json({
      success: true,
      message: 'Preferences updated successfully',
    });
  } catch (error) {
    console.error('Update preferences error:', error);

    return errorResponse(error, 'Failed to update preferences');
  }
}