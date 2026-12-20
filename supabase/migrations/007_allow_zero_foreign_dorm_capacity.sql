-- ============================================================================
-- Ganpatipule Accommodation Management System
-- Migration 007: Allow 0 Bunks / 0 Total Beds ONLY for Foreign Dormitories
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
        WHEN v_is_fd THEN GREATEST(GREATEST(0, COALESCE(p_capacity, 0)), v_bunks * 2)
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

REVOKE ALL ON FUNCTION public.upsert_zone_atomic(uuid, uuid, text, text, text, text, integer, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.upsert_zone_atomic(uuid, uuid, text, text, text, text, integer, integer) TO service_role;
