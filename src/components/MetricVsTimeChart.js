import { useState, useRef } from 'react';
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from 'recharts';
import './MetricVsTimeChart.css';

function CustomTooltip({ active, payload, label }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="metric-tooltip">
      <p className="metric-tooltip-label">{label}</p>
      {payload.map((p) => (
        <p key={p.dataKey}>
          {p.name}: <strong>{typeof p.value === 'number' ? p.value.toLocaleString() : p.value}</strong>
        </p>
      ))}
    </div>
  );
}

// Parse YYYY-MM-DD (or similar) for consistent X-axis ordering and display
function parseDateLabel(str) {
  if (str == null || str === '') return '';
  const s = String(str).trim();
  const digits = s.replace(/\D/g, '');
  if (digits.length >= 8) {
    const y = digits.slice(0, 4);
    const m = digits.slice(4, 6);
    const d = digits.slice(6, 8);
    return `${y}-${m}-${d}`;
  }
  return s;
}

// Format for tick display: "Jan 15, 2024" or keep YYYY-MM-DD if preferred
function formatDateTick(value) {
  const normalized = parseDateLabel(value);
  if (!normalized) return value;
  try {
    const d = new Date(normalized + 'T00:00:00');
    if (Number.isNaN(d.getTime())) return value;
    return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
  } catch (_) {
    return normalized;
  }
}

export default function MetricVsTimeChart({ data, metricColumn, timeColumn }) {
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const chartRef = useRef(null);

  // data points use timeColumn key (e.g. "Release Date") with YYYY-MM-DD strings for correct X-axis order
  const safeData = Array.isArray(data) ? data : [];
  const timeKey = timeColumn || 'Release Date';
  console.log('[MetricVsTimeChart] props:', { dataLength: safeData.length, metricColumn, timeColumn: timeKey });

  if (!safeData.length || !metricColumn) return null;

  const handleDownload = () => {
    const svg = chartRef.current?.querySelector('svg');
    if (!svg) return;
    const svgData = new XMLSerializer().serializeToString(svg);
    const blob = new Blob([svgData], { type: 'image/svg+xml' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'metric_vs_time.svg';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const chart = (
    <div className="metric-vs-time-chart" ref={chartRef}>
      <ResponsiveContainer width="100%" height={280}>
        <LineChart data={safeData} margin={{ top: 8, right: 16, left: 0, bottom: 60 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.07)" vertical={false} />
          <XAxis
            dataKey={timeKey}
            tickFormatter={formatDateTick}
            tick={{ fill: 'rgba(255,255,255,0.6)', fontSize: 11 }}
            axisLine={{ stroke: 'rgba(255,255,255,0.12)' }}
            tickLine={false}
            angle={-35}
            textAnchor="end"
            interval={0}
          />
          <YAxis
            tick={{ fill: 'rgba(255,255,255,0.5)', fontSize: 11 }}
            axisLine={false}
            tickLine={false}
            width={55}
          />
          <Tooltip content={<CustomTooltip />} cursor={{ fill: 'rgba(255,255,255,0.04)' }} />
          <Line
            type="monotone"
            dataKey={metricColumn}
            stroke="#818cf8"
            strokeWidth={2}
            dot={{ fill: '#818cf8', r: 4 }}
            activeDot={{ r: 6, fill: '#a5b4fc' }}
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );

  return (
    <>
      <div className="metric-vs-time-wrap">
        <p className="metric-vs-time-label">
          {metricColumn} vs {timeKey}
        </p>
        {chart}
        <div className="metric-vs-time-actions">
          <button type="button" onClick={() => setLightboxOpen(true)}>
            Enlarge
          </button>
          <button type="button" onClick={handleDownload}>
            Download
          </button>
        </div>
      </div>
      {lightboxOpen && (
        <div
          className="metric-vs-time-lightbox"
          onClick={() => setLightboxOpen(false)}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => e.key === 'Escape' && setLightboxOpen(false)}
        >
          <div className="metric-vs-time-lightbox-inner" onClick={(e) => e.stopPropagation()}>
            <p className="metric-vs-time-label">{metricColumn} vs {timeKey}</p>
            <ResponsiveContainer width="90vw" height="70vh">
              <LineChart data={safeData} margin={{ top: 16, right: 24, left: 24, bottom: 80 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.1)" vertical={false} />
                <XAxis
                  dataKey={timeKey}
                  tickFormatter={formatDateTick}
                  tick={{ fill: 'rgba(255,255,255,0.7)', fontSize: 12 }}
                  axisLine={{ stroke: 'rgba(255,255,255,0.2)' }}
                  tickLine={false}
                  angle={-35}
                  textAnchor="end"
                  interval={0}
                />
                <YAxis
                  tick={{ fill: 'rgba(255,255,255,0.7)', fontSize: 12 }}
                  axisLine={false}
                  tickLine={false}
                  width={60}
                />
                <Tooltip content={<CustomTooltip />} cursor={{ fill: 'rgba(255,255,255,0.06)' }} />
                <Line
                  type="monotone"
                  dataKey={metricColumn}
                  stroke="#818cf8"
                  strokeWidth={2}
                  dot={{ fill: '#818cf8', r: 5 }}
                  activeDot={{ r: 8, fill: '#a5b4fc' }}
                />
              </LineChart>
            </ResponsiveContainer>
            <button type="button" className="metric-vs-time-close" onClick={() => setLightboxOpen(false)}>
              Close
            </button>
          </div>
        </div>
      )}
    </>
  );
}
