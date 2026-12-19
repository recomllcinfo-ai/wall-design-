import React, { useId, useMemo, useState } from 'react';

export interface LinePoint {
  t: number;
  v: number;
}

interface LineChartProps {
  data: LinePoint[];
  height?: number;
  /** Override the auto (up=green / down=rose) stroke colour */
  stroke?: string;
  formatValue?: (v: number) => string;
  formatTime?: (t: number) => string;
  emptyLabel?: string;
  /** Hide the hover readout if the parent renders its own */
  showTooltip?: boolean;
  className?: string;
}

/**
 * Lightweight responsive SVG line chart with gradient area fill and hover readout.
 * Uses a percent-based viewBox so it fills its container at any width.
 */
export const LineChart: React.FC<LineChartProps> = ({
  data,
  height = 140,
  stroke,
  formatValue = v => `$${v.toLocaleString('en-US', { maximumFractionDigits: 2 })}`,
  formatTime,
  emptyLabel = 'No chart data yet',
  showTooltip = true,
  className = '',
}) => {
  const gradId = useId().replace(/:/g, '');
  const [hover, setHover] = useState<number | null>(null);

  const { path, areaPath, color, ys } = useMemo(() => {
    if (data.length < 2) return { path: '', areaPath: '', color: '#64748b', ys: [] as number[] };
    const vals = data.map(d => d.v);
    const lo = Math.min(...vals);
    const hi = Math.max(...vals);
    const pad = (hi - lo) * 0.08 || Math.abs(hi) * 0.01 || 1;
    const minV = lo - pad;
    const maxV = hi + pad;
    const range = maxV - minV || 1;
    const H = 100; // normalized height, scaled by CSS
    const pts = data.map((d, i) => {
      const x = (i / (data.length - 1)) * 100;
      const y = 4 + (1 - (d.v - minV) / range) * (H - 8);
      return { x, y };
    });
    const line = pts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(2)} ${p.y.toFixed(2)}`).join(' ');
    const area = `${line} L 100 ${H} L 0 ${H} Z`;
    const up = data[data.length - 1].v >= data[0].v;
    const yPct = pts.map(p => (p.y / H) * 100);
    return { path: line, areaPath: area, color: stroke ?? (up ? '#10b981' : '#f43f5e'), ys: yPct };
  }, [data, stroke]);

  if (data.length < 2) {
    return (
      <div
        className={`flex items-center justify-center rounded-xl border border-slate-800/70 bg-slate-900/40 text-xs text-slate-500 ${className}`}
        style={{ height }}
      >
        {emptyLabel}
      </div>
    );
  }

  const hoverPoint = hover != null ? data[hover] : null;

  const handleMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0) return;
    const ratio = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
    setHover(Math.round(ratio * (data.length - 1)));
  };

  const clampLeft = (pct: number) => `${Math.min(88, Math.max(12, pct))}%`;

  return (
    <div
      className={`relative select-none ${className}`}
      style={{ height }}
      onMouseMove={handleMove}
      onMouseLeave={() => setHover(null)}
    >
      <svg
        viewBox="0 0 100 100"
        preserveAspectRatio="none"
        className="w-full h-full overflow-visible"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id={`grad-${gradId}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity="0.28" />
            <stop offset="100%" stopColor={color} stopOpacity="0" />
          </linearGradient>
        </defs>
        <path d={areaPath} fill={`url(#grad-${gradId})`} />
        <path
          d={path}
          fill="none"
          stroke={color}
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          vectorEffect="non-scaling-stroke"
        />
      </svg>

      {hover != null && hoverPoint && (
        <>
          <div
            className="absolute top-0 bottom-0 w-px bg-slate-600/60 pointer-events-none"
            style={{ left: `${(hover / (data.length - 1)) * 100}%` }}
          />
          <div
            className="absolute w-2.5 h-2.5 rounded-full border-2 border-slate-950 pointer-events-none -translate-x-1/2 -translate-y-1/2"
            style={{
              left: `${(hover / (data.length - 1)) * 100}%`,
              top: `${ys[hover]}%`,
              backgroundColor: color,
            }}
          />
        </>
      )}

      {showTooltip && hoverPoint && hover != null && (
        <div
          className="absolute -top-1 -translate-y-full pointer-events-none px-2.5 py-1.5 rounded-lg bg-slate-950/95 border border-slate-700 text-[11px] shadow-xl whitespace-nowrap z-10"
          style={{ left: clampLeft((hover / (data.length - 1)) * 100), transform: 'translate(-50%, -100%)' }}
        >
          <div className="font-bold text-white">{formatValue(hoverPoint.v)}</div>
          {formatTime && <div className="text-slate-400">{formatTime(hoverPoint.t)}</div>}
        </div>
      )}
    </div>
  );
};
