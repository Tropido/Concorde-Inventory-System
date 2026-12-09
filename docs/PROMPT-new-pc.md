# Concorde Stock — new PC setup, phone camera, cut wizard

> **Update (09/12/2026):** read `docs/PROMPT-iphone-first.md` too. It replaces Parts 1 and 2 below (light setup with no caches, reconnecting Supabase / Graphify / Vercel / GitHub, iPhone camera first) and adds iPhone rules to Parts 3 and 4. Where the two files disagree, `PROMPT-iphone-first.md` wins.

You are picking up Concorde Stock on a new Windows PC. Read CLAUDE.md, docs/BLUEPRINT.md and docs/DESIGN.md first. Work in 4 parts, in order. Stop for my approval where it says STOP. Commit after each part with a clear message.

Out of scope: rewriting in Rust or any other stack, offline queue, kits, API v1. Do not refactor unrelated code.

---

## Part 1 — Audit and set up this PC

The folder was copied from my old PC (Windows user `C:\Users\CEO`, now `C:\Users\Yassine`). `node_modules`, `.next` and `tsconfig.tsbuildinfo` came with it and may be stale or built for the old machine.

1. Check what is installed: `node -v`, `npm -v`, `git`, `python`, `uv`, `ffmpeg`. Node must be 24 LTS (at least 22.18): `npm test` runs `.ts` files directly with `node --test`, and the scripts use `--env-file`. Install what is missing (winget is fine). Tell me before installing anything system-wide.
2. Clean reinstall: delete `node_modules`, `.next` and `tsconfig.tsbuildinfo`, then `npm ci`. Confirm `npx supabase --version` is 2.119.0 (CLAUDE.md: v3 targets the local stack).
3. Check `.env.local` has the 4 keys listed in `.env.example`. Do not print secret values. Prove the remote database connects: `npm run db:query -- "select count(*) from public.unit"`.
4. Guide tooling: `scripts/guides.mjs` loads Playwright from `../../Concorde Events/node_modules/playwright` (another project) or `PLAYWRIGHT_PATH`. Check `scripts/walkthrough.mjs` too. Make this project self-contained: add `playwright` as a devDependency, run `npx playwright install chromium`, remove the cross-project path. `ffmpeg` must be on PATH for the video.
5. Graphify: `graphify-out/.graphify_python` points to `C:\Users\CEO\AppData\Roaming\uv\tools\graphifyy\...`, which no longer exists. Install `uv`, then graphify (PyPI package `graphifyy`) as a uv tool, plus its Claude Code integration as its README describes. Rebuild the graph so `graphify-out/` is current.
6. Agent skills: `.claude/skills` and `.agents/skills` already contain `design-taste-frontend` (Leonxlnx/taste-skill) and `web-design-guidelines` (vercel-labs/agent-skills), pinned in `skills-lock.json`. Check they load in Claude Code. Reinstall from those sources at the pinned commits if they do not.
7. Search CLAUDE.md, AGENTS.md, `.claude/` and `docs/` for any MCP server or plugin this project expects. List the ones I need to log in to.
8. Run `npm run typecheck && npm test && npm run build`, then `npm run dev` and open `/fr/dashboard` and `/fr/w`.

Deliver a short report: what was missing, what you installed, what still needs me, and any bugs you found while auditing (file:line).

**STOP for my approval.**

---

## Part 2 — Make the phone camera actually scan

Symptom: on my phone, `/fr/w/scan` only shows the dark placeholder viewfinder. The live camera never appears.

Causes already visible in `components/scanner.tsx`:

- `getUserMedia` only exists in a secure context (HTTPS or localhost). Opening the dev server from a phone at `http://192.168.x.x:3000` leaves `navigator.mediaDevices` undefined, so the camera is silently set to "off".
- Decoding only uses the native `BarcodeDetector`. Safari on iPhone, Firefox and some Android WebViews do not have it, so the camera is set to "off" again.
- When the camera is off, the viewfinder is a button that goes to `/w/scan/ok`. It looks like a camera but is a demo link.
- Errors are swallowed: permission denied, no camera and camera busy all look the same.

Do:

