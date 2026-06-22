'use server';

import { z } from 'zod';
import { rateLimiter } from '@/lib/rate-limit';
import { logger } from '@/lib/logger';
import { env } from '@/lib/env';
import { getSupabase } from '@/lib/supabase';
import { getClientIp } from '@/lib/client-ip';
import { buildFromHeader } from '@/lib/email/from';
import { headers } from 'next/headers';

/**
 * Newsletter signup. Wired to the footer form.
 *
 *   - Zod-validates the email.
 *   - Honeypot field (`website`) silently passes on bot fills — bot
 *     learns nothing.
 *   - Per-IP rate-limit (10/h) prevents enumeration of the
 *     `newsletter_subscribers` table (already-subscribed vs not).
 *   - Idempotent upsert by email: repeat signups update
 *     `last_signup_at`; a previously-unsubscribed row is reactivated.
 *   - Fires a Resend welcome email when RESEND_API_KEY is set; failure
 *     is logged but does not 500 the action (the subscriber row is
 *     already written, so the operator can resend manually).
 *
 * The Footer UI claims "Your 10% off code ANEIRA10 is on its way."
 * Until 2026-06-17 that promise was hollow — the form submit handler
 * only flipped local state. This action fulfils the promise.
 */

const signupSchema = z.object({
  email: z.string().trim().email().max(160),
  // Honeypot — must stay empty. Permissive schema so bots pass + we
  // silently no-op (consistent with contact form pattern).
  website: z.string().max(255).optional(),
  // Where did the signup come from? Defaults to 'footer' if absent.
  source: z.string().trim().max(40).optional(),
});

const limiter = rateLimiter({
  windowMs: 60 * 60_000,
  max: 10,
  prefix: 'newsletter',
});

export type NewsletterResult = { ok: true } | { ok: false; error: string };

const WELCOME_DISCOUNT_CODE = 'ANEIRA10';

export async function subscribeNewsletterAction(input: unknown): Promise<NewsletterResult> {
  const parsed = signupSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: 'Please enter a valid email address.' };
  }
  if (parsed.data.website && parsed.data.website.length > 0) {
    // Honeypot tripped — return ok so the bot thinks it worked.
    const ip = await getClientIp();
    logger.warn({ ip }, 'newsletter: honeypot tripped');
    return { ok: true };
  }

  const ip = await getClientIp();
  const rl = await limiter.check(ip);
  if (!rl.allowed) {
    return {
      ok: false,
      error: 'Too many requests, please try again in a few minutes.',
    };
  }

  // No Supabase configured? In dev that's fine — just log and pretend
  // succeed so the form still works on a fresh checkout.
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) {
    logger.info(
      { email: parsed.data.email },
      'newsletter: signup (no Supabase configured, in-memory only)'
    );
    return { ok: true };
  }

  const supabase = getSupabase();
  const now = new Date().toISOString();
  const h = await headers();
  const ua = h.get('user-agent') ?? null;

  // Idempotent upsert: a repeat signup updates last_signup_at + clears
  // unsubscribed_at (re-activates a previously-unsubscribed email).
  const { error } = await supabase
    .from('newsletter_subscribers')
    .upsert(
      {
        email: parsed.data.email.toLowerCase(),
        source: parsed.data.source ?? 'footer',
        last_signup_at: now,
        unsubscribed_at: null,
        ip,
        ua,
      },
      { onConflict: 'email', ignoreDuplicates: false }
    );

  if (error) {
    logger.error({ err: error.message }, 'newsletter: Supabase write failed');
    return { ok: false, error: 'We could not save your subscription. Please try again.' };
  }

  // Fire-and-forget welcome email via Resend. Don't block the
  // user-facing response on it — the subscriber row is already saved.
  if (env.RESEND_API_KEY && buildFromHeader()) {
    void sendWelcomeEmail(parsed.data.email).catch((err) => {
      logger.warn(
        { err: err instanceof Error ? err.message : String(err) },
        'newsletter: Resend welcome failed (swallowed)'
      );
    });
  }

  return { ok: true };
}

async function sendWelcomeEmail(email: string): Promise<void> {
  const from = buildFromHeader();
  if (!env.RESEND_API_KEY || !from) return;
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${env.RESEND_API_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from,
      to: email,
      subject: 'Welcome to Aneira — your 10% off code inside',
      text: [
        'Welcome to the Aneira atelier letter.',
        '',
        `Here is your code for 10% off your first piece: ${WELCOME_DISCOUNT_CODE}`,
        '',
        'Look out for our first letter this Sunday — quiet, considered, never noisy.',
        '',
        '— The Aneira atelier',
      ].join('\n'),
    }),
  });
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new Error(`Resend ${res.status}: ${body.slice(0, 200)}`);
  }
}
