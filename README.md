# Wardrobe

A wardrobe app: photograph your clothes, and get outfit suggestions for the day's weather,
an occasion, or around items you pick, then see them on you with a virtual try-on.

pnpm monorepo: NestJS API + Expo app + shared types, with Postgres, S3-compatible storage
(RustFS) and Redis in Docker. Sign-in is email + password via Better Auth.

```
apps/api         NestJS API (Prisma 7, Better Auth, BullMQ, Vercel AI SDK, ONNX Runtime, sharp)
apps/mobile      Expo app (Expo Router, TanStack Query)
packages/shared  Types and request schemas shared by both apps, built to dist/
```

## How it works

- **Adding clothes.** The phone uploads a photo straight to storage, then registers it. A
  background job (`tag-item`, on Redis via BullMQ) removes the background with a local model
  (BiRefNet_lite on ONNX Runtime, CPU, about 5 s per photo, no external service), then an AI model
  tags it: category, colors, style, formality, warmth, seasons. You can correct any tag; edited
  items are never overwritten by later tagging.
- **Outfit suggestions** run inline (no queue). Everything that can be a database filter is
  applied before the model sees anything: weather (Open-Meteo forecast for your location or
  city) or season, colors you avoid, items you never want suggested, your formality range, and
  items worn in the last 3 days. The model gets a compact list of the remaining items plus your
  condensed style profile, and its answer is checked (real ids, complete outfit, missing-piece
  limit) and retried once if it fails.
- **Building around items.** Long-press items in the catalog, then save them as they are (no
  AI), complete them from your wardrobe, or allow a few items to buy.
- **Try-on** is a background job (`try-on`): your default body photo plus the outfit's core
  items go to an image model. Results are cached per outfit and photo, and limited per day.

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

pnpm db:up                                 # start Postgres, storage and Redis in Docker
pnpm build:shared                          # build packages/shared to dist/
pnpm --filter @wardrobe/api prisma:migrate  # apply migrations: create the tables
pnpm --filter @wardrobe/api prisma:generate # generate the Prisma client into src/generated
pnpm --filter @wardrobe/api model:download  # background removal model (~220 MB, checksum-verified)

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

## AI models and keys

The app runs without any keys: photos still get their background removed (that model is
local), you can tag items by hand, and hand-picked outfits work. To turn on the rest, put the
keys in `apps/api/.env` and restart the API:

| Env var | Get it from | Used for |
| --- | --- | --- |
| `GOOGLE_GENERATIVE_AI_API_KEY` | Google AI Studio, https://aistudio.google.com/apikey (free tier is enough, no billing) | Tagging photos |
| `DEEPSEEK_API_KEY` | DeepSeek, https://platform.deepseek.com/api_keys (prepaid) | Outfit suggestions, condensing your style profile |
| `OPENROUTER_API_KEY` | OpenRouter, https://openrouter.ai/settings/keys (prepaid credits) | Try-on images |
| `ANTHROPIC_API_KEY` | Optional. Claude Console, https://platform.claude.com | Only if you point a text job at `anthropic:...` |

Which model does which job is configuration (`AI_*_MODEL`, as `provider:model-id`), so you can
move a job to another provider with one line. Text jobs accept `google:`, `deepseek:` and
`anthropic:`; try-on accepts `google:` (needs Google billing) and `openrouter:<vendor>/<model>`.
Defaults and list prices (December 2026):

| Job | Default model | Price | Typical cost (estimate) |
| --- | --- | --- | --- |
| Tagging a photo | `google:gemini-3.8-flash` | Free tier (paid: $0.75 in / $3.75 out per 1M tokens) | free, ~$0.001 paid |
| Outfit suggestions | `deepseek:deepseek-flash` (thinking off) | $0.30 in / $1.20 out per 1M tokens (half that off-peak) | ~$0.0006 per request |
| "Try again, better" | `deepseek:deepseek-v4-pro` | $1.32 / $3.96 per 1M tokens (half off-peak) | ~$0.003 per request |
| Style profile summary | `deepseek:deepseek-flash` | as above | once per profile edit |
| Try-on image | `openrouter:google/gemini-nano-banana-3` | $1.50 per 1M input, $30 per 1M image output tokens, no OpenRouter markup | ~$0.04 per try-on |

