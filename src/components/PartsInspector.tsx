import React, { useState } from 'react';
import { Circle, Copy, Eye, EyeOff, Orbit, Plus, Trash2 } from 'lucide-react';
import { useDetent } from '../core/store';
import { OpticSlider } from './OpticSlider';
import type { PartKind, ScenePart } from '../signals/partsModel';

const ADD_CATALOG: Array<{ kind: PartKind; label: string; desc: string }> = [
  { kind: 'ring', label: 'Halo Ring', desc: 'Full 360° or open kinetic arc' },
  { kind: 'beads', label: 'Orbit Nodes', desc: 'Ring of satellite spheres' },
  { kind: 'sphere', label: 'Core Sphere', desc: 'Centered sculptural orb' },
  { kind: 'knot', label: 'Torus Knot', desc: 'Parametric P/Q woven loop' }
];

export const PartsInspector: React.FC = () => {
  const {
    palette,
    parts,
    selectedPartId,
    setSelectedPartId,
    hoveredPartId,
    setHoveredPartId,
    updatePart,
    addPart,
    duplicatePart,
    deletePart
  } = useDetent();

  const [addTrayOpen, setAddTrayOpen] = useState(false);

  const selectedPart: ScenePart | null = parts.find((p) => p.id === selectedPartId) || null;

  return (
    <div className="space-y-2.5 pt-2.5 border-t" style={{ borderColor: 'var(--st-rim)' }}>
      {/* Header + Sticky Add Part Button */}
      <div className="flex items-center justify-between">
        <span className="text-xs font-semibold" style={{ color: 'var(--st-ink)' }}>
          Scene Parts ({parts.length})
        </span>
        <button
          type="button"
          id="btn-toggle-add-part"
          onClick={() => setAddTrayOpen((o) => !o)}
          className="tactile h-6 px-2.5 rounded-lg text-[11px] font-semibold cursor-pointer flex items-center gap-1"
          style={{
            background: addTrayOpen ? 'var(--st-accent)' : 'var(--st-subtle-hover)',
            color: addTrayOpen ? 'var(--st-accent-ink)' : 'var(--st-ink)'
          }}
        >
          <Plus size={11} />
          <span>{addTrayOpen ? 'Done' : 'Add Part'}</span>
        </button>
      </div>

      {/* Sticky Add Part Tray — stays open so users can stack multiple Halo Rings */}
      {addTrayOpen && (
        <div
          className="grid grid-cols-2 gap-1.5 p-2 rounded-xl"
          style={{ background: 'var(--st-subtle)', border: '1px solid var(--st-rim-bright)' }}
        >
          {ADD_CATALOG.map((item) => {
            const count = parts.filter((p) => p.kind === item.kind).length;
            return (
              <button
                key={item.kind}
                type="button"
                data-add-kind={item.kind}
                onClick={() => addPart(item.kind)}
                className="tactile tactile-subtle text-left p-2 rounded-lg cursor-pointer"
                style={{ border: '1px solid var(--st-rim)' }}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="text-[11px] font-semibold" style={{ color: 'var(--st-ink)' }}>
                    + {item.label}
                  </span>
                  {count > 0 && (
                    <span
                      className="text-[10px] font-mono px-1 rounded"
                      style={{ background: 'var(--st-subtle-hover)', color: 'var(--st-muted)' }}
                    >
                      {count}
                    </span>
                  )}
                </div>
                <div className="text-[10px] mt-0.5 leading-tight" style={{ color: 'var(--st-muted)' }}>
                  {item.desc}
                </div>
              </button>
            );
          })}
        </div>
      )}

      {/* Interactive Parts List (synced bidirectionally with 3D canvas pick & hover!) */}
      <div className="space-y-1">
        {parts.map((part) => {
          const isSel = selectedPartId === part.id;
          const isHov = hoveredPartId === part.id;
          return (
            <div
              key={part.id}
              data-part-row={part.id}
              onClick={() => setSelectedPartId(part.id)}
              onMouseEnter={() => setHoveredPartId(part.id)}
              onMouseLeave={() => setHoveredPartId(null)}
              className="tactile px-2.5 py-1.5 rounded-xl flex items-center justify-between gap-1.5 cursor-pointer"
              style={{
                background: isSel
                  ? 'var(--st-subtle-hover)'
                  : isHov
                    ? 'var(--st-subtle)'
                    : 'transparent',
                border: isSel ? '1px solid var(--st-rim-bright)' : '1px solid var(--st-rim)',
                opacity: part.visible ? 1 : 0.45
              }}
            >
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className="w-2.5 h-2.5 rounded-full shrink-0"
                  style={{ background: part.group === 'A' ? palette.c1 : palette.c2 }}
                />
                {part.kind === 'ring' ? (
                  <Circle size={12} style={{ color: 'var(--st-muted)' }} className="shrink-0" />
                ) : (
                  <Orbit size={12} style={{ color: 'var(--st-muted)' }} className="shrink-0" />
                )}
                <span className="text-xs font-medium truncate" style={{ color: 'var(--st-ink)' }}>
                  {part.name}
                </span>
              </div>

              <div className="flex items-center gap-0.5 shrink-0" onClick={(e) => e.stopPropagation()}>
                <button
                  type="button"
                  onClick={() => updatePart(part.id, { visible: !part.visible })}
                  className="w-6 h-6 rounded-md flex items-center justify-center cursor-pointer tactile-subtle"
                  style={{ color: 'var(--st-muted)' }}
                  title={part.visible ? 'Hide part' : 'Show part'}
                >
                  {part.visible ? <Eye size={11} /> : <EyeOff size={11} />}
                </button>
                <button
                  type="button"
                  onClick={() => duplicatePart(part.id)}
                  className="w-6 h-6 rounded-md flex items-center justify-center cursor-pointer tactile-subtle"
                  style={{ color: 'var(--st-muted)' }}
                  title="Duplicate part"
                >
                  <Copy size={11} />
                </button>
                {parts.length > 1 && (
                  <button
                    type="button"
                    onClick={() => deletePart(part.id)}
                    className="w-6 h-6 rounded-md flex items-center justify-center cursor-pointer tactile-subtle"
                    style={{ color: 'var(--st-muted)' }}
                    title="Delete part"
                  >
                    <Trash2 size={11} />
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Selected Part Parametric Inspector */}
      {selectedPart ? (
        <div className="space-y-1.5 pt-2 border-t" style={{ borderColor: 'var(--st-rim)' }}>
          <div className="flex items-center justify-between gap-1 pb-0.5">
            <span className="text-xs font-semibold truncate" style={{ color: 'var(--st-ink)' }}>
              {selectedPart.name}
            </span>
            <div className="flex items-center gap-1">
              {(['A', 'B'] as const).map((g) => (
                <button
                  key={g}
                  type="button"
                  onClick={() => updatePart(selectedPart.id, { group: g })}
                  className="tactile w-5 h-5 rounded-md text-[10px] font-bold cursor-pointer"
                  style={{
                    background: selectedPart.group === g ? 'var(--st-subtle-hover)' : 'var(--st-subtle)',
                    border:
                      selectedPart.group === g
                        ? `1.5px solid ${g === 'A' ? palette.c1 : palette.c2}`
                        : '1px solid transparent',
                    color: 'var(--st-ink)'
                  }}
                  title={`Assign to Color Layer ${g}`}
                >
                  {g}
                </button>
              ))}
            </div>
          </div>

          <OpticSlider
            compact
            label={selectedPart.kind === 'sphere' ? 'Core Radius' : 'Radius'}
            value={selectedPart.radius}
            min={selectedPart.kind === 'sphere' ? 0.16 : 0.45}
            max={selectedPart.kind === 'sphere' ? 0.95 : 1.62}
            step={0.02}
            displayValue={selectedPart.radius.toFixed(2)}
            onChange={(v) => updatePart(selectedPart.id, { radius: v })}
          />

          {selectedPart.kind !== 'sphere' && (
            <OpticSlider
              compact
              label={selectedPart.kind === 'beads' ? 'Node Size' : 'Thickness'}
              value={selectedPart.thickness}
              min={selectedPart.kind === 'knot' ? 0.06 : 0.014}
              max={selectedPart.kind === 'knot' ? 0.28 : 0.13}
              step={0.004}
              displayValue={selectedPart.thickness.toFixed(3)}
              onChange={(v) => updatePart(selectedPart.id, { thickness: v })}
            />
          )}

          {selectedPart.kind === 'ring' && (
            <OpticSlider
              compact
              label="Arc Sweep"
              value={selectedPart.arcSweep}
              min={0.18}
              max={1.0}
              step={0.02}
              displayValue={
                selectedPart.arcSweep >= 0.99 ? '360°' : `${Math.round(selectedPart.arcSweep * 360)}°`
              }
              onChange={(v) => updatePart(selectedPart.id, { arcSweep: v })}
            />
          )}

          {selectedPart.kind === 'beads' && (
            <OpticSlider
              compact
              label="Node Count"
              value={selectedPart.count}
              min={3}
              max={16}
              step={1}
              displayValue={`${Math.round(selectedPart.count)}`}
              onChange={(v) => updatePart(selectedPart.id, { count: Math.round(v) })}
            />
          )}

          {selectedPart.kind === 'knot' && (
            <div className="grid grid-cols-2 gap-1.5">
              <OpticSlider
                compact
                label="Loops (P)"
                value={selectedPart.count}
                min={2}
                max={5}
                step={1}
                displayValue={`${Math.round(selectedPart.count)}`}
                onChange={(v) => updatePart(selectedPart.id, { count: Math.round(v) })}
              />
              <OpticSlider
                compact
                label="Twists (Q)"
                value={selectedPart.qLoops}
                min={2}
                max={7}
                step={1}
                displayValue={`${Math.round(selectedPart.qLoops)}`}
                onChange={(v) => updatePart(selectedPart.id, { qLoops: Math.round(v) })}
              />
            </div>
          )}

          <div className="grid grid-cols-2 gap-1.5">
            <OpticSlider
              compact
              label="Tilt X"
              value={selectedPart.tiltX}
              min={-90}
              max={90}
              step={1}
              displayValue={`${Math.round(selectedPart.tiltX)}°`}
              onChange={(v) => updatePart(selectedPart.id, { tiltX: v })}
            />
            <OpticSlider
              compact
              label="Tilt Y"
              value={selectedPart.tiltY}
              min={-90}
              max={90}
              step={1}
              displayValue={`${Math.round(selectedPart.tiltY)}°`}
              onChange={(v) => updatePart(selectedPart.id, { tiltY: v })}
            />
          </div>

          <OpticSlider
            compact
            label="Independent Spin"
            value={selectedPart.spinSpeed}
            min={-2.0}
            max={2.0}
            step={0.05}
            displayValue={`${selectedPart.spinSpeed >= 0 ? '+' : ''}${selectedPart.spinSpeed.toFixed(2)}×`}
            onChange={(v) => updatePart(selectedPart.id, { spinSpeed: v })}
          />
        </div>
      ) : (
        <div
          className="text-[11px] text-center py-2.5 px-2 rounded-xl"
          style={{ background: 'var(--st-subtle)', color: 'var(--st-muted)' }}
        >
          Click any 3D part on the canvas or list above to edit it.
        </div>
      )}
    </div>
  );
};
