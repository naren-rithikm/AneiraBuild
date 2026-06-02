import '../admin.css';
import { Suspense } from 'react';
import LoginForm from '@/components/admin/LoginForm';
import { usingDefaultCredentials } from '@/lib/cms/auth';

export const metadata = { title: 'Admin · Sign in' };

export default function AdminLoginPage() {
  return (
    <div className="adm-login">
      <Suspense fallback={null}>
        <LoginForm showHint={usingDefaultCredentials()} />
      </Suspense>
    </div>
  );
}
