import '../admin.css';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import {
  ADMIN_COOKIE,
  isDevAdminBypass,
  verifyAdminToken
} from '@/lib/cms/auth';
import AdminShell from '@/components/admin/AdminShell';

export const metadata = { title: 'Aneira Admin' };

// Admin pages must never be statically cached.
export const dynamic = 'force-dynamic';

export default async function PanelLayout({
  children
}: {
  children: React.ReactNode;
}) {
  // In dev / preview, anyone can open the admin — the floating launcher on
  // the storefront jumps straight in. In production, the strict bcrypt +
  // JWT-verify path from Stage 1 is enforced.
  if (!isDevAdminBypass()) {
    const cookieStore = await cookies();
    const token = cookieStore.get(ADMIN_COOKIE)?.value;
    if (!(await verifyAdminToken(token))) redirect('/admin/login');
  }
  return <AdminShell>{children}</AdminShell>;
}
