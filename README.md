# Flatpack lab — TIGERTASS

A buildless HTML-in-canvas furniture experiment: a small table named **TIGERTASS** (Swedish: tiger paw). Open `index.html` to build the table.

The instruction-sheet presentation takes cues from [IKEA’s NÄSINGE assembly manual](https://www.ikea.com/us/en/assembly_instructions/naesinge-table-white__AA-2495115-1-100.pdf): numbered steps, illustrated parts, quantities, and minimal prose. The interface calls the cam connector fasteners “Screws,” uses B1–B4, L1–L4, D1–D4, and S1 for the included screwdriver to connect instructions to the drawing, and shows assembly status only when useful. Idle pieces have no location descriptions. Legacy internal IDs remain unchanged so saved progress still works.

## Run

Open the HTML files directly in Google Chrome, or serve the folder:

```sh
python3 -m http.server 8765 --bind 127.0.0.1
```

Visit http://localhost:8765. There are no dependencies, external assets, build steps, or API keys.

The native controls require Chrome's HTML-in-Canvas API, including nested drawable elements. Depending on the Chrome version, enable `chrome://flags/#canvas-draw-element` and relaunch. An explicit fallback message appears when the API is absent; the page then uses transformed HTML overlays. Native rendering uses `content="drawable"`, `drawable`, `drawElementImage()`, and the canvas `paint` event. The 2D API synchronizes native hit-test geometry. Drawable snapshots stay alive during animation; DOM changes happen before paint, not inside its callback.

## Try it

1. Find **14 included pieces**: one tabletop, four connector bolts, four legs, four cam locks, and a flat-head screwdriver. Each piece retains a real HTML checkbox for keyboard and screen-reader semantics, while a contrasting green outline replaces the visible checkbox box throughout inventory, assembly, and reversal. Checked states and outlines remain visible as pieces are fitted; the packing list continues tracking them. The legs, bolts, and cams are separate native fieldsets with legends.
2. Watch the left packing list count the pieces. Its fixed table columns, reserved status space, and always-present buttons avoid a completion layout shift. Found pieces get a brighter green outline that follows their silhouette with a 2px gap, including narrow shafts and wider heads or handles. Completed checkbox groups do not display floating found-piece messages; the packing list retains its counts and native fieldsets retain their accessible legends. Green outlines follow found pieces during assembly and explosion, with nearer pieces occluding them. Green indicates checked state in every view. Keyboard focus and hover use the same 2.5px silhouette outline and 2px gap as checked state, colored blue. Blue takes visual precedence during interaction; the green checked outline returns afterward without changing the checkbox value. Only the currently focused or hovered pieces receive interaction styling. Disabled controls do not gain hover or focus outlines. Labels are never crossed out.
3. For the guided flow, verify all 14 pieces, then click **Next step**. The checklist is a real form with required checkboxes; native validity checks block incomplete inventory. Next pushes a browser-history entry and crossfades into step two, retaining checked pieces and their green outlines. Inventory checkboxes are disabled outside step one; Back re-enables them with their selections intact. Reduced motion and unsupported view transitions use an immediate change. Later steps unlock only after the previous one is complete: screws fitted, legs positioned, then select **Tighten the legs** to run all four cam passes and turn the table upright. There is no manual completion checkbox. **Assemble** / **Assemble table** can automate the entire sequence from any point. **Assemble manually** becomes available once verification and screw fitting are complete.
4. Drag the drawing to rotate, use the slider or 45-degree buttons, or focus the canvas and press Left/Right (Shift for larger steps, Home to reset). Click anywhere on a visible piece, or focus its label and press Space, to toggle its green found outline. Turn on Magnifier for a smooth lens across the entire drawing, including the gaps between pieces. It follows the pointer or keyboard focus, still allows checking pieces through the lens, and can be dismissed with Escape. It starts off and uses a lens 1.5× the original diameter at the same 3× zoom. Text remains selectable in labels; dragging the drawing temporarily suppresses selection. Pieces start fitted to the available canvas; the zoom button optionally enlarges them to 1.5×. The workbench uses container queries to place inventory, drawing, and instructions side by side on laptops, with viewport-height drawing and assembly controls. On narrow screens, the drawing and its controls come first, followed by the reference panels. The inventory view fits the pieces proportionally. During the opening flip the camera settles into a fixed workspace frame for screw fitting, cam insertion, and leg placement, so moving hardware does not make the other pieces drift or repeatedly zoom. Deliberate rotation, user zoom, resizing, and the final presentation may reframe the view. Toggling labels does not change the framing. Screw captions sit upright just below the screws, and the Part labels and Magnifier toggles sit at the bottom-left of the drawing panel. When using **Assemble manually**, in the final **Tighten the legs** step choose a leg to face its joint, then click the slotted cam or the corresponding Turn cam button twice. Only the cam turns; the leg does not spin. Loosen all cams resets those joints.
5. Hover or focus the furniture name to animate its English meaning. The preview reverses when hover/focus ends. Clicking the title pins or restores the translation, and invokes Chrome's on-device Translator API when a language-pack download needs user activation. The authored English meaning remains available when the API is absent or offline.

Automatic assembly flips the tabletop face down in place, keeping it clear of the floor and loose legs. Its label rotates with the visible face, while the camera eases into the assembly workspace before screw fitting. It then seats each bolt tip in its hole before a flat-head screwdriver engages and threads it in, and fits cylindrical cam locks into the loose legs before lowering those legs onto the bolts. One included screwdriver moves between the four bolts, rotating only in contact with a head and lifting clear before moving on. It is visible before assembly and fades away after the final cam lock. All four screw slots finish parallel to the tabletop’s long edge. Screw fitting takes 14.8 seconds, with each screw making four full turns after seating its tip, advancing 4.5 mm per turn to finish 19 mm into the 20 mm tabletop, so the deeper threading is easy to follow. Each cam has a hollow barrel with a side opening aligned to receive a bolt head. Loose cams sit at an angle, with their real HTML controls on the barrel sides. They take a low route beside the loose legs into the side bores, without hovering above the legs. The cams travel rigidly with their legs. L1 fits the top/back corner first; L2 takes the other corner of that pair. L3 moves before L4, into the corner formerly assigned to L4; L4 takes the former L3 corner. Each leg keeps its matching screw and cam and gets three seconds to lift, turn, travel, and seat. Overlapping eased movements and a 300 mm center-height limit replace the old 700 mm fly-over while preserving full-body clearance. The cams then tighten in two pairs with a camera rotation between them. The screwdriver engages each cam slot, follows its turn, and withdraws afterward in both automatic and manual assembly. It stays hidden between cam passes, including while the camera rotates to the other pair, then fades in at the next cam. Finally, the table turns upright. Bolts have separate shafts and wider heads without overlapping top surfaces. The tabletop and beveled legs are proportioned larger than the fittings. Assembled bolts are concealed by the solid joints; the slotted cam faces sit flush in the inner leg bores. This is an illustrative cam-lock mechanism, not a product-specific assembly manual or physical simulation.

Every visit starts unchecked. Older 13-piece saves retain their progress and add the included screwdriver unchecked. Inventory and manual cam progress persist in localStorage and can be restored explicitly with Resume saved progress. Finishing the assembly records all parts and completes the booklet steps; these represent the demo, not verification of a physical build. Reset is undoable. Reduced-motion settings skip spatial transitions.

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

The dependency-free tests execute the actual controller and renderer through a small DOM/canvas harness. The checks cover fixed framing through screw/cam/leg movement, flip-label continuity, paired leg destinations and order, native inventory validation, explicit Next-step transitions, guarded history navigation, automatic step completion, transition cancellation, screw captions and label-toggle framing, exact silhouette outlines and bitmap reuse, persistent found outlines through assembly and reversal, no floating group-completion messages, full-body cam/leg clearance, drag-only selection suppression, automatic inventory checks, legacy save migration, optional full-canvas magnification, screw seating before rotation and screwdriver contact, in-place tabletop flipping and leg clearance, paint-callback stability, non-overlapping screw-head surfaces, cam insertion before leg movement, rigid cam-to-leg attachment, responsive proportional framing, the timed two-sided tightening sequence, whole-piece picking/focus, mouse and keyboard rotation, and independent part counts, manual/automatic assembly, camera rotation, storage, fixed completion controls, native fieldset markup, surface-control overlap and occlusion, framing through a full orbit, and Translator availability/download/failure behavior.

Geometry-only renders were inspected separately to correct solid faces, upright bolts, hidden joints, and recessed cams. These are not Chrome screenshots. The browser connector currently exposes no browser surfaces, so responsive CSS layout and the latest native HTML hit testing still need a Chrome check. No automated browser QA pass is claimed.

## References

- [Original HTML-in-canvas form scenes](https://html-in-canvas.page/form-scenes/)
- [Chrome HTML-in-Canvas 2D API](https://developer.chrome.com/docs/web-platform/html-in-canvas/2d)
- [Chrome Translator API](https://developer.chrome.com/docs/ai/translator-api)
- [Swedish Academy dictionary: tiger compounds](https://svenska.se/?activeTab=alla&exactMatch=true&q=tiger-barm)

Independent experiment; not affiliated with IKEA.
