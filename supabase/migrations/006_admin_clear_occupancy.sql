-- ============================================================================
-- Ganpatipule Accommodation Management System
-- Migration 006: Atomic Admin Bulk / Particular Occupancy Clear
-- ============================================================================

CREATE OR REPLACE FUNCTION public.admin_clear_occupancy_atomic(
    p_admin_user_id uuid,
    p_camp_id uuid,
    p_mode text,
    p_zone_ids text[] DEFAULT NULL,
    p_group_ids uuid[] DEFAULT NULL,
    p_slot_ids uuid[] DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_admin record;
    v_now timestamptz := now();
    v_target_slot_ids uuid[] := ARRAY[]::uuid[];
    v_released_count integer := 0;
BEGIN
    SELECT * INTO v_admin
    FROM public.admin_profiles
    WHERE user_id = p_admin_user_id AND is_active = true;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'ADMIN_UNAUTHORIZED';
    END IF;

    IF p_mode = 'zones' THEN
        IF p_zone_ids IS NULL OR array_length(p_zone_ids, 1) IS NULL THEN
            RAISE EXCEPTION 'NO_ZONES_SELECTED';
        END IF;

        WITH released_rows AS (
            UPDATE public.bed_assignments
            SET status = 'released',
                release_reason = NULL,
                released_at = v_now
            WHERE camp_id = p_camp_id
              AND zone_id = ANY(p_zone_ids)
              AND status = 'occupied'
            RETURNING slot_id
        )
        SELECT COALESCE(array_agg(slot_id), ARRAY[]::uuid[])
        INTO v_target_slot_ids
        FROM released_rows;

        UPDATE public.bed_slot_status
        SET occupancy_status = 'available',
            change_tag = NULL,
            updated_at = v_now
        WHERE camp_id = p_camp_id
          AND zone_id = ANY(p_zone_ids)
          AND (occupancy_status = 'occupied' OR change_tag IS NOT NULL);

    ELSIF p_mode = 'groups' THEN
        IF p_zone_ids IS NULL OR array_length(p_zone_ids, 1) IS NULL
           OR p_group_ids IS NULL OR array_length(p_group_ids, 1) IS NULL THEN
            RAISE EXCEPTION 'NO_GROUPS_SELECTED';
        END IF;

        WITH released_rows AS (
            UPDATE public.bed_assignments
            SET status = 'released',
                release_reason = NULL,
                released_at = v_now
            WHERE camp_id = p_camp_id
              AND zone_id = ANY(p_zone_ids)
              AND group_id = ANY(p_group_ids)
              AND status = 'occupied'
            RETURNING slot_id
        )
        SELECT COALESCE(array_agg(slot_id), ARRAY[]::uuid[])
        INTO v_target_slot_ids
        FROM released_rows;

        IF array_length(v_target_slot_ids, 1) IS NOT NULL THEN
            UPDATE public.bed_slot_status
            SET occupancy_status = 'available',
                change_tag = NULL,
                updated_at = v_now
            WHERE camp_id = p_camp_id
              AND slot_id = ANY(v_target_slot_ids);
        END IF;

    ELSIF p_mode = 'slots' THEN
        IF p_zone_ids IS NULL OR array_length(p_zone_ids, 1) IS NULL
           OR p_slot_ids IS NULL OR array_length(p_slot_ids, 1) IS NULL THEN
            RAISE EXCEPTION 'NO_SLOTS_SELECTED';
        END IF;

        WITH released_rows AS (
            UPDATE public.bed_assignments
            SET status = 'released',
                release_reason = NULL,
                released_at = v_now
            WHERE camp_id = p_camp_id
              AND zone_id = ANY(p_zone_ids)
              AND slot_id = ANY(p_slot_ids)
              AND status = 'occupied'
            RETURNING slot_id
        )
        SELECT COALESCE(array_agg(slot_id), ARRAY[]::uuid[])
        INTO v_target_slot_ids
        FROM released_rows;

        UPDATE public.bed_slot_status
        SET occupancy_status = 'available',
            change_tag = NULL,
            updated_at = v_now
        WHERE camp_id = p_camp_id
          AND zone_id = ANY(p_zone_ids)
          AND slot_id = ANY(p_slot_ids)
          AND (occupancy_status = 'occupied' OR change_tag IS NOT NULL);
    ELSE
        RAISE EXCEPTION 'INVALID_CLEAR_MODE';
    END IF;

    v_released_count := COALESCE(array_length(v_target_slot_ids, 1), 0);

    INSERT INTO public.audit_logs (camp_id, actor_type, actor_id, zone_id, action, details)
    VALUES (
        p_camp_id,
        'admin',
        p_admin_user_id::text,
        CASE WHEN array_length(p_zone_ids, 1) = 1 THEN p_zone_ids[1] ELSE NULL END,
        'clear_occupancy',
        jsonb_build_object(
            'mode', p_mode,
            'zone_ids', p_zone_ids,
            'group_ids', p_group_ids,
            'slot_ids', p_slot_ids,
            'released_count', v_released_count
        )
    );

    RETURN jsonb_build_object(
        'released_count', v_released_count,
        'cleared_at', v_now
    );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_clear_occupancy_atomic(uuid, uuid, text, text[], uuid[], uuid[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_clear_occupancy_atomic(uuid, uuid, text, text[], uuid[], uuid[]) TO service_role;
