# Wardrobe

pnpm monorepo: NestJS API + Expo app + shared types, with Postgres in Docker.

```
apps/api         NestJS API (Prisma 7, @nestjs/terminus)
apps/mobile      Expo app (Expo Router, TanStack Query)
packages/shared  Types shared by both apps, built to dist/
```

## Prerequisites

- Node 24+, pnpm 11 (`corepack enable` picks the version from package.json)
- Docker Desktop
- Expo Go on your phone, with the phone and the computer on the same Wi-Fi

## Start from a fresh clone

```sh
pnpm install

# Env files: copy each example, then edit
cp .env.example .env                              # Postgres container credentials
cp apps/api/.env.example apps/api/.env            # API config, DATABASE_URL must match .env
cp apps/mobile/.env.example apps/mobile/.env      # set your computer's LAN IP

pnpm db:up                                 # start Postgres in Docker
pnpm build:shared                          # build packages/shared to dist/
pnpm --filter @wardrobe/api prisma:migrate  # apply migrations: create the tables
pnpm --filter @wardrobe/api prisma:generate # generate the Prisma client into src/generated

pnpm dev:api      # terminal 1: http://<LAN-IP>:3000/api
pnpm dev:mobile   # terminal 2: scan the QR code with Expo Go
```

Find your LAN IP with `ipconfig` on Windows (IPv4 Address of your Wi-Fi adapter) or
`ipconfig getifaddr en0` on macOS.

Other scripts: `pnpm db:down` stops the container and keeps the data volume
(`docker compose down -v` would also delete the data). `pnpm --filter @wardrobe/api prisma:studio`
opens a browser UI to view and edit the database.

## Changing the database schema

1. Edit `apps/api/prisma/schema.prisma`.
2. `pnpm --filter @wardrobe/api prisma:migrate --name <what_changed>` writes a new SQL file in
   `prisma/migrations/` and applies it. Commit that file.
3. `pnpm --filter @wardrobe/api prisma:generate` updates the TypeScript client. Since Prisma 7,
   `migrate` no longer does this for you.

If you change the `Category` or `Season` enums, update `CATEGORIES` / `SEASONS` in
`packages/shared/src/clothing-item.ts` to match.

## API endpoints

| Endpoint | Body | Response |
| --- | --- | --- |
| `GET /api/items` | | 200, items newest first |
| `POST /api/items` | `{ name, category, color, season? }` | 201, the created item. 400 with messages if invalid |

## Health endpoints

| Endpoint | Checks | Healthy | Unhealthy |
| --- | --- | --- | --- |
| `GET /api/health/live` | Process only | 200 | API process is down |
| `GET /api/health/ready` | Database `SELECT 1` | 200 | 503, `details.database.status = "down"` |

## Troubleshooting

### Phone can't reach the API

1. **Same Wi-Fi.** Phone and computer must be on the same network. Guest networks and
   "client isolation" block device-to-device traffic. Mobile data won't work.
2. **VPN off on the phone.** A VPN sends the phone's traffic through the tunnel instead of the
   local network. Expo Go then fails with `java.io.IOException: Failed to download remote update`.
3. **LAN IP, not localhost.** `EXPO_PUBLIC_API_URL` must be `http://<computer LAN IP>:3000/api`.
   On the phone, `localhost` means the phone itself.
4. **Restart Expo after editing `.env`.** `EXPO_PUBLIC_*` values are baked into the bundle at
   build time, so run `pnpm dev:mobile` again (add `--clear` if the old value sticks).
5. **API listens on 0.0.0.0.** The startup log should say `API listening on http://0.0.0.0:3000/api`.
6. **Test from the phone's browser.** Open `http://<LAN-IP>:3000/api/health/live`.
   If that fails, the problem is the network or the firewall, not the app.
7. **Firewall.** On Windows, allow Node.js through the firewall for **Private** networks
   (Windows Security > Firewall & network protection > Allow an app). Make sure your Wi-Fi is
   set to the *Private* profile. On macOS, allow incoming connections for `node`.
8. **Port in use.** If 3000 is taken by another dev server, change `PORT` in `apps/api/.env`
   and the port in `EXPO_PUBLIC_API_URL`.

### DB not ready (`/ready` returns 503)

1. **Container running?** `docker compose ps` should list `postgres` as `running (healthy)`.
   If not, run `pnpm db:up` and check the logs with `docker compose logs postgres`.
2. **DATABASE_URL matches.** The user, password, database and port in `apps/api/.env` must match
   the root `.env`. The host is `localhost` because the API runs on your machine.
3. **Port clash with a native Postgres.** The container is published on **5433** because a
   locally installed Postgres usually owns 5432. If the error says `password authentication
   failed`, you're probably connecting to that other server: check the port in `DATABASE_URL`.
4. **Changed credentials after first start?** Postgres only applies `POSTGRES_*` when it first
   creates the volume. Reset with `docker compose down -v`, then `pnpm db:up` (this deletes the data).
5. **Read the error.** The `/ready` response includes Prisma's error message in
   `details.database.message`.
