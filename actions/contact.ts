'use server';

import { z } from 'zod';
import { headers } from 'next/headers';
import { rateLimiter } from '@/lib/rate-limit';
import { logger } from '@/lib/logger';
import { env } from '@/lib/env';
import { getSupabase } from '@/lib/supabase';
import { buildFromHeader } from '@/lib/email/from';

const contactSchema = z.object({
  name: z.string().trim().min(2).max(120),
  email: z.string().trim().email().max(160),
  phone: z.string().trim().max(40).optional().or(z.literal('')),
  subject: z.string().trim().min(2).max(160),
  message: z.string().trim().min(10).max(4000),
  // Honeypot — must remain empty. Permissive so bot submissions PASS schema,
  // then we silently no-op below. (A `.max(0)` schema would reject bot input
  // at parse time, conflating spam with real validation errors and surfacing
  // an error to the bot rather than a fake success.)
  website: z.string().max(255).optional()
});

const contactLimiter = rateLimiter({ windowMs: 60 * 60_000, max: 5, prefix: 'contact' });

async function getClientIp(): Promise<string> {
  const h = await headers();
  return (
    h.get('x-forwarded-for')?.split(',')[0]?.trim() ??
    h.get('x-real-ip') ??
    'anonymous'
  );
}

export type ContactResult = { ok: true } | { ok: false; error: string };

export async function submitContactAction(input: unknown): Promise<ContactResult> {
  const parsed = contactSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: 'Some fields are missing or invalid.' };
  }
  if (parsed.data.website && parsed.data.website.length > 0) {
    // Honeypot tripped — silently succeed so the bot doesn't learn.
    const ip = await getClientIp();
    logger.warn({ ip }, 'contact: honeypot tripped');
    return { ok: true };
  }

  const ip = await getClientIp();
  const rl = await contactLimiter.check(ip);
  if (!rl.allowed) {
    return { ok: false, error: 'Too many submissions. Try again in an hour.' };
  }

  // Persist to Supabase if configured. The contact_messages table is created
  // in migration 0006_create_atelier_bookings.sql.
  if (env.SUPABASE_URL && env.SUPABASE_SERVICE_ROLE_KEY) {
    try {
      const supabase = getSupabase();
      const { error } = await supabase.from('contact_messages').insert({
        name: parsed.data.name,
        email: parsed.data.email,
        phone: parsed.data.phone || null,
        subject: parsed.data.subject,
        message: parsed.data.message,
        ip
      });
      if (error) logger.warn({ err: error.message }, 'contact: supabase insert failed');
    } catch (err) {
      logger.warn(
        { err: err instanceof Error ? err.message : String(err) },
        'contact: supabase error'
      );
    }
  }

  // Resend transactional email (only fires if RESEND_API_KEY set). Contact
  // submissions are delivered to hello@aneira.co — override with EMAIL_NOTIFY_TO.
  const notifyTo = env.EMAIL_NOTIFY_TO || 'hello@aneira.co';
  if (env.RESEND_API_KEY) {
    try {
      await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${env.RESEND_API_KEY}`
        },
        body: JSON.stringify({
          from: buildFromHeader() ?? 'hello@aneira.co',
          to: notifyTo,
          subject: `[Aneira contact] ${parsed.data.subject}`,
          text: `From: ${parsed.data.name} <${parsed.data.email}>\nPhone: ${
            parsed.data.phone ?? '—'
          }\n\n${parsed.data.message}`
        })
      });
    } catch (err) {
      logger.warn(
        { err: err instanceof Error ? err.message : String(err) },
        'contact: resend failed'
      );
    }
  }

  return { ok: true };
}
