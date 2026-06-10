import '../admin.css';
import { Suspense } from 'react';
import LoginForm from '@/components/admin/LoginForm';
import { isAdminConfigured } from '@/lib/cms/auth';

export const metadata = { title: 'Admin · Sign in' };

export default function AdminLoginPage() {
  const configured = isAdminConfigured();
  return (
    <div className="adm-login">
      <Suspense fallback={null}>
        <LoginForm configured={configured} />
      </Suspense>
    </div>
  );
}
