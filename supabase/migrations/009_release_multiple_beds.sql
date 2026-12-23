-- ============================================================================
-- Ganpatipule Accommodation Management System
-- Migration 009: Atomic Multiple Bed Release (Preserves Historical Records)
-- ============================================================================

CREATE OR REPLACE FUNCTION public.release_beds_atomic(
    p_session_token_hash text,
    p_zone_id text,
    p_slot_keys text[],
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
    v_now timestamptz := now();
    v_unique_keys text[];
    v_locked record;
    v_slot_ids uuid[] := ARRAY[]::uuid[];
    v_slot_keys text[] := ARRAY[]::text[];
    v_slot_labels text[] := ARRAY[]::text[];
    v_assignment_ids uuid[] := ARRAY[]::uuid[];
    v_unoccupied_labels text[] := ARRAY[]::text[];
    v_found_count integer := 0;
BEGIN
    IF p_reason NOT IN ('mistake', 'user-request') THEN
        RAISE EXCEPTION 'INVALID_RELEASE_REASON';
    END IF;

    IF p_slot_keys IS NULL OR array_length(p_slot_keys, 1) IS NULL THEN
        RAISE EXCEPTION 'NO_SLOTS_SELECTED';
    END IF;

    SELECT ARRAY(SELECT DISTINCT k FROM unnest(p_slot_keys) AS k) INTO v_unique_keys;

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

    FOR v_locked IN
        SELECT ss.id AS slot_id,
               ss.slot_key,
               ss.label,
               ba.id AS assignment_id
        FROM public.sleeping_slots ss
        LEFT JOIN public.bed_assignments ba
               ON ba.slot_id = ss.id
              AND ba.status = 'occupied'
        WHERE ss.zone_id = p_zone_id
          AND ss.is_active = true
          AND ss.slot_key = ANY(v_unique_keys)
        ORDER BY ss.sort_order
        FOR UPDATE OF ss
    LOOP
        v_found_count := v_found_count + 1;
        IF v_locked.assignment_id IS NULL THEN
            v_unoccupied_labels := array_append(v_unoccupied_labels, v_locked.label);
        ELSE
            v_slot_ids := array_append(v_slot_ids, v_locked.slot_id);
            v_slot_keys := array_append(v_slot_keys, v_locked.slot_key);
            v_slot_labels := array_append(v_slot_labels, v_locked.label);
            v_assignment_ids := array_append(v_assignment_ids, v_locked.assignment_id);
        END IF;
    END LOOP;

    IF v_found_count <> array_length(v_unique_keys, 1) THEN
        RAISE EXCEPTION 'SLOT_NOT_FOUND';
    END IF;

    IF array_length(v_unoccupied_labels, 1) IS NOT NULL THEN
        RAISE EXCEPTION 'SLOT_NOT_OCCUPIED';
    END IF;

    UPDATE public.bed_assignments
    SET status = 'released',
        release_reason = p_reason,
        released_at = v_now,
        released_by_session_id = v_session.id
    WHERE id = ANY(v_assignment_ids);

    UPDATE public.bed_slot_status
    SET occupancy_status = 'available',
        change_tag = p_reason,
        updated_at = v_now
    WHERE slot_id = ANY(v_slot_ids);

    UPDATE public.desk_sessions SET last_seen_at = v_now WHERE id = v_session.id;
    UPDATE public.workstations SET last_seen_at = v_now WHERE id = v_session.workstation_id;

    INSERT INTO public.audit_logs (camp_id, actor_type, actor_id, desk_id, zone_id, action, details)
    VALUES (
        v_session.camp_id,
        'volunteer',
        v_session.workstation_id::text,
        v_zone.desk_id,
        v_zone.id,
        'release_beds',
        jsonb_build_object(
            'assignment_ids', v_assignment_ids,
            'slot_keys', v_slot_keys,
            'slot_labels', v_slot_labels,
            'count', array_length(v_slot_ids, 1),
            'reason', p_reason
        )
    );

    RETURN jsonb_build_object(
        'assignment_ids', v_assignment_ids,
        'zone_id', v_zone.id,
        'slot_keys', v_slot_keys,
        'slot_labels', v_slot_labels,
        'reason', p_reason,
        'released_at', v_now
    );
END;
$$;

REVOKE ALL ON FUNCTION public.release_beds_atomic(text, text, text[], text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.release_beds_atomic(text, text, text[], text) TO service_role;
