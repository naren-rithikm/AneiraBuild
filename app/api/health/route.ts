import { NextResponse } from 'next/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Uptime probe. Returns 200 + minimal JSON when the Node runtime is up
 * and the bundle loaded. Used by Vercel monitoring + any external
 * uptime checker (UptimeRobot, BetterStack).
 *
 * Intentionally CHEAP — no database hit, no Shopify call. Health here
 * means "the function deployed and Next.js initialized." Deep dependency
 * checks would hide a healthy-but-Supabase-slow signal as "down" and
 * paging the operator every time Supabase blinks is worse than a quiet
 * dashboard.
 *
 * Returns the deployed commit SHA when Vercel provides it
 * (VERCEL_GIT_COMMIT_SHA) so cross-checks against `git rev-parse HEAD`
 * confirm the right build is live.
 */
export async function GET(): Promise<Response> {
  return NextResponse.json(
    {
      ok: true,
      service: 'aneira',
      commit: process.env.VERCEL_GIT_COMMIT_SHA ?? 'local',
      env: process.env.VERCEL_ENV ?? process.env.NODE_ENV ?? 'unknown',
      time: new Date().toISOString(),
    },
    {
      status: 200,
      headers: {
        'Cache-Control': 'no-store, no-cache, must-revalidate, max-age=0',
      },
    }
  );
}
