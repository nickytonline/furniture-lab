# Working in furniture-lab

Current implementation context and environment caveats: [handoff-2026-11-28.md](handoff-2026-11-28.md). It supersedes the November 27 handoff.

- Keep this a buildless HTML, CSS, and JavaScript demo. Avoid new runtime dependencies unless needed for the requested feature.
- Preserve the real HTML controls drawn into the canvas, keyboard navigation, reduced-motion behavior, and the unsupported-browser fallback.
- Keep furniture and tools rigid. Seat fasteners before rotating them, keep drivers aligned with slots, and verify that attached parts remain aligned throughout assembly and reversal.
- Use low, natural clearance paths with eased, overlapping movements. Never shorten a route by passing through another piece. Validate the full cam bodies and leg volumes, not just their centers. Keep three seconds per leg unless the user changes the pacing.
- Assemble in L1, L2, L3, L4 order. L1 goes to the top/back corner and L2 to its former spot. Within the second pair, L3 goes first into the former L4 corner and L4 takes the former L3 corner. Keep each numbered screw/cam attached to its matching leg.
- Treat the screwdriver as an included inventory piece. Assembly checks off fitted pieces automatically; manual inventory checks remain optional.
- Show the screwdriver before assembly and only rotate it while engaged with hardware. Fade it out between cam passes and after the last cam; never restore its inventory pose during the camera turn.
- Allow green checked/found-piece outlines in every view, including assembly and reversal. Keep focus and hover separate: only the currently keyboard-focused piece gets a dark-blue outer ring, and the hovered interactive piece gets a thinner blue outer ring. Neither replaces the green checked outline. Preserve checked inventory state and real checkbox semantics without visible checkbox boxes; inventory edits remain limited to step one.
- Found outlines must follow each piece's exact silhouette with a 2px gap. Do not display floating completion messages for checkbox groups or all found pieces; preserve accessible fieldset legends and packing-list counts. Use regular-weight part labels; screws B1–B4 sit below their hardware, legs are L1–L4, cams D1–D4.
- Keep magnification opt-in with a toggle covering the entire drawing. Preserve clicks through the lens, coalesce pointer paints, and avoid moving the lens to stale mouse focus.
- Keep the magnifier centered under the pointer, with its enlarged lens and 3× magnification. Place Part labels and Magnifier toggles at the bottom-left; toggling labels must never change the scene's framing.
- Fit the drawing and primary controls to laptop viewports. Use container queries for panel layouts, keep controls accessible on narrow screens, and avoid fixed oversized canvases.
- Do not refit the camera to every moving piece. Hold scale and translation steady during screw fitting, cam insertion, and leg placement. Reserve reframing for the opening/closing presentation, deliberate rotation, viewport changes, and explicit user zoom. Keep geometry and framing deterministic when scrubbing or reversing.
- Preserve selectable label text outside manipulation. Suppress selection only while dragging/rotating the scene. Maintain keyboard-visible focus, focus transfer after navigation, native required-checkbox validation, and reduced-motion fallbacks.
- Preserve Chrome HTML-in-canvas rendering rather than replacing native controls with drawn imitations. Do not mutate drawable DOM snapshots inside paint; prepare inert/hidden state before paint. Keep the non-native overlay fallback working.
- Run `node --test tests/*.test.cjs` for renderer or controller changes. Add focused behavioral regression tests for meaningful geometry or interaction changes.
- Check responsive layouts and native HTML-in-canvas interactions in a supported browser when available. Clearly distinguish geometry/harness checks from browser verification; do not claim screenshots or browser tests that were not run.
- Make small, coherent commits as work is completed, using Conventional Commits such as `feat:`, `fix:`, `test:`, and `docs:`. Preserve unrelated user changes and do not push unless requested.
- Keep README behavior and verification notes consistent with the implementation.
- Follow an IKEA-inspired instruction-sheet style: illustrations, part references, quantities, and concise action steps. Use “Screws” in user-facing copy for the cam connector fasteners; avoid filler such as “on the floor.” Preserve descriptive accessible names and keyboard help.
- Verify step one with native required-checkbox form validation, then wait for Next before pushing history and crossfading the instructions while retaining checked pieces and their green outlines. Preserve recorded inventory and Back/Forward behavior. Validate later steps from actual assembly state; no completion checkbox. Only Assemble bypasses the guided prerequisites. The final step is “Tighten the legs.”
