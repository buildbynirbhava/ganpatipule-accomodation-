-- ============================================================================
-- Ganpatipule Accommodation Management System
-- Migration 007: Allow 0 or Partial Total Beds Independent of Bunk Count
-- (Strictly for Foreign Male & Foreign Female Dormitories)
-- ============================================================================

DO $$
DECLARE
    v_constraint_name text;
BEGIN
    FOR v_constraint_name IN
        SELECT conname
        FROM pg_constraint
        WHERE conrelid = 'public.zones'::regclass
          AND contype = 'c'
          AND pg_get_constraintdef(oid) ILIKE '%capacity%'
    LOOP
        EXECUTE format('ALTER TABLE public.zones DROP CONSTRAINT %I', v_constraint_name);
    END LOOP;
END $$;

ALTER TABLE public.zones
ADD CONSTRAINT zones_capacity_check
CHECK (
    (public.is_foreign_dorm(desk_id, kind) AND capacity >= 0)
    OR capacity >= 1
);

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
    v_active_bunk_beds integer;
    v_created_bunk_beds integer := 0;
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
        v_total := GREATEST(0, COALESCE(p_capacity, 0));
        v_active_bunk_beds := LEAST(v_total, v_bunks * 2);
        v_floor_count := GREATEST(0, v_total - (v_bunks * 2));

        FOR v_k IN 1..v_bunks LOOP
            IF v_created_bunk_beds >= v_active_bunk_beds THEN
                EXIT;
            END IF;
            v_expected_keys := array_append(v_expected_keys, 'L-' || v_k);
            v_created_bunk_beds := v_created_bunk_beds + 1;

            IF v_created_bunk_beds >= v_active_bunk_beds THEN
                EXIT;
            END IF;
            v_expected_keys := array_append(v_expected_keys, 'U-' || v_k);
            v_created_bunk_beds := v_created_bunk_beds + 1;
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
        v_created_bunk_beds := 0;
        FOR v_k IN 1..v_bunks LOOP
            IF v_created_bunk_beds >= v_active_bunk_beds THEN
                EXIT;
            END IF;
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
            v_created_bunk_beds := v_created_bunk_beds + 1;

            IF v_created_bunk_beds >= v_active_bunk_beds THEN
                EXIT;
            END IF;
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
            v_created_bunk_beds := v_created_bunk_beds + 1;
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
    v_cap := CASE
        WHEN v_is_fd THEN GREATEST(0, COALESCE(p_capacity, 0))
        ELSE GREATEST(1, COALESCE(p_capacity, 30))
    END;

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

REVOKE ALL ON FUNCTION public.sync_zone_slots_internal(uuid, text, text, text, integer, integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.upsert_zone_atomic(uuid, uuid, text, text, text, text, integer, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.upsert_zone_atomic(uuid, uuid, text, text, text, text, integer, integer) TO service_role;
