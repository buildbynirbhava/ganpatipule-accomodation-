-- ============================================================================
-- Ganpatipule Accommodation Management System
-- Migration 002: Row Level Security (RLS) Policies & Supabase Realtime
-- ============================================================================

-- Helper to verify an authenticated Supabase user is an active Admin
CREATE OR REPLACE FUNCTION public.is_active_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT EXISTS (
        SELECT 1
        FROM public.admin_profiles ap
        WHERE ap.user_id = auth.uid()
          AND ap.is_active = true
    );
$$;

-- Enable RLS on every table
ALTER TABLE public.camps ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.desks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.zones ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sleeping_slots ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.workstations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.desk_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.desk_presence ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.groups ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bed_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bed_slot_status ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.map_positions ENABLE ROW LEVEL SECURITY;

-- ----------------------------------------------------------------------------
-- Public / Non-PII Structural & Sanitized Realtime Read Policies
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS camps_public_read ON public.camps;
CREATE POLICY camps_public_read ON public.camps
    FOR SELECT TO anon, authenticated
    USING (is_active = true);

DROP POLICY IF EXISTS desks_public_read ON public.desks;
CREATE POLICY desks_public_read ON public.desks
    FOR SELECT TO anon, authenticated
    USING (is_active = true);

DROP POLICY IF EXISTS zones_public_read ON public.zones;
CREATE POLICY zones_public_read ON public.zones
    FOR SELECT TO anon, authenticated
    USING (is_archived = false);

DROP POLICY IF EXISTS sleeping_slots_public_read ON public.sleeping_slots;
CREATE POLICY sleeping_slots_public_read ON public.sleeping_slots
    FOR SELECT TO anon, authenticated
    USING (is_active = true);

DROP POLICY IF EXISTS bed_slot_status_public_read ON public.bed_slot_status;
CREATE POLICY bed_slot_status_public_read ON public.bed_slot_status
    FOR SELECT TO anon, authenticated
    USING (true);

DROP POLICY IF EXISTS map_positions_public_read ON public.map_positions;
CREATE POLICY map_positions_public_read ON public.map_positions
    FOR SELECT TO anon, authenticated
    USING (true);

DROP POLICY IF EXISTS desk_presence_public_read ON public.desk_presence;
CREATE POLICY desk_presence_public_read ON public.desk_presence
    FOR SELECT TO anon, authenticated
    USING (true);

-- ----------------------------------------------------------------------------
-- Admin-Only Policies for Sensitive Operational & PII Tables
-- (anon has ZERO direct read/write access to groups, bed_assignments,
--  desk_sessions, workstations, notifications, audit_logs, admin_profiles)
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS admin_profiles_self_read ON public.admin_profiles;
CREATE POLICY admin_profiles_self_read ON public.admin_profiles
    FOR SELECT TO authenticated
    USING (user_id = auth.uid() AND is_active = true);

DROP POLICY IF EXISTS groups_admin_read ON public.groups;
CREATE POLICY groups_admin_read ON public.groups
    FOR SELECT TO authenticated
    USING (public.is_active_admin());

DROP POLICY IF EXISTS bed_assignments_admin_read ON public.bed_assignments;
CREATE POLICY bed_assignments_admin_read ON public.bed_assignments
    FOR SELECT TO authenticated
    USING (public.is_active_admin());

DROP POLICY IF EXISTS audit_logs_admin_read ON public.audit_logs;
CREATE POLICY audit_logs_admin_read ON public.audit_logs
    FOR SELECT TO authenticated
    USING (public.is_active_admin());

DROP POLICY IF EXISTS workstations_admin_read ON public.workstations;
CREATE POLICY workstations_admin_read ON public.workstations
    FOR SELECT TO authenticated
    USING (public.is_active_admin());

DROP POLICY IF EXISTS desk_sessions_admin_read ON public.desk_sessions;
CREATE POLICY desk_sessions_admin_read ON public.desk_sessions
    FOR SELECT TO authenticated
    USING (public.is_active_admin());

