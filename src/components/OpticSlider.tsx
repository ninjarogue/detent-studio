import React, { useRef } from 'react';

interface OpticSliderProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  displayValue: string;
  onChange: (val: number) => void;
  compact?: boolean;
}

export const OpticSlider: React.FC<OpticSliderProps> = ({
  label,
  value,
  min,
  max,
  step = 0.01,
  displayValue,
  onChange,
  compact = false
}) => {
  const ref = useRef<HTMLDivElement>(null);
  const dragging = useRef(false);

  const pct = Math.max(0, Math.min(100, ((value - min) / (max - min || 1)) * 100));

  const updateFromX = (clientX: number) => {
    const el = ref.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const t = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    const raw = min + t * (max - min);
    const snapped = step >= 1 ? Math.round(raw / step) * step : Number((Math.round(raw / step) * step).toFixed(4));
    onChange(Math.max(min, Math.min(max, snapped)));
  };

  return (
    <div
      ref={ref}
      role="slider"
      aria-label={label}
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={value}
      tabIndex={0}
      className="optic-slider"
      style={compact ? { height: '24px', borderRadius: '8px' } : undefined}
      onPointerDown={(e) => {
        dragging.current = true;
        e.currentTarget.setPointerCapture(e.pointerId);
        updateFromX(e.clientX);
      }}
      onPointerMove={(e) => {
        if (dragging.current) updateFromX(e.clientX);
      }}
      onPointerUp={(e) => {
        if (dragging.current) {
          dragging.current = false;
          e.currentTarget.releasePointerCapture(e.pointerId);
        }
      }}
      onKeyDown={(e) => {
        if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
          e.preventDefault();
          onChange(Math.min(max, Number((value + step).toFixed(4))));
        } else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
          e.preventDefault();
          onChange(Math.max(min, Number((value - step).toFixed(4))));
        }
      }}
    >
      <div className="optic-slider-fill" style={{ width: `${pct}%` }} />
      <div className="optic-slider-content" style={compact ? { padding: '0 7px', fontSize: '11px' } : undefined}>
        <span style={{ color: 'var(--st-muted)' }}>{label}</span>
        <span className="font-mono tabular-nums" style={{ color: 'var(--st-ink)' }}>
          {displayValue}
        </span>
      </div>
    </div>
  );
};
