# Concorde Stock — iPhone first, light PC, reconnect services

Read this together with `docs/PROMPT-new-pc.md`. Where they disagree, **this file wins**. Read CLAUDE.md, docs/BLUEPRINT.md and docs/DESIGN.md first. Stop where it says STOP. Commit after each part.

## Context (new since the first prompt)

- **iPhone first.** The camera and the cut wizard must work on an iPhone (Safari, and the app added to the Home Screen) before anything else. Android comes in a later session: keep the code generic, but test and tune for iPhone now.
- **Keep this PC light.** I formatted this PC to free storage. Install only what is needed to code and test, keep no caches and no heavy downloads. Heavy tooling (Playwright browsers, ffmpeg, guide videos) waits for my future coding PC.
- **This PC is temporary.** I will move to a spare PC later. Everything you set up must be written down so the move is a copy-paste.
- **Services to reconnect:** Claude Code had Supabase, Graphify, Vercel, GitHub and other connectors. The project folder was copied, but the Claude Code settings and logins were lost. I still have all the accounts and will log in when you tell me what to run.

Out of scope: Rust or any rewrite, Android tuning, offline queue, kits, API v1.

---

## Part 1 — Light setup and reconnecting services

Replaces Part 1 of `PROMPT-new-pc.md`.

**Storage rules for this whole session**

- No global npm packages. Use `npx` or project devDependencies.
- After `npm ci`, run `npm cache clean --force`. After any `uv` install, run `uv cache clean`.
- Do not download Playwright browsers. If a script needs a browser, launch the Microsoft Edge already installed on Windows (`chromium.launch({ channel: "msedge" })`).
- Do not install ffmpeg. Video guides wait for the next PC.
- Run `npx next telemetry disable`.
- Add an npm script `clean` that deletes `.next`, `tsconfig.tsbuildinfo` and other build output, and tell me when to run it.
- Before installing anything, tell me its approximate size. At the end of Part 1, report the folder size and what takes the most space.

**Steps**

1. Check `node -v`, `git --version`, `python`, `uv`. Node must be 24 LTS (at least 22.18). Install only what is missing (winget), and ask me first.
2. Delete the copied `node_modules`, `.next` and `tsconfig.tsbuildinfo`. Run `npm ci`, then clean the npm cache. Confirm `npx supabase --version` is 2.119.0.
3. Check `.env.local` has the 4 keys from `.env.example` (do not print values). Prove the database connects: `npm run db:query -- "select count(*) from public.unit"`.
4. Make `scripts/guides.mjs` and `scripts/walkthrough.mjs` self-contained: `playwright` as a devDependency (the package only, no browsers), Edge as the browser, and no more path to the other project `../../Concorde Events`. Do not run the guide video build.
5. **Reconnect services.** For each one, check what is already there, then give me the exact commands to run and the logins to complete. Look up the current official setup for each instead of guessing:
   - **GitHub:** `git remote -v`, then `git status`, and check git can push. Prefer the GitHub CLI login (`gh auth login`) or the GitHub connector for Claude Code.
   - **Supabase:** the Supabase MCP server for Claude Code, scoped to this project's ref (read it from `.env.local`), read-only by default.
   - **Vercel:** the Vercel MCP server for Claude Code, and `npx vercel link` so this folder is linked to the existing Vercel project (no `.vercel` folder was copied). Check the Vercel env vars match `.env.example`.
   - **Graphify:** `uv tool install graphifyy` (then clean the uv cache), its Claude Code integration as its README describes, and a graph rebuild. `graphify-out/.graphify_python` still points to `C:\Users\CEO\...`, so fix that.
   - **Agent skills:** check `design-taste-frontend` and `web-design-guidelines` in `.claude/skills` load. Reinstall from `skills-lock.json` only if they don't.
   - Anything else the project mentions (search CLAUDE.md, AGENTS.md, `.claude/`, `docs/`).
6. Run `npm run typecheck && npm test && npm run build`, then `npm run dev` and open `/fr/w` on the PC.
7. Write `docs/SETUP.md`: every tool, version, install command, login and MCP command used, plus a section "Next coding PC" with the heavy extras left out on purpose (Playwright Chromium, ffmpeg, guide rebuild). This is what I will follow on the spare PC.

Deliver a short report: installed, reconnected, still waiting on me, folder size, bugs found (file:line).

**STOP for my approval.**

---

## Part 2 — iPhone camera that really scans

Replaces Part 2 of `PROMPT-new-pc.md`. Keep its list of causes in `components/scanner.tsx`.

