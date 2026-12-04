-- ============================================================================
-- Ganpatipule Accommodation Management System
-- Migration 005: Single-Round-Trip Snapshot RPC for Fast Page & Sync Loads
-- ============================================================================

CREATE OR REPLACE FUNCTION public.get_camp_snapshot_json(
    p_pii_desk_id text DEFAULT NULL,
    p_include_all_pii boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_camp record;
    v_now timestamptz := now();
    v_zones jsonb;
    v_slots jsonb;
    v_statuses jsonb;
    v_assignments jsonb;
    v_map_positions jsonb;
    v_desk_presence jsonb;
BEGIN
    SELECT id, slug, name
    INTO v_camp
    FROM public.camps
    WHERE is_active = true
    ORDER BY created_at ASC
    LIMIT 1;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'NO_ACTIVE_CAMP: No active camp record found in public.camps.';
    END IF;

    -- Clean up any expired desk sessions inline so presence is accurate
    WITH expired AS (
        UPDATE public.desk_sessions
        SET status = 'expired'
        WHERE camp_id = v_camp.id
          AND status = 'active'
          AND expires_at <= v_now
        RETURNING desk_id, workstation_id
    )
    UPDATE public.desk_presence dp
    SET active_workstation_id = NULL,
        active_device_name = NULL,
        started_at = NULL,
        updated_at = v_now
    FROM expired e
    WHERE dp.desk_id = e.desk_id
      AND dp.active_workstation_id = e.workstation_id;

    SELECT COALESCE(jsonb_agg(row_to_json(z) ORDER BY z.display_order ASC), '[]'::jsonb)
    INTO v_zones
    FROM (
        SELECT id, camp_id, desk_id, name, kind, bunk_count, capacity, display_order
        FROM public.zones
        WHERE camp_id = v_camp.id AND is_archived = false
        ORDER BY display_order ASC
    ) z;

    SELECT COALESCE(jsonb_agg(row_to_json(s) ORDER BY s.sort_order ASC, s.id ASC), '[]'::jsonb)
    INTO v_slots
    FROM (
        SELECT id, zone_id, slot_key, label, short_num, tier, bunk_index, floor_number, sort_order
        FROM public.sleeping_slots
        WHERE camp_id = v_camp.id AND is_active = true
        ORDER BY sort_order ASC, id ASC
    ) s;

    SELECT COALESCE(jsonb_agg(row_to_json(st)), '[]'::jsonb)
    INTO v_statuses
    FROM (
        SELECT slot_id, zone_id, slot_key, occupancy_status, change_tag
        FROM public.bed_slot_status
        WHERE camp_id = v_camp.id
    ) st;

    IF p_include_all_pii OR p_pii_desk_id IS NOT NULL THEN
        SELECT COALESCE(jsonb_agg(
            jsonb_build_object(
                'id', ba.id,
                'desk_id', ba.desk_id,
                'zone_id', ba.zone_id,
                'slot_id', ba.slot_id,
                'group_id', ba.group_id,
                'allocated_at', ba.allocated_at,
                'groups', jsonb_build_object(
                    'id', g.id,
                    'rep_name', g.rep_name,
                    'rep_id_or_phone', g.rep_id_or_phone,
                    'category', g.category
                )
            ) ORDER BY ba.allocated_at ASC, ba.id ASC
        ), '[]'::jsonb)
        INTO v_assignments
        FROM public.bed_assignments ba
        JOIN public.groups g ON g.id = ba.group_id
        WHERE ba.camp_id = v_camp.id
          AND ba.status = 'occupied'
          AND (p_include_all_pii OR ba.desk_id = p_pii_desk_id);
    ELSE
        v_assignments := '[]'::jsonb;
    END IF;

    SELECT COALESCE(jsonb_agg(row_to_json(mp)), '[]'::jsonb)
    INTO v_map_positions
    FROM (
        SELECT zone_id, pos_left, pos_top
        FROM public.map_positions
        WHERE camp_id = v_camp.id
    ) mp;

    SELECT COALESCE(jsonb_agg(row_to_json(dp)), '[]'::jsonb)
    INTO v_desk_presence
    FROM (
        SELECT desk_id, active_workstation_id, active_device_name, started_at
        FROM public.desk_presence
        WHERE camp_id = v_camp.id
    ) dp;

    RETURN jsonb_build_object(
        'camp', jsonb_build_object('id', v_camp.id, 'slug', v_camp.slug, 'name', v_camp.name),
        'zones', v_zones,
        'slots', v_slots,
        'statuses', v_statuses,
        'assignments', v_assignments,
        'map_positions', v_map_positions,
        'desk_presence', v_desk_presence
    );
END;
$$;

REVOKE ALL ON FUNCTION public.get_camp_snapshot_json(text, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_camp_snapshot_json(text, boolean) TO service_role;
