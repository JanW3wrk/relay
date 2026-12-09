# Self-hosting

## Laptop

```bash
npm install
npm start
```

That uses SQLite at `data/relay.sqlite` and demo mode. Open http://127.0.0.1:4173.

Set `ADMIN_PASSWORD` before you bind the server to anything but localhost. With credentials set, Relay refuses to start on a public `HOST` without it (or `READ_ONLY_DEMO=1`). Set `READ_ONLY_DEMO=1` if the URL will be public and you do not want writes.

## Docker

```bash
docker compose up --build
```

Compose starts the app, the worker, and Postgres. The compose file publishes the app on `127.0.0.1:4173` only, and sets no admin password. Set `ADMIN_PASSWORD` before you put a reverse proxy in front of it or change the port binding.

For a public read-only demo, set `READ_ONLY_DEMO=1`, leave `XAI_API_KEY` empty, and keep `GROK_MODE=demo`.

## Railway

`railway.json` builds the Dockerfile and checks `/api/health`. It starts the app with `READ_ONLY_DEMO=1` unless you set `READ_ONLY_DEMO` yourself in the service variables, so a plain deploy is a read-only demo. Set `ADMIN_PASSWORD` and `READ_ONLY_DEMO=0` for a writable instance. Add a second service with start command `npm run worker` and the same `DATABASE_URL`.

## Fly

`fly.toml` listens on 4173 and checks `/api/health`. The checked-in env is a read-only demo. Set secrets with `fly secrets set` and do not commit them.

## Render

`render.yaml` describes a web service, a worker, and a Postgres database. The web service starts in read-only demo mode until you set real env vars in the dashboard.

## Health

`GET /api/health` returns `{ ok, mode, model, readOnly, db }`.

## GitHub Pages demo

`npm run demo:site` (or `npx tsx scripts/build-demo-site.ts site`) boots the app in read-only demo mode, copies the pages it serves into `site/`, and rewrites asset paths to be relative. `.github/workflows/pages.yml` publishes that folder. The page has no server, no keys, and no network calls, and a small script makes every write return the same 403 as `READ_ONLY_DEMO=1`.
