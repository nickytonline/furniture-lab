# Working in furniture-lab

- Keep this a buildless HTML, CSS, and JavaScript demo. Avoid new runtime dependencies unless needed for the requested feature.
- Preserve the real HTML controls drawn into the canvas, keyboard navigation, reduced-motion behavior, and the unsupported-browser fallback.
- Keep furniture and tools rigid. Seat fasteners before rotating them, keep drivers aligned with slots, and verify that attached parts remain aligned throughout assembly and reversal.
- Treat the screwdriver as an included inventory piece. Assembly checks off fitted pieces automatically; manual inventory checks remain optional.
- Show green found-piece outlines only in the loose inventory view. Preserve real checkbox semantics without visible checkbox boxes; assembling pieces have no selection styling.
- Keep magnification opt-in with a toggle covering the entire drawing. Preserve clicks through the lens, coalesce pointer paints, and avoid moving the lens to stale mouse focus.
- Fit the drawing and primary controls to laptop viewports. Use container queries for panel layouts, keep controls accessible on narrow screens, and avoid fixed oversized canvases.
- Run `node --test tests/*.test.cjs` for renderer or controller changes. Add focused behavioral regression tests for meaningful geometry or interaction changes.
- Check responsive layouts and native HTML-in-canvas interactions in a supported browser when available. Clearly distinguish geometry/harness checks from browser verification; do not claim screenshots or browser tests that were not run.
- Make small, coherent commits as work is completed, using Conventional Commits such as `feat:`, `fix:`, `test:`, and `docs:`. Preserve unrelated user changes and do not push unless requested.
- Keep README behavior and verification notes consistent with the implementation.
- Follow an IKEA-inspired instruction-sheet style: illustrations, part references, quantities, and concise action steps. Use “Screws” in user-facing copy for the cam connector fasteners; avoid filler such as “on the floor.” Preserve descriptive accessible names and keyboard help.
- Verify step one with native required-checkbox form validation, then wait for Next before pushing history and clearing selection through a view transition. Preserve recorded inventory and Back/Forward behavior. Validate later steps from actual assembly state; no completion checkbox. Only Assemble bypasses the guided prerequisites. The final step is “Tighten the legs.”
