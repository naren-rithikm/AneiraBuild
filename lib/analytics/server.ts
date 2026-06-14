import 'server-only';
import { PostHog } from 'posthog-node';
import { logger } from '@/lib/logger';

let cached: PostHog | null = null;

export function getServerPostHog(): PostHog | null {
  if (!process.env.NEXT_PUBLIC_POSTHOG_KEY || !process.env.NEXT_PUBLIC_POSTHOG_HOST) return null;
  if (cached) return cached;
  cached = new PostHog(process.env.NEXT_PUBLIC_POSTHOG_KEY, {
    host: process.env.NEXT_PUBLIC_POSTHOG_HOST,
    flushAt: 1,
    flushInterval: 0,
  });
  return cached;
}

export async function captureServer(
  event: string,
  distinctId: string,
  properties: Record<string, unknown> = {},
): Promise<void> {
  const ph = getServerPostHog();
  if (!ph) return;
  try {
    ph.capture({ distinctId, event, properties });
    await ph.shutdown();
  } catch (err) {
    logger.warn(
      { err: err instanceof Error ? err.message : String(err) },
      'posthog server capture failed',
    );
  }
}
