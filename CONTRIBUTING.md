# Contributing

Small fixes, clearer instructions, and new furniture experiments are welcome. For a substantial new demo or architecture change, open an issue to discuss the scope first.

## Local development

Follow the [README setup](README.md#installation), then run:

```sh
npm start
npm test
```

The server runs at [localhost:3000](http://localhost:3000). No build step is needed; edit the files and reload. Keep new dependencies development-only unless a feature needs a browser runtime dependency.

## Source map

| Location | Responsibility |
| --- | --- |
| `index.html` | Main demo, forms, real checkboxes, packing list, and guided instructions |
| `table.html` | Compatibility redirect |
| `assembly-timing.js` | Shared phase landmarks, leg/cam schedules, easing, and playback timelines |
| `scene.js` | Scene lifecycle, public state updates, and depth-ordered painting |
| `scene/` | Math, dimensions, geometry, poses, camera, native HTML surfaces, and effects |
| `table.js` | Application state and controller composition |
| `table/` | Saved-state validation, reset/undo, navigation, history, playback, views, and interactions |
| `name.js` | Swedish/English title animation and optional Chrome Translator integration |
| `styles.css`, `tokens.css` | Responsive layout and shared visual tokens |
| `tests/` | Behavioral suites and the shared DOM/canvas harness |

Scripts load in the deferred order in `index.html`, share `window.Flatpack`, and retain the `window.TableScene` API. Keep classic scripts so direct `file://` use continues to work. The harness loads scripts in page order.

The [furniture-assembly skill](skills/furniture-assembly/SKILL.md) captures the reusable workflow. Before changing TIGERTASS, inspect `scene/model.js` for dimensions and joint mappings, `assembly-timing.js` for order and pacing, and the relevant behavioral tests. Keep table-specific choices local to TIGERTASS.

## Testing changes

Run the complete suite for renderer or controller changes:

```sh
npm test
```

Run a focused suite while iterating, for example:

```sh
node --test tests/navigation.test.cjs
```

Add focused behavioral regression coverage for meaningful changes to geometry or interaction. Check observable behavior: attachment alignment, full-volume clearance, deterministic reversal, native validation, and saved-state compatibility. Avoid tests that only repeat implementation details.

For rendering or interaction changes, also check in a supporting Chrome browser:

- Laptop and narrow layouts (for example, 1440 × 806 and 500 × 806), without clipping or horizontal overflow.
- Tab/Space on all 14 controls with labels shown and hidden; piece and caption clicks; visible focus; magnifier click-through.
- Incomplete inventory validation, Next, Previous, Back/Forward, reset/undo, and explicit resume.
- Full assembly and reverse scrubbing in both sequence modes, including driver contact, attached parts, and stable framing.
- Reduced motion and the overlay fallback in a browser without the native API.

Record the browser version, viewport, and checks actually run. Harness results do not verify browser painting, native hit testing, or screen-reader output. If browser testing is unavailable, say so.

Previous documentation records native Chrome 158 checks on November 30, 2026 at laptop and narrow sizes, including hidden-label Tab/Space, guided focus/history, automatic assembly, reversal, and fallback navigation. These are historical observations, not a fresh verification of later changes. No screen-reader session was recorded.

## Pull requests

Keep changes focused and explain what changed, why, and how it was tested. Update the README when user-visible behavior changes. Use small [Conventional Commits](https://www.conventionalcommits.org/), such as `fix: preserve cam alignment during reversal` or `docs: clarify browser setup`.

Match the existing formatting; `.prettierrc.json` contains the project settings (the existing source was formatted with Prettier 3.7.4). Avoid unrelated reformatting.

For a fork deployed at a new URL, update the canonical, Open Graph, and Twitter image URLs in `index.html`. Keep the preview image consistent with the demo.
