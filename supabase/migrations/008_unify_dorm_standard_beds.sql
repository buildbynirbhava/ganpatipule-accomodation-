-- ============================================================================
-- Ganpatipule Accommodation Management System
-- Migration 008: Unify Dormitory Beds to Standard Format (B-01, B-02, ...)
-- Safely preserves ALL existing occupied bed_assignments & bed_slot_status!
-- ============================================================================

-- 1. Convert existing active L-/U-/F- dormitory slots to sequential S-1..S-N
--    in-place (preserving slot UUIDs so live occupied bed_assignments stay intact)
DO $$
DECLARE
    v_zone record;
    v_slot record;
    v_seq integer;
    v_pad text;
BEGIN
    FOR v_zone IN
        SELECT id
        FROM public.zones
        WHERE is_archived = false
          AND EXISTS (
              SELECT 1 FROM public.sleeping_slots ss
              WHERE ss.zone_id = zones.id
                AND ss.is_active = true
                AND ss.slot_key NOT LIKE 'S-%'
          )
    LOOP
        -- First assign temporary unique keys so (zone_id, slot_key) never collides
        v_seq := 0;
        FOR v_slot IN
            SELECT id
            FROM public.sleeping_slots
            WHERE zone_id = v_zone.id AND is_active = true
            ORDER BY sort_order ASC, id ASC
        LOOP
            v_seq := v_seq + 1;
            UPDATE public.sleeping_slots
            SET slot_key = 'TMP-' || v_seq
            WHERE id = v_slot.id;
        END LOOP;

        -- Deactivate any old inactive slots with S-* keys that might conflict
        DELETE FROM public.sleeping_slots ss
        WHERE ss.zone_id = v_zone.id
          AND ss.is_active = false
          AND ss.slot_key LIKE 'S-%'
          AND NOT EXISTS (
              SELECT 1 FROM public.bed_assignments ba WHERE ba.slot_id = ss.id
          );

        -- Re-number all active slots sequentially S-1..S-N (B-01..B-N)
        v_seq := 0;
        FOR v_slot IN
            SELECT id
            FROM public.sleeping_slots
            WHERE zone_id = v_zone.id AND is_active = true
            ORDER BY sort_order ASC, id ASC
        LOOP
            v_seq := v_seq + 1;
            v_pad := CASE WHEN v_seq < 10 THEN '0' || v_seq ELSE v_seq::text END;

            UPDATE public.sleeping_slots
            SET slot_key = 'S-' || v_seq,
                label = 'B-' || v_pad,
                short_num = 'B-' || v_pad,
                tier = 'standard',
                bunk_index = NULL,
                floor_number = v_seq,
                sort_order = v_seq
            WHERE id = v_slot.id;

            UPDATE public.bed_slot_status
            SET slot_key = 'S-' || v_seq,
                updated_at = now()
            WHERE slot_id = v_slot.id;
        END LOOP;

        UPDATE public.zones
        SET bunk_count = 0,
            updated_at = now()
        WHERE id = v_zone.id;
    END LOOP;
END $$;

-- 2. Unify slot sync function to always use standard B-01..B-N beds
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
    v_allows_zero boolean;
    v_total integer;
    v_expected_keys text[] := ARRAY[]::text[];
    v_orphaned_count integer := 0;
    v_b integer;
    v_pad text;
    v_slot_id uuid;
BEGIN
    v_allows_zero := (p_desk_id IN ('foreign-female', 'foreign-male')) AND p_kind = 'dorm';
    v_total := CASE
        WHEN v_allows_zero THEN GREATEST(0, COALESCE(p_capacity, 0))
        ELSE GREATEST(1, COALESCE(p_capacity, 30))
    END;

    IF v_total > 0 THEN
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

    IF v_total > 0 THEN
        FOR v_b IN 1..v_total LOOP
            v_pad := CASE WHEN v_b < 10 THEN '0' || v_b ELSE v_b::text END;
            INSERT INTO public.sleeping_slots (camp_id, zone_id, slot_key, label, short_num, tier, bunk_index, floor_number, sort_order, is_active)
            VALUES (p_camp_id, p_zone_id, 'S-' || v_b, 'B-' || v_pad, 'B-' || v_pad, 'standard', NULL, v_b, v_b, true)
            ON CONFLICT (zone_id, slot_key) DO UPDATE SET
                label = EXCLUDED.label,
                short_num = EXCLUDED.short_num,
                tier = 'standard',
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

REVOKE ALL ON FUNCTION public.sync_zone_slots_internal(uuid, text, text, text, integer, integer) FROM PUBLIC, anon, authenticated;
