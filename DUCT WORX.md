# DUCT WORX: build brief for Claude Code

DUCT WORX is a website for laying out ductwork in a building, sizing it, and cutting the sheet metal fittings. You draw the building and ducts in 2D, look at the same job in 3D, and print shop drawings or send patterns to a laser.

The name is always written **DUCT WORX**, two words, capitals. Use `duct-worx` for the repo and package, and `.ductworx` for project files.

## What is in this folder

- `DUCT WORX.md`: this brief.
- `prototype.html`: a working one-page version. It holds duct sizing, airflow, fitting patterns, PDF and DXF code that has already been tested. **Port that code. Do not rewrite the math from scratch.**

## How to work with the owner

- He knows ductwork and sheet metal, not web development. Explain choices in plain words and give exact steps for anything he must click.
- Build one phase at a time, in the order below. After each phase, update the live site, say what to try, and wait for his answer.
- Ask before creating the GitHub repo, making it public, or adding anything that costs money.
- First session: read this file and `prototype.html`, create a short `CLAUDE.md` that points here, then ask the questions at the end of this file.

## Main decisions

| Topic | Decision |
|---|---|
| Type of app | Static website. No server, accounts or database in version 1. Projects stay on the user's computer. |
| Tools | Vite, React, TypeScript (strict). Three.js through React Three Fiber for 3D. SVG for the 2D plan. Zustand for state. Vitest and Playwright for tests. |
| Hosting | GitHub Pages, updated by GitHub Actions on every push to `main` after tests pass. |
| Outside services | None while running. Bundle fonts and libraries, with no CDN or analytics, so only the site's own address has to be allowed through a firewall. |
| Offline | Installable, and works without internet after the first visit. |
| Units | Feet for the building, inches for duct, CFM for air, °C for temperature. Show inches to the nearest 1/16. Store plain numbers in these units. |

**Hosting note.** On a free GitHub account, Pages needs a public repo, so anyone could read the code. A private repo needs a paid GitHub plan. Either way the site itself is public, but projects are never uploaded to it. Set Vite's `base` to the repo name unless a custom domain is used.

## Screens

### 1. Landing page

- The DUCT WORX name and two large choices: **New project** and **Open existing project**.
- **Recent projects**: name, last changed, building size and a small plan picture. Each can be opened, renamed, duplicated or removed from the list.
- **Upload a project** by button or by dropping a file on the page.
- **Connect a folder**, or the connected folder's name and status.
- **Try the example shop**, a finished sample job.
- Keep it a working start screen. No marketing page, slogans or stock photos.

### 2. New project

One short form: project name, customer or site (optional), building length, width and wall height, round or rectangular duct, and where to save. Everything except the name has a sensible default. It opens straight into the workspace.

### 3. Workspace (full screen)

The drawing fills the window. Page scrolling is off.

- **Top bar:** back to projects, project name (click to rename), save status, undo, redo, **2D | 3D** switch, Save, and Export.
- **Left:** a slim tool bar with Select, Room, Wall opening, Duct, Outlet, Makeup unit, Exhaust fan and Measure.
- **Right:** a panel for whatever is selected. With nothing selected it shows building and duct settings. It can be collapsed.
- **Bottom:** makeup air, exhaust, duct length, worst pressure, and a count of problems. Clicking a problem selects and zooms to it.
- **Full screen** button that hides the browser as well.
- **Fittings** and **Materials** open as full views from the top bar, as in the prototype.

**2D mode**
- Pan, wheel and pinch zoom, zoom to fit, grid, and snap to 6 inches (adjustable, can be turned off).
- Type an exact length while drawing a duct or room.
- Everything the prototype does: stretch connected duct when something moves, click a fitting to open its drawing, flag unconnected parts.
- Upload a floor plan image or PDF page as a background, and set its scale by clicking two points and typing the distance.

**3D mode**
- Same project, same selection, no separate copy of the data. A change in one mode shows in the other at once.
- Floor, see-through walls, rooms at their real heights, and ducts at true size and elevation with real elbows, transitions and branches.
- Orbit, pan, zoom, and preset views: top, front, side and corner.
- Clicking a part selects it and opens the same right panel. Elevation, size and shape can be edited there.
- Version 1 does not need drawing new duct in 3D.
- Switches for walls, rooms, labels and airflow direction.

### Rooms

Rooms were only labelled boxes in the prototype. Make them real:

- Name, length, width, ceiling height and use (shop, wash bay, office, storage, paint, other).
- Position by dragging or typing. Resize by handles or typing. Rooms snap to walls and to each other.
- Area and volume are calculated.
- Target airflow can be typed as CFM, or as air changes per hour: `CFM = area × ceiling height × air changes / 60`.
- Show target against what the outlets in the room supply, and flag rooms that are short.
- Do not fill in air change rates as if they were code requirements. The user types the rate, or picks a value marked "starting point, confirm locally".

