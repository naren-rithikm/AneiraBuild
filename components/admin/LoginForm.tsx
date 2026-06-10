'use client';

import { useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { loginAction } from '@/actions/admin';

export default function LoginForm({ configured }: { configured: boolean }) {
  const router = useRouter();
  const params = useSearchParams();
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!configured) {
      setError(
        'Admin is not configured for this deployment. Set ADMIN_PASSWORD_HASH and ADMIN_SESSION_SECRET in the environment.'
      );
      return;
    }
    setBusy(true);
    setError(null);
    const res = await loginAction(password);
    if (res.ok) {
      const returnTo = params.get('returnTo') || '/admin';
      router.push(returnTo.startsWith('/admin') ? returnTo : '/admin');
      router.refresh();
    } else {
      // Always show a generic message — never reveal whether the password
      // or the username was the wrong one.
      setError('Invalid credentials.');
      setBusy(false);
    }
  };

  return (
    <form className="adm-login-card" onSubmit={submit}>
      <h1>Aneira Admin</h1>
      <p>Sign in to manage products and content.</p>
      <div className="adm-field">
        <label htmlFor="adm-pw">Password</label>
        <input
          id="adm-pw"
          type="password"
          value={password}
          autoFocus
          autoComplete="current-password"
          onChange={(e) => setPassword(e.target.value)}
          placeholder="••••••••"
        />
      </div>
      {error && (
        <div className="adm-msg err" role="alert" style={{ marginBottom: 12 }}>
          {error}
        </div>
      )}
      <button
        className="adm-btn"
        type="submit"
        disabled={busy || !configured}
        style={{ width: '100%' }}
      >
        {busy ? 'Signing in…' : 'Sign In'}
      </button>
      {!configured && (
        <div className="adm-hint" role="status">
          Admin is not configured. Generate a password hash with{' '}
          <code>npm run admin:hash &lt;your-password&gt;</code>, then set{' '}
          <code>ADMIN_PASSWORD_HASH</code> and <code>ADMIN_SESSION_SECRET</code>{' '}
          (32+ chars) in the environment.
        </div>
      )}
    </form>
  );
}
