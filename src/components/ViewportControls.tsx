import React from 'react';
import { Hand, Minus, MousePointer2, Orbit, Plus, RotateCcw } from 'lucide-react';

interface ViewportControlsProps {
  mode: 'signals' | 'kit';
  panMode: boolean;
  onTogglePanMode: () => void;
  zoomPct: number;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onResetView: () => void;
}

export const ViewportControls: React.FC<ViewportControlsProps> = ({
  mode,
  panMode,
  onTogglePanMode,
  zoomPct,
  onZoomIn,
  onZoomOut,
  onResetView
}) => {
  return (
    <div
      className="pointer-events-auto fixed bottom-3.5 right-3.5 z-20 hidden md:flex items-center gap-0.5 p-1 rounded-full hud-glass"
      aria-label="Canvas zoom and pan controls"
    >
      {/* Orbit/Interact vs Pan Hand Toggle */}
      <button
        type="button"
        id="btn-pan-toggle"
        onClick={onTogglePanMode}
        className="tactile h-7 px-2.5 rounded-full flex items-center gap-1.5 text-[11px] font-medium cursor-pointer"
        style={{
          backgroundColor: panMode ? 'var(--st-accent)' : 'transparent',
          color: panMode ? 'var(--st-accent-ink)' : 'var(--st-muted)'
        }}
        title={
          panMode
            ? `Pan active — click to switch back to ${mode === 'signals' ? 'Orbit' : 'Interact'} (or Shift/Right-drag anytime)`
            : 'Switch to Hand Pan tool (or Shift / Right-drag anytime)'
        }
      >
        {panMode ? (
          <>
            <Hand size={12} strokeWidth={2} />
            <span className="hidden sm:inline">Pan</span>
          </>
        ) : mode === 'signals' ? (
          <>
            <Orbit size={12} strokeWidth={1.9} />
            <span className="hidden sm:inline">Orbit</span>
          </>
        ) : (
          <>
            <MousePointer2 size={12} strokeWidth={1.9} />
            <span className="hidden sm:inline">Select</span>
          </>
        )}
      </button>

      <div className="w-px h-4 mx-0.5 shrink-0" style={{ background: 'var(--st-rim)' }} />

      {/* Zoom Out */}
      <button
        type="button"
        id="btn-zoom-out"
        onClick={onZoomOut}
        className="tactile tactile-subtle w-7 h-7 rounded-full flex items-center justify-center cursor-pointer"
        style={{ color: 'var(--st-ink)' }}
        title="Zoom out (−)"
        aria-label="Zoom out"
      >
        <Minus size={12} strokeWidth={2} />
      </button>

      {/* Live Zoom Readout (click to reset to 100%) */}
      <button
        type="button"
        id="btn-zoom-readout"
        onClick={onResetView}
        className="tactile tactile-subtle h-7 px-2 rounded-full text-[11px] font-mono tabular-nums cursor-pointer min-w-[46px]"
        style={{ color: 'var(--st-ink)' }}
        title="Click to reset zoom & pan (0)"
      >
        {zoomPct}%
      </button>

      {/* Zoom In */}
      <button
        type="button"
        id="btn-zoom-in"
        onClick={onZoomIn}
        className="tactile tactile-subtle w-7 h-7 rounded-full flex items-center justify-center cursor-pointer"
        style={{ color: 'var(--st-ink)' }}
        title="Zoom in (+)"
        aria-label="Zoom in"
      >
        <Plus size={12} strokeWidth={2} />
      </button>

      {/* Reset Camera / Stage */}
      <button
        type="button"
        id="btn-reset-view"
        onClick={onResetView}
        className="tactile tactile-subtle w-7 h-7 rounded-full flex items-center justify-center cursor-pointer"
        style={{ color: 'var(--st-muted)' }}
        title="Reset pan, zoom & camera (0)"
        aria-label="Reset view"
      >
        <RotateCcw size={12} strokeWidth={1.9} />
      </button>
    </div>
  );
};
