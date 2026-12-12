# Corner Cropper

Crop a photographed page by its four corners. The page is straightened as if photographed square on, a curled page can be flattened too, and the result downloads as a PNG or JPEG with the margins you choose.

**Use it:** https://ar-tur-o.github.io/Corner-Cropper/

Everything happens in the browser. The photo never leaves it; your work and settings are saved there between visits.

## How it works

1. **Import.** Drop, choose or paste a photo, or try the sample (a synthetic photo of a curled A4 page).
2. **Crop.** Drag the four corner handles onto the page's corners. A grid across the page shows how it will be straightened, and a thumbnail shows the result.
   - **Curved edges** (for a page that bows, like one in an open book): each edge gets two more handles, a third and two thirds of the way along. Drag them onto the page's edge; the edge becomes a smooth curve through all four points, and the page between the curves is flattened.
   - Hold **Shift** to move a handle at a quarter speed; the arrow keys nudge the last handle you pressed. Undo with Ctrl+Z.
3. **Export.** The canvas shows the image exactly as it will be saved, and updates as you change:
   - **Proportions.** *Auto* works the page's true width : height out from the perspective of its corners (and the length of its curved edges). Or choose A4 (1 : √2), US Letter, square, 4 : 3, 3 : 2, 16 : 9, or your own; presets turn to match the page.
   - **Margin**, as a share of the page's shorter side, so equal margins are equally wide. Linked by default; unlink it to set left/right and top/bottom separately. Below zero trims the page's edges. Margins show the photo around the page, or a fill colour (transparent, for PNG).
   - **File**: PNG or JPEG (with a quality setting), at 50% to 200% of the photo's own resolution, up to 8192 pixels a side.

## How the page is straightened

- **Perspective.** The four corners define a homography from the unit square to the photo. The page's proportions are recovered from the corners with Zhang & He's method (*Whiteboard scanning and image enhancement*, 2007): the camera's focal length is solved from the two vanishing points, then the rectangle's true sides. When the photo is too square on for that to be reliable, a typical phone lens is assumed (and the Crop panel says so).
- **Curl.** Each edge is a cubic Bézier through its two corners and its two bend handles. The curves are carried back through the homography, so the curl is fitted on top of the perspective, and resampled by arc length in the page's true proportions, so the flattened page isn't stretched where it curved away from the camera. The inside is a Coons patch: bilinearly blended from the four edges.
- **Limits.** The curl model is a surface spanned by its edges. It flattens a page that bends smoothly in one or two directions, like a book page or a page that won't lie flat. It can't recover a crease, a fold inside the page, or text hidden by the curl.

## Developing

Needs Node 22.

```bash
npm install
```

```bash
npm run dev
```

```bash
npm run check
```

```bash
npm run build && npm run test:e2e
```

`npm run check` runs the typecheck, the linter and the unit tests. The end-to-end tests run against the production build in Chromium.

The sample photo is made by `scripts/make-sample.py` (needs Python 3 with numpy and Pillow, and the DejaVu fonts), which bends a drawn page and ray-traces a photo of it. `python3 scripts/make-sample.py --landmarks` prints where the page's corners and edge points land, which the end-to-end tests use.

### Layout of the code

Each layer only uses the ones above it:

| Folder | What |
|---|---|
| `src/config` | The steps and their controls; layout sizes shared by CSS and code. |
| `src/domain` | Pure geometry: homography, Bézier edges, the warp, the aspect estimate, the output layout. Unit-tested. |
| `src/media` | Images: loading, the downscaled pyramid, rendering the straightened page. |
| `src/state` | The session (photo and crop), settings, undo, autosave, and what is worked out from them. |
| `src/canvas` | The Konva canvas: camera, handles, gestures, magnifier, precision drag and nudging. |
| `src/ui` | Vue components, panels and composables. |

The interface follows [docs/DESIGN.md](docs/DESIGN.md).

## Credits and license

Derived from [IR Peak Picker](https://github.com/ar-tur-o/ir-peak-picker): this app keeps its canvas editor (corner handles, magnifier, precision dragging, zoom and pan, undo, autosave, the floating layout) and adds curved edges, the aspect estimate and the export options.

The app's icon is Lucide's "crop" icon, ISC license (see `public/LICENSE-lucide.txt`). Fonts: IBM Plex Sans and Mono, SIL Open Font License, bundled through Fontsource.

This app was generated with AI (Claude, by Anthropic).

MIT license; see [LICENSE](LICENSE).
