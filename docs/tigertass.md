# TIGERTASS behavior constraints

Read the sections relevant to renderer, controller, or interaction changes. These are constraints for the existing table demo, not a fixed design for every future furniture piece. Source code and regression tests define the implementation; update this reference when behavior intentionally changes.

## Assembly and rigid motion

- Keep the resting tabletop aligned with the assembly axes so its left and right edge slopes match. Keep furniture and tools rigid. Seat fasteners before rotating them, keep drivers aligned with slots, and verify that attached parts remain aligned throughout assembly and reversal.

- Use low, natural clearance paths with eased, overlapping movements. Never shorten a route by passing through another piece. Validate the full cam bodies and leg volumes, not just their centers. Keep three seconds per leg unless the user changes the pacing.

- The default sequence fits and tightens L1, then L2, then fits both L3 and L4 before rotating to tighten their cams. Prepare all cams first; retain three seconds for placement and 1.5 seconds for each cam pass. Rotate to the second pair only after the first pair is secure and both remaining legs are seated. Keep the grouped sequence available via `?sequence=together` for comparison, with separate saved sessions.

- Assemble in internal instance order L1, L2, L3, L4, with the far corner first in each pair. The stable `corners` mapping in `scene/model.js` is `[[170, -120], [-170, -120], [170, 120], [-170, 120]]`; assembled positions use the matching `[-cx, cz]` offset from `assemblyOrigin`. Keep each numbered screw/cam attached to its matching leg.

- Show the screwdriver before assembly and only rotate it while engaged with hardware. During screw fitting, introduce the driver only after the first screw has seated in its tabletop socket, fading it in as it engages. After the fourth tabletop screw, hide it until a cam needs tightening. Fade it out between cam passes and after the last cam; never restore its inventory pose during assembly.

## Inventory and guided navigation

- Preserve the real HTML controls drawn into the canvas, keyboard navigation, reduced-motion behavior, and the unsupported-browser fallback. Keep inventory checkbox DOM order: screwdriver, screws, cam locks, tabletop, then table legs. Keep internal part arrays in their existing order for geometry and saved-state compatibility.

- Treat the screwdriver as an included inventory piece. Clear visible inventory checks when assembly starts and never check pieces automatically. Preserve recorded inventory verification separately; only explicit user checks add green outlines during assembly.

- Verify step one with native required-checkbox form validation, then wait for Next before pushing history and fading checked outlines into unchecked controls through the view transition before screw fitting begins. Preserve recorded inventory and Back/Forward behavior. Validate later steps from actual assembly state; no completion checkbox. Only Assemble bypasses the guided prerequisites. The default third step is “Prepare the legs” and ends after cam insertion; “Fit and tighten the legs” then places/locks each leg and turns the table upright. The grouped comparison retains “Attach the legs” then “Tighten the legs”. Keep explicit manual assembly available.

## Labels, outlines, and native rendering

- Allow green checked/found-piece outlines in every view, including assembly and reversal. Keep focus and hover distinct from checked state: only the currently keyboard-focused or hovered interactive pieces get blue outlines. Use the same silhouette, 2.5px stroke, and 2px gap as the green checked outline; blue takes visual precedence during interaction, then green returns without changing checked state. Hovering a label must highlight its associated piece, including captions outside the solid geometry. Preserve real checkbox semantics without visible checkbox boxes. Keep checkboxes enabled during assembly, with optional assembly checks independent of step-one inventory verification.

- Found outlines must follow each piece's exact silhouette with a 2px gap. Do not display floating completion messages for checkbox groups or all found pieces; preserve accessible fieldset legends and packing-list counts. Use regular-weight part labels; the tabletop is T1 in a compact padded label, identical screws share B and cams share D in camera-facing captions below their hardware, legs share L, and the included screwdriver is S1. Include shared references and quantities in the packing list and fieldset legends. Preserve unique checkbox IDs/values and accessible instance names (for example, “Screw B, 1 of 4”); internal instance numbers still determine assembly order and pairings.

- Preserve selectable label text outside manipulation. Suppress selection only while dragging/rotating the scene. Maintain keyboard-visible focus, focus transfer after navigation, native required-checkbox validation, and reduced-motion fallbacks.

- Preserve Chrome HTML-in-canvas rendering rather than replacing native controls with drawn imitations. Do not mutate drawable DOM snapshots inside paint; prepare inert/hidden state before paint. Keep label text in drawable snapshots; composite working checkbox surfaces transparently instead of hiding their text with CSS. Keep the non-native overlay fallback working.

## Camera, layout, and magnification

- Keep magnification opt-in with a toggle covering the entire drawing. Preserve clicks through the lens, coalesce pointer paints, and avoid moving the lens to stale mouse focus.

- Keep the magnifier centered under the pointer, with its enlarged lens and 3× magnification. Place the Magnifier, Part labels, and Check all/Uncheck all checkboxes at the bottom-left in that order. Use icons on narrow drawing panels while retaining screen-reader labels, mixed-state semantics, and keyboard focus; toggling labels must never change the scene's framing.

- Fit the drawing and primary controls to laptop viewports. Use container queries for panel layouts, keep controls accessible on narrow screens, and avoid fixed oversized canvases. Keep Previous/Next in a right-aligned, viewport-fixed bar outside the main container, with safe-area and page-space allowances. The duplicate inventory assembly buttons are hidden for now; retain the drawing’s Assemble control.

- Keep the tabletop lower-left, legs to its right, and hardware above, leaving clearance for assembly from the inventory view. Keep one scale from step one through the full assembly and reversal, including the automatic camera turns; never pull back and zoom in between stages. Hold translation steady through the flip, screw fitting, cam insertion, and all four leg placements. Recenter only during deliberate rotation/final presentation, viewport changes, or explicit user rotation/zoom. Keep geometry and framing deterministic when scrubbing or reversing. Keep the second leg pair's curved outside approach clear of the attached first pair.

## Instruction style

- Follow an IKEA-inspired instruction-sheet style: illustrations, part references, quantities, and concise action steps. Use “Screws” in user-facing copy for the cam connector fasteners; avoid filler such as “on the floor.” Preserve descriptive accessible names and keyboard help.
