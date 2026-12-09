# Concorde Stock — PC setup

Everything needed to code and test Concorde Stock on a Windows PC, in the order to run it. Written on 09/12/2026 on a light, temporary PC; follow it as is on the next one.

## 1. Tools

| Tool | Version used | Install (PowerShell) | Size |
| --- | --- | --- | --- |
| Git for Windows | 2.56.1 | `winget install Git.Git` | includes Git Credential Manager |
| fnm (Node version manager) | 1.39.0 | `winget install Schniz.fnm` | ~10 MB |
| Node.js + npm | 26.15.0 + 11.21.3 | `fnm install --use 26` then `fnm default 26` | ~110 MB |
| GitHub CLI | 2.106.1 | `winget install GitHub.cli` | ~45 MB |
| Python install manager + Python | 26.5.240.0 + 3.15.3 | `winget install Python.PythonInstallManager` then `py install 3.15` | ~100 MB |
| uv | 0.13.13 | `winget install astral-sh.uv` | ~40 MB |
| cloudflared | 2026.12.0 | `winget install Cloudflare.cloudflared` (asks for admin rights) | ~40 MB |
| Microsoft Edge | preinstalled | — | used by Playwright scripts |

Node must be at least 22.18: `npm test` runs `.ts` files directly with `node --test`, and the scripts use `--env-file`.

**Make Node available in every new terminal.** fnm only works once your shell profile loads it. Add one line to each profile (create the file if it does not exist):

- PowerShell, in the file printed by `$PROFILE`:
  `fnm env --use-on-cd --shell powershell | Out-String | Invoke-Expression`
- Git Bash, in `~/.bashrc`:
  `eval "$(fnm env --use-on-cd --shell bash)"`

Python's install manager puts `py` and `python` on PATH through Windows aliases. To also get `python3.15` and similar aliases, add `%LOCALAPPDATA%\Python\bin` to the user PATH.

## 2. Project

```powershell
git clone https://github.com/Tropido/Concorde-Inventory-System.git
cd Concorde-Inventory-System
git config --local user.name "Tropido"
git config --local user.email "<your GitHub email>"
npm ci
npm cache clean --force
npx next telemetry disable
npx supabase --version        # must print 2.119.0 (v3 targets the local stack)
```

Copy `.env.local` from the old PC (or rebuild it from `.env.example`): 4 keys, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`, `SUPABASE_DB_URL`. Copy `guides/accounts.local.md` too (demo passwords, git-ignored).

Prove the remote database connects:

```powershell
npm run db:query -- "select count(*) from public.unit"
```

Check everything:

```powershell
npm run typecheck; npm test; npm run build
npm run dev                   # http://localhost:3000/fr/dashboard and /fr/w
```

npm 11 skips two install scripts (`@parcel/watcher`, `@swc/core`). The build does not need them; leave them unapproved.

**Disk.** `npm run clean` deletes `.next`, `out` and `tsconfig.tsbuildinfo` (the build alone is about 250 MB). Run it after a build or before copying the folder. `node_modules` is about 600 MB and comes back with `npm ci`.

## 3. Agent skills

`design-taste-frontend` and `web-design-guidelines` live in `.agents/skills/` (pinned in `skills-lock.json`). Claude Code reads them from `.claude/skills/`, which holds links to `.agents/skills/`. A folder copy drops those links, so recreate them:

```powershell
foreach ($s in 'design-taste-frontend','web-design-guidelines') {
  Remove-Item ".claude\skills\$s" -ErrorAction SilentlyContinue
  New-Item -ItemType Junction -Path ".claude\skills\$s" -Target (Resolve-Path ".agents\skills\$s")
}
```

If `.agents/skills` is missing too, reinstall from the pinned sources: `npx skills add Leonxlnx/taste-skill` and `npx skills add vercel-labs/agent-skills` (commits in `skills-lock.json`).

## 4. Services

### GitHub

```powershell
gh auth login                 # GitHub.com, HTTPS, log in with a web browser
gh auth setup-git             # git push uses the gh login
git push --dry-run
```

### Supabase MCP (Claude Code)

Scoped to this project, read-only, stored in your local Claude Code config (not committed):

```powershell
claude mcp add --transport http supabase "https://mcp.supabase.com/mcp?project_ref=<project-ref>&read_only=true"
```

`<project-ref>` is the subdomain of `NEXT_PUBLIC_SUPABASE_URL` in `.env.local`. Then authenticate in a regular terminal (not the IDE panel): `claude`, type `/mcp`, pick `supabase`, then Authenticate. A browser window opens; no access token needed.

### Vercel

```powershell
claude mcp add --transport http vercel https://mcp.vercel.com
npx vercel login
npx vercel link               # pick the existing Concorde Stock project; creates .vercel/ (git-ignored)
npx vercel env ls             # must list the 4 keys from .env.example
npm cache clean --force
```

Authenticate the MCP the same way: `/mcp`, `vercel`, Authenticate.

### Graphify

Graphify builds a code graph in `graphify-out/` for Claude Code. It needs Python 3.11–3.14 with prebuilt wheels: on Python 3.15, its `tree-sitter` dependency has to compile and asks for Microsoft C++ Build Tools (several GB).

```powershell
uv tool install graphifyy --python 3.14   # uv downloads its own Python 3.14 if needed
uv cache clean
graphify install --project                # Claude Code skill in .claude/skills/graphify
```

Then rebuild the graph in Claude Code with `/graphify .`. `graphify-out/.graphify_python` must point at the new install's Python. Graphify rewrites it on rebuild.

## 5. iPhone test checklist

Setup: `npm run dev`, then `npm run tunnel`. Open the printed `https://….trycloudflare.com` address on the iPhone and sign in as the worker. Add `?debug=1` to any scan URL to see the camera diagnostics (shown anyway under `npm run dev`). Use the plain **Scanner** screen (`/fr/w/scan`): a scan there only opens the unit page. Pick, load and return scans write movements, which can never be deleted.

