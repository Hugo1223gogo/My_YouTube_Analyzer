import './StatsCard.css';

export default function StatsCard({ field, mean, median, std, min, max, count }) {
  const items = [
    { label: 'Mean', value: mean },
    { label: 'Median', value: median },
    { label: 'Std Dev', value: std },
    { label: 'Min', value: min },
    { label: 'Max', value: max },
  ].filter((x) => x.value !== undefined && x.value !== null);

  if (!items.length) return null;

  return (
    <div className="stats-card">
      <p className="stats-card-title">{field} (n={count})</p>
      <div className="stats-card-grid">
        {items.map(({ label, value }) => (
          <div key={label} className="stats-card-item">
            <span className="stats-card-label">{label}</span>
            <span className="stats-card-value">
              {typeof value === 'number' ? value.toLocaleString(undefined, { maximumFractionDigits: 4 }) : value}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
