# DUCT WORX

Read [`DUCT WORX.md`](DUCT%20WORX.md) before doing anything. It is the brief: decisions, screens, phases, tests and how to work with the owner.

- [`prototype.html`](prototype.html) is the tested one-page version. Port its code; do not rewrite the math.
- Always write the name **DUCT WORX**. Repo and package: `duct-worx`. Project files: `.ductworx`.
- The owner knows ductwork and sheet metal, not web development. Use plain words and exact click steps.
- One phase at a time. After each, update the live site, say what to try, and wait for his answer.
- Ask before making anything public or adding anything that costs money.

## Status

All four phases are built (2D, saving, rooms, heights, 3D, extra fittings, bend allowance, sheet layout, floor plan picture, job PDF with 3D view, CSV, offline install, backups screen, keyboard controls, help page). The owner tried the live site and said it all works (2026-12-29).

Phase 1 went ahead on the prototype's defaults (24 ga, 0.5" seam, 1" end, plain-type name, github.io address). Questions 2 to 5 at the end of the brief are still open.

## Working on it

- `npm test` (unit, includes comparison with the prototype), `npm run build`, `npm run e2e -- --trace off` (needs a build first).
- `src/core/` plain TypeScript, no React or browser calls. `src/storage/` all saving. `src/ui/` screens.
- Pushing to `main` runs `.github/workflows/site.yml`: tests, then publish to GitHub Pages.
- `offline.ts` writes `sw.js` at build time. A new file in `public/` must be added to its `SHELL` list to work without internet.
