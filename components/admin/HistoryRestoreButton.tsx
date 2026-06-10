'use client';

import { useState, useTransition } from 'react';
import { restoreCmsVersionAction } from '@/actions/admin';

export default function HistoryRestoreButton({ version }: { version: number }) {
  const [pending, startTransition] = useTransition();
  const [err, setErr] = useState<string | null>(null);

  const handleRestore = () => {
    if (!window.confirm(`Restore CMS to version ${version}? Creates a new version with the old data — original versions stay in history.`)) {
      return;
    }
    setErr(null);
    startTransition(async () => {
      try {
        await restoreCmsVersionAction(version);
        window.location.reload();
      } catch (e) {
        setErr(e instanceof Error ? e.message : 'Restore failed');
      }
    });
  };

  return (
    <>
      <button
        type="button"
        className="adm-btn-ghost adm-btn-tiny"
        onClick={handleRestore}
        disabled={pending}
      >
        {pending ? 'Restoring…' : 'Restore'}
      </button>
      {err && <span style={{ color: '#b3261e', marginLeft: 8, fontSize: 11 }}>{err}</span>}
    </>
  );
}
