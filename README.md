# Ganpatipule Accommodation Management System

Production Next.js (App Router) + TypeScript + Supabase PostgreSQL + Supabase Auth + Supabase Realtime migration of the Ganpatipule Seminar Unified Volunteer & Admin System.

## Key Capabilities

- **Exact UI Fidelity**: Preserves the original HTML/CSS layout, desk color themes (Indian Female, Indian Male, Foreign Female, Foreign Male), bed matrix, bunk/floor grids, interactive 2D camp map, modals, keyboard Enter allocation flow, and responsive breakpoints.
- **Zero Mock Data**: All operational state (zones, sleeping slots, bed allocations, representative groups, workstation sessions, map positions, audit logs) is persisted in Supabase PostgreSQL. Missing credentials or uninitialized schema renders an explicit configuration error rather than fallback demo data.
- **Atomic Server-Side Operations**: Group bed allocation, bed release (preserving historical records), and zone management execute via server-validated API handlers and atomic PostgreSQL `PL/pgSQL` RPC functions with row-level `FOR UPDATE` locking and partial unique indexes.
- **Multi-Device Workstation Control**: Strictly enforces one active workstation per desk (`uq_active_desk_session`), HttpOnly signed workstation/session cookies, takeover confirmation modal, immediate revocation of the previous device, and real-time takeover toast notification.
- **Real Supabase Realtime**: Uses `postgres_changes` on sanitized non-PII projection tables (`bed_slot_status`, `desk_presence`, `zones`, `sleeping_slots`, `map_positions`) so guest PII is never broadcast in realtime payloads.
- **Secure Admin Authentication**: Protected via Supabase Auth (email/password, forgot-password, password reset) + `admin_profiles` authorization check + Next.js middleware & server-side session verification.

## Quick Start

1. **Install dependencies**:
   ```bash
   npm install
   ```

2. **Configure environment variables**:
   Copy `.env.example` to `.env.local` and fill in your Supabase project credentials:
   ```bash
   cp .env.example .env.local
   ```
   See [docs/SETUP_AND_DEPLOYMENT.md](docs/SETUP_AND_DEPLOYMENT.md) for full Supabase, SQL migration, Admin provisioning, GitHub, and Vercel deployment instructions.

3. **Run development server**:
   ```bash
   npm run dev
   ```

## Scripts

- `npm run dev` — Start local development server
- `npm run build` — Create production build
- `npm run start` — Start production server
- `npm run typecheck` — Run `tsc --noEmit`
- `npm run lint` — Run ESLint
- `npm test` — Run Vitest unit tests
