export default function JournalLoading() {
  return (
    <div
      className="container container--narrow editorial-page"
      aria-hidden="true"
    >
      <div className="skeleton skeleton-line lg" style={{ marginBottom: 24 }} />
      <div className="skeleton skeleton-line sm" style={{ marginBottom: 48 }} />
      <div className="journal-grid">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="journal-card">
            <div className="skeleton skeleton-card" />
            <div className="skeleton skeleton-line lg" />
            <div className="skeleton skeleton-line sm" />
          </div>
        ))}
      </div>
      <span className="sr-only" role="status">
        Loading
      </span>
    </div>
  );
}
