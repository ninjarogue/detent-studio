import React, { useState } from 'react';
import { Sparkles, Plus, Trash2, Upload, Link2, Check } from 'lucide-react';
import { useDetent } from '../core/store';
import { CURATED_PALETTES } from '../core/palettes';
import {
  BASE_OPERATORS,
  CURATED_FINISHES,
  POST_OPERATORS,
  SCREEN_OPERATORS,
  finishUsesDensity,
  sanitizeFinishFromAi,
  synthesizeFinishOffline
} from '../core/finishes';
import { OpticSlider } from './OpticSlider';
import type { FinishSpec, MatrixPulseMode } from '../core/types';

type FinishTab = 'presets' | 'stack' | 'forge';

const PULSE_MODES: Array<{ id: MatrixPulseMode; label: string }> = [
  { id: 'shimmer', label: 'Shimmer' },
  { id: 'radar', label: 'Radar' },
  { id: 'ripple', label: 'Ripple' },
  { id: 'off', label: 'Off' }
];

const FORGE_IDEAS = [
  'OpenCode amber block shade',
  'Macro RGB Trinitron subpixel',
  '2x4 Braille emerald terminal',
  'Cyan honeycomb hex OLED'
];

export const FinishPanel: React.FC = () => {
  const {
    finish,
    setFinish,
    updateFinish,
    updateFinishParams,
    customFinishes,
    saveCustomFinish,
    deleteCustomFinish,
    palette,
    setPalette,
    motion,
    setMotion,
    getShareUrl
  } = useDetent();

  const [tab, setTab] = useState<FinishTab>('presets');
  const [saveName, setSaveName] = useState('');
  const [forgePrompt, setForgePrompt] = useState('');
  const [forging, setForging] = useState(false);
  const [forgeStatus, setForgeStatus] = useState<string | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);

  const allPresets = [...customFinishes, ...CURATED_FINISHES];

  const handleForge = async (inputPrompt?: string) => {
    const q = (inputPrompt ?? forgePrompt).trim();
    if (!q || forging) return;
    setForgePrompt(q);
    setForging(true);
    setForgeStatus(null);

    try {
      const resp = await fetch('/api/ai/finish', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt: q })
      });
      if (resp.ok) {
        const data = (await resp.json()) as { finish?: Record<string, unknown> };
        if (data.finish) {
          const forged = sanitizeFinishFromAi(data.finish, q);
          setFinish(forged.finish);
          setPalette(forged.palette);
          setForgeStatus(`Forged "${forged.finish.name}" via AI`);
          setForging(false);
          return;
        }
      }
    } catch {
      // Standalone/offline fallback seamlessly handles synthesis below
    }

    const forged = synthesizeFinishOffline(q);
    setFinish(forged.finish);
    setPalette(forged.palette);
    setForgeStatus(`Forged "${forged.finish.name}" (${forged.finish.base} · ${forged.finish.screen} · ${forged.finish.post})`);
    setForging(false);
  };

  const handleImportJson = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result)) as Partial<FinishSpec> & { finish?: FinishSpec };
        const candidate = parsed.finish || parsed;
        if (candidate.base && candidate.screen && candidate.post) {
          const spec: FinishSpec = {
            id: `imp-${Date.now().toString(36)}`,
            name: (candidate.name || file.name.replace(/\.json$/i, '')).slice(0, 22),
            desc: `${candidate.base} · ${candidate.screen} · ${candidate.post}`,
            source: 'imported',
            base: candidate.base,
            screen: candidate.screen,
            post: candidate.post,
            params: { ...finish.params, ...(candidate.params || {}) }
          };
          setFinish(spec);
          setForgeStatus(`Imported "${spec.name}"`);
        }
      } catch {
        setForgeStatus('Invalid .finish.json file');
      }
    };
    reader.readAsText(file);
  };

  const handleDownloadFinishJson = () => {
    const blob = new Blob([JSON.stringify({ version: '1.0', finish, palette }, null, 2)], {
      type: 'application/json'
    });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${finish.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.finish.json`;
    a.click();
  };

  const activePulse: MatrixPulseMode = motion.matrixPulse ?? 'shimmer';

  return (
    <div className="space-y-3">
      <div>
        <h2 className="text-sm font-semibold tracking-tight">Matrix Materials</h2>
        <p className="text-xs mt-0.5" style={{ color: 'var(--st-muted)' }}>
          {finish.base} · {finish.screen} · {finish.post} — 12 hardware finishes
        </p>
      </div>

      {/* 3-Tier Extensible Finish Switcher */}
      <div className="grid grid-cols-3 gap-1 p-0.5 rounded-xl" style={{ background: 'var(--st-subtle)' }}>
        {(
          [
            ['presets', '12 Mats'],
            ['stack', 'Stack · 918'],
            ['forge', '+ Forge']
          ] as Array<[FinishTab, string]>
        ).map(([id, lbl]) => (
          <button
            key={id}
            type="button"
            data-ftab={id}
            onClick={() => setTab(id)}
            className="tactile h-7 rounded-lg text-xs font-medium cursor-pointer"
            style={{
              backgroundColor: tab === id ? 'var(--st-accent)' : 'transparent',
              color: tab === id ? 'var(--st-accent-ink)' : 'var(--st-muted)'
            }}
          >
            {lbl}
          </button>
        ))}
      </div>

      {/* TAB 1: PRESETS + PALETTE */}
      {tab === 'presets' && (
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-1.5">
            {allPresets.map((f) => {
              const active = finish.id === f.id;
              return (
                <div
                  key={f.id}
                  onClick={() => setFinish(f)}
                  data-finish-preset={f.id}
                  className="tactile relative py-2 px-2.5 rounded-xl text-xs font-medium cursor-pointer flex items-center justify-between gap-1"
                  style={{
                    background: active ? 'var(--st-accent)' : 'var(--st-subtle)',
                    color: active ? 'var(--st-accent-ink)' : 'var(--st-ink)',
                    border: active ? '1px solid transparent' : '1px solid var(--st-rim)'
                  }}
                >
                  <span className="truncate">{f.name}</span>
                  {f.source !== 'curated' && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        deleteCustomFinish(f.id);
                      }}
                      className="opacity-65 hover:opacity-100 cursor-pointer shrink-0"
                      title="Delete saved finish"
                    >
                      <Trash2 size={11} />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* TAB 2: COMPOSABLE 3-SLOT FINISH STACK (9 Base x 17 Screen x 6 Post = 918 looks!) */}
      {tab === 'stack' && (
        <div className="space-y-2.5">
          <div className="space-y-1">
            <span className="text-[11px] font-medium block" style={{ color: 'var(--st-muted)' }}>
              1 · Base Shading (9)
            </span>
            <div className="grid grid-cols-3 gap-1">
              {BASE_OPERATORS.map((b) => (
                <button
                  key={b.id}
                  type="button"
                  data-base-op={b.id}
                  onClick={() => updateFinish({ base: b.id, id: 'custom-live', desc: `${b.id} · ${finish.screen} · ${finish.post}` })}
                  className="tactile py-1.5 px-1.5 rounded-lg text-[11px] font-medium cursor-pointer truncate"
                  style={{
                    background: finish.base === b.id ? 'var(--st-accent)' : 'var(--st-subtle)',
                    color: finish.base === b.id ? 'var(--st-accent-ink)' : 'var(--st-muted)'
                  }}
                  title={b.hint}
                >
                  {b.name}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1">
            <span className="text-[11px] font-medium block" style={{ color: 'var(--st-muted)' }}>
              2 · Graphic Screen (17)
            </span>
            <div className="grid grid-cols-2 gap-1">
              {SCREEN_OPERATORS.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  data-screen-op={s.id}
                  onClick={() => updateFinish({ screen: s.id, id: 'custom-live', desc: `${finish.base} · ${s.id} · ${finish.post}` })}
                  className="tactile py-1.5 px-2 rounded-lg text-[11px] font-medium cursor-pointer text-left truncate"
                  style={{
                    background: finish.screen === s.id ? 'var(--st-accent)' : 'var(--st-subtle)',
                    color: finish.screen === s.id ? 'var(--st-accent-ink)' : 'var(--st-muted)'
                  }}
                >
                  {s.name}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1">
            <span className="text-[11px] font-medium block" style={{ color: 'var(--st-muted)' }}>
              3 · Tactile Post (6)
            </span>
            <div className="grid grid-cols-3 gap-1">
              {POST_OPERATORS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  data-post-op={p.id}
                  onClick={() => updateFinish({ post: p.id, id: 'custom-live', desc: `${finish.base} · ${finish.screen} · ${p.id}` })}
                  className="tactile py-1.5 px-1.5 rounded-lg text-[11px] font-medium cursor-pointer truncate"
                  style={{
                    background: finish.post === p.id ? 'var(--st-accent)' : 'var(--st-subtle)',
                    color: finish.post === p.id ? 'var(--st-accent-ink)' : 'var(--st-muted)'
                  }}
                >
                  {p.name}
                </button>
              ))}
            </div>
          </div>

          {/* Save Custom Finish Combo */}
          <div className="flex items-center gap-1.5 pt-1">
            <input
              type="text"
              value={saveName}
              onChange={(e) => setSaveName(e.target.value)}
              placeholder="Name this finish…"
              maxLength={22}
              className="flex-1 min-w-0 h-8 px-2.5 rounded-lg text-xs outline-none"
              style={{
                background: 'var(--st-subtle)',
                border: '1px solid var(--st-rim)',
                color: 'var(--st-ink)'
              }}
            />
            <button
              type="button"
              id="btn-save-finish"
              onClick={() => {
                saveCustomFinish(saveName || `${finish.base} ${finish.screen}`);
                setSaveName('');
                setTab('presets');
              }}
              className="tactile h-8 px-2.5 rounded-lg text-xs font-medium cursor-pointer flex items-center gap-1 shrink-0"
              style={{ background: 'var(--st-accent)', color: 'var(--st-accent-ink)' }}
            >
              <Plus size={13} />
              Save
            </button>
          </div>
        </div>
      )}

      {/* TAB 3: AI FORGE + PORTABLE .finish.json PACKS */}
      {tab === 'forge' && (
        <div className="space-y-2.5">
          <div className="space-y-1.5">
            <label className="text-xs font-medium block" style={{ color: 'var(--st-muted)' }}>
              Describe any print, hardware, or display finish
            </label>
            <div className="flex gap-1.5">
              <input
                id="inp-forge-finish"
                type="text"
                value={forgePrompt}
                onChange={(e) => setForgePrompt(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleForge()}
                placeholder="e.g. 1978 Sony Trinitron…"
                className="flex-1 min-w-0 h-8 px-2.5 rounded-lg text-xs outline-none"
                style={{
                  background: 'var(--st-subtle)',
                  border: '1px solid var(--st-rim)',
                  color: 'var(--st-ink)'
                }}
              />
              <button
                type="button"
                id="btn-run-forge"
                disabled={forging}
                onClick={() => handleForge()}
                className="tactile h-8 px-3 rounded-lg text-xs font-medium cursor-pointer flex items-center gap-1 shrink-0"
                style={{ background: 'var(--st-accent)', color: 'var(--st-accent-ink)' }}
              >
                <Sparkles size={12} />
                {forging ? '…' : 'Forge'}
              </button>
            </div>
            <div className="flex flex-wrap gap-1 pt-0.5">
              {FORGE_IDEAS.map((idea) => (
                <button
                  key={idea}
                  type="button"
                  onClick={() => handleForge(idea)}
                  className="tactile tactile-subtle px-2 py-1 rounded-md text-[11px] cursor-pointer"
                  style={{ background: 'var(--st-subtle)', color: 'var(--st-muted)', border: '1px solid var(--st-rim)' }}
                >
                  {idea}
                </button>
              ))}
            </div>
            {forgeStatus && (
              <div className="text-[11px] px-2 py-1.5 rounded-lg flex items-center justify-between gap-2" style={{ background: 'var(--st-subtle-hover)', color: 'var(--st-ink)' }}>
                <span className="truncate">{forgeStatus}</span>
                <button
                  type="button"
                  onClick={() => {
                    saveCustomFinish(finish.name);
                    setTab('presets');
                  }}
                  className="font-semibold underline shrink-0 cursor-pointer"
                >
                  Pin
                </button>
              </div>
            )}
          </div>

          <div className="pt-2 border-t space-y-1.5" style={{ borderColor: 'var(--st-rim)' }}>
            <span className="text-[11px] font-medium block" style={{ color: 'var(--st-muted)' }}>
              Portable .finish.json &amp; Remix Link
            </span>
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={handleDownloadFinishJson}
                className="tactile tactile-subtle h-8 px-2.5 rounded-lg text-xs font-medium cursor-pointer"
                style={{ border: '1px solid var(--st-rim)', color: 'var(--st-ink)' }}
              >
                Export .json
              </button>
              <label
                className="tactile tactile-subtle h-8 px-2.5 rounded-lg text-xs font-medium cursor-pointer flex items-center justify-center gap-1"
                style={{ border: '1px solid var(--st-rim)', color: 'var(--st-ink)' }}
              >
                <Upload size={12} />
                Import .json
                <input type="file" accept=".json,application/json" onChange={handleImportJson} className="hidden" />
              </label>
            </div>
            <button
              type="button"
              onClick={() => {
                navigator.clipboard?.writeText(getShareUrl());
                setCopiedLink(true);
                setTimeout(() => setCopiedLink(false), 1500);
              }}
              className="tactile tactile-subtle w-full h-8 px-2.5 rounded-lg text-xs font-medium cursor-pointer flex items-center justify-center gap-1.5"
              style={{ border: '1px solid var(--st-rim)', color: 'var(--st-ink)' }}
            >
              {copiedLink ? <Check size={12} /> : <Link2 size={12} />}
              {copiedLink ? 'Copied Remix URL!' : 'Copy Remix Link'}
            </button>
          </div>
        </div>
      )}

      {/* Curated Editorial Palettes + Custom Ink Pickers (always compact & accessible) */}
      <div className="space-y-1.5 pt-2 border-t" style={{ borderColor: 'var(--st-rim)' }}>
        <div className="flex items-center justify-between">
          <span className="text-xs font-medium" style={{ color: 'var(--st-muted)' }}>
            OKLCH Palette
          </span>
          <div className="flex items-center gap-1.5">
            <label
              className="color-chip w-5 h-5 rounded-full cursor-pointer border"
              style={{ background: palette.c1, borderColor: 'var(--st-rim-bright)' }}
              title="Primary Ink"
            >
              <input
                type="color"
                value={palette.c1}
                onChange={(e) => setPalette({ ...palette, id: 'custom', name: 'Custom', c1: e.target.value })}
              />
            </label>
            <label
              className="color-chip w-5 h-5 rounded-full cursor-pointer border"
              style={{ background: palette.c2, borderColor: 'var(--st-rim-bright)' }}
              title="Accent Ink"
            >
              <input
                type="color"
                value={palette.c2}
                onChange={(e) => setPalette({ ...palette, id: 'custom', name: 'Custom', c2: e.target.value })}
              />
            </label>
            <label
              className="color-chip w-5 h-5 rounded-full cursor-pointer border"
              style={{ background: palette.c3, borderColor: 'var(--st-rim-bright)' }}
              title="Shadow Ink"
            >
              <input
                type="color"
                value={palette.c3}
                onChange={(e) => setPalette({ ...palette, id: 'custom', name: 'Custom', c3: e.target.value })}
              />
            </label>
          </div>
        </div>

        <div className="grid grid-cols-4 gap-1.5">
          {CURATED_PALETTES.map((p) => {
            const on = palette.id === p.id;
            return (
              <button
                key={p.id}
                type="button"
                data-pal={p.id}
                title={p.name}
                onClick={() => setPalette(p)}
                className="tactile p-1.5 rounded-xl flex items-center justify-center cursor-pointer"
                style={{
                  background: on ? 'var(--st-subtle-hover)' : 'var(--st-subtle)',
                  border: on ? '1.5px solid var(--st-ink)' : '1.5px solid transparent'
                }}
              >
                <span className="w-3.5 h-3.5 rounded-full" style={{ background: p.c1 }} />
                <span
                  className="w-3.5 h-3.5 rounded-full -ml-1.5"
                  style={{ background: p.c2, boxShadow: '0 0 0 1.5px var(--st-bg)' }}
                />
              </button>
            );
          })}
        </div>
      </div>

      {/* Live Matrix Pulse Wave Mode (whole-cell shimmer / radar / ripple across LED & OLED styles) */}
      <div className="space-y-1.5 pt-2 border-t" style={{ borderColor: 'var(--st-rim)' }}>
        <div className="flex items-center justify-between">
          <span className="text-xs font-medium" style={{ color: 'var(--st-muted)' }}>
            Matrix Pulse
          </span>
          <span className="text-[11px]" style={{ color: 'var(--st-muted)' }}>
            {activePulse === 'off' ? 'Static' : 'Live cells'}
          </span>
        </div>
        <div className="grid grid-cols-4 gap-1 p-0.5 rounded-xl" style={{ background: 'var(--st-subtle)' }}>
          {PULSE_MODES.map((m) => {
            const on = activePulse === m.id;
            return (
              <button
                key={m.id}
                type="button"
                data-pulse-mode={m.id}
                onClick={() => setMotion((prev) => ({ ...prev, matrixPulse: m.id }))}
                className="tactile h-7 rounded-lg text-[11px] font-medium cursor-pointer"
                style={{
                  backgroundColor: on ? 'var(--st-accent)' : 'transparent',
                  color: on ? 'var(--st-accent-ink)' : 'var(--st-muted)'
                }}
              >
                {m.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Live Finish Dials */}
      <div className="space-y-1.5 pt-2 border-t" style={{ borderColor: 'var(--st-rim)' }}>
        {finishUsesDensity(finish) && (
          <OpticSlider
            label="Screen Density"
            value={finish.params.density}
            min={22}
            max={90}
            step={1}
            displayValue={String(Math.round(finish.params.density))}
            onChange={(v) => updateFinishParams({ density: v })}
          />
        )}
        <OpticSlider
          label={finish.base === 'aura' ? 'Aura Feather' : finish.base === 'wire' ? 'Wire Glow' : 'Edge Weight'}
          value={finish.params.edgeStrength}
          min={0.1}
          max={1.0}
          step={0.02}
          displayValue={`${Math.round(finish.params.edgeStrength * 100)}%`}
          onChange={(v) => updateFinishParams({ edgeStrength: v })}
        />
        <OpticSlider
          label="Tone Contrast"
          value={finish.params.contrast}
          min={0.55}
          max={1.7}
          step={0.02}
          displayValue={`${Math.round(finish.params.contrast * 100)}%`}
          onChange={(v) => updateFinishParams({ contrast: v })}
        />
        <OpticSlider
          label="Shadow Angle"
          value={finish.params.lightAngle}
          min={0}
          max={360}
          step={1}
          displayValue={`${Math.round(finish.params.lightAngle)}°`}
          onChange={(v) => updateFinishParams({ lightAngle: v })}
        />
      </div>
    </div>
  );
};
