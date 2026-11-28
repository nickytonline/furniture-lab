# Flatpack lab — TIGERTASS

A buildless HTML-in-canvas furniture experiment: a small table named **TIGERTASS** (Swedish: tiger paw). Open `index.html` to build the table.

## Run

Open the HTML files directly in Google Chrome, or serve the folder:

```sh
python3 -m http.server 8765 --bind 127.0.0.1
```

Visit http://localhost:8765. There are no dependencies, external assets, build steps, or API keys.

The native controls require Chrome's HTML-in-Canvas API, including nested drawable elements. Depending on the Chrome version, enable `chrome://flags/#canvas-draw-element` and relaunch. An explicit fallback message appears when the API is absent; the page then uses transformed HTML overlays. Native rendering uses `content="drawable"`, `drawable`, `drawElementImage()`, and the canvas `paint` event. The 2D API synchronizes native hit-test geometry. Drawable snapshots stay alive during animation; DOM changes happen before paint, not inside its callback.

## Try it

1. Find **13 loose pieces**: one tabletop, four connector bolts, four legs, and four cam locks. Each piece carries its own real HTML checkbox. The legs, bolts, and cams are separate native fieldsets with legends.
2. Watch the left packing list count the pieces. Its fixed table columns, reserved status space, and always-present buttons avoid a completion layout shift. Completed groups gain an illuminated outline and a compact legend. Once all 13 pieces are found, a single outline and legend surround the whole set. These outlines and legends appear only when the pieces are fully laid out, and disappear during assembly or explosion. Keyboard focus outlines the complete physical piece. Labels are never crossed out.
3. Choose **Assemble table** for automatic assembly, or **Assemble manually** to position the parts and tighten the cams yourself.
4. Drag the drawing to rotate, use the slider or 45-degree buttons, or focus the canvas and press Left/Right (Shift for larger steps, Home to reset). Click anywhere on a visible piece to toggle its real checkbox. Pieces start at 1.5× magnification in a taller drawing area; the 1.5× button switches to a full-orbit fit view and back. The chosen scale and view position stay fixed through assembly, explosion, and rotation. In manual mode, choose a leg to face its joint, then click the slotted cam or the corresponding Turn cam button twice. Only the cam turns; the leg does not spin. Loosen all cams resets those joints.
5. Hover or focus the furniture name to animate its English meaning. The preview reverses when hover/focus ends. Clicking the title pins or restores the translation, and invokes Chrome's on-device Translator API when a language-pack download needs user activation. The authored English meaning remains available when the API is absent or offline.

Automatic assembly turns the tabletop face down, threads in the bolts, and fits cylindrical cam locks into the loose legs before lowering those legs onto the bolts. Each cam has a hollow barrel with a side opening aligned to receive a bolt head. Loose cams sit at an angle, with their real HTML controls on the barrel sides. The cams travel with their legs, then tighten in two pairs with a camera rotation between them. Finally, the table turns upright. Bolts have separate shafts and wider heads without overlapping top surfaces. The tabletop and beveled legs are proportioned larger than the fittings. Assembled bolts are concealed by the solid joints; the slotted cam faces sit flush in the inner leg bores. This is an illustrative cam-lock mechanism, not a product-specific assembly manual or physical simulation.

Every visit starts unchecked. Inventory and manual cam progress persist in localStorage and can be restored explicitly with Resume saved progress. Finishing the assembly checks all parts and booklet steps; these represent the demo, not verification of a physical build. Reset is undoable. Reduced-motion settings skip spatial transitions.

## Source

- `index.html`: furniture demo, booklet, grouped native form controls, and packing list.
- `table.html`: redirect for older demo links.
- `scene.js`: furniture geometry, orbit camera, depth ordering, and HTML surface mapping.
- `table.js`: checklist, preview, manual cam turns, persistence, and reset/undo.
- `name.js`: animated Swedish/English name and Chrome Translator integration.
- `tokens.css`, `styles.css`: shared plain CSS.

## Verification

```sh
node --test tests/*.test.cjs
```

The dependency-free tests execute the actual controller and renderer through a small DOM/canvas harness. The 32 checks cover paint-callback stability, non-overlapping screw-head surfaces, cam insertion before leg movement, rigid cam-to-leg attachment, constant magnification, the timed two-sided tightening sequence, whole-piece picking/focus, mouse and keyboard rotation, and independent part counts, manual/automatic assembly, camera rotation, storage, fixed completion controls, native fieldset markup, surface-control overlap and occlusion, framing through a full orbit, and Translator availability/download/failure behavior.

Geometry-only renders were inspected separately to correct solid faces, upright bolts, hidden joints, and recessed cams. These are not Chrome screenshots. The development sandbox cannot launch Chrome, and the browser connector reports a closed target, so the latest native HTML hit testing and live page appearance still need a Chrome check. No automated browser QA pass is claimed.

## References

- [Original HTML-in-canvas form scenes](https://html-in-canvas.page/form-scenes/)
- [Chrome HTML-in-Canvas 2D API](https://developer.chrome.com/docs/web-platform/html-in-canvas/2d)
- [Chrome Translator API](https://developer.chrome.com/docs/ai/translator-api)
- [Swedish Academy dictionary: tiger compounds](https://svenska.se/?activeTab=alla&exactMatch=true&q=tiger-barm)

Independent experiment; not affiliated with IKEA.
