import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import { JWTPayload, AuthUser } from '@/types';

/**
 * Read a signing secret. Read at call time (not import time) so that
 * `next build` works without secrets, while a production server refuses to
 * sign or verify anything with a publicly known default.
 */
function getSecret(name: 'JWT_SECRET' | 'JWT_REFRESH_SECRET'): string {
  const value = process.env[name];
  if (value) return value;
  if (process.env.NODE_ENV === 'production') {
    throw new Error(`${name} must be set in production`);
  }
  return `dev-only-${name}`;
}

// Password reset tokens use their own audience, so they are never accepted as
// access tokens.
const ACCESS_AUDIENCE = 'skillsync-users';
const RESET_AUDIENCE = 'skillsync-password-reset';
const JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN || '15m';
const JWT_REFRESH_EXPIRES_IN = process.env.JWT_REFRESH_EXPIRES_IN || '7d';

/**
 * Hash a password using bcrypt
 */
export async function hashPassword(password: string): Promise<string> {
  const saltRounds = 12;
  return bcrypt.hash(password, saltRounds);
}

/**
 * Verify a password against its hash
 */
export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  return bcrypt.compare(password, hash);
}

/**
 * Generate JWT access token
 */
export function generateAccessToken(user: AuthUser): string {
  const payload: Omit<JWTPayload, 'iat' | 'exp'> = {
    userId: user.id,
    email: user.email,
    username: user.username,
  };

  return jwt.sign(payload, getSecret('JWT_SECRET'), {
    expiresIn: JWT_EXPIRES_IN,
    issuer: 'skillsync-platform',
    audience: 'skillsync-users',
  } as jwt.SignOptions);
}

/**
 * Generate JWT refresh token
 */
export function generateRefreshToken(userId: string): string {
  return jwt.sign(
    { userId },
    getSecret('JWT_REFRESH_SECRET'),
    {
      expiresIn: JWT_REFRESH_EXPIRES_IN,
      issuer: 'skillsync-platform',
      audience: 'skillsync-users',
    } as jwt.SignOptions
  );
}

/**
 * Verify and decode JWT access token
 */
export function verifyAccessToken(token: string): JWTPayload | null {
  try {
    const decoded = jwt.verify(token, getSecret('JWT_SECRET'), {
      issuer: 'skillsync-platform',
      audience: ACCESS_AUDIENCE,
    }) as JWTPayload;

    return decoded;
  } catch (error) {
    console.error('Access token verification failed:', error);
    return null;
  }
}

/**
 * Verify and decode JWT refresh token
 */
export function verifyRefreshToken(token: string): { userId: string } | null {
  try {
    const decoded = jwt.verify(token, getSecret('JWT_REFRESH_SECRET'), {
      issuer: 'skillsync-platform',
      audience: 'skillsync-users',
    }) as { userId: string };

    return decoded;
  } catch (error) {
    console.error('Refresh token verification failed:', error);
    return null;
  }
}

/**
 * Generate password reset token (short-lived)
 */
export function generatePasswordResetToken(userId: string, email: string): string {
  return jwt.sign(
    { userId, email, type: 'password-reset' },
    getSecret('JWT_SECRET'),
    {
      expiresIn: '1h', // Password reset tokens expire in 1 hour
      issuer: 'skillsync-platform',
      audience: RESET_AUDIENCE,
    }
  );
}

/**
 * Verify password reset token
 */
export function verifyPasswordResetToken(token: string): { userId: string; email: string } | null {
  try {
    const decoded = jwt.verify(token, getSecret('JWT_SECRET'), {
      issuer: 'skillsync-platform',
      audience: RESET_AUDIENCE,
    }) as { userId: string; email: string; type: string };

    if (decoded.type !== 'password-reset') {
      throw new Error('Invalid token type');
    }

    return { userId: decoded.userId, email: decoded.email };
  } catch (error) {
    console.error('Password reset token verification failed:', error);
    return null;
  }
}

/**
 * Extract token from Authorization header
 */
export function extractTokenFromHeader(authHeader: string | null | undefined): string | null {
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return null;
  }

  return authHeader.substring(7); // Remove 'Bearer ' prefix
}

/**
 * Validate password strength
 */
export function validatePasswordStrength(password: string): { isValid: boolean; errors: string[] } {
  const errors: string[] = [];

  if (password.length < 8) {
    errors.push('Password must be at least 8 characters long');
  }

  if (!/[A-Z]/.test(password)) {
    errors.push('Password must contain at least one uppercase letter');
  }

  if (!/[a-z]/.test(password)) {
    errors.push('Password must contain at least one lowercase letter');
  }

  if (!/\d/.test(password)) {
    errors.push('Password must contain at least one number');
  }

  if (!/[!@#$%^&*()_+\-=\[\]{};':"\\|,.<>\/?]/.test(password)) {
    errors.push('Password must contain at least one special character');
  }

  return {
    isValid: errors.length === 0,
    errors,
  };
}