'use client';

import { useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { loginAction } from '@/actions/admin';

export default function LoginForm({ showHint }: { showHint: boolean }) {
  const router = useRouter();
  const params = useSearchParams();
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const res = await loginAction(password);
    if (res.ok) {
      const returnTo = params.get('returnTo') || '/admin';
      router.push(returnTo.startsWith('/admin') ? returnTo : '/admin');
      router.refresh();
    } else {
      setError(res.error || 'Login failed.');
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
          onChange={(e) => setPassword(e.target.value)}
          placeholder="••••••••"
        />
      </div>
      {error && <div className="adm-msg err" style={{ marginBottom: 12 }}>{error}</div>}
      <button className="adm-btn" type="submit" disabled={busy} style={{ width: '100%' }}>
        {busy ? 'Signing in…' : 'Sign In'}
      </button>
      {showHint && (
        <div className="adm-hint">
          No <code>ADMIN_PASSWORD</code> is set, so the local default
          <strong> aneira-admin</strong> works. Set <code>ADMIN_PASSWORD</code>{' '}
          (and <code>ADMIN_SESSION_SECRET</code>) before going live.
        </div>
      )}
    </form>
  );
}
