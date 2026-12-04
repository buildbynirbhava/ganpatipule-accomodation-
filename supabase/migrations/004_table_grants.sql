-- ============================================================================
-- Ganpatipule Accommodation Management System
-- Migration 004: Explicit Schema, Table & Sequence Grants for Supabase Roles
-- Run this in Supabase SQL Editor if you see "permission denied for table ..."
-- ============================================================================

GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;

GRANT ALL ON ALL TABLES IN SCHEMA public TO service_role;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO service_role;

GRANT SELECT ON public.camps,
    public.desks,
    public.zones,
    public.sleeping_slots,
    public.bed_slot_status,
    public.map_positions,
    public.desk_presence
TO anon, authenticated;

GRANT SELECT ON public.groups,
    public.bed_assignments,
    public.audit_logs,
    public.workstations,
    public.desk_sessions,
    public.notifications,
    public.admin_profiles
TO authenticated;

GRANT INSERT, UPDATE, DELETE ON public.zones, public.map_positions TO authenticated;