### Vertical layout

This is new. The prototype was flat.

- Each duct has an elevation, measured to its centre and defaulting to a project setting.
- Outlets have a height, and the drop from the duct is added automatically. Risers join ducts at different heights.
- Drops and risers count in duct length, pressure, fittings, weight and materials.
- Warn when a duct goes above the ceiling or wall height, or when two ducts collide.

## Saving

Losing work is the worst thing this app can do. Build this carefully.

1. **Automatic recovery.** Every change is saved in the browser (IndexedDB) within a second, so a crash or closed tab loses nothing.
2. **Connected folder.** The user picks a folder once and projects save there as real files, automatically and with the Save button.
3. **Download and upload.** Always available in every browser.

Folder details:

- Use the File System Access API (`showDirectoryPicker`, mode `readwrite`). As of December 2026 it works in Chrome and Edge, but not Firefox or Safari. Check for the feature. Where it is missing, hide the folder option, explain why in one line, and use download and upload.
- Keep the folder handle in IndexedDB. The browser may ask for permission again on a later visit, so show a "Reconnect folder" button. Ask only after a click.
- One file per project: `Project name.ductworx`. List all project files in the folder on the landing page.
- `createWritable` replaces the file only when it is closed. Always close it, then read the file back and confirm it parses before showing "Saved".
- Before overwriting, check whether the file changed since it was opened, for example through Dropbox or another computer. If it did, offer to keep both. Never overwrite silently.
- Keep the last 10 versions in a `DUCT WORX backups` subfolder, with a Restore screen.
- Save status always says exactly what is true: "Saved to folder", "Saved in this browser only", "Not saved".
- Warn before closing if the newest change is not in the folder and one is connected.

### Project file

Readable JSON with a version number:

```json
{
  "app": "DUCT WORX",
  "version": 1,
  "id": "uuid",
  "name": "New shop",
  "customer": "",
  "created": "2026-12-29T19:00:00Z",
  "modified": "2026-12-29T19:00:00Z",
  "settings": {
    "length": 94, "width": 50, "wallHeight": 16,
    "shape": "rect", "maxDuctHeight": 14, "friction": 0.05, "maxVelocity": 1200,
    "ductElevation": 13, "gauge": 24, "seam": 0.5, "end": 1,
    "outsideTemp": -35, "supplyTemp": 18
  },
  "rooms": [], "openings": [], "ducts": [], "items": [],
  "fittingOverrides": {}, "extraFittings": [], "background": null
}
```

- Every room, duct and item gets a permanent `id`. The prototype used list positions. Replace that.
- Check every file on opening (Zod or similar). A bad file gives a clear message and changes nothing.
- Keep a migration step for each version, so old files always open.
- Also accept the prototype's format: `{set, rooms, ducts, items, shop, fo}`.
- Treat all text in a file as text, never as HTML.

## Code to port from the prototype

Put these in `src/core/` as plain TypeScript with no React and no browser calls, so they can be tested alone.

| Prototype | What it does |
|---|---|
| `size`, `fric`, `eq`, `parse`, `STOCK` | Duct sizing |
| `calc` | Splits duct at joints, walks out from the unit, adds up air, picks fittings, works out pressure and straight lengths |
| `TY` | The nine fitting types: flat pieces, 3D surface, measurements |
| `develop` | Lays a triangulated surface out flat |
| `grow` | Adds seam and end allowances with notched corners |
| `std` | Standard fitting proportions |
| `flat`, `sheet`, `pdf` | Pattern drawing and PDF shop drawings |
| `dxf`, `zip` | Cut files |

Replace `window.claude`, `claude.use("db")` and `claude.use("downloads")`. They only work inside Claude. Downloads become normal browser downloads, and **DXF files save directly**. Use the zip only when saving several at once.

### Formulas

- Friction loss, in. w.g. per 100 ft: `0.109136 × CFM^1.9 / D^5.02` (galvanized steel, sea level, D in inches).
- Round equal of a rectangular duct: `1.30 × (a×b)^0.625 / (a+b)^0.25`.
- Speed: `CFM / area in ft²`. A duct must meet both the friction limit and the speed limit.
- Velocity pressure: `(speed / 4005)²`. The prototype uses a loss of 0.3 for an elbow and 0.6 for the turn into a branch. Keep these in one place and label them as estimates.
- Heating the makeup air: `BTU/h = 1.08 × CFM × temperature rise in °F`.

### Rules that must stay true

- A round and a rectangular section meeting always creates a square to round (or round to square) fitting.
- Fitting lengths come off the straight duct.
- Allowances go outside the finished size. The finished size never changes.
- Bend lines go on a DXF layer called `BEND`, and cut lines on `CUT`. DXF is in inches.
- Airflow loops are flagged, not guessed at silently.

## Fittings and materials

