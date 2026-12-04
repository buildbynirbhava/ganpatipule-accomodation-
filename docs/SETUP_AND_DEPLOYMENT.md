# Setup, Database & Deployment Guide

Follow these steps to configure Supabase, provision an Admin user, run locally, push to GitHub, and deploy to Vercel.

---

## 1. Create a Supabase Project

1. Sign in to [Supabase](https://supabase.com) and click **New Project**.
2. Choose your organization, enter a project name (e.g., `ganpatipule-accommodation`), set a strong database password, and select a region close to your users (e.g., Mumbai `ap-south-1`).
3. Wait for the database to finish provisioning.
4. Open **Project Settings → API** and note:
   - **Project URL** (`NEXT_PUBLIC_SUPABASE_URL`)
   - **anon / public key** (`NEXT_PUBLIC_SUPABASE_ANON_KEY`)
   - **service_role key** (`SUPABASE_SERVICE_ROLE_KEY`) — **keep secret, server-only!**

---

## 2. Run Database Migrations

Open **SQL Editor** in your Supabase Dashboard and execute the three migration files in exact order:

1. `supabase/migrations/001_initial_schema.sql` — Creates all tables (`camps`, `desks`, `zones`, `sleeping_slots`, `workstations`, `desk_sessions`, `desk_presence`, `groups`, `bed_assignments`, `bed_slot_status`, `admin_profiles`, `audit_logs`, `notifications`, `map_positions`), partial unique indexes, and atomic PL/pgSQL functions.
2. `supabase/migrations/002_rls_and_realtime.sql` — Enables Row Level Security (RLS), configures explicit role grants, locks sensitive operational/PII tables from `anon`, restricts atomic RPC execution to `service_role`, and adds sanitized projection tables to `supabase_realtime`.
3. `supabase/migrations/003_seed_camp_structure.sql` — Seeds the active camp, 4 desks, 30 initial zones (tents & dormitories), sleeping slots, and default 2D map coordinates (with **zero** fake occupancy).
4. `supabase/migrations/005_fast_snapshot_rpc.sql` — *(Recommended performance boost)* Adds `get_camp_snapshot_json` so workspace and admin dashboard snapshots load in a single SQL round-trip.

---

## 3. Provision Admin Authentication

Public admin registration is intentionally disabled. To create an Admin account:

1. In Supabase Dashboard, go to **Authentication → Users → Add user → Create new user**.
2. Enter the admin's email and a strong password, and check **Auto Confirm User**.
3. Copy the newly created user's **UUID** (`id`).
4. Run the following SQL in the Supabase **SQL Editor**, replacing the UUID and email:

```sql
INSERT INTO public.admin_profiles (user_id, email, full_name, role, is_active)
VALUES (
  'PASTE-AUTH-USER-UUID-HERE',
  'admin@ganpatipuleseminar.org',
  'Camp Administrator',
  'admin',
  true
);
```

5. *(Optional for Forgot Password emails)* In **Authentication → URL Configuration**, set:
   - **Site URL**: `https://your-vercel-domain.vercel.app` (or `http://localhost:3000` for local testing)
   - **Redirect URLs**:
     - `http://localhost:3000/api/auth/callback`
     - `https://your-vercel-domain.vercel.app/api/auth/callback`

---

## 4. Configure Local Environment

1. Copy `.env.example` to `.env.local` in the project root:
   ```bash
   cp .env.example .env.local
   ```
2. Populate `.env.local`:
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `SUPABASE_SERVICE_ROLE_KEY`
   - `WORKSTATION_COOKIE_SECRET` — generate a 64-character hex string:
     ```bash
     node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
     ```
   - `NEXT_PUBLIC_SITE_URL=http://localhost:3000`
3. Start the app:
   ```bash
   npm install
   npm run dev
   ```
4. Verify health at `http://localhost:3000/api/health` (returns `{ "ok": true, ... }`).

---

## 5. Upload to GitHub

`.gitignore` excludes `.env.local`, `node_modules`, `.next`, and private keys.

```bash
git add .
git commit -m "Initial Ganpatipule Accommodation Next.js + Supabase implementation"
git branch -M main
git remote add origin https://github.com/<your-username>/ganpatipule-accommodation.git
git push -u origin main
```

---

## 6. Deploy to Vercel

1. Sign in to [Vercel](https://vercel.com) and click **Add New → Project**.
2. Import your GitHub repository.
3. Under **Environment Variables**, add:
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `SUPABASE_SERVICE_ROLE_KEY` *(Server-only)*
   - `WORKSTATION_COOKIE_SECRET` *(Server-only)*
   - `NEXT_PUBLIC_SITE_URL` *(Set to your production `https://...vercel.app` URL)*
4. Click **Deploy**.
5. After deployment, update Supabase **Authentication → URL Configuration** with your live Vercel URL so Admin password reset links redirect properly.
