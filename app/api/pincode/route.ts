import { NextResponse } from 'next/server';
import { headers } from 'next/headers';
import { rateLimiter } from '@/lib/rate-limit';
import { checkServiceability, pincodeSchema } from '@/lib/shiprocket/pincode';

// Runtime: nodejs (NOT edge). Pincode handler statically imports
// `lib/shiprocket/pincode.ts` → `lib/logger.ts` → `pino`. Pino uses Node
// stream APIs and is not Edge-compatible. Refactoring the logger is out
// of scope for the perf pass. Instead we pin the region to Mumbai (bom1)
// so the function runs as close as possible to the Indian user base.
export const runtime = 'nodejs';
export const preferredRegion = 'bom1';
export const dynamic = 'force-dynamic';

const pincodeLimiter = rateLimiter({ windowMs: 60 * 60_000, max: 30, prefix: 'pincode' });

async function getIp(): Promise<string> {
  const h = await headers();
  return h.get('x-forwarded-for')?.split(',')[0]?.trim() ?? h.get('x-real-ip') ?? 'anonymous';
}

export async function GET(req: Request): Promise<Response> {
  const url = new URL(req.url);
  const pincode = url.searchParams.get('pincode') ?? '';
  const orderValueInr = Number(url.searchParams.get('orderValueInr') ?? 0);

  const parsed = pincodeSchema.safeParse(pincode);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid pincode' }, { status: 400 });
  }

  const ip = await getIp();
  const rl = await pincodeLimiter.check(ip);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: 'Rate limit exceeded' },
      { status: 429, headers: { 'Retry-After': '3600' } },
    );
  }

  const result = await checkServiceability(parsed.data, { orderValueInr });
  return NextResponse.json(result);
}
