import '../admin.css';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { ADMIN_COOKIE, verifyAdminToken } from '@/lib/cms/auth';
import AdminShell from '@/components/admin/AdminShell';

export const metadata = { title: 'Aneira Admin' };

// Admin pages must never be statically cached.
export const dynamic = 'force-dynamic';

export default async function PanelLayout({
  children
}: {
  children: React.ReactNode;
}) {
  const token = cookies().get(ADMIN_COOKIE)?.value;
  if (!(await verifyAdminToken(token))) redirect('/admin/login');
  return <AdminShell>{children}</AdminShell>;
}
