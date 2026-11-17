# Fitness Coach

Personal AI fitness coach PWA for Abdelrahman Gasser. React 19, Vite, TypeScript, Tailwind v4, EvilCharts, framer-motion. Hosted on [here.now](https://blissful-sonnet-qjq8.here.now/) with an encrypted key/value layer on Site Data. The coach itself runs on the box via `scripts/coach.mjs` (hourly review and Drive filing, a 06:30 daily plan).

**Start here:** [AGENTS.md](./AGENTS.md) is the long project guide (product, architecture, storage, routines, design rules, secrets, testing, roadmap). [COACH_API.md](./COACH_API.md) is the storage and CLI contract.

## Quick start

```bash
cd app
npm install
npm run dev
```

```bash
# production build + deploy (do not use the stock herenow CLI — it skips .herenow/)
cd app && npm run build && cd ..
node scripts/deploy.mjs app/dist blissful-sonnet-qjq8
```

Deploy and the coach CLI need box-local secrets that are not in this repo: `~/.herenow/config.json`, `~/.fitness-coach/vapid.json`, `~/.fitness-coach/deletion-key.json`, and `~/.fitness-coach/config.json`. See AGENTS.md, "Environment and secrets on a new machine".

## Layout

| Path | What |
|---|---|
| `app/` | PWA source |
| `scripts/` | `coach.mjs`, `deploy.mjs`, Playwright verifiers |
| `design-assets/` | Original 3D icons and clay character art |
| `screenshots/` | Phone-sized captures of the live app |
| `DRIVE.json` | Per-user Google Drive folder IDs |

This repository is private. It contains a personal Sync ID and Drive folder IDs; do not make it public without a careful redaction pass.
