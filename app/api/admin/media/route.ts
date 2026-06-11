import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { listMedia } from '@/lib/cms/media';
import { ADMIN_COOKIE, isDevAdminBypass, verifyAdminToken } from '@/lib/cms/auth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  if (!isDevAdminBypass()) {
    const token = (await cookies()).get(ADMIN_COOKIE)?.value;
    if (!(await verifyAdminToken(token))) {
      return new NextResponse('unauthorized', { status: 401 });
    }
  }
  const items = await listMedia(200, 0);
  return NextResponse.json({ items });
}
