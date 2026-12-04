-- ============================================================================
-- Ganpatipule Accommodation Management System
-- Migration 003: Seed Initial Camp, Desks, Zones, Sleeping Slots, Map Positions
-- (Real structural camp configuration ONLY — zero fake occupancy / mock guests)
-- ============================================================================

DO $$
DECLARE
    v_camp_id uuid := '11111111-1111-4111-8111-111111111111';
    v_z record;
    v_col integer;
    v_row integer;
    v_idx integer := 0;
BEGIN
    INSERT INTO public.camps (id, slug, name, is_active)
    VALUES (v_camp_id, 'ganpatipule-seminar', 'Ganpatipule Seminar', true)
    ON CONFLICT (slug) DO UPDATE SET name = EXCLUDED.name, is_active = true
    RETURNING id INTO v_camp_id;

    -- 4 Desks
    INSERT INTO public.desks (id, camp_id, label, short_badge, sec_class, display_order) VALUES
        ('indian-female',  v_camp_id, 'Indian Female',  '♀ Indian Female',  'sec-if', 1),
        ('indian-male',    v_camp_id, 'Indian Male',    '♂ Indian Male',    'sec-im', 2),
        ('foreign-female', v_camp_id, 'Foreign Female', '♀ Foreign Female', 'sec-ff', 3),
        ('foreign-male',   v_camp_id, 'Foreign Male',   '♂ Foreign Male',   'sec-fm', 4)
    ON CONFLICT (id) DO UPDATE SET
        label = EXCLUDED.label,
        short_badge = EXCLUDED.short_badge,
        sec_class = EXCLUDED.sec_class,
        display_order = EXCLUDED.display_order;

    -- Ensure desk_presence rows exist (no fake active sessions)
    INSERT INTO public.desk_presence (desk_id, camp_id, active_workstation_id, active_device_name, started_at)
    SELECT d.id, v_camp_id, NULL, NULL, NULL
    FROM public.desks d
    WHERE d.camp_id = v_camp_id
    ON CONFLICT (desk_id) DO NOTHING;

    -- 30 Initial Zones matching the exact camp layout
    INSERT INTO public.zones (id, camp_id, desk_id, name, kind, bunk_count, capacity, display_order) VALUES
        ('z-mahaganesh', v_camp_id, 'indian-male',    'mahaganesh',   'tent', 0,  1000, 1),
        ('z-tent-1',     v_camp_id, 'indian-female',  'Tent 01',      'tent', 0,  30,   2),
        ('z-tent-2',     v_camp_id, 'indian-female',  'Tent 02',      'tent', 0,  30,   3),
        ('z-tent-3',     v_camp_id, 'indian-female',  'Tent 03',      'tent', 0,  30,   4),
        ('z-tent-4',     v_camp_id, 'indian-female',  'Tent 04',      'tent', 0,  30,   5),
        ('z-tent-5',     v_camp_id, 'indian-female',  'Tent 05',      'tent', 0,  30,   6),
        ('z-tent-6',     v_camp_id, 'indian-female',  'Tent 06',      'tent', 0,  30,   7),
        ('z-tent-7',     v_camp_id, 'indian-female',  'Tent 07',      'tent', 0,  30,   8),
        ('z-tent-8',     v_camp_id, 'indian-female',  'Tent 08',      'tent', 0,  30,   9),
        ('z-tent-9',     v_camp_id, 'indian-female',  'Tent 09',      'tent', 0,  30,   10),
        ('z-tent-10',    v_camp_id, 'indian-female',  'Tent 10',      'tent', 0,  30,   11),
        ('z-tent-11',    v_camp_id, 'indian-male',    'Tent 11',      'tent', 0,  30,   12),
        ('z-tent-12',    v_camp_id, 'indian-male',    'Tent 12',      'tent', 0,  30,   13),
        ('z-tent-13',    v_camp_id, 'indian-male',    'Tent 13',      'tent', 0,  30,   14),
        ('z-tent-14',    v_camp_id, 'indian-male',    'Tent 14',      'tent', 0,  30,   15),
        ('z-tent-15',    v_camp_id, 'indian-male',    'Tent 15',      'tent', 0,  30,   16),
        ('z-tent-16',    v_camp_id, 'indian-male',    'Tent 16',      'tent', 0,  40,   17),
        ('z-tent-17',    v_camp_id, 'indian-male',    'Tent 17',      'tent', 0,  30,   18),
        ('z-tent-18',    v_camp_id, 'indian-male',    'Tent 18',      'tent', 0,  30,   19),
        ('z-tent-19',    v_camp_id, 'indian-female',  'Tent 19',      'tent', 0,  30,   20),
        ('z-tent-20',    v_camp_id, 'indian-female',  'Tent 20',      'tent', 0,  30,   21),
        ('z-tent-21',    v_camp_id, 'indian-male',    'Tent 21',      'tent', 0,  50,   22),
        ('z-tent-22',    v_camp_id, 'indian-male',    'Tent 22',      'tent', 0,  30,   23),
        ('z-tent-23',    v_camp_id, 'indian-female',  'Tent 23',      'tent', 0,  30,   24),
        ('z-tent-24',    v_camp_id, 'indian-male',    'Tent 24',      'tent', 0,  30,   25),
        ('z-tent-25',    v_camp_id, 'indian-male',    'Tent 25',      'tent', 0,  40,   26),
        ('z-dorm-f1',    v_camp_id, 'foreign-female', 'Dormitory F1', 'dorm', 30, 100,  27),
        ('z-dorm-f2',    v_camp_id, 'foreign-female', 'Dormitory F2', 'dorm', 30, 100,  28),
        ('z-dorm-m1',    v_camp_id, 'foreign-male',   'Dormitory M1', 'dorm', 30, 100,  29),
        ('z-dorm-m2',    v_camp_id, 'foreign-male',   'Dormitory M2', 'dorm', 30, 100,  30)
    ON CONFLICT (id) DO NOTHING;

    -- Generate sleeping slots & default map positions for each zone
    FOR v_z IN
        SELECT id, desk_id, kind, bunk_count, capacity
        FROM public.zones
        WHERE camp_id = v_camp_id AND is_archived = false
        ORDER BY display_order
    LOOP
        PERFORM public.sync_zone_slots_internal(
            v_camp_id,
            v_z.id,
            v_z.desk_id,
            v_z.kind,
            v_z.bunk_count,
            v_z.capacity
        );

        IF v_z.id = 'z-tent-16' THEN
            INSERT INTO public.map_positions (zone_id, camp_id, pos_left, pos_top) VALUES (v_z.id, v_camp_id, 450, 684) ON CONFLICT (zone_id) DO NOTHING;
        ELSIF v_z.id = 'z-tent-17' THEN
            INSERT INTO public.map_positions (zone_id, camp_id, pos_left, pos_top) VALUES (v_z.id, v_camp_id, 320, 649) ON CONFLICT (zone_id) DO NOTHING;
        ELSIF v_z.id = 'z-tent-18' THEN
            INSERT INTO public.map_positions (zone_id, camp_id, pos_left, pos_top) VALUES (v_z.id, v_camp_id, 380, 599) ON CONFLICT (zone_id) DO NOTHING;
        ELSIF v_z.id = 'z-tent-19' THEN
            INSERT INTO public.map_positions (zone_id, camp_id, pos_left, pos_top) VALUES (v_z.id, v_camp_id, 380, 310) ON CONFLICT (zone_id) DO NOTHING;
        ELSIF v_z.id = 'z-tent-20' THEN
            INSERT INTO public.map_positions (zone_id, camp_id, pos_left, pos_top) VALUES (v_z.id, v_camp_id, 420, 250) ON CONFLICT (zone_id) DO NOTHING;
        ELSIF v_z.id = 'z-dorm-f1' THEN
            INSERT INTO public.map_positions (zone_id, camp_id, pos_left, pos_top) VALUES (v_z.id, v_camp_id, 620, 205) ON CONFLICT (zone_id) DO NOTHING;
        ELSIF v_z.id = 'z-dorm-f2' THEN
            INSERT INTO public.map_positions (zone_id, camp_id, pos_left, pos_top) VALUES (v_z.id, v_camp_id, 695, 205) ON CONFLICT (zone_id) DO NOTHING;
        ELSIF v_z.id = 'z-dorm-m1' THEN
            INSERT INTO public.map_positions (zone_id, camp_id, pos_left, pos_top) VALUES (v_z.id, v_camp_id, 620, 265) ON CONFLICT (zone_id) DO NOTHING;
        ELSIF v_z.id = 'z-dorm-m2' THEN
            INSERT INTO public.map_positions (zone_id, camp_id, pos_left, pos_top) VALUES (v_z.id, v_camp_id, 695, 265) ON CONFLICT (zone_id) DO NOTHING;
        ELSIF v_z.id = 'z-tent-21' THEN
            INSERT INTO public.map_positions (zone_id, camp_id, pos_left, pos_top) VALUES (v_z.id, v_camp_id, 1013, 80) ON CONFLICT (zone_id) DO NOTHING;
        ELSIF v_z.id = 'z-tent-22' THEN
            INSERT INTO public.map_positions (zone_id, camp_id, pos_left, pos_top) VALUES (v_z.id, v_camp_id, 1043, 150) ON CONFLICT (zone_id) DO NOTHING;
        ELSIF v_z.id = 'z-tent-23' THEN
            INSERT INTO public.map_positions (zone_id, camp_id, pos_left, pos_top) VALUES (v_z.id, v_camp_id, 1043, 350) ON CONFLICT (zone_id) DO NOTHING;
        ELSIF v_z.id = 'z-tent-24' THEN
            INSERT INTO public.map_positions (zone_id, camp_id, pos_left, pos_top) VALUES (v_z.id, v_camp_id, 923, 370) ON CONFLICT (zone_id) DO NOTHING;
        ELSIF v_z.id = 'z-tent-25' THEN
            INSERT INTO public.map_positions (zone_id, camp_id, pos_left, pos_top) VALUES (v_z.id, v_camp_id, 843, 430) ON CONFLICT (zone_id) DO NOTHING;
        ELSE
            v_col := v_idx % 8;
            v_row := v_idx / 8;
            INSERT INTO public.map_positions (zone_id, camp_id, pos_left, pos_top)
            VALUES (v_z.id, v_camp_id, 180 + v_col * 85, 470 + v_row * 56)
            ON CONFLICT (zone_id) DO NOTHING;
        END IF;

        v_idx := v_idx + 1;
    END LOOP;
END $$;