Have ready: one printed label, the same label on another screen (open `/fr/units/<code>` on the PC), and one label with a corner scratched or taped over (not the three big squares).

| # | Do | Expect |
| --- | --- | --- |
| 1 | Safari, first visit: open Scanner | "Autorisez la caméra", then iOS asks. Allow: live video with the green aiming corners. Debug: `state on`, `decoder wasm`. |
| 2 | Aim at the printed label | Within about a second the screen turns fully green (Scan réussi) with the unit. |
| 3 | Tap anywhere once, scan again | Same, now with a high beep. Silent switch on: still a beep (audio session set to playback). No vibration on iPhone. |
| 4 | Label on the PC screen | Reads. If not, step back a little or tilt to kill the reflection. |
| 5 | Scratched label | Reads, maybe slower. If not, Saisir le code is the fallback. |
| 6 | Unknown QR (any other QR code) | Nothing happens. |
| 7 | Scan a slot label first | Red flash, two low beeps, "Scannez d'abord une unité". |
| 8 | Torch / camera buttons | Torch is hidden (iOS has no torch control). "Changer de caméra" shows when the phone has several cameras and steps through them. |
| 9 | Home button / app switch, wait 5 s, come back | "Caméra en pause" while away, then the camera restarts by itself. Debug events: `hidden`, `visible`, `start`, `playing`. |
| 10 | Lock the screen on the Scanner, unlock | The camera restarts by itself (or shows the restart button after 3 quick failures). |
| 11 | Another Safari tab, then back | Same as 9. |
| 12 | Deny: aA › Réglages du site web › Caméra › Refuser, reload | "Accès à la caméra refusé" with the iPhone steps. Allow again the same way, tap Réessayer or reload: live video. |
| 13 | Home Screen: Share › Sur l'écran d'accueil, open the icon | Opens full screen on /w (no Safari bar). Scanner may ask for the camera again: allow. Repeat 2, 9 and 10. |
| 14 | Home Screen app, permission refused | The hint explains the Home Screen case (Réglages › Apps › Safari › Caméra). |
| 15 | Open `http://<PC IP>:3000/fr/w/scan` (plain http) | "Caméra bloquée : la page n'est pas en HTTPS". Saisir le code still works. |
| 16 | Bluetooth gun: pair it in Réglages › Bluetooth (keyboard / HID mode), open Scanner, touch no text field, scan a label | Same green result as the camera. Then open Saisir le code and scan into the field: it submits too. |
| 17 | Gun while a pick scan is saving (pick mode, a test event only) | "Scan précédent en cours d'enregistrement" for a second code; the same code twice within 3 s counts once. |