Keep all nine types: square to round, round elbow, square elbow, round reducer, square transition, round branch, square branch, round pipe and square duct. Then add:

- End caps.
- Offset (S) fittings, round and rectangular.
- Square branch on round main, which the prototype leaves to lay out on site.
- Metal thickness and bend allowance. Off by default, with a clear switch and the K-factor shown.
- Fitting pieces arranged on 4×8 and 4×10 ft sheets, with a sheet count and waste.

**Exports:** job PDF (plan, 3D view, materials, one page per fitting), DXF, material list as CSV, and the project file.

## Look and feel

- A professional drafting tool: quiet, dense enough to work in, drawing first.
- White drawing sheet, dark ink, one strong blue for supply duct, brick red for exhaust and problems. Include a dark theme.
- Clear sans-serif type such as Barlow, bundled with the app. Nothing smaller than 13px on screen.
- Plain labels: "Square to round", not "Transition type 3". No jargon without a short explanation.
- Shortcuts: V select, R room, D duct, O outlet, M measure, Tab for 2D/3D while the drawing has focus, Ctrl+S save, Ctrl+Z undo, Delete, Esc. Show them in tooltips.
- Full use on a computer or tablet. On a phone, opening, viewing and small edits are enough.
- Works by keyboard, with visible focus and good contrast.

## Phases

Each phase ends with a working live site.

**Phase 1: Live and safe**
- [ ] Repo, build, tests, GitHub Actions and Pages
- [ ] Core code ported, with tests passing
- [ ] Landing page, new project, recent projects
- [ ] Recovery save, download, upload and connected folder
- [ ] Full screen 2D workspace with everything the prototype does

**Phase 2: Rooms and 3D**
- [ ] Real room settings and airflow targets
- [ ] Elevations, drops and risers
- [ ] 3D mode with shared selection and editing

**Phase 3: Shop quality**
- [ ] Extra fittings, metal thickness and sheet layout
- [ ] Floor plan background with scale
- [ ] Full job PDF with 3D view, and CSV

**Phase 4: Finish**
- [ ] Offline install, backups screen and example job
- [ ] Speed check, keyboard check, short help page

**Not in version 1:** accounts, cloud sync, several people editing at once, prices, and connecting to other CAD programs. Keep saving behind one interface, so cloud storage can be added later without rebuilding.

## Tests that must pass

**Fitting patterns.** With both allowances at 0, blank sizes in inches and total area in square inches:

| Fitting | Inputs | Expected |
|---|---|---|
| Square to round | 20×14 to 14 round, 12 long, 6 bends per corner, 2 pieces | Half 32.49 × 14.20, total area 692.3 |
| Round elbow | 14 round, 90°, 21 radius, 5 pieces | End 43.98 × 5.57, middle 43.98 × 11.14, total area 1469.8 |
| Square elbow | 20×14, 90°, 10 throat | Cheek 30 × 30, heel 47.12 × 14, throat 15.71 × 14, total area 2135.7 |
| Round reducer | 18 to 14, 12 long | 54.07 × 17.72, area 611.5 |
| Square transition | 20×14 to 14×12, 12 long | 20 × 12.04 and 14 × 12.37, total area 731.0 |
| Round branch | 12 on 18, 90°, 6 long | Branch 37.70 × 8.29, hole 12.00 × 13.14 |
| Square branch | 12×12, 12 long, 4 shoe | Cheek 16 × 12, front 12 × 13.66, back 12 × 12, total area 611.9 |

- Except for the round branch, flat area matches the 3D surface area within 0.5% for every type, including random offset sizes.
- 4,000 CFM at 0.08 friction and 1,200 ft/min gives 26" round.
- 4,000 CFM from -35 °C to 18 °C gives about 412,000 BTU/h.
- DXF files open without errors in `ezdxf`, and every cut outline is closed.

**Saving**
- Save, reload and reopen gives an identical project, in both folder and download modes.
- A damaged file, a denied permission, a full disk and a file changed elsewhere each show a clear message and lose nothing.
- Prototype files open correctly.

**Use**
- Smooth panning and orbiting with 300 duct sections and 200 outlets.
- One Playwright run: new project, draw duct, add outlets, switch to 3D, save, reload, export PDF and DXF.

## Safety wording

Show this in Help and on every PDF: sizes are for layout and pricing, and a mechanical contractor or engineer must confirm the final design, gas and code requirements. Beside the pattern exports, say to cut one test piece before a batch.

## Ask the owner first

1. GitHub username, and should the code be public (free) or private (paid plan)?
2. Is the site for his own use, or will other people use it? Is there a web address to use?
3. Usual gauge, and how are the seams joined (Pittsburgh, snap lock, lap, welded)? This sets the default allowances.
4. Which program and machine will read the DXF files?
5. Is there a logo, or should DUCT WORX be set in plain type?
