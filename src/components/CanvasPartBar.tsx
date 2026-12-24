import React from 'react';
import { Copy, Eye, EyeOff, MousePointerClick, Trash2, X } from 'lucide-react';
import { useDetent } from '../core/store';

export const CanvasPartBar: React.FC = () => {
  const {
    panelOpen,
    palette,
    parts,
    selectedPartId,
    setSelectedPartId,
    hoveredPartId,
    updatePart,
    duplicatePart,
    deletePart
  } = useDetent();

  const selectedPart = parts.find((p) => p.id === selectedPartId) || null;
  const hoveredPart = parts.find((p) => p.id === hoveredPartId) || null;

  return (
    <div
      className={`pointer-events-none fixed top-16 left-0 right-0 z-20 flex justify-center px-3 transition-[padding] duration-200 ${
        panelOpen ? 'lg:pl-[312px]' : ''
      }`}
    >
      {selectedPart ? (
        <div
          id="canvas-pick-bar"
          className="pointer-events-auto hud-glass rounded-full px-2.5 py-1.5 flex items-center gap-1.5 text-xs"
        >
          <span
            className="w-2 h-2 rounded-full shrink-0"
            style={{ background: selectedPart.group === 'A' ? palette.c1 : palette.c2 }}
          />
          <span className="font-semibold pr-1 whitespace-nowrap" style={{ color: 'var(--st-ink)' }}>
            {selectedPart.name}
          </span>
          <span className="w-px h-3.5 shrink-0" style={{ background: 'var(--st-rim)' }} />

          <button
            type="button"
            onClick={() =>
              updatePart(selectedPart.id, { group: selectedPart.group === 'A' ? 'B' : 'A' })
            }
            className="tactile tactile-subtle h-6 px-2 rounded-full text-[11px] font-medium cursor-pointer whitespace-nowrap"
            style={{ color: 'var(--st-ink)' }}
            title="Switch palette color layer (A / B)"
          >
            Layer {selectedPart.group}
          </button>

          {selectedPart.kind === 'ring' && (
            <button
              type="button"
              onClick={() =>
                updatePart(selectedPart.id, {
                  arcSweep: selectedPart.arcSweep >= 0.99 ? 0.72 : 1.0
                })
              }
              className="tactile tactile-subtle h-6 px-2 rounded-full text-[11px] font-medium cursor-pointer whitespace-nowrap"
              style={{ color: 'var(--st-ink)' }}
              title="Toggle between 360° halo and open kinetic arc"
            >
              {selectedPart.arcSweep >= 0.99 ? 'Make Arc' : 'Full 360°'}
            </button>
          )}

          <button
            type="button"
            onClick={() => duplicatePart(selectedPart.id)}
            className="tactile tactile-subtle h-6 px-2 rounded-full text-[11px] font-medium cursor-pointer flex items-center gap-1 whitespace-nowrap"
            style={{ color: 'var(--st-ink)' }}
            title="Duplicate part"
          >
            <Copy size={11} />
            <span className="hidden sm:inline">Duplicate</span>
          </button>

          <button
            type="button"
            onClick={() => updatePart(selectedPart.id, { visible: !selectedPart.visible })}
            className="tactile tactile-subtle w-6 h-6 rounded-full flex items-center justify-center cursor-pointer shrink-0"
            style={{ color: 'var(--st-muted)' }}
            title={selectedPart.visible ? 'Hide part' : 'Show part'}
          >
            {selectedPart.visible ? <Eye size={12} /> : <EyeOff size={12} />}
          </button>

          {parts.length > 1 && (
            <button
              type="button"
              onClick={() => deletePart(selectedPart.id)}
              className="tactile tactile-subtle w-6 h-6 rounded-full flex items-center justify-center cursor-pointer shrink-0"
              style={{ color: '#fb7185' }}
              title="Delete part"
            >
              <Trash2 size={12} />
            </button>
          )}

          <button
            type="button"
            onClick={() => setSelectedPartId(null)}
            className="tactile tactile-subtle w-6 h-6 rounded-full flex items-center justify-center cursor-pointer shrink-0"
            style={{ color: 'var(--st-muted)' }}
            title="Deselect part"
          >
            <X size={12} />
          </button>
        </div>
      ) : (
        <div
          className="hud-glass rounded-full px-3 py-1 text-[11px] flex items-center gap-1.5"
          style={{ color: 'var(--st-muted)' }}
        >
          <MousePointerClick size={12} />
          <span>
            {hoveredPart
              ? `Click to select "${hoveredPart.name}"`
              : 'Click any ring or core part on the 3D canvas to edit'}
          </span>
        </div>
      )}
    </div>
  );
};