If something fails, open the debug panel and send me a screenshot of it: state, decoder, constraints, settings, last error and the event list are what I need.

Cut wizard on the iPhone, with the test pieces (`guides/test-pieces/index.html` open on the PC):

| # | Do | Expect |
| --- | --- | --- |
| 18 | Découpe › Scanner avec la caméra › aim at a test piece's QR | The wizard opens on that piece (size and grade shown). |
| 19 | Prendre une photo of the angled picture, drag 1–4 onto its corners, Redresser | A straight picture with the piece's proportions; it shows behind the plan in the next steps. |
| 20 | Dommage: trace the crack with a finger; try Coin cassé, Bord ébréché, Trou | The page never scrolls while drawing; the hatched zone includes the margin. Undo/Rétablir work. |
| 21 | Pinch and drag with two fingers on the plan | The plan zooms and pans; Safari's page zoom does not move. The ⤢ button recentres. |
| 22 | Découpes: tap inside the piece, drag the point, type X/Y, switch a line off | Lines stop at the edges or earlier cuts; 5 mm steps when dragging; no zoom when focusing a field. |
| 23 | Plan automatique, then Pièces | Damaged rectangles are waste and cannot be changed; the others are catalogue pieces or offcuts. |
| 24 | Découper, then Imprimer les étiquettes | New codes listed; on the PC the parent's unit page shows the plan, each child's page highlights its own rectangle. |
| 25 | The confirm bar on an iPhone with a home bar | Buttons sit above the home indicator. |

## 6. Graphify status on this PC

Not installed: you chose Python 3.15.3, and graphify's `tree-sitter` has no 3.15 wheel yet. `graphify-out/` is still the copy from the old PC (its `.graphify_python` points to `C:\Users\CEO\…`). Install it with the commands in §4 on the next PC, or here once tree-sitter ships 3.15 wheels.

## 7. Android next

Kept generic in the code, not tested or tuned yet. Next session, on Android Chrome:

- Native `BarcodeDetector` path (debug panel shows `decoder native`): read speed and rate on printed and on-screen labels; compare with the wasm path (force it by testing in Firefox).
- Torch button: shows only when the track supports it; check it turns on and off, and goes off when leaving the screen.
- Camera switch on phones with several rear lenses (wide, ultra-wide, macro): which one starts by default, and whether `facingMode: environment` picks a lens that focuses close enough for 25 mm labels.
- Continuous focus (`focusMode: continuous`) honoured or not; tap-to-focus if needed.
- Vibration patterns (ok: one short buzz, refused: two) and the beep without a first tap.
- Permission denied path: the hint names Chrome's site settings; check the wording against the real menus.
- Installed PWA (Add to Home screen): camera permission persistence, start URL `/w`, theme colour.
- Bluetooth gun on Android: keystroke speed (the 80 ms burst rule) and the on-screen keyboard not popping up.
- Cut wizard: pinch zoom and pan, drawing, 48 px handles, photo capture and straightening speed on a mid-range phone.
- Low-end phones: decode interval (220 ms) and crop size (640 px) against CPU and battery.

## 8. Next coding PC (left out on purpose here)

- Playwright's own Chromium and ffmpeg: `npx playwright install chromium ffmpeg` (about 160 MB), then `PLAYWRIGHT_CHANNEL=chromium` for the scripts. Without it they use Edge, and the walkthrough records no video.
- System ffmpeg on PATH (`winget install Gyan.FFmpeg`, about 200 MB) for the overview video. Without it `scripts/guides.mjs` builds the PDFs only.
- Guide rebuild with video: app running on port 3123 (`npm run build`, then `npx next start -p 3123`), `VIDEO=1 node --env-file=.env.local scripts/walkthrough.mjs`, then `node scripts/guides.mjs`.
- Graphify: see §4 and §6.
- The walkthrough writes a whole event to the database each run (an event, reservations, movements, a cut mirror). Run it on a test project.
