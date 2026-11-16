# Concorde-Inventory-System

Concorde Stock: warehouse app for Concorde Events (Next.js + Supabase). Product rules in [docs/BLUEPRINT.md](docs/BLUEPRINT.md), visual reference in [docs/DESIGN.md](docs/DESIGN.md).

## Run

```sh
npm install
cp .env.example .env.local   # fill in the Supabase values
npm run db:push              # apply supabase/migrations
npm run dev                  # http://localhost:3000/fr/dashboard, phone screens at /fr/w
```

Create a staff account (admin, manager, team_lead, worker or viewer):

```sh
npm run user:create -- --email you@example.com --password '...' --name "Your Name" --role admin
```

`npm run db:seed` loads the design's sample warehouse (zones, rack A-R03, the mirror CE-MIR-000198). Movements are append-only, so only seed a project you can reset before the real labeling days.

## Check

```sh
npm run typecheck && npm test && npm run build
```

## Guides

One PDF per role and a short overview video are in [guides/](guides/): admin, manager, team lead (chef d’équipe), worker (ouvrier), viewer (lecture seule). They are rebuilt from the real app with `scripts/walkthrough.mjs` then `scripts/guides.mjs`.
