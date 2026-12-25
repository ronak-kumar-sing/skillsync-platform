import { NextResponse } from 'next/server';

/**
 * Turn a caught error into a response without leaking internals.
 *
 * Services throw a plain `Error` for messages the caller is meant to read.
 * Anything else (database, parser or programming errors) can carry query text,
 * host names or stack details, so the caller only gets the fallback message.
 */
export function errorResponse(error: unknown, fallback: string, status = 400) {
  if (error instanceof SyntaxError) {
    return NextResponse.json({ error: 'Request body must be valid JSON' }, { status: 400 });
  }
  if (error instanceof Error && Object.getPrototypeOf(error) === Error.prototype) {
    return NextResponse.json({ error: error.message }, { status });
  }
  return NextResponse.json({ error: fallback }, { status: 500 });
}
