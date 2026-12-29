# Concorde-Inventory-System

Concorde Stock: warehouse app for Concorde Events (Next.js on Cloudflare Workers, D1, R2, Better Auth). Product rules in [docs/BLUEPRINT.md](docs/BLUEPRINT.md), visual reference in [docs/DESIGN.md](docs/DESIGN.md).

## Run

New PC: follow [docs/SETUP.md](docs/SETUP.md) (tools, logins, MCP servers).

```sh
npm ci
cp dev.vars.example .dev.vars   # fill in BETTER_AUTH_SECRET (32 characters or more)
npm run db:local                # creates the local database from migrations/
npm run dev                     # http://localhost:3000/fr/dashboard, phone screens at /fr/w
```

Create a staff account (admin, manager, team_lead, worker or viewer):

```sh
npm run user:create -- --to local --email you@example.com --password '...' --name "Your Name" --role admin
```

`--to test` and `--to production` do the same on the Cloudflare databases. How the data layer works, and how the data was moved from Supabase: [docs/CLOUDFLARE-D1.md](docs/CLOUDFLARE-D1.md). Who may do what: [docs/POLICY-MAP.md](docs/POLICY-MAP.md).

## Open it on a phone (camera scanning)

Phones only open the camera on HTTPS (or on localhost). `http://192.168.x.x:3000` shows "Caméra bloquée". Use a Cloudflare quick tunnel instead: a real HTTPS address, with no certificate to install on the iPhone.

```sh
npm run dev       # terminal 1
npm run tunnel    # terminal 2: prints https://<random-words>.trycloudflare.com
```

Open that address in Safari on the iPhone, sign in, and go to `/fr/w/scan`. The address changes on every `npm run tunnel` and dies when you stop it. It is public while it runs, so stop it when you are done. Hot reload works through it. Needs `cloudflared` (`winget install Cloudflare.cloudflared`).

Without hot reload: use the test Worker, which is HTTPS already.

Add `?debug=1` to a scan URL to show the camera diagnostics panel (always shown under `npm run dev`). The iPhone test checklist is in [docs/SETUP.md](docs/SETUP.md#5-iphone-test-checklist).

## Test pieces for the cut wizard

```sh
node scripts/test-pieces.mjs --allow-staging-write
```

Creates real-size glass, mirror and wood item types and a few damaged pieces (once; codes in `guides/test-pieces/pieces.json`), then draws each piece flat and as an angled photo. Open `guides/test-pieces/index.html` on the PC: scan a QR from **Découpe › Scanner avec la caméra** on the phone, photograph the angled picture, place its 4 corners, mark the damage you see and cut. Units are never deleted, so it only runs on the test Worker.

## Check

```sh
npm run typecheck && npm test && npm run build
```

## Guides

One PDF per role and a short overview video are in [guides/](guides/): admin, manager, team lead (chef d’équipe), worker (ouvrier), viewer (lecture seule). They are rebuilt from the real app with `scripts/walkthrough.mjs` (on the test Worker) then `scripts/guides.mjs`, in the installed Edge. The video also needs `VIDEO=1` on the walkthrough and ffmpeg on PATH (see [docs/SETUP.md](docs/SETUP.md)).
