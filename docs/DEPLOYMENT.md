# Deployment

Three parts: **Supabase** (database and auth), the **API** (Cloudflare Python Worker, or any Python host), and the **frontend** (Vercel).

## 1. Supabase

1. Create a project at supabase.com, choosing a region near your users (for example Mumbai, `ap-south-1`).
2. Run `supabase/migrations/001…009` in order (see [supabase/README.md](../supabase/README.md)).
3. Under **Authentication → URL configuration**, set the Site URL to your Vercel URL and add `https://<site>/reset-password` as a redirect URL.
4. Under **Project Settings → API**, copy the Project URL, the `anon` key and the `service_role` key. **Never** put the service-role key in the frontend.

## 2. Cloudinary (bill and photo uploads)

1. Sign up at cloudinary.com (the free plan is enough for a festival committee).
2. In the Cloudinary console, open **Dashboard → API Keys** and copy the **API environment variable**. It looks like `cloudinary://<api_key>:<api_secret>@<cloud_name>`.
3. Set it as `CLOUDINARY_URL` on the API only: in `backend/.env` for local runs, or as a Worker secret (below). **Never** put it in the frontend, because it contains the API secret.
4. Restart the API. **Settings → General → Bill & photo storage** should then show "Connected".

Files are uploaded as private assets under `vinayaka-finance/<festival>/<expenses|chandha|auction|festival>/`. They are named `<date> <reference> <original name>`, so they're easy to find in the Cloudinary Media Library. The app never hands out a public link. Members open files through the API, which checks that they belong to the festival. Phones shrink photos to about 300 KB before upload. PDFs are stored as raw files.

Uploads are optional. Without these settings, `/uploads` returns 503 and everything else works.

## 3. API on Cloudflare Python Workers

```bash
cd backend
npx wrangler login
npx wrangler secret put SUPABASE_URL
npx wrangler secret put SUPABASE_ANON_KEY
npx wrangler secret put SUPABASE_SERVICE_ROLE_KEY
npx wrangler secret put CLOUDINARY_URL                  # optional, for uploads
npx wrangler secret put WHATSAPP_PHONE_NUMBER_ID        # optional, automatic WhatsApp
npx wrangler secret put WHATSAPP_ACCESS_TOKEN           # optional (permanent System User token)
npx wrangler secret put WHATSAPP_BUSINESS_ACCOUNT_ID    # optional, lists templates in Settings
npx wrangler secret put WHATSAPP_VERIFY_TOKEN           # optional, delivery-report webhook
npx wrangler secret put WHATSAPP_APP_SECRET             # optional, webhook signature check
# edit CORS_ORIGINS in wrangler.toml to your Vercel URL
npx wrangler dev        # test locally first
npx wrangler deploy
```

**Compatibility testing is required.** Python Workers run on Pyodide and are still in beta:

- The API avoids native-only packages. It uses httpx, pydantic and FastAPI, with no supabase-py and no database driver. Check that the packages install in your Wrangler version (newer setups use `pywrangler` with a `pyproject.toml` that lists `requirements.txt` dependencies).
- Cloudinary calls are plain HTTPS through httpx (no SDK). Test an upload in `wrangler dev`.
- Workers limit CPU time per request. The heavy work runs inside Postgres functions, so requests are short.
- Smoke test after deploy: `curl https://<worker>/health`, then sign in through the frontend and record a collection.

### Fallback: any Python host

If something doesn't work on Workers, run the same app with uvicorn on Render, Railway, Fly.io or a VM:

```bash
pip install -r requirements.txt
ENVIRONMENT=production SUPABASE_URL=… SUPABASE_ANON_KEY=… SUPABASE_SERVICE_ROLE_KEY=… CORS_ORIGINS=https://<site> \
  uvicorn app.main:app --host 0.0.0.0 --port 8000 --workers 2
```

## 4. Frontend on Vercel

1. Import the GitHub repository in Vercel and set **Root Directory** to `frontend` (Framework: Vite).
2. Add these environment variables:
   - `VITE_DEMO_MODE=false`
   - `VITE_API_URL=https://<your-worker>.workers.dev` (no trailing slash and no `/api/v1`)
   - `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`
3. Deploy. `frontend/vercel.json` handles SPA routing, security headers and asset caching.

To publish a **public demo** with no backend, deploy with `VITE_DEMO_MODE=true`. Data then stays in each visitor's browser.

## 5. First run

1. Open the site, sign up, and confirm your email.
2. Go to **Settings → Festival** and create the festival, with the opening balance carried over from last year. You become its admin.
3. Under **Committee**, invite the treasurer and volunteers.

## Checklist

- [ ] `ENVIRONMENT=production` on the API (turns off `/docs`)
- [ ] `CORS_ORIGINS` lists only your real frontend origin(s)
- [ ] Service-role key exists only in API secrets
- [ ] Supabase backups / PITR enabled
- [ ] `CLOUDINARY_URL` exists only in API secrets; Cloudinary console access limited to the treasurer/admin
- [ ] WhatsApp token (if used) is a System User token stored only in API secrets; the webhook has `WHATSAPP_APP_SECRET` set
