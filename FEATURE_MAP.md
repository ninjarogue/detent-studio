# DETENT Studio — Feature Map

Canonical mapping of user-facing surfaces to routes, source modules, and real runtime verification paths.

| Surface | Route / Entry | Primary Source Files | Verification Path |
| --- | --- | --- | --- |
| **Detent Signals Studio** | `/` (default tab `Signals`) | `src/App.tsx`, `src/components/SignalsStepPanel.tsx`, `src/components/Grid2DCanvas.tsx`, `src/signals/gridEngine.ts`, `src/signals/meshExtruder.ts`, `src/signals/webglRenderer.ts` | Visual WebGL2 render + drag orbit/pan/zoom + `npm run check` |
| **Direct 3D Canvas Picking & Parts Stack** | `/` (`Signals` → `Sculpted Knot`, `Double Gyro`, `Orbital Core`) | `src/components/PartsInspector.tsx`, `src/components/CanvasPartBar.tsx`, `src/signals/partsModel.ts`, `src/signals/webglRenderer.ts` (`pickPartAt`) | Click ring/core directly on 3D canvas + sticky `+ Add Part` tray + `partsToGlyphPaths` handoff |
| **Detent Kit Studio (0-WebGL DOM)** | `/` (tab `UI Kit`) | `src/kit/UiKitStage.tsx`, `src/kit/LiveSignalGlyph.tsx`, `src/kit/kitStyles.css`, `src/components/KitStepPanel.tsx` | Zero WebGL contexts enforced by `check:arch` (`zero-webgl-in-kit`) + interactive pan/zoom/6-state preview |
| **288-Combo Finish Stack & AI Forge** | `/` (`2 · Finish` in both studios) | `src/core/finishes.ts`, `src/core/palettes.ts`, `src/core/store.tsx`, `src/components/FinishPanel.tsx`, `src/components/BottomDock.tsx` | `POST /api/ai/finish` via `npm run verify:live` + live contrast/budget readout |
| **Source-First Exporters & Specimen Card** | `/` (`4 · Export` in both studios) | `src/export/exporters.ts` (`shadcn` JSON, React TSX, HTML/CSS, OKLCH `DESIGN.md`, animated SVG, `1200×630` PNG Specimen Card) | Type-checked via `tsconfig.ui.json` + live PNG download & JSON parse |
| **Viewport Zoom & Pan Controls** | `/` (bottom-right pill in both studios) | `src/components/ViewportControls.tsx`, `src/signals/webglRenderer.ts`, `src/kit/UiKitStage.tsx` | Interactive pointer/wheel/touch verification across both studios |
| **Cloudflare Worker Edge API** | `/api/health`, `/api/ai/finish`, `/api/ai/shape` | `worker/index.ts`, `worker/http.ts`, `cloudflare.config.ts` | `tsconfig.worker.json` + `npm run check:arch` + `npm run verify:live` |

## Standard Verification Commands

```bash
npm run check        # Deterministic architecture checks + generated CF types + split UI & Worker typechecks
npm run deploy       # Runs `npm run check` then builds and deploys via `cf deploy`
npm run verify:live  # Zero-mock live HTTP verification against https://detent-studio.ninjarogue.workers.dev
```
