import { listAudit } from '@/lib/cms/audit';
import { requireAdmin } from '@/lib/cms/rbac';

export const dynamic = 'force-dynamic';

export default async function AuditPage({
  searchParams,
}: {
  searchParams?: { action?: string; actor?: string; target?: string; since?: string; page?: string };
}) {
  await requireAdmin('owner');
  const limit = 100;
  const page = Math.max(parseInt(searchParams?.page ?? '1', 10) || 1, 1);
  const offset = (page - 1) * limit;
  const entries = await listAudit({
    limit,
    offset,
    action: searchParams?.action,
    actor: searchParams?.actor,
    target: searchParams?.target,
    since: searchParams?.since,
  });

  return (
    <div className="adm-editor">
      <div className="adm-editor-head">
        <h1>Audit Log</h1>
      </div>
      <p className="adm-hint">
        Every admin write recorded with actor, target, IP, and timestamp. The
        log is append-only and survives version restores. Owner role required
        to view.
      </p>

      <form className="adm-card" method="get">
        <div className="adm-row">
          <label>
            Action
            <input name="action" defaultValue={searchParams?.action ?? ''} placeholder="save_banners" />
          </label>
          <label>
            Actor
            <input name="actor" defaultValue={searchParams?.actor ?? ''} placeholder="admin" />
          </label>
        </div>
        <div className="adm-row">
          <label>
            Target (prefix)
            <input name="target" defaultValue={searchParams?.target ?? ''} placeholder="media:" />
          </label>
          <label>
            Since (ISO)
            <input name="since" defaultValue={searchParams?.since ?? ''} placeholder="2026-06-01T00:00:00Z" />
          </label>
        </div>
        <button className="adm-btn" type="submit">Apply filter</button>
      </form>

      {entries.length === 0 ? (
        <p className="adm-modal-msg">No matching entries.</p>
      ) : (
        <div className="adm-card">
          <table className="adm-table">
            <thead>
              <tr>
                <th>When</th>
                <th>Actor</th>
                <th>Action</th>
                <th>Target</th>
                <th>IP</th>
                <th>Diff</th>
              </tr>
            </thead>
            <tbody>
              {entries.map((e) => (
                <tr key={e.id}>
                  <td className="adm-table-when">{new Date(e.created_at).toLocaleString('en-IN')}</td>
                  <td>{e.actor ?? '—'}</td>
                  <td><code>{e.action}</code></td>
                  <td><code>{e.target}</code></td>
                  <td>{e.ip ?? '—'}</td>
                  <td className="adm-table-diff">
                    {e.diff ? <pre>{JSON.stringify(e.diff, null, 2)}</pre> : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="adm-pagination">
        {page > 1 && (
          <a className="adm-btn-ghost" href={`?${new URLSearchParams({
            ...(searchParams?.action ? { action: searchParams.action } : {}),
            ...(searchParams?.actor ? { actor: searchParams.actor } : {}),
            ...(searchParams?.target ? { target: searchParams.target } : {}),
            ...(searchParams?.since ? { since: searchParams.since } : {}),
            page: String(page - 1),
          }).toString()}`}>
            ← Previous
          </a>
        )}
        {entries.length === limit && (
          <a className="adm-btn-ghost" href={`?${new URLSearchParams({
            ...(searchParams?.action ? { action: searchParams.action } : {}),
            ...(searchParams?.actor ? { actor: searchParams.actor } : {}),
            ...(searchParams?.target ? { target: searchParams.target } : {}),
            ...(searchParams?.since ? { since: searchParams.since } : {}),
            page: String(page + 1),
          }).toString()}`}>
            Next →
          </a>
        )}
      </div>
    </div>
  );
}