The Gemini free tier may use your prompts and photos to improve Google's products. DeepSeek is
half price off-peak (outside 01:00-04:00 and 06:00-10:00 UTC on weekdays); the app logs the peak
price, so its numbers are an upper bound. OpenRouter adds a fee when you buy credits (5.5% by
card, 5% in crypto), not per call.

Every call logs its tokens and cost (`[AiService] outfit deepseek-flash: 1500 in / 150 out
tokens, cost $0.000630`), and outfit requests and try-ons store their cost in the database.
Prices live in `apps/api/src/ai/pricing.ts`; update them there when they change. Try-on via
OpenRouter records the exact amount OpenRouter charged.
`TRYON_DAILY_LIMIT` (default 5) caps try-ons per user per UTC day.

**Weather** comes from Open-Meteo: free, no key, 16-day forecast. Its free tier is for
non-commercial use; a public launch needs its paid plan or another provider (only
`apps/api/src/weather/weather.service.ts` would change).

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
`SEASONS`, `ITEM_STATUSES`) and `outfit.ts` (`SLOTS`, `REQUEST_MODES`, `FILL_MODES`). If they
drift apart, the API stops compiling.

## API endpoints

Every endpoint needs a session (401 without one) except `/api/auth/*` and `/api/health/*`.
The app sends the session as a `Cookie` header. Request bodies are validated with the zod
schemas in `packages/shared` (400 with the messages if invalid). Another user's id is always
a 404.

**Auth** (Better Auth)

| Endpoint | Body | Response |
| --- | --- | --- |
| `POST /api/auth/sign-up/email` | `{ name, email, password }` | 200, user + session cookie |
| `POST /api/auth/sign-in/email` | `{ email, password }` | 200, user + session cookie. 401 if wrong |
| `POST /api/auth/sign-out` | `{}` | 200, deletes the session |
| `GET /api/auth/get-session` | | 200, the session or `null` |

**Items**

| Endpoint | Body | Response |
| --- | --- | --- |
| `POST /api/items/upload-url` | `{ contentType: "image/jpeg" \| "image/png" \| "image/webp" }` | 200, `{ key, uploadUrl, expiresAt }` |
| `PUT <uploadUrl>` (storage, not the API) | photo bytes, same `Content-Type` | 200. 403 if the type differs or the URL expired (5 min) |
| `POST /api/items` | `{ key }` | 201, the item with `status: "PROCESSING"`; the tag-item job sets `READY` or `FAILED`. 403 for another user's key, 400 if nothing was uploaded or it's over 10 MB |
| `GET /api/items?category=&color=&season=` | | 200, your items newest first, each with a signed `imageUrl` (1 hour) |
| `GET /api/items/:id` | | 200, the item |
| `PATCH /api/items/:id` | any of `category, subcategory, colors, pattern, material, style, formality, seasons, warmth` | 200, the item, now `userEdited` |
| `POST /api/items/:id/retag` | | 200, runs background removal (if missing) and tagging again |
| `DELETE /api/items/:id` | | 204, also removes it from outfits and deletes its photos |

**Outfits**

