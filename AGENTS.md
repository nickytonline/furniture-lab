# Working in furniture-lab

## Start here

- [README.md](README.md): installation, running the demo, controls, and browser support.
- [CONTRIBUTING.md](CONTRIBUTING.md): source map, tests, browser checks, and contribution workflow.
- [TIGERTASS constraints](docs/tigertass.md): assembly, inventory, native rendering, camera, and accessibility invariants. Read the relevant sections before changing the existing demo.
- [Furniture assembly skill](skills/furniture-assembly/SKILL.md): workflow for creating or extending furniture demos. Table-specific geometry and pacing are not universal requirements.

## Working rules

- Keep the demo buildless: plain HTML, CSS, and classic JavaScript. Avoid browser runtime dependencies unless the requested feature needs them. npm tooling is development-only.
- Preserve real HTML controls, keyboard navigation, reduced motion, and the overlay fallback. Preserve stable part identities and saved-state compatibility.
- Run `npm test` (or `node --test tests/*.test.cjs`) for renderer/controller changes. Add focused behavioral regressions for meaningful geometry or interaction changes.
- Follow the browser checks in CONTRIBUTING.md when changing rendering or interactions. Distinguish harness evidence from actual browser verification.
- Keep behavior docs consistent with the implementation. Historical handoffs in Git history are not current instructions.
- Preserve unrelated user changes. Make small Conventional Commits (`feat:`, `fix:`, `test:`, `docs:`, `chore:`); do not push unless requested.
