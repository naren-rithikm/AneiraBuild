import { listHistory } from '@/lib/cms/history';
import { requireAdmin } from '@/lib/cms/rbac';
import HistoryRestoreButton from '@/components/admin/HistoryRestoreButton';

export const dynamic = 'force-dynamic';

export default async function HistoryPage() {
  await requireAdmin('owner');
  const rows = await listHistory({ limit: 100 });

  return (
    <div className="adm-editor">
      <div className="adm-editor-head">
        <h1>CMS History</h1>
      </div>
      <p className="adm-hint">
        Every CMS write creates a new version. Restoring replays the chosen
        snapshot as a new version — the original is never lost. Owner role
        required.
      </p>

      {rows.length === 0 ? (
        <p className="adm-modal-msg">No history yet (Supabase not configured?).</p>
      ) : (
        <div className="adm-card">
          <table className="adm-table">
            <thead>
              <tr>
                <th>Version</th>
                <th>When</th>
                <th>Author</th>
                <th>Summary</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => {
                const d = row.data;
                const summary = [
                  `products: ${d.products?.length ?? 0}`,
                  `banners: ${d.banners?.length ?? 0}`,
                  `journals: ${d.journals?.length ?? 0}`,
                  `hero: ${d.hero ? 'set' : '—'}`,
                ].join(' · ');
                return (
                  <tr key={row.id}>
                    <td><code>v{row.version}</code></td>
                    <td className="adm-table-when">{new Date(row.created_at).toLocaleString('en-IN')}</td>
                    <td>{row.created_by ?? '—'}</td>
                    <td>{summary}</td>
                    <td>
                      <HistoryRestoreButton version={row.version} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
