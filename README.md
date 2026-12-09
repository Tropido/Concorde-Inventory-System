# Concorde-Inventory-System

Concorde Stock: warehouse app for Concorde Events (Next.js + Supabase). Product rules in [docs/BLUEPRINT.md](docs/BLUEPRINT.md), visual reference in [docs/DESIGN.md](docs/DESIGN.md).

## Run

New PC: follow [docs/SETUP.md](docs/SETUP.md) (tools, logins, MCP servers).

```sh
npm ci
cp .env.example .env.local   # fill in the Supabase values
npm run db:push              # apply supabase/migrations
npm run dev                  # http://localhost:3000/fr/dashboard, phone screens at /fr/w
```

Create a staff account (admin, manager, team_lead, worker or viewer):

```sh
npm run user:create -- --email you@example.com --password '...' --name "Your Name" --role admin
```

`npm run db:seed` loads the design's sample warehouse (zones, rack A-R03, the mirror CE-MIR-000198). Movements are append-only, so only seed a project you can reset before the real labeling days.

## Open it on a phone (camera scanning)

Phones only open the camera on HTTPS (or on localhost). `http://192.168.x.x:3000` shows "Caméra bloquée". Use a Cloudflare quick tunnel instead: a real HTTPS address, with no certificate to install on the iPhone.

```sh
npm run dev       # terminal 1
npm run tunnel    # terminal 2: prints https://<random-words>.trycloudflare.com
```

Open that address in Safari on the iPhone, sign in, and go to `/fr/w/scan`. The address changes on every `npm run tunnel` and dies when you stop it. It is public while it runs, so stop it when you are done. Hot reload works through it. Needs `cloudflared` (`winget install Cloudflare.cloudflared`).

Without hot reload: push a branch and open its Vercel preview URL, which is HTTPS already.

Add `?debug=1` to a scan URL to show the camera diagnostics panel (always shown under `npm run dev`). The iPhone test checklist is in [docs/SETUP.md](docs/SETUP.md#5-iphone-test-checklist).

## Test pieces for the cut wizard

```sh
node --env-file=.env.local scripts/test-pieces.mjs
```

Creates real-size glass, mirror and wood item types and a few damaged pieces (once; codes in `guides/test-pieces/pieces.json`), then draws each piece flat and as an angled photo. Open `guides/test-pieces/index.html` on the PC: scan a QR from **Découpe › Scanner avec la caméra** on the phone, photograph the angled picture, place its 4 corners, mark the damage you see and cut. Units are never deleted, so only run it on a test database.

## Check

```sh
npm run typecheck && npm test && npm run build
```

## Guides

One PDF per role and a short overview video are in [guides/](guides/): admin, manager, team lead (chef d’équipe), worker (ouvrier), viewer (lecture seule). They are rebuilt from the real app with `scripts/walkthrough.mjs` (app on port 3123) then `scripts/guides.mjs`, in the installed Edge. The video also needs `VIDEO=1` on the walkthrough and ffmpeg on PATH (see [docs/SETUP.md](docs/SETUP.md)).