1. **HTTPS on the phone.** Add a way to open the dev server on a phone over real HTTPS. A tunnel (for example a Cloudflare quick tunnel) is the most reliable. A self-signed `next dev --experimental-https -H 0.0.0.0` is the alternative. Add an npm script and document the steps in README. Also confirm scanning works on the deployed HTTPS URL.
2. **Decoding on every phone.** Keep native `BarcodeDetector` when present. Otherwise fall back to a WASM decoder (for example the `barcode-detector` polyfill built on zxing-wasm). Self-host the `.wasm` file: no CDN at runtime. Read QR codes, plus Code 128 only if some labels use it. Load the decoder lazily, only on scan screens.
3. **Camera handling.** Use the rear camera at a sensible resolution (ideal 1280×720, continuous focus where supported). Wait for `loadedmetadata` before decoding. Decode from a canvas crop of the aiming square. Pause decoding while a scan is saving. Stop the stream when the page is hidden or the route changes, and restart it on return. Only show the torch button when the track supports torch. Add a camera switch button when the phone has several cameras.
4. **Clear states**, with text in `messages/fr.json` and `ar.json`: asking permission, permission denied (with how to re-allow it in Chrome and Safari), no camera, camera busy, not on HTTPS, no decoder available (use the gun or type the code). Remove the fake viewfinder link. When the camera is off, the square shows the reason and the Type / gun options.
5. **Keep everything that works:** the gun keyboard-wedge listener, typed codes, the 3-second de-duplication, put-away / pick / dispatch / return modes, and `feedback()`.
6. Move pure logic (camera state machine, code extraction) into `lib/` with node tests. Then give me an exact checklist to test on a real Android phone (Chrome) and an iPhone (Safari).

---

## Part 3 — Cut wizard: mark the fracture, choose where to cut

Today (`components/cut-wizard.tsx` + `lib/cut.ts`) the worker types one child size and a quantity, and the app packs pieces row by row on its own. The worker cannot say where the piece is broken or where the blade goes.

Redesign the flow so that a worker on a phone can:

1. **See the piece to scale** (L × W in mm). Optionally take a photo of the piece and use it as the backdrop, aligned to the outline.
2. **Mark the damage.** Draw the crack or fracture with a finger (freehand line or tapped points), or pick a quick preset: broken corner, chipped edge, crack across, hole. A safety margin goes around it, with a default per material (for example glass 30 mm, wood 10 mm), editable. The marked zone is unusable.
3. **Place the cuts the way they are really made:** straight guillotine cuts running edge to edge of the current piece, horizontal or vertical. Tap an edge to add a cut, drag its handle to move it (snap to 5 mm), or type the exact position in mm. Blade kerf is a setting per material (wood about 3 mm, glass about 0). Undo and redo.
4. **Auto-plan button.** It proposes guillotine cuts that avoid the damage zone and keep the most usable area, preferring the sizes of existing item types of the same material (largest first). The worker can adjust the result.
5. **Assign every resulting rectangle:** child (item type + grade), stored offcut, or waste. Rectangles that touch the damage zone default to waste. Several child item types are allowed in one cut.
6. **Live summary:** number of pieces, usable m², waste m². After saving, the existing label printing flow prints the new labels.
7. **Save the plan.** New migration: store the plan as jsonb (damage geometry, margin, cuts, kerf, rectangle assignments, photo path) on the cut movement or a transformation record. Extend `cut_unit` (keep the current callers working or migrate them). RLS and grants as CLAUDE.md requires. Show the plan drawing on the unit page of the parent and of each child (family tree).
8. **Pure geometry in `lib/cut.ts`:** guillotine splitting, kerf, intersection with the damage zone, auto-plan. Node tests for all of it, plus transformation lineage tests (required by CLAUDE.md).
9. **Phone UX:** handles at least 48 px, pinch-zoom and pan on the plan, usable with one hand. The plan SVG stays `dir="ltr"` inside RTL pages. Every string goes in `messages/fr.json` and `ar.json`.

First, show me the plan: the screen flow step by step, the data shape you will store, and the migration.

**STOP for my approval before writing Part 3 code.**

---

## Part 4 — Wrap up

Run `npm run typecheck`, `npm test`, `npm run build`, and `scripts/walkthrough.mjs` (the end-to-end check). Update the "Status" section of CLAUDE.md, the README (new PC setup and phone HTTPS steps) and docs/BLUEPRINT.md (new cut flow). Rebuild the worker guide with `scripts/guides.mjs`, since the scan and cut screens changed.
