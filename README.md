# Furniture Lab — TIGERTASS & HYLLBJÖRN

An interactive furniture assembly experiment built with HTML, CSS, and JavaScript. Assemble **TIGERTASS** (Swedish: “tiger paw”), a small table, or **HYLLBJÖRN** (Swedish: “shelf bear”), a BILLY-style bookcase — both with real HTML controls rendered into a canvas. Use the furniture picker to swap which product owns the main assembly view.

[Try the demo](https://notikea.netlify.app/)

![TIGERTASS with checked pieces, followed by the tabletop flipping and screws being fitted](assets/assembly-preview.gif)

## Installation

For local development, install **Node.js 26 or newer** with npm, then:

```sh
git clone https://github.com/nickytonline/furniture-lab.git
cd furniture-lab
npm ci
npm start
```

Open [localhost:3000](http://localhost:3000). Stop the server with Ctrl+C.

If you use nvm, run `nvm install` in the repository to select Node 26 from `.nvmrc`.

There is no build step, Docker setup, or API key. `npm start` uses Vercel's `serve` as a development-only dependency, with port 3000 explicitly selected. Stop any existing server on that port first; `serve` can choose another port when it is occupied. The browser app has no runtime package dependencies and uses local assets.

You can also open `index.html` directly, or use any static file server without installing npm dependencies.

## Browser support

Use a Google Chrome version with HTML-in-canvas support to try native controls inside the canvas. The app detects `drawElementImage()` and `requestPaint()`; if needed and available in your Chrome version, enable `chrome://flags/#canvas-draw-element` and relaunch.

When those APIs are unavailable, the demo shows a support notice and uses transformed HTML overlays. The drawing and guided steps remain available. Native canvas behavior depends on experimental browser support; see the [Chrome HTML-in-canvas documentation](https://developer.chrome.com/docs/web-platform/html-in-canvas/2d).

The optional Chrome Translator API enhances the furniture-name translation. The authored English meaning works without it; a language-pack download may require clicking the title.

## Using the demo

Choose **TIGERTASS** (side table) or **HYLLBJÖRN** (bookcase) from the furniture menu. Each product keeps its own checklist and saved progress (`?furniture=hyllbjorn` opens the bookcase).

### TIGERTASS

1. Check all **14 pieces**: one tabletop, four screws, four legs, four cam locks, and an included screwdriver.
2. Select **Next step** to fit the screws, prepare the legs, then fit and tighten them. Native form validation checks the inventory; later steps follow actual assembly progress.
3. Use the drawing’s **Assemble** control to play the full sequence directly, or scrub the progress control to inspect the motion and reverse it.

Drag to rotate, or use the rotation slider and 45° buttons. With the drawing focused, use Left/Right, Shift for larger turns, and Home to reset. Tab through the real controls and press Space to check parts. Green outlines indicate checked pieces; blue indicates hover or keyboard focus.

**Magnifier**, **Part labels**, and **Check all / Uncheck all** are at the drawing’s bottom-left. Magnification is opt-in; Escape dismisses it. Hiding labels preserves accessible names, controls, and outlines. Reduced-motion settings skip spatial transitions.

The default sequence secures the first two legs individually, then fits both remaining legs before rotating to tighten their cams. **Compare assembly order** switches to `?sequence=together`, which fits all legs before tightening. Each sequence keeps its own saved progress.

Every visit starts unchecked. **Resume saved progress** restores localStorage explicitly; **Reset** has Undo. Inventory verification is separate from optional checks during assembly, and fitting pieces never checks them automatically.

### HYLLBJÖRN

1. Check the boards and hardware from the packing list (sides, top, bottom, fixed shelf, plinth, back, shelves, cams, dowels, pins, fasteners, screwdriver).
2. Follow the five guided steps: prepare boards, build the frame, fit the back, then add adjustable shelves.
3. Use **Assemble** or the scrubber to preview the reversible sequence.

Wall tip-over restraints from the paper manual are omitted from the interactive sequence. This is an illustrative bookcase assembly, not a product-specific manual or physical simulation.

TIGERTASS remains an illustrative cam-lock table mechanism, not a product-specific assembly manual.

## Tests

```sh
npm test
```

The dependency-free Node suite exercises the actual renderer and controller through a DOM/canvas harness. It covers geometry, assembly, camera framing, inventory, interaction, navigation, and title translation. It does not replace native browser or screen-reader testing. See [CONTRIBUTING.md](CONTRIBUTING.md) for focused tests and browser checks.

## Contributing and building more demos

Read [CONTRIBUTING.md](CONTRIBUTING.md) for the source map and contribution workflow. [AGENTS.md](AGENTS.md) points coding agents to the relevant project instructions.

The repository includes a [furniture-assembly skill](skills/furniture-assembly/SKILL.md) for planning parts, rigid assembly motion, accessible controls, and reversible playback. Ask your agent to read that file when creating or extending a demo, for example:

> Read skills/furniture-assembly/SKILL.md and use it to add a stool assembly demo, preserving TIGERTASS and its saved progress.

The skill is guidance; the current table is not a generic furniture engine.

## Credits and license

Inspired by [HTML-in-canvas form scenes](https://html-in-canvas.page/form-scenes/) and IKEA instruction sheets. Independent experiment; not affiliated with IKEA.

[MIT](LICENSE) © 2026 Nick Taylor.