**Open the app on the iPhone over HTTPS, without a self-signed certificate.** iPhones refuse the camera on plain `http://`, and trusting a self-signed certificate on iOS needs a profile install. Use one of these, and add an npm script plus README steps:

- a Cloudflare quick tunnel to `npm run dev`, which gives a real HTTPS link to open in Safari (`cloudflared` is one small file, so ask me before installing it), or
- a Vercel preview deployment of the branch, with zero local storage, for checks that don't need hot reload.

**Make scanning work on iPhone Safari.** Safari has no `BarcodeDetector`, so this path is the main one on iPhone, not a fallback:

1. Use a WASM QR decoder (for example the `barcode-detector` polyfill on zxing-wasm). Self-host the `.wasm` from `public/`, never a CDN at runtime. Load it lazily, only on scan screens. Keep the native `BarcodeDetector` when it exists (Android later).
2. The video element needs `playsInline`, `muted` and `autoPlay`. Call `play()` and handle a rejected promise with a "Tap to start camera" button: iOS sometimes requires a tap.
3. Use `facingMode: { ideal: "environment" }` and `width: { ideal: 1280 }`. Never use `exact` constraints: they fail on some iPhones. Decode a canvas crop of the aiming square, every 200–250 ms, and pause while a scan is saving.
4. iOS stops the camera when the app goes to the background, when the screen locks, or when you switch tabs. Listen to `visibilitychange`, `pagehide` and the track's `ended` event, and restart the camera cleanly on return.
5. iOS Safari has no torch control: hide the torch button unless `getCapabilities().torch` is true.
6. iOS has no `navigator.vibrate`, and Web Audio can be muted by the silent switch. So the **full-screen green or red flash** is the guaranteed feedback on iPhone, plus a beep after the first tap unlocks audio (use `navigator.audioSession` where Safari supports it).
7. Make it work both in Safari and as a Home Screen app (standalone). iOS can ask for camera permission again in standalone mode: show what to do. When permission is denied, explain the iPhone path: Settings › Safari › Camera, or the "aA" menu › Website Settings.
8. Show clear states (fr + ar text): asking permission, denied, no camera, camera busy, not HTTPS, decoder loading or failed. Remove the fake viewfinder link to `/w/scan/ok`.
9. Keep the gun listener (a Bluetooth gun pairs with an iPhone as a keyboard: test that keystrokes arrive while the scan screen is open), typed codes, the 3-second de-duplication, and all scan modes.
10. **Debugging an iPhone from Windows:** there is no Safari Web Inspector without a Mac. Add a tiny on-screen debug panel (camera state, constraints, decoder used, last error), only in development or with `?debug=1`.
11. Move pure logic (state machine, code extraction) to `lib/` with node tests. Give me an exact test checklist for my iPhone: Safari and Home Screen, first permission, permission denied then re-allowed, background and return, screen lock, scanning a printed label, a label on a phone screen, a damaged label, the gun.

---

## Part 3 — Cut wizard on iPhone

Same as Part 3 of `PROMPT-new-pc.md` (mark the fracture, choose where to cut, auto-plan, assign pieces, save the plan, tests), with these iPhone rules:

- Use Pointer Events with `touch-action: none` on the drawing area, so drawing a crack or dragging a cut never scrolls the page.
- Pinch-zoom and pan inside the plan, not Safari's page zoom (block `gesturestart` on the plan area only).
- Number inputs use `inputMode="decimal"` and a 16 px font, so iOS does not zoom in on focus.
- The photo of the piece: `<input type="file" accept="image/*" capture="environment">`. Convert to JPEG and compress to about 200 KB on the phone (like the inspection photos), and handle HEIC.
- Handles at least 48 px, with room for the iPhone home indicator (`env(safe-area-inset-bottom)` on the sticky confirm bar).

Show me the plan first: the screen flow, the stored data shape and the migration.

**STOP for my approval before writing Part 3 code.**

---

## Part 4 — Wrap up (light)

Run `npm run typecheck`, `npm test` and `npm run build`. Run `scripts/walkthrough.mjs` with Edge if it works without downloads; otherwise say so and leave it for the next PC. Update the "Status" section of CLAUDE.md, README, docs/BLUEPRINT.md (new cut flow) and docs/SETUP.md. Add an "Android next" list to SETUP.md: what to test and tune on Android Chrome in the next session. Finish with `npm run clean` and `npm cache clean --force`, and report the final folder size.
