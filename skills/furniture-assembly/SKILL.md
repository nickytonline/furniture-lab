---
name: furniture-assembly
description: Create or extend interactive furniture assembly demos with rigid part motion, reversible playback, and accessible HTML controls in a canvas. Use for planning furniture parts, joints, assembly stages, or their implementation and verification.
---

# Furniture assembly demos

Build a readable assembly sequence from a stable part model. Treat the mechanism as illustrative unless the user explicitly requests engineering accuracy; do not infer dimensions or safety claims from an instruction-sheet aesthetic.

## Establish the part and joint model

Inspect the target repository's instructions, renderer, timing, controller, and tests before editing. In furniture-lab, start with `AGENTS.md` and `CONTRIBUTING.md`, then inspect `scene/model.js`, `assembly-timing.js`, and the relevant behavioral tests for table-specific decisions. Those paths are relative to the repository root, not this skill folder. If using this skill elsewhere, locate the equivalent sources rather than assuming these files exist.

Identify the furniture, included tools, part quantities, joint types, and intended assembly order. Ask only for missing choices that materially affect the build. Preserve the requested scope: extending one demo does not imply adding a gallery, framework, or generic engine.

Default to **tools → hardware → furniture parts** in inventory lists and native checkbox DOM/tab order. Group identical items together; for example, screwdriver, screws, cam locks, tabletop, then legs. Keep this presentation order separate from mechanical assembly order and internal part arrays; changing the checklist must not change joint pairings or saved-state identities.

Give each physical instance a stable ID, separate from its shared visible part reference. Four identical screws may all display B while keeping four checkbox IDs, accessible instance names, and joint associations. Define coordinate axes, dimensions, local attachment points, and parent-child transforms before animating. Do not reorder saved-state arrays to change tab order or visible layout.

For a new furniture demo, isolate its storage keys and state schema. Preserve existing demos and saves unless replacement was requested. For a changed schema, validate restored data and migrate or reject incompatible saves explicitly.

## Author reversible assembly motion

Define stage landmarks and timing in one shared source. Derive poses from progress instead of incrementally accumulating transforms, so scrubbing and reversal reproduce the same geometry. Keep inventory verification, optional user checks, and mechanical completion as separate state.

Describe each joint as an approach, seat, engage, drive, and withdraw sequence where applicable:

- Seat a fastener before rotating it. Align the tool with the slot or drive axis and rotate only while engaged.
- Keep attached parts rigid in the same local transform hierarchy. Tightening a cam should not spin the leg it locks.
- Check entire swept volumes against neighboring pieces, the work surface, and the floor. A clear centerline does not prove that the part fits.
- Prefer low, eased paths with overlapping movement when clearance permits. Use deliberate clearance moves where needed, not intersections hidden by fades.
- Keep the tool's visibility consistent with its physical task, including when reversing between stages.

Choose pacing for the new furniture and its actions; TIGERTASS's four-leg order and three-second placements are local constraints, not universal defaults.

Fit a conservative envelope of the full sequence so ordinary part movement does not pump the camera scale. Separate deliberate presentation turns from automatic fitting. Check intermediate states and both directions, not only the assembled endpoint.

## Keep the controls real

Use native HTML inputs, labels, fieldsets, and validation for inventory and navigation. Give repeated pieces descriptive accessible names. Keep focus/hover styling distinct from checked state, and preserve control geometry and names when label text is hidden. Assembly completion must not silently check inventory items.

When using HTML-in-canvas, prepare drawable DOM state outside paint callbacks; changing snapshots during paint can invalidate rendering. Keep the overlay fallback usable. Verify the browser's native hit testing separately from geometry picking in a harness.

Keep keyboard navigation, focus transfer after guided steps, reduced-motion behavior, and history restoration coherent. Announce action changes rather than every animation frame. Use concise instruction steps, shared part references, quantities, and diagrams. Fit the drawing and primary controls to laptop and narrow viewports without obscuring focused content.

## Verify the result

Use the project's existing test harness and commands. In furniture-lab, run `npm test` or `node --test tests/*.test.cjs`. Add focused behavioral coverage for new geometry or interaction: joint alignment, whole-part clearance across sampled motion, deterministic reverse poses, framing, prerequisite validation, and save isolation or migration.

Use a supported browser to inspect full forward/reverse playback, part and label picking, Tab/Space, hidden labels, guided navigation/history, and responsive framing. Check reduced motion and the fallback too. Report which results came from tests and which came from a real browser, including any checks that could not be run.

Update the demo's usage and behavior documentation. Summarize the added furniture or changed sequence, meaningful checks, and remaining limitations. Creating a demo does not authorize publishing or deploying it.
