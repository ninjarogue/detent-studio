# DETENT Studio

**Graphic Signals & Zero-WebGL Stateful UI Kit Studio** — two focused sibling studios sharing one extensible **288-combo Surface Finish Engine** (`6 Base × 8 Screen × 6 Post`), OKLCH palettes, and a **6-State Agent Signal Contract**.

Live deployment: https://detent-studio.ninjarogue.workers.dev

## Two Linked Studios

1. **Detent Signals** (`src/signals/`)
   - Hidden-3D WebGL2 MRT graphic renderer (`Editorial`, `Poster 2T`, `CAD Wire`, `Soft Aura`, `Silk Grain`, `Depth Mist` × `Clean Vector`, `LED Matrix`, `Bayer 4×4`, `Stipple`, `30° Halftone`, `Engraving`, `Cross-Hatch`, `Riso 2-Plate` × `Crisp`, `Paper Tooth`, `Ink Bleed`, `Scanline`, `Phosphor`, `Crop Marks`).
   - 6 sculptural presets, 5 interactive 2D grids (`Dual` overlapping circles with live overlap morph, `Polar`, `Iso`, `Hex`, `Swiss`) + G1 Arc Pen, `.svg` upload, and edge SVG shape generation.
   - Semantic **6-State Agent Contract** (`idle`, `listening`, `thinking`, `searching`, `streaming`, `success`).
   - Interactive viewport controls: Orbit, Pan (`Shift`/Right/Middle-drag or Hand tool), Scroll/Pinch zoom, 2-finger touch, `+`/`-`/`0`/`H` shortcuts.

2. **Detent Kit** (`src/kit/`, `src/export/`)
   - **0 WebGL contexts on DOM** — compiles any of the 288 Finish recipes into pure CSS custom properties + inline SVG pattern layers.
   - Live stateful components (`Full UI Kit`, `Action Button`, `Hardware Switch`, `3D-Tilt Graphic Card`, `6-State AI Signal Bar`) wearing your custom Signal from Signals Studio.
   - Infinite Figma-style canvas zoom & pan (`Scroll`/`Pinch`, backdrop/Right/`Shift`/Hand drag, `+`/`-`/`0`).
   - Source-first exports: `shadcn` Registry JSON, React TSX, zero-dep HTML/CSS, OKLCH `DESIGN.md`, animated SVG, WebM/PNG capture, and 1200×630 Specimen Share Card PNG.

## Local Development & Cloudflare Workers Deploy

```bash
npm install
npx cf dev          # local Vite + Workers dev server
npx tsc --noEmit    # strict TypeScript check
npx cf deploy       # build + deploy to Cloudflare Workers
```

### Optional Live Gemini / Nano Banana 3 Secret

The Worker's `/api/ai/finish` and `/api/ai/shape` endpoints run out-of-the-box with built-in deterministic semantic synthesis. To enable live Gemini 3.5 Flash Lite & Nano Banana 3 generation on your deployed Worker:

```bash
npx wrangler secret put GEMINI_API_KEY --name detent-studio
```