| Endpoint | Body | Response |
| --- | --- | --- |
| `POST /api/outfits/generate` | `{ mode: "TODAY" \| "PROMPT" \| "ANCHORED", prompt?, note?, targetDate?, location?, maxMissing (0-3), anchorIds?, fill?, count (1-3), better?, includeRecentlyWorn? }` | 200, `{ requestId, outfits, weather, usedModel }`. 422 if the wardrobe can't make a full outfit, 503 without a key, 502 if the model's answers were unusable twice |
| `POST /api/outfits` | `{ itemIds }` | 201, a hand-picked outfit, saved, no AI |
| `GET /api/outfits?saved=true` | | 200, newest 50 |
| `GET /api/outfits/:id` | | 200, with items, missing pieces and the latest try-on |
| `PATCH /api/outfits/:id` | `{ saved?, worn?: true }` | 200. `worn` sets the outfit's `wornOn` and each item's `lastWornAt` |
| `POST /api/outfits/:id/swap` | `{ itemId, replacementId }` | 200. The replacement must fill the same slot |

**Profile, body photos, try-on**

| Endpoint | Body | Response |
| --- | --- | --- |
| `GET /api/me` / `PATCH /api/me` | `{ city }` (or `null`) | 200. The city is checked against Open-Meteo's geocoding (400 if unknown) |
| `GET /api/style-profile` / `PUT` | `{ rawText, avoidColors, favColors, fit, minFormality, maxFormality, neverItemIds }` | 200. `summary` is filled when `rawText` changed and a key is set |
| `POST /api/body-photos/upload-url` | `{ contentType }` | 200, same as items |
| `POST /api/body-photos` | `{ key, isDefault? }` | 201. The first photo becomes the default |
| `GET /api/body-photos` | | 200, signed URLs valid for 10 minutes |
| `PATCH /api/body-photos/:id` | `{ isDefault: true }` | 200 |
| `DELETE /api/body-photos/:id` | | 204, also deletes its try-ons |
| `POST /api/outfits/:id/try-on` | `{ bodyPhotoId? }` (default photo if omitted) | 202, the try-on (`QUEUED`), or the cached one. 429 over the daily limit, 503 without a key |
| `GET /api/try-ons/:id` | | 200; poll until `DONE` (with `imageUrl`) or `FAILED` |

## Health endpoints

| Endpoint | Checks | Healthy | Unhealthy |
| --- | --- | --- | --- |
| `GET /api/health/live` | Process only | 200 | API process is down |
| `GET /api/health/ready` | Database `SELECT 1`, Redis round trip | 200 | 503, the failing check is `"down"` in `details` |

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

### Items stay untagged, or suggestions fail

- **Items show "untagged" but have their background removed:** no `GOOGLE_GENERATIVE_AI_API_KEY`
  yet. Add it, restart the API, then use "Re-run tagging" on each item.
- **Backgrounds aren't removed:** the model file is missing. The API logs `Background removal
  model not downloaded`; run `pnpm --filter @wardrobe/api model:download`.
- **Items stay "Processing" forever:** Redis isn't running, so no job runs. Check
  `/api/health/ready`, then `pnpm db:up`.
- **"AI is not configured for outfit: set ANTHROPIC_API_KEY"** (503): add the key named in the
  message to `apps/api/.env` and restart the API.
- **"Not enough matching items for a full outfit"** (422): after the filters (weather, avoided
  colors, never-suggest, formality, worn in the last 3 days) there is no complete outfit (top +
  bottom + shoes, or dress + shoes). Add items, allow pieces to buy, or loosen the profile.
- **Try-on says "Daily try-on limit reached"** (429): raise `TRYON_DAILY_LIMIT`, or wait for the
  next UTC day. Asking for the same outfit and photo again is free (cached).

### Sign-in fails

- **`Invalid origin`:** Better Auth only accepts requests from trusted origins. In development
  that's any `exp://` URL (Expo Go). The API must run with `NODE_ENV=development`.
- **Signed in, but every request returns 401:** the stored session is gone on the server (for
  example after a database reset). The app signs you out automatically; sign in again.

### Not ready (`/ready` returns 503)

If `details.redis.status` is `"down"`: Redis isn't running or `REDIS_URL` is wrong. `pnpm db:up`
starts it. For the database:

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
