-- ============================================================================
-- Ganpatipule Accommodation Management System
-- Migration 001: Core Schema, Constraints, and Atomic PL/pgSQL Functions
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ----------------------------------------------------------------------------
-- 1. Core Camp, Desks, Zones, and Sleeping Slots
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.camps (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    slug text NOT NULL UNIQUE,
    name text NOT NULL,
    is_active boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.desks (
    id text PRIMARY KEY,
    camp_id uuid NOT NULL REFERENCES public.camps(id) ON DELETE CASCADE,
    label text NOT NULL,
    short_badge text NOT NULL,
    sec_class text NOT NULL,
    display_order integer NOT NULL,
    is_active boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.zones (
    id text PRIMARY KEY,
    camp_id uuid NOT NULL REFERENCES public.camps(id) ON DELETE CASCADE,
    desk_id text NOT NULL REFERENCES public.desks(id),
    name text NOT NULL,
    kind text NOT NULL CHECK (kind IN ('tent', 'dorm')),
    bunk_count integer NOT NULL DEFAULT 0 CHECK (bunk_count >= 0),
    capacity integer NOT NULL CHECK (capacity >= 1),
    display_order integer NOT NULL DEFAULT 0,
    is_archived boolean NOT NULL DEFAULT false,
    archived_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_zones_camp_desk_active
    ON public.zones (camp_id, desk_id, is_archived, display_order);

CREATE TABLE IF NOT EXISTS public.sleeping_slots (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    camp_id uuid NOT NULL REFERENCES public.camps(id) ON DELETE CASCADE,
    zone_id text NOT NULL REFERENCES public.zones(id) ON DELETE CASCADE,
    slot_key text NOT NULL,
    label text NOT NULL,
    short_num text NOT NULL,
    tier text NOT NULL CHECK (tier IN ('standard', 'lower', 'upper', 'floor')),
    bunk_index integer,
    floor_number integer,
    sort_order integer NOT NULL DEFAULT 0,
    is_active boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (zone_id, slot_key)
);

CREATE INDEX IF NOT EXISTS idx_sleeping_slots_zone_active
    ON public.sleeping_slots (zone_id, is_active, sort_order);

-- ----------------------------------------------------------------------------
-- 2. Workstations & Multi-Device Desk Sessions
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.workstations (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    camp_id uuid NOT NULL REFERENCES public.camps(id) ON DELETE CASCADE,
    device_name text NOT NULL,
    user_agent_summary text NOT NULL DEFAULT '',
    last_seen_at timestamptz NOT NULL DEFAULT now(),
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.desk_sessions (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    camp_id uuid NOT NULL REFERENCES public.camps(id) ON DELETE CASCADE,
    desk_id text NOT NULL REFERENCES public.desks(id),
    workstation_id uuid NOT NULL REFERENCES public.workstations(id) ON DELETE CASCADE,
    session_token_hash text NOT NULL UNIQUE,
    status text NOT NULL CHECK (status IN ('active', 'revoked', 'expired', 'ended')),
    revoked_reason text,
    superseded_by_session_id uuid,
    started_at timestamptz NOT NULL DEFAULT now(),
    last_seen_at timestamptz NOT NULL DEFAULT now(),
    expires_at timestamptz NOT NULL,
    revoked_at timestamptz
);

-- Enforce strictly one active workstation session per desk
CREATE UNIQUE INDEX IF NOT EXISTS uq_active_desk_session
    ON public.desk_sessions (desk_id)
    WHERE status = 'active';

CREATE INDEX IF NOT EXISTS idx_desk_sessions_workstation_status
    ON public.desk_sessions (workstation_id, status);

-- Sanitized Realtime desk presence projection (NO tokens or PII)
CREATE TABLE IF NOT EXISTS public.desk_presence (
    desk_id text PRIMARY KEY REFERENCES public.desks(id) ON DELETE CASCADE,
    camp_id uuid NOT NULL REFERENCES public.camps(id) ON DELETE CASCADE,
    active_workstation_id uuid REFERENCES public.workstations(id) ON DELETE SET NULL,
    active_device_name text,
    started_at timestamptz,
    updated_at timestamptz NOT NULL DEFAULT now()
);

-- ----------------------------------------------------------------------------
-- 3. Groups & Bed Assignments (Historical Records Preserved)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.groups (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    camp_id uuid NOT NULL REFERENCES public.camps(id) ON DELETE CASCADE,
    desk_id text NOT NULL REFERENCES public.desks(id),
    zone_id text NOT NULL REFERENCES public.zones(id),
    rep_name text NOT NULL,
    rep_id_or_phone text NOT NULL,
    category text NOT NULL,
    allocated_by_workstation_id uuid REFERENCES public.workstations(id),
    allocated_by_session_id uuid REFERENCES public.desk_sessions(id),
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_groups_zone_created
    ON public.groups (zone_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.bed_assignments (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    camp_id uuid NOT NULL REFERENCES public.camps(id) ON DELETE CASCADE,
    desk_id text NOT NULL REFERENCES public.desks(id),
    zone_id text NOT NULL REFERENCES public.zones(id),
    slot_id uuid NOT NULL REFERENCES public.sleeping_slots(id),
    group_id uuid NOT NULL REFERENCES public.groups(id),
    status text NOT NULL CHECK (status IN ('occupied', 'released')),
    release_reason text CHECK (release_reason IN ('mistake', 'user-request') OR release_reason IS NULL),
    allocated_at timestamptz NOT NULL DEFAULT now(),
    released_at timestamptz,
    allocated_by_session_id uuid REFERENCES public.desk_sessions(id),
    released_by_session_id uuid REFERENCES public.desk_sessions(id),
    created_at timestamptz NOT NULL DEFAULT now()
);

-- Prevent duplicate active assignments on the same sleeping slot
CREATE UNIQUE INDEX IF NOT EXISTS uq_active_slot_assignment
    ON public.bed_assignments (slot_id)
    WHERE status = 'occupied';

CREATE INDEX IF NOT EXISTS idx_bed_assignments_zone_status
    ON public.bed_assignments (zone_id, status);

-- Sanitized Realtime status projection (NO guest PII)
CREATE TABLE IF NOT EXISTS public.bed_slot_status (
    slot_id uuid PRIMARY KEY REFERENCES public.sleeping_slots(id) ON DELETE CASCADE,
    camp_id uuid NOT NULL REFERENCES public.camps(id) ON DELETE CASCADE,
    desk_id text NOT NULL REFERENCES public.desks(id),
    zone_id text NOT NULL REFERENCES public.zones(id) ON DELETE CASCADE,
    slot_key text NOT NULL,
    occupancy_status text NOT NULL DEFAULT 'available' CHECK (occupancy_status IN ('available', 'occupied')),
    change_tag text CHECK (change_tag IN ('mistake', 'user-request') OR change_tag IS NULL),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_bed_slot_status_zone
    ON public.bed_slot_status (zone_id, occupancy_status);

-- ----------------------------------------------------------------------------
-- 4. Admin Profiles, Audit Logs, Notifications, Map Positions
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.admin_profiles (
    user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    email text NOT NULL UNIQUE,
    full_name text NOT NULL DEFAULT '',
    role text NOT NULL DEFAULT 'admin' CHECK (role IN ('admin', 'super_admin')),
    is_active boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.audit_logs (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    camp_id uuid NOT NULL REFERENCES public.camps(id) ON DELETE CASCADE,
    actor_type text NOT NULL CHECK (actor_type IN ('volunteer', 'admin', 'system')),
    actor_id text NOT NULL,
    desk_id text,
    zone_id text,
    action text NOT NULL,
    details jsonb NOT NULL DEFAULT '{}'::jsonb,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_created
    ON public.audit_logs (created_at DESC);

CREATE TABLE IF NOT EXISTS public.notifications (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    camp_id uuid NOT NULL REFERENCES public.camps(id) ON DELETE CASCADE,
    target_workstation_id uuid REFERENCES public.workstations(id) ON DELETE CASCADE,
    desk_id text,
    kind text NOT NULL,
    title text NOT NULL,
    message text NOT NULL,
    is_read boolean NOT NULL DEFAULT false,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_notifications_workstation
    ON public.notifications (target_workstation_id, is_read, created_at DESC);

CREATE TABLE IF NOT EXISTS public.map_positions (
    zone_id text PRIMARY KEY REFERENCES public.zones(id) ON DELETE CASCADE,
    camp_id uuid NOT NULL REFERENCES public.camps(id) ON DELETE CASCADE,
    pos_left integer NOT NULL,
    pos_top integer NOT NULL,
    updated_at timestamptz NOT NULL DEFAULT now()
);

-- ----------------------------------------------------------------------------
-- 5. Helper & Atomic Business Logic Functions
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.is_foreign_dorm(p_desk_id text, p_kind text)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
AS $$
    SELECT (p_desk_id IN ('foreign-female', 'foreign-male')) AND p_kind = 'dorm';
$$;

-- Sync sleeping slots and sanitized status rows for a zone atomically
CREATE OR REPLACE FUNCTION public.sync_zone_slots_internal(
    p_camp_id uuid,
    p_zone_id text,
    p_desk_id text,
    p_kind text,
    p_bunk_count integer,
    p_capacity integer
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_is_fd boolean;
    v_bunks integer;
    v_total integer;
    v_floor_count integer;
    v_expected_keys text[] := ARRAY[]::text[];
    v_orphaned_count integer := 0;
    v_k integer;
    v_f integer;
    v_floor_num integer;
    v_b integer;
    v_pad text;
    v_slot_id uuid;
    v_sort integer := 0;
BEGIN
    v_is_fd := public.is_foreign_dorm(p_desk_id, p_kind);

    IF v_is_fd THEN
        v_bunks := GREATEST(0, COALESCE(p_bunk_count, 0));
        v_total := GREATEST(v_bunks * 2, COALESCE(p_capacity, v_bunks * 2));
        v_floor_count := v_total - (v_bunks * 2);

        FOR v_k IN 1..v_bunks LOOP
            v_expected_keys := array_append(v_expected_keys, 'L-' || v_k);
            v_expected_keys := array_append(v_expected_keys, 'U-' || v_k);
        END LOOP;
        FOR v_f IN 0..(v_floor_count - 1) LOOP
            v_floor_num := v_bunks + 1 + v_f;
            v_expected_keys := array_append(v_expected_keys, 'F-' || v_floor_num);
        END LOOP;
    ELSE
        v_bunks := 0;
        v_total := GREATEST(1, COALESCE(p_capacity, 30));
        FOR v_b IN 1..v_total LOOP
            v_expected_keys := array_append(v_expected_keys, 'S-' || v_b);
        END LOOP;
    END IF;

    -- Prevent removal of any currently occupied bed
    SELECT COUNT(*)
    INTO v_orphaned_count
    FROM public.bed_assignments ba
    JOIN public.sleeping_slots ss ON ss.id = ba.slot_id
    WHERE ba.zone_id = p_zone_id
      AND ba.status = 'occupied'
      AND NOT (ss.slot_key = ANY(v_expected_keys));

    IF v_orphaned_count > 0 THEN
        RAISE EXCEPTION 'CANNOT_REMOVE_OCCUPIED_BEDS: % occupied bed(s) would be removed by this bed count.', v_orphaned_count;
    END IF;

    -- Deactivate slots outside the new configuration
    UPDATE public.sleeping_slots
    SET is_active = false
    WHERE zone_id = p_zone_id
      AND NOT (slot_key = ANY(v_expected_keys));

    DELETE FROM public.bed_slot_status bss
    USING public.sleeping_slots ss
    WHERE bss.slot_id = ss.id
      AND ss.zone_id = p_zone_id
      AND ss.is_active = false;

    -- Upsert expected slots
    IF v_is_fd THEN
        FOR v_k IN 1..v_bunks LOOP
            v_sort := v_sort + 1;
            INSERT INTO public.sleeping_slots (camp_id, zone_id, slot_key, label, short_num, tier, bunk_index, floor_number, sort_order, is_active)
            VALUES (p_camp_id, p_zone_id, 'L-' || v_k, 'L' || v_k, 'L' || v_k, 'lower', v_k, NULL, v_sort, true)
            ON CONFLICT (zone_id, slot_key) DO UPDATE SET
                label = EXCLUDED.label,
                short_num = EXCLUDED.short_num,
                tier = EXCLUDED.tier,
                bunk_index = EXCLUDED.bunk_index,
                floor_number = NULL,
                sort_order = EXCLUDED.sort_order,
                is_active = true
            RETURNING id INTO v_slot_id;

            INSERT INTO public.bed_slot_status (slot_id, camp_id, desk_id, zone_id, slot_key, occupancy_status, change_tag)
            VALUES (v_slot_id, p_camp_id, p_desk_id, p_zone_id, 'L-' || v_k, 'available', NULL)
            ON CONFLICT (slot_id) DO UPDATE SET desk_id = EXCLUDED.desk_id, updated_at = now();

            v_sort := v_sort + 1;
            INSERT INTO public.sleeping_slots (camp_id, zone_id, slot_key, label, short_num, tier, bunk_index, floor_number, sort_order, is_active)
            VALUES (p_camp_id, p_zone_id, 'U-' || v_k, 'U' || v_k, 'U' || v_k, 'upper', v_k, NULL, v_sort, true)
            ON CONFLICT (zone_id, slot_key) DO UPDATE SET
                label = EXCLUDED.label,
                short_num = EXCLUDED.short_num,
                tier = EXCLUDED.tier,
                bunk_index = EXCLUDED.bunk_index,
                floor_number = NULL,
                sort_order = EXCLUDED.sort_order,
                is_active = true
            RETURNING id INTO v_slot_id;

            INSERT INTO public.bed_slot_status (slot_id, camp_id, desk_id, zone_id, slot_key, occupancy_status, change_tag)
            VALUES (v_slot_id, p_camp_id, p_desk_id, p_zone_id, 'U-' || v_k, 'available', NULL)
            ON CONFLICT (slot_id) DO UPDATE SET desk_id = EXCLUDED.desk_id, updated_at = now();
        END LOOP;

        FOR v_f IN 0..(v_floor_count - 1) LOOP
            v_floor_num := v_bunks + 1 + v_f;
            v_sort := v_sort + 1;
            INSERT INTO public.sleeping_slots (camp_id, zone_id, slot_key, label, short_num, tier, bunk_index, floor_number, sort_order, is_active)
            VALUES (p_camp_id, p_zone_id, 'F-' || v_floor_num, 'Floor ' || v_floor_num, v_floor_num::text, 'floor', NULL, v_floor_num, v_sort, true)
            ON CONFLICT (zone_id, slot_key) DO UPDATE SET
                label = EXCLUDED.label,
                short_num = EXCLUDED.short_num,
                tier = EXCLUDED.tier,
                bunk_index = NULL,
                floor_number = EXCLUDED.floor_number,
                sort_order = EXCLUDED.sort_order,
                is_active = true
            RETURNING id INTO v_slot_id;

            INSERT INTO public.bed_slot_status (slot_id, camp_id, desk_id, zone_id, slot_key, occupancy_status, change_tag)
            VALUES (v_slot_id, p_camp_id, p_desk_id, p_zone_id, 'F-' || v_floor_num, 'available', NULL)
            ON CONFLICT (slot_id) DO UPDATE SET desk_id = EXCLUDED.desk_id, updated_at = now();
        END LOOP;
    ELSE
        FOR v_b IN 1..v_total LOOP
            v_sort := v_sort + 1;
            v_pad := CASE WHEN v_b < 10 THEN '0' || v_b ELSE v_b::text END;
            INSERT INTO public.sleeping_slots (camp_id, zone_id, slot_key, label, short_num, tier, bunk_index, floor_number, sort_order, is_active)
            VALUES (p_camp_id, p_zone_id, 'S-' || v_b, 'B-' || v_pad, 'B-' || v_pad, 'standard', NULL, v_b, v_sort, true)
            ON CONFLICT (zone_id, slot_key) DO UPDATE SET
                label = EXCLUDED.label,
                short_num = EXCLUDED.short_num,
                tier = EXCLUDED.tier,
                bunk_index = NULL,
                floor_number = EXCLUDED.floor_number,
                sort_order = EXCLUDED.sort_order,
                is_active = true
            RETURNING id INTO v_slot_id;

            INSERT INTO public.bed_slot_status (slot_id, camp_id, desk_id, zone_id, slot_key, occupancy_status, change_tag)
            VALUES (v_slot_id, p_camp_id, p_desk_id, p_zone_id, 'S-' || v_b, 'available', NULL)
            ON CONFLICT (slot_id) DO UPDATE SET desk_id = EXCLUDED.desk_id, updated_at = now();
        END LOOP;
    END IF;
END;
$$;

-- ----------------------------------------------------------------------------
-- 6. Atomic Workstation Session Entry / Takeover
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.enter_desk_session_atomic(
    p_camp_id uuid,
    p_desk_id text,
    p_workstation_id uuid,
    p_device_name text,
    p_user_agent_summary text,
    p_token_hash text,
    p_expires_at timestamptz,
    p_confirm_takeover boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_desk record;
    v_existing record;
    v_existing_ws record;
    v_new_session_id uuid;
    v_ws_id uuid;
    v_did_takeover boolean := false;
    v_prev_device_name text := NULL;
BEGIN
    SELECT * INTO v_desk FROM public.desks WHERE id = p_desk_id AND camp_id = p_camp_id AND is_active = true FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'DESK_NOT_FOUND';
    END IF;

    -- Expire stale sessions for this desk first
    UPDATE public.desk_sessions
    SET status = 'expired'
    WHERE desk_id = p_desk_id
      AND status = 'active'
      AND expires_at <= now();

    -- Upsert workstation
    IF p_workstation_id IS NOT NULL THEN
        INSERT INTO public.workstations (id, camp_id, device_name, user_agent_summary, last_seen_at)
        VALUES (p_workstation_id, p_camp_id, p_device_name, COALESCE(p_user_agent_summary, ''), now())
        ON CONFLICT (id) DO UPDATE SET
            device_name = EXCLUDED.device_name,
            user_agent_summary = EXCLUDED.user_agent_summary,
            last_seen_at = now()
        RETURNING id INTO v_ws_id;
    ELSE
        INSERT INTO public.workstations (camp_id, device_name, user_agent_summary, last_seen_at)
        VALUES (p_camp_id, p_device_name, COALESCE(p_user_agent_summary, ''), now())
        RETURNING id INTO v_ws_id;
    END IF;

    -- Check existing active session on this desk
    SELECT * INTO v_existing
    FROM public.desk_sessions
    WHERE desk_id = p_desk_id AND status = 'active'
    FOR UPDATE;

    IF FOUND THEN
        SELECT * INTO v_existing_ws FROM public.workstations WHERE id = v_existing.workstation_id;
        v_prev_device_name := COALESCE(v_existing_ws.device_name, 'Another Device');

        IF v_existing.workstation_id <> v_ws_id AND NOT p_confirm_takeover THEN
            RETURN jsonb_build_object(
                'status', 'conflict',
                'desk_id', p_desk_id,
                'desk_label', v_desk.label,
                'active_device_name', v_prev_device_name,
                'started_at', v_existing.started_at
            );
        END IF;

        v_did_takeover := (v_existing.workstation_id <> v_ws_id);
        v_new_session_id := gen_random_uuid();

        UPDATE public.desk_sessions
        SET status = 'revoked',
            revoked_reason = CASE WHEN v_did_takeover THEN 'takeover' ELSE 'restarted' END,
            superseded_by_session_id = v_new_session_id,
            revoked_at = now()
        WHERE id = v_existing.id;

        IF v_did_takeover THEN
            INSERT INTO public.notifications (camp_id, target_workstation_id, desk_id, kind, title, message)
            VALUES (
                p_camp_id,
                v_existing.workstation_id,
                p_desk_id,
                'desk_takeover',
                v_desk.label || ' Desk Logged Out',
                'Another operator (' || p_device_name || ') has entered the ' || v_desk.label || ' desk. You have been logged out from this desk.'
            );
        END IF;
    ELSE
        v_new_session_id := gen_random_uuid();
    END IF;

    INSERT INTO public.desk_sessions (
        id, camp_id, desk_id, workstation_id, session_token_hash, status, started_at, last_seen_at, expires_at
    ) VALUES (
        v_new_session_id, p_camp_id, p_desk_id, v_ws_id, p_token_hash, 'active', now(), now(), p_expires_at
    );

    INSERT INTO public.desk_presence (
        desk_id, camp_id, active_workstation_id, active_device_name, started_at, updated_at
    ) VALUES (
        p_desk_id, p_camp_id, v_ws_id, p_device_name, now(), now()
    )
    ON CONFLICT (desk_id) DO UPDATE SET
        active_workstation_id = EXCLUDED.active_workstation_id,
        active_device_name = EXCLUDED.active_device_name,
        started_at = EXCLUDED.started_at,
        updated_at = now();

    INSERT INTO public.audit_logs (camp_id, actor_type, actor_id, desk_id, action, details)
    VALUES (
        p_camp_id,
        'volunteer',
        v_ws_id::text,
        p_desk_id,
        CASE WHEN v_did_takeover THEN 'desk_takeover' ELSE 'desk_enter' END,
        jsonb_build_object(
            'device_name', p_device_name,
            'previous_device_name', v_prev_device_name,
            'session_id', v_new_session_id
        )
    );

    RETURN jsonb_build_object(
        'status', 'entered',
        'session_id', v_new_session_id,
        'workstation_id', v_ws_id,
        'desk_id', p_desk_id,
        'desk_label', v_desk.label,
        'did_takeover', v_did_takeover,
        'logged_out_device_name', v_prev_device_name
    );
END;
$$;

-- ----------------------------------------------------------------------------
-- 7. Atomic Group Bed Allocation
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.allocate_beds_atomic(
    p_session_token_hash text,
    p_zone_id text,
    p_slot_keys text[],
    p_rep_name text,
    p_rep_id text,
    p_category text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_session record;
    v_zone record;
    v_group_id uuid;
    v_now timestamptz := now();
    v_unique_keys text[];
    v_locked_slots record;
    v_slot_ids uuid[] := ARRAY[]::uuid[];
    v_slot_labels text[] := ARRAY[]::text[];
    v_occupied_labels text[] := ARRAY[]::text[];
    v_found_count integer := 0;
BEGIN
    IF p_slot_keys IS NULL OR array_length(p_slot_keys, 1) IS NULL THEN
        RAISE EXCEPTION 'NO_SLOTS_SELECTED';
    END IF;

    SELECT ARRAY(SELECT DISTINCT k FROM unnest(p_slot_keys) AS k) INTO v_unique_keys;

    -- 1. Validate active workstation desk session
    SELECT * INTO v_session
    FROM public.desk_sessions
    WHERE session_token_hash = p_session_token_hash
      AND status = 'active'
      AND expires_at > v_now
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'SESSION_INVALID_OR_EXPIRED';
    END IF;

    -- 2. Validate zone belongs to session's desk and is active
    SELECT * INTO v_zone
    FROM public.zones
    WHERE id = p_zone_id
      AND camp_id = v_session.camp_id
      AND is_archived = false
    FOR SHARE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'ZONE_NOT_FOUND';
    END IF;

    IF v_zone.desk_id <> v_session.desk_id THEN
        RAISE EXCEPTION 'DESK_PERMISSION_DENIED';
    END IF;

    -- 3. Lock target sleeping_slots in deterministic order to avoid deadlocks
    FOR v_locked_slots IN
        SELECT ss.id, ss.slot_key, ss.label,
               EXISTS (
                   SELECT 1 FROM public.bed_assignments ba
                   WHERE ba.slot_id = ss.id AND ba.status = 'occupied'
               ) AS is_occupied
        FROM public.sleeping_slots ss
        WHERE ss.zone_id = p_zone_id
          AND ss.is_active = true
          AND ss.slot_key = ANY(v_unique_keys)
        ORDER BY ss.sort_order
        FOR UPDATE OF ss
    LOOP
        v_found_count := v_found_count + 1;
        IF v_locked_slots.is_occupied THEN
            v_occupied_labels := array_append(v_occupied_labels, v_locked_slots.label);
        ELSE
            v_slot_ids := array_append(v_slot_ids, v_locked_slots.id);
            v_slot_labels := array_append(v_slot_labels, v_locked_slots.label);
        END IF;
    END LOOP;

    IF v_found_count <> array_length(v_unique_keys, 1) THEN
        RAISE EXCEPTION 'INVALID_SLEEPING_SLOTS';
    END IF;

    IF array_length(v_occupied_labels, 1) IS NOT NULL THEN
        RAISE EXCEPTION 'SLOTS_ALREADY_OCCUPIED: %', array_to_string(v_occupied_labels, ', ');
    END IF;

    -- 4. Create group
    INSERT INTO public.groups (
        camp_id, desk_id, zone_id, rep_name, rep_id_or_phone, category,
        allocated_by_workstation_id, allocated_by_session_id, created_at
    ) VALUES (
        v_session.camp_id, v_zone.desk_id, v_zone.id, trim(p_rep_name), trim(p_rep_id), trim(p_category),
        v_session.workstation_id, v_session.id, v_now
    )
    RETURNING id INTO v_group_id;

    -- 5. Create bed assignments
    INSERT INTO public.bed_assignments (
        camp_id, desk_id, zone_id, slot_id, group_id, status, allocated_at, allocated_by_session_id
    )
    SELECT v_session.camp_id, v_zone.desk_id, v_zone.id, sid, v_group_id, 'occupied', v_now, v_session.id
    FROM unnest(v_slot_ids) AS sid;

    -- 6. Update sanitized realtime status projection
    UPDATE public.bed_slot_status
    SET occupancy_status = 'occupied',
        change_tag = NULL,
        updated_at = v_now
    WHERE slot_id = ANY(v_slot_ids);

    -- 7. Update session activity
    UPDATE public.desk_sessions SET last_seen_at = v_now WHERE id = v_session.id;
    UPDATE public.workstations SET last_seen_at = v_now WHERE id = v_session.workstation_id;

    -- 8. Record audit event
    INSERT INTO public.audit_logs (camp_id, actor_type, actor_id, desk_id, zone_id, action, details)
    VALUES (
        v_session.camp_id,
        'volunteer',
        v_session.workstation_id::text,
        v_zone.desk_id,
        v_zone.id,
        'allocate_beds',
        jsonb_build_object(
            'group_id', v_group_id,
            'slot_keys', v_unique_keys,
            'slot_labels', v_slot_labels,
            'count', array_length(v_slot_ids, 1),
            'category', trim(p_category)
        )
    );

    RETURN jsonb_build_object(
        'group_id', v_group_id,
        'zone_id', v_zone.id,
        'zone_name', v_zone.name,
        'slot_labels', v_slot_labels,
        'allocated_at', v_now
    );
END;
$$;

-- ----------------------------------------------------------------------------
-- 8. Atomic Bed Release (Preserves Historical Record)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.release_bed_atomic(
    p_session_token_hash text,
    p_zone_id text,
    p_slot_key text,
    p_reason text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_session record;
    v_zone record;
    v_slot record;
    v_assignment record;
    v_now timestamptz := now();
BEGIN
    IF p_reason NOT IN ('mistake', 'user-request') THEN
        RAISE EXCEPTION 'INVALID_RELEASE_REASON';
    END IF;

    SELECT * INTO v_session
    FROM public.desk_sessions
    WHERE session_token_hash = p_session_token_hash
      AND status = 'active'
      AND expires_at > v_now
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'SESSION_INVALID_OR_EXPIRED';
    END IF;

    SELECT * INTO v_zone
    FROM public.zones
    WHERE id = p_zone_id
      AND camp_id = v_session.camp_id
      AND is_archived = false;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'ZONE_NOT_FOUND';
    END IF;

    IF v_zone.desk_id <> v_session.desk_id THEN
        RAISE EXCEPTION 'DESK_PERMISSION_DENIED';
    END IF;

    SELECT * INTO v_slot
    FROM public.sleeping_slots
    WHERE zone_id = p_zone_id
      AND slot_key = p_slot_key
      AND is_active = true
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'SLOT_NOT_FOUND';
    END IF;

    SELECT * INTO v_assignment
    FROM public.bed_assignments
    WHERE slot_id = v_slot.id
      AND status = 'occupied'
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'SLOT_NOT_OCCUPIED';
    END IF;

    UPDATE public.bed_assignments
    SET status = 'released',
        release_reason = p_reason,
        released_at = v_now,
        released_by_session_id = v_session.id
    WHERE id = v_assignment.id;

    UPDATE public.bed_slot_status
    SET occupancy_status = 'available',
        change_tag = p_reason,
        updated_at = v_now
    WHERE slot_id = v_slot.id;

    UPDATE public.desk_sessions SET last_seen_at = v_now WHERE id = v_session.id;
    UPDATE public.workstations SET last_seen_at = v_now WHERE id = v_session.workstation_id;

    INSERT INTO public.audit_logs (camp_id, actor_type, actor_id, desk_id, zone_id, action, details)
    VALUES (
        v_session.camp_id,
        'volunteer',
        v_session.workstation_id::text,
        v_zone.desk_id,
        v_zone.id,
        'release_bed',
        jsonb_build_object(
            'assignment_id', v_assignment.id,
            'slot_key', v_slot.slot_key,
            'slot_label', v_slot.label,
            'reason', p_reason
        )
    );

    RETURN jsonb_build_object(
        'assignment_id', v_assignment.id,
        'zone_id', v_zone.id,
        'slot_key', v_slot.slot_key,
        'slot_label', v_slot.label,
        'reason', p_reason,
        'released_at', v_now
    );
END;
$$;

-- ----------------------------------------------------------------------------
-- 9. Atomic Admin Zone Upsert & Archive
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.upsert_zone_atomic(
    p_admin_user_id uuid,
    p_camp_id uuid,
    p_zone_id text,
    p_name text,
    p_desk_id text,
    p_kind text,
    p_bunk_count integer,
    p_capacity integer
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_admin record;
    v_is_fd boolean;
    v_bunks integer;
    v_cap integer;
    v_zone_id text;
    v_is_new boolean := false;
    v_next_order integer;
    v_existing_count integer;
    v_col integer;
    v_row integer;
BEGIN
    SELECT * INTO v_admin
    FROM public.admin_profiles
    WHERE user_id = p_admin_user_id AND is_active = true;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'ADMIN_UNAUTHORIZED';
    END IF;

    IF trim(COALESCE(p_name, '')) = '' THEN
        RAISE EXCEPTION 'ZONE_NAME_REQUIRED';
    END IF;

    IF p_kind NOT IN ('tent', 'dorm') THEN
        RAISE EXCEPTION 'INVALID_ZONE_KIND';
    END IF;

    v_is_fd := public.is_foreign_dorm(p_desk_id, p_kind);
    v_bunks := CASE WHEN v_is_fd THEN GREATEST(0, COALESCE(p_bunk_count, 0)) ELSE 0 END;
    v_cap := CASE WHEN v_is_fd THEN GREATEST(COALESCE(p_capacity, 1), v_bunks * 2) ELSE GREATEST(1, COALESCE(p_capacity, 30)) END;

    IF p_zone_id IS NULL OR p_zone_id = '' THEN
        v_is_new := true;
        v_zone_id := 'z-custom-' || extract(epoch from clock_timestamp())::bigint || '-' || floor(random() * 1000)::int;
        SELECT COALESCE(MAX(display_order), 0) + 1 INTO v_next_order FROM public.zones WHERE camp_id = p_camp_id;
        SELECT COUNT(*) INTO v_existing_count FROM public.zones WHERE camp_id = p_camp_id AND is_archived = false;

        INSERT INTO public.zones (id, camp_id, desk_id, name, kind, bunk_count, capacity, display_order)
        VALUES (v_zone_id, p_camp_id, p_desk_id, trim(p_name), p_kind, v_bunks, v_cap, v_next_order);

        v_col := v_existing_count % 8;
        v_row := v_existing_count / 8;
        INSERT INTO public.map_positions (zone_id, camp_id, pos_left, pos_top)
        VALUES (v_zone_id, p_camp_id, 180 + v_col * 85, 470 + v_row * 56)
        ON CONFLICT (zone_id) DO NOTHING;
    ELSE
        v_zone_id := p_zone_id;
        UPDATE public.zones
        SET name = trim(p_name),
            desk_id = p_desk_id,
            kind = p_kind,
            bunk_count = v_bunks,
            capacity = v_cap,
            updated_at = now()
        WHERE id = v_zone_id AND camp_id = p_camp_id AND is_archived = false;

        IF NOT FOUND THEN
            RAISE EXCEPTION 'ZONE_NOT_FOUND';
        END IF;

        -- Keep existing occupied assignments synced if admin moved desk_id
        UPDATE public.bed_assignments SET desk_id = p_desk_id WHERE zone_id = v_zone_id AND status = 'occupied';
        UPDATE public.groups SET desk_id = p_desk_id WHERE zone_id = v_zone_id;
    END IF;

    PERFORM public.sync_zone_slots_internal(p_camp_id, v_zone_id, p_desk_id, p_kind, v_bunks, v_cap);

    INSERT INTO public.audit_logs (camp_id, actor_type, actor_id, desk_id, zone_id, action, details)
    VALUES (
        p_camp_id,
        'admin',
        p_admin_user_id::text,
        p_desk_id,
        v_zone_id,
        CASE WHEN v_is_new THEN 'create_zone' ELSE 'update_zone' END,
        jsonb_build_object('name', trim(p_name), 'kind', p_kind, 'bunk_count', v_bunks, 'capacity', v_cap)
    );

    RETURN jsonb_build_object('zone_id', v_zone_id, 'is_new', v_is_new);
END;
$$;

CREATE OR REPLACE FUNCTION public.archive_zone_atomic(
    p_admin_user_id uuid,
    p_camp_id uuid,
    p_zone_id text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_admin record;
    v_zone record;
    v_occ_count integer := 0;
    v_active_zones integer := 0;
BEGIN
    SELECT * INTO v_admin
    FROM public.admin_profiles
    WHERE user_id = p_admin_user_id AND is_active = true;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'ADMIN_UNAUTHORIZED';
    END IF;

    SELECT * INTO v_zone
    FROM public.zones
    WHERE id = p_zone_id AND camp_id = p_camp_id AND is_archived = false
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'ZONE_NOT_FOUND';
    END IF;

    SELECT COUNT(*) INTO v_active_zones
    FROM public.zones
    WHERE camp_id = p_camp_id AND is_archived = false;

    IF v_active_zones <= 1 THEN
        RAISE EXCEPTION 'CANNOT_ARCHIVE_LAST_ZONE';
    END IF;

    SELECT COUNT(*) INTO v_occ_count
    FROM public.bed_assignments
    WHERE zone_id = p_zone_id AND status = 'occupied';

    IF v_occ_count > 0 THEN
        RAISE EXCEPTION 'ZONE_HAS_ACTIVE_ASSIGNMENTS: Cannot remove "%" while % bed(s) are occupied.', v_zone.name, v_occ_count;
    END IF;

    UPDATE public.zones
    SET is_archived = true,
        archived_at = now(),
        updated_at = now()
    WHERE id = p_zone_id;

    UPDATE public.sleeping_slots
    SET is_active = false
    WHERE zone_id = p_zone_id;

    DELETE FROM public.bed_slot_status WHERE zone_id = p_zone_id;

    INSERT INTO public.audit_logs (camp_id, actor_type, actor_id, desk_id, zone_id, action, details)
    VALUES (
        p_camp_id,
        'admin',
        p_admin_user_id::text,
        v_zone.desk_id,
        p_zone_id,
        'archive_zone',
        jsonb_build_object('name', v_zone.name)
    );

    RETURN jsonb_build_object('archived_zone_id', p_zone_id, 'name', v_zone.name);
END;
$$;


-- ----------------------------------------------------------------------------
-- 10. Leave Desk Session & Map Position Updates
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.leave_desk_session_atomic(
    p_session_token_hash text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_session record;
BEGIN
    SELECT * INTO v_session
    FROM public.desk_sessions
    WHERE session_token_hash = p_session_token_hash
      AND status = 'active'
    FOR UPDATE;

    IF NOT FOUND THEN
        RETURN;
    END IF;

    UPDATE public.desk_sessions
    SET status = 'ended',
        revoked_reason = 'voluntary_leave',
        revoked_at = now()
    WHERE id = v_session.id;

    UPDATE public.desk_presence
    SET active_workstation_id = NULL,
        active_device_name = NULL,
        started_at = NULL,
        updated_at = now()
    WHERE desk_id = v_session.desk_id
      AND active_workstation_id = v_session.workstation_id;

    INSERT INTO public.audit_logs (camp_id, actor_type, actor_id, desk_id, action, details)
    VALUES (
        v_session.camp_id,
        'volunteer',
        v_session.workstation_id::text,
        v_session.desk_id,
        'desk_leave',
        jsonb_build_object('session_id', v_session.id)
    );
END;
$$;

CREATE OR REPLACE FUNCTION public.update_map_position_atomic(
    p_session_token_hash text,
    p_zone_id text,
    p_pos_left integer,
    p_pos_top integer
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_session record;
    v_zone record;
    v_left integer;
    v_top integer;
BEGIN
    SELECT * INTO v_session
    FROM public.desk_sessions
    WHERE session_token_hash = p_session_token_hash
      AND status = 'active'
      AND expires_at > now();

    IF NOT FOUND THEN
        RAISE EXCEPTION 'SESSION_INVALID_OR_EXPIRED';
    END IF;

    SELECT * INTO v_zone
    FROM public.zones
    WHERE id = p_zone_id AND camp_id = v_session.camp_id AND is_archived = false;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'ZONE_NOT_FOUND';
    END IF;

    v_left := GREATEST(10, LEAST(1040, p_pos_left));
    v_top := GREATEST(10, LEAST(700, p_pos_top));

    INSERT INTO public.map_positions (zone_id, camp_id, pos_left, pos_top, updated_at)
    VALUES (p_zone_id, v_session.camp_id, v_left, v_top, now())
    ON CONFLICT (zone_id) DO UPDATE SET
        pos_left = EXCLUDED.pos_left,
        pos_top = EXCLUDED.pos_top,
        updated_at = now();
END;
$$;


CREATE OR REPLACE FUNCTION public.reset_map_positions_atomic(
    p_session_token_hash text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_session record;
    v_z record;
    v_idx integer := 0;
    v_col integer;
    v_row integer;
    v_left integer;
    v_top integer;
BEGIN
    SELECT * INTO v_session
    FROM public.desk_sessions
    WHERE session_token_hash = p_session_token_hash
      AND status = 'active'
      AND expires_at > now();

    IF NOT FOUND THEN
        RAISE EXCEPTION 'SESSION_INVALID_OR_EXPIRED';
    END IF;

    FOR v_z IN
        SELECT id FROM public.zones
        WHERE camp_id = v_session.camp_id AND is_archived = false
        ORDER BY display_order
    LOOP
        CASE v_z.id
            WHEN 'z-tent-16' THEN v_left := 450; v_top := 684;
            WHEN 'z-tent-17' THEN v_left := 320; v_top := 649;
            WHEN 'z-tent-18' THEN v_left := 380; v_top := 599;
            WHEN 'z-tent-19' THEN v_left := 380; v_top := 310;
            WHEN 'z-tent-20' THEN v_left := 420; v_top := 250;
            WHEN 'z-dorm-f1' THEN v_left := 620; v_top := 205;
            WHEN 'z-dorm-f2' THEN v_left := 695; v_top := 205;
            WHEN 'z-dorm-m1' THEN v_left := 620; v_top := 265;
            WHEN 'z-dorm-m2' THEN v_left := 695; v_top := 265;
            WHEN 'z-tent-21' THEN v_left := 1013; v_top := 80;
            WHEN 'z-tent-22' THEN v_left := 1043; v_top := 150;
            WHEN 'z-tent-23' THEN v_left := 1043; v_top := 350;
            WHEN 'z-tent-24' THEN v_left := 923; v_top := 370;
            WHEN 'z-tent-25' THEN v_left := 843; v_top := 430;
            ELSE
                v_col := v_idx % 8;
                v_row := v_idx / 8;
                v_left := 180 + v_col * 85;
                v_top := 470 + v_row * 56;
        END CASE;

        INSERT INTO public.map_positions (zone_id, camp_id, pos_left, pos_top, updated_at)
        VALUES (v_z.id, v_session.camp_id, v_left, v_top, now())
        ON CONFLICT (zone_id) DO UPDATE SET
            pos_left = EXCLUDED.pos_left,
            pos_top = EXCLUDED.pos_top,
            updated_at = now();

        v_idx := v_idx + 1;
    END LOOP;
END;
$$;
