# Deploying Tycoon Yatra

Tycoon Yatra splits into two independently hosted services:

- **Frontend (`apps/web`)** on **Vercel**
- **Authoritative Game Server (`apps/server`)** on **Render** (single instance, in-memory rooms, WebSockets)

---

## 1. Push to GitHub

Ensure your latest `main` branch is pushed to GitHub (`origin`).

---

## 2. Deploy the Backend on Render

1. In the Render dashboard, click **New + → Blueprint** (or **New + → Web Service**) and connect your GitHub repository.
2. Render automatically detects [`render.yaml`](../render.yaml):
   - **Build Command:** `pnpm install --frozen-lockfile && pnpm --filter @tycoon-yatra/shared build && pnpm --filter @tycoon-yatra/server build`
   - **Start Command:** `node apps/server/dist/index.js`
   - **Health Check Path:** `/health`
   - **Instances:** `1` (keep at 1 because active rooms live in server memory behind `RoomStore`)
3. Set **`CLIENT_ORIGIN`** temporarily to `http://localhost:3000` (you will update it with your Vercel production URL after step 3).
4. Deploy and verify `https://<your-render-service>.onrender.com/health` returns:
   ```json
   { "ok": true, "service": "Tycoon Yatra Server", "version": "0.1.0" }
   ```

> **Free Tier Cold Starts:** Render free web services sleep after 15 minutes of inactivity and take ~30–50 seconds to wake. The Tycoon Yatra frontend displays a `"Waking up the server..."` banner with exponential backoff retries on first load. For zero cold starts, upgrade the Render plan to Starter or configure an external `/health` uptime ping every 10 minutes.

---

## 3. Deploy the Frontend on Vercel

1. In Vercel, click **Add New → Project** and import your GitHub repository.
2. Set **Root Directory** to `apps/web`.
3. Vercel reads [`apps/web/vercel.json`](../apps/web/vercel.json) so monorepo dependencies and `@tycoon-yatra/shared` build cleanly.
4. Add Environment Variable:
   - `NEXT_PUBLIC_SERVER_URL` = `https://<your-render-service>.onrender.com` (no trailing slash)
5. Deploy!

---

## 4. Wire CORS Back on Render

1. Copy your Vercel production URL (e.g. `https://tycoon-yatra.vercel.app`).
2. In Render → **Environment**, set `CLIENT_ORIGIN` to a comma-separated list of allowed origins, e.g.:
   ```text
   https://tycoon-yatra.vercel.app,https://tycoon-yatra-*.vercel.app
   ```
   _(Or list exact preview/custom domains separated by commas.)_
3. Save and redeploy the Render service.

---

## 5. Troubleshooting

- **CORS errors in browser console:** Verify `CLIENT_ORIGIN` on Render matches the exact `https://...` origin in the browser address bar (no trailing slash).
- **WebSocket connection fails behind corporate proxy:** Socket.IO automatically falls back between `websocket` and HTTP long-polling (`transports: ['websocket', 'polling']`). Ensure `NEXT_PUBLIC_SERVER_URL` uses `https://` in production.
- **Stuck on "Waking up the server...":** Check `GET https://<render-url>/health` directly in a tab and confirm Render logs show `Tycoon Yatra server listening on ...`.
