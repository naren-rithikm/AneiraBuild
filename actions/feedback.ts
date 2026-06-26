'use server';

import { z } from 'zod';
import { headers } from 'next/headers';
import { rateLimiter } from '@/lib/rate-limit';
import { logger } from '@/lib/logger';
import { env } from '@/lib/env';
import { getSupabase } from '@/lib/supabase';
import { buildFromHeader } from '@/lib/email/from';

const FEEDBACK_TO = 'hello@aneira.co';

const feedbackSchema = z.object({
  message: z.string().trim().min(5).max(4000),
  // Optional — lets us reply. Blank is fine (anonymous feedback).
  email: z.string().trim().email().max(160).optional().or(z.literal('')),
  // Honeypot — must stay empty. Permissive so bots PASS schema, then no-op.
  website: z.string().max(255).optional()
});

const feedbackLimiter = rateLimiter({ windowMs: 60 * 60_000, max: 8, prefix: 'feedback' });

async function getClientIp(): Promise<string> {
  const h = await headers();
  return (
    h.get('x-forwarded-for')?.split(',')[0]?.trim() ??
    h.get('x-real-ip') ??
    'anonymous'
  );
}

export type FeedbackResult = { ok: true } | { ok: false; error: string };

export async function submitFeedbackAction(input: unknown): Promise<FeedbackResult> {
  const parsed = feedbackSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: 'Please write a little more before sending.' };
  }
  if (parsed.data.website && parsed.data.website.length > 0) {
    // Honeypot tripped — silently succeed so the bot doesn't learn.
    logger.warn({ ip: await getClientIp() }, 'feedback: honeypot tripped');
    return { ok: true };
  }

  const ip = await getClientIp();
  const rl = await feedbackLimiter.check(ip);
  if (!rl.allowed) {
    return { ok: false, error: 'Too many messages. Try again in an hour.' };
  }

  const fromEmail = parsed.data.email || null;

  // Persist (best-effort) — reuse the contact_messages table.
  if (env.SUPABASE_URL && env.SUPABASE_SERVICE_ROLE_KEY) {
    try {
      const supabase = getSupabase();
      const { error } = await supabase.from('contact_messages').insert({
        name: 'Website feedback',
        email: fromEmail || 'feedback@aneira.co',
        phone: null,
        subject: 'Footer feedback',
        message: parsed.data.message,
        ip
      });
      if (error) logger.warn({ err: error.message }, 'feedback: supabase insert failed');
    } catch (err) {
      logger.warn(
        { err: err instanceof Error ? err.message : String(err) },
        'feedback: supabase error'
      );
    }
  }

  // Email to hello@aneira.co (only when Resend is configured).
  if (env.RESEND_API_KEY) {
    try {
      await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${env.RESEND_API_KEY}`
        },
        body: JSON.stringify({
          from: buildFromHeader() ?? FEEDBACK_TO,
          to: env.EMAIL_NOTIFY_TO || FEEDBACK_TO,
          reply_to: fromEmail ?? undefined,
          subject: '[Aneira feedback]',
          text: `From: ${fromEmail ?? 'anonymous'}\n\n${parsed.data.message}`
        })
      });
    } catch (err) {
      logger.warn(
        { err: err instanceof Error ? err.message : String(err) },
        'feedback: resend failed'
      );
    }
  }

  return { ok: true };
}
