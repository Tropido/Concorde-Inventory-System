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

## 5. Next coding PC (left out on purpose here)

- Playwright's own Chromium: `npx playwright install chromium` (about 150 MB), then `PLAYWRIGHT_CHANNEL=chromium` for the scripts. Without it they use Edge.
- ffmpeg on PATH (`winget install Gyan.FFmpeg`, about 200 MB) for the overview video. Without it `scripts/guides.mjs` builds the PDFs only.
- Guide rebuild: with the app running on port 3123, `node --env-file=.env.local scripts/walkthrough.mjs`, then `node scripts/guides.mjs`.
