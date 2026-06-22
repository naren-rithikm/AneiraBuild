'use server';

import { z } from 'zod';
import { headers } from 'next/headers';
import { rateLimiter } from '@/lib/rate-limit';
import { logger } from '@/lib/logger';
import { env } from '@/lib/env';
import { getSupabase } from '@/lib/supabase';
import { buildFromHeader } from '@/lib/email/from';

const visitTypes = ['in-store', 'video-call', 'home-visit'] as const;

const bookingSchema = z.object({
  name: z.string().trim().min(2).max(120),
  email: z.string().trim().email().max(160),
  phone: z.string().trim().min(6).max(40),
  visitType: z.enum(visitTypes),
  pieceInterest: z.string().trim().max(200).optional().or(z.literal('')),
  // datetime-local emits "2026-06-20T14:30" — no seconds, no Z. Accept the
  // raw string and convert to ISO in the handler; Zod .datetime() would reject.
  preferredDate: z.string().trim().min(8).max(40),
  pincode: z
    .string()
    .trim()
    .regex(/^\d{6}$/, 'Pincode must be 6 digits')
    .optional()
    .or(z.literal('')),
  notes: z.string().trim().max(2000).optional().or(z.literal('')),
  // Honeypot — permissive (see contact.ts for rationale).
  website: z.string().max(255).optional()
});

const bookingLimiter = rateLimiter({ windowMs: 60 * 60_000, max: 5, prefix: 'booking' });

async function getClientIp(): Promise<string> {
  const h = await headers();
  return (
    h.get('x-forwarded-for')?.split(',')[0]?.trim() ??
    h.get('x-real-ip') ??
    'anonymous'
  );
}

export type BookingResult = { ok: true } | { ok: false; error: string };

export async function submitBookingAction(input: unknown): Promise<BookingResult> {
  const parsed = bookingSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: 'Some fields are missing or invalid.' };
  }
  if (parsed.data.website && parsed.data.website.length > 0) {
    const ip = await getClientIp();
    logger.warn({ ip }, 'booking: honeypot tripped');
    return { ok: true };
  }

  // Validate the date can be parsed to a real instant.
  const when = new Date(parsed.data.preferredDate);
  if (isNaN(when.getTime())) {
    return { ok: false, error: 'Preferred date is invalid.' };
  }
  if (when.getTime() < Date.now() - 60_000) {
    return { ok: false, error: 'Preferred date must be in the future.' };
  }

  const ip = await getClientIp();
  const rl = await bookingLimiter.check(ip);
  if (!rl.allowed) {
    return { ok: false, error: 'Too many submissions. Try again in an hour.' };
  }

  let alreadyBookedSoftError: string | null = null;

  // Persist to Supabase if configured.
  if (env.SUPABASE_URL && env.SUPABASE_SERVICE_ROLE_KEY) {
    try {
      const supabase = getSupabase();
      const { error } = await supabase.from('atelier_bookings').insert({
        name: parsed.data.name,
        email: parsed.data.email,
        phone: parsed.data.phone,
        visit_type: parsed.data.visitType,
        piece_interest: parsed.data.pieceInterest || null,
        preferred_date: when.toISOString(),
        pincode: parsed.data.pincode || null,
        notes: parsed.data.notes || null,
        ip
      });
      if (error) {
        // 23505 = unique_violation from the (email, preferred_date) dedupe index.
        if ((error as { code?: string }).code === '23505') {
          alreadyBookedSoftError =
            'A booking with this email already exists for that time. We will be in touch.';
        } else {
          logger.warn({ err: error.message }, 'booking: supabase insert failed');
        }
      }
    } catch (err) {
      logger.warn(
        { err: err instanceof Error ? err.message : String(err) },
        'booking: supabase error'
      );
    }
  }

  if (alreadyBookedSoftError) {
    return { ok: false, error: alreadyBookedSoftError };
  }

  // Resend transactional email (optional).
  if (env.RESEND_API_KEY && env.EMAIL_NOTIFY_TO) {
    try {
      await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${env.RESEND_API_KEY}`
        },
        body: JSON.stringify({
          from: buildFromHeader() ?? 'hello@aneira.co',
          to: env.EMAIL_NOTIFY_TO,
          subject: `[Aneira booking] ${parsed.data.visitType} — ${parsed.data.name}`,
          text: `Visit: ${parsed.data.visitType}\nName: ${parsed.data.name}\nEmail: ${
            parsed.data.email
          }\nPhone: ${parsed.data.phone}\nPreferred: ${when.toISOString()}\nPincode: ${
            parsed.data.pincode || '—'
          }\nPiece: ${parsed.data.pieceInterest || '—'}\n\n${parsed.data.notes || ''}`
        })
      });
    } catch (err) {
      logger.warn(
        { err: err instanceof Error ? err.message : String(err) },
        'booking: resend failed'
      );
    }
  }

  return { ok: true };
}
