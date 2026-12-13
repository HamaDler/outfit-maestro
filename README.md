# Wardrobe

pnpm monorepo: NestJS API + Expo app + shared types, with Postgres and S3-compatible
storage (RustFS) in Docker. Sign-in is email + password via Better Auth.

```
apps/api         NestJS API (Prisma 7, Better Auth, AWS S3 SDK, @nestjs/terminus)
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
cp .env.example .env                              # Postgres + storage container credentials
cp apps/api/.env.example apps/api/.env            # API config: must match .env; set BETTER_AUTH_SECRET
                                                  # and your LAN IP in S3_PUBLIC_ENDPOINT
cp apps/mobile/.env.example apps/mobile/.env      # set your computer's LAN IP

pnpm db:up                                 # start Postgres and storage in Docker
pnpm build:shared                          # build packages/shared to dist/
pnpm --filter @wardrobe/api prisma:migrate  # apply migrations: create the tables
pnpm --filter @wardrobe/api prisma:generate # generate the Prisma client into src/generated

pnpm dev:api      # terminal 1: http://<LAN-IP>:3000/api
pnpm dev:mobile   # terminal 2: scan the QR code with Expo Go
```

On first boot the API creates the storage bucket. Create an account in the app; there are no
seed users. The storage web console is at http://localhost:9001 (log in with the
`STORAGE_ACCESS_KEY` / `STORAGE_SECRET_KEY` from `.env`).

Find your LAN IP with `ipconfig` on Windows (IPv4 Address of your Wi-Fi adapter) or
`ipconfig getifaddr en0` on macOS.

Other scripts: `pnpm db:down` stops the containers and keeps the data volumes
(`docker compose down -v` would also delete the data). `pnpm --filter @wardrobe/api prisma:studio`
opens a browser UI to view and edit the database.

## Changing the database schema

1. Edit `apps/api/prisma/schema.prisma`.
2. `pnpm --filter @wardrobe/api prisma:migrate --name <what_changed>` writes a new SQL file in
   `prisma/migrations/` and applies it. Commit that file.
3. `pnpm --filter @wardrobe/api prisma:generate` updates the TypeScript client. Since Prisma 7,
   `migrate` no longer does this for you.

Always read the generated `migration.sql` before committing it. Prisma's SQL is a best guess:
changing enum values, renaming columns, or dropping tables with data can need a hand edit.

`migrate dev` refuses to run without a terminal when a change would lose data. Generate the SQL
yourself, review it, then apply it:

```sh
cd apps/api
mkdir prisma/migrations/<timestamp>_<what_changed>
pnpm exec prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --script \
  > prisma/migrations/<timestamp>_<what_changed>/migration.sql
pnpm exec prisma migrate deploy
```

The enums in `schema.prisma` are mirrored in `packages/shared/src/item.ts` (`CATEGORIES`,
`SEASONS`, `ITEM_STATUSES`). If they drift apart, the API stops compiling.

## API endpoints

Every endpoint needs a session (401 without one) except `/api/auth/*` and `/api/health/*`.
The app sends the session as a `Cookie` header.

| Endpoint | Body | Response |
| --- | --- | --- |
| `POST /api/auth/sign-up/email` | `{ name, email, password }` | 200, user + session cookie |
| `POST /api/auth/sign-in/email` | `{ email, password }` | 200, user + session cookie. 401 if wrong |
| `POST /api/auth/sign-out` | `{}` | 200, deletes the session |
| `GET /api/auth/get-session` | | 200, the session or `null` |
| `POST /api/items/upload-url` | `{ contentType: "image/jpeg" \| "image/png" \| "image/webp" }` | 200, `{ key, uploadUrl, expiresAt }` |
| `PUT <uploadUrl>` (storage, not the API) | photo bytes, same `Content-Type` | 200. 403 if the type differs or the URL expired (5 min) |
| `POST /api/items` | `{ key }` | 201, the item (`status: "PROCESSING"` until tagging exists). 403 for another user's key, 400 if nothing was uploaded or it's over 10 MB |
| `GET /api/items` | | 200, your items newest first, each with a signed `imageUrl` valid for 1 hour |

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

### Photos don't upload or don't show

1. **Storage running?** `docker compose ps` should list `storage` as `running (healthy)`.
   If the API started before storage, it logs `Storage not reachable` and skips creating the bucket:
   restart the API once storage is up.
2. **`S3_PUBLIC_ENDPOINT` uses your LAN IP.** The phone uploads and downloads photos straight
   from storage on port 9000, so it must be `http://<computer LAN IP>:9000`, like `EXPO_PUBLIC_API_URL`.
   Test it from the phone's browser: `http://<LAN-IP>:9000/health` should load.
3. **Firewall.** Port 9000 is served by Docker Desktop (`com.docker.backend.exe`), not Node, so it
   needs its own firewall permission.
4. **Keys match.** `S3_ACCESS_KEY` / `S3_SECRET_KEY` in `apps/api/.env` must equal
   `STORAGE_ACCESS_KEY` / `STORAGE_SECRET_KEY` in the root `.env`. A mismatch shows up as
   403 `SignatureDoesNotMatch` on upload.

### Sign-in fails

- **`Invalid origin`:** Better Auth only accepts requests from trusted origins. In development
  that's any `exp://` URL (Expo Go). The API must run with `NODE_ENV=development`.
- **Signed in, but every request returns 401:** the stored session is gone on the server (for
  example after a database reset). The app signs you out automatically; sign in again.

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
