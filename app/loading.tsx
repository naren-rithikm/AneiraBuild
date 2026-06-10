export default function Loading() {
  return (
    <div className="container" style={{ paddingTop: 80, paddingBottom: 80 }}>
      <div className="skeleton skeleton-line lg" style={{ marginBottom: 24 }} />
      <div className="skeleton skeleton-line sm" style={{ marginBottom: 48 }} />
      <div
        className="products-grid"
        aria-hidden="true"
        style={{ pointerEvents: 'none' }}
      >
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i}>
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