DROP POLICY IF EXISTS notifications_admin_read ON public.notifications;
CREATE POLICY notifications_admin_read ON public.notifications
    FOR SELECT TO authenticated
    USING (public.is_active_admin());

DROP POLICY IF EXISTS zones_admin_write ON public.zones;
CREATE POLICY zones_admin_write ON public.zones
    FOR ALL TO authenticated
    USING (public.is_active_admin())
    WITH CHECK (public.is_active_admin());

DROP POLICY IF EXISTS map_positions_admin_write ON public.map_positions;
CREATE POLICY map_positions_admin_write ON public.map_positions
    FOR ALL TO authenticated
    USING (public.is_active_admin())
    WITH CHECK (public.is_active_admin());

-- ----------------------------------------------------------------------------
-- Explicit PostgreSQL Schema, Table & Sequence Grants
-- ----------------------------------------------------------------------------
GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;

GRANT ALL ON ALL TABLES IN SCHEMA public TO service_role;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO service_role;

-- Public / Volunteer-visible non-PII tables (RLS still enforced)
GRANT SELECT ON public.camps,
    public.desks,
    public.zones,
    public.sleeping_slots,
    public.bed_slot_status,
    public.map_positions,
    public.desk_presence
TO anon, authenticated;

-- Authenticated Admin-readable / writable tables (RLS enforces is_active_admin())
GRANT SELECT ON public.groups,
    public.bed_assignments,
    public.audit_logs,
    public.workstations,
    public.desk_sessions,
    public.notifications,
    public.admin_profiles
TO authenticated;

GRANT INSERT, UPDATE, DELETE ON public.zones, public.map_positions TO authenticated;

-- Restrict direct execution of internal/atomic functions to service_role only
REVOKE ALL ON FUNCTION public.sync_zone_slots_internal(uuid, text, text, text, integer, integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.enter_desk_session_atomic(uuid, text, uuid, text, text, text, timestamptz, boolean) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.allocate_beds_atomic(text, text, text[], text, text, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.release_bed_atomic(text, text, text, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.upsert_zone_atomic(uuid, uuid, text, text, text, text, integer, integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.archive_zone_atomic(uuid, uuid, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.leave_desk_session_atomic(text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.update_map_position_atomic(text, text, integer, integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.reset_map_positions_atomic(text) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.enter_desk_session_atomic(uuid, text, uuid, text, text, text, timestamptz, boolean) TO service_role;
GRANT EXECUTE ON FUNCTION public.allocate_beds_atomic(text, text, text[], text, text, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.release_bed_atomic(text, text, text, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.upsert_zone_atomic(uuid, uuid, text, text, text, text, integer, integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.archive_zone_atomic(uuid, uuid, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.leave_desk_session_atomic(text) TO service_role;
GRANT EXECUTE ON FUNCTION public.update_map_position_atomic(text, text, integer, integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.reset_map_positions_atomic(text) TO service_role;

-- ----------------------------------------------------------------------------
-- Enable Supabase Realtime on Sanitized Non-PII Tables
-- ----------------------------------------------------------------------------
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_publication_tables
        WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'bed_slot_status'
    ) THEN
        ALTER PUBLICATION supabase_realtime ADD TABLE public.bed_slot_status;
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_publication_tables
        WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'zones'
    ) THEN
        ALTER PUBLICATION supabase_realtime ADD TABLE public.zones;
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_publication_tables
        WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'sleeping_slots'
    ) THEN
        ALTER PUBLICATION supabase_realtime ADD TABLE public.sleeping_slots;
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_publication_tables
        WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'map_positions'
    ) THEN
        ALTER PUBLICATION supabase_realtime ADD TABLE public.map_positions;
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_publication_tables
        WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'desk_presence'
    ) THEN
        ALTER PUBLICATION supabase_realtime ADD TABLE public.desk_presence;
    END IF;
END $$;
