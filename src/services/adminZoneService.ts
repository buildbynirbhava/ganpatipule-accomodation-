import 'server-only';
import { getVerifiedAdminSession } from '@/lib/auth/adminAuth';
import { getActiveCamp } from '@/repositories/campRepository';
import {
  archiveZoneRpc,
  clearAdminOccupancyRpc,
  upsertZoneRpc,
} from '@/repositories/adminRepository';
import type { ClearOccupancyInput } from '@/schemas/validation';
import type { DeskId, ZoneKind } from '@/types/domain';

async function requireAdmin() {
  const admin = await getVerifiedAdminSession();
  if (!admin) {
    throw new Error('ADMIN_UNAUTHORIZED');
  }
  return admin;
}

export async function createAdminZoneServer(params: {
  name: string;
  deskId: DeskId;
  kind: ZoneKind;
  bunkCount: number;
  floorCount?: number;
  capacity: number;
}) {
  const admin = await requireAdmin();
  const camp = await getActiveCamp();

  return upsertZoneRpc({
    adminUserId: admin.userId,
    campId: camp.id,
    zoneId: null,
    name: params.name,
    deskId: params.deskId,
    kind: params.kind,
    bunkCount: params.bunkCount,
    floorCount: params.floorCount,
    capacity: params.capacity,
  });
}

export async function updateAdminZoneServer(params: {
  zoneId: string;
  name: string;
  deskId: DeskId;
  kind: ZoneKind;
  bunkCount: number;
  floorCount?: number;
  capacity: number;
}) {
  const admin = await requireAdmin();
  const camp = await getActiveCamp();

  return upsertZoneRpc({
    adminUserId: admin.userId,
    campId: camp.id,
    zoneId: params.zoneId,
    name: params.name,
    deskId: params.deskId,
    kind: params.kind,
    bunkCount: params.bunkCount,
    floorCount: params.floorCount,
    capacity: params.capacity,
  });
}

export async function archiveAdminZoneServer(zoneId: string) {
  const admin = await requireAdmin();
  const camp = await getActiveCamp();

  return archiveZoneRpc({
    adminUserId: admin.userId,
    campId: camp.id,
    zoneId,
  });
}

export async function clearAdminOccupancyServer(input: ClearOccupancyInput) {
  const [admin, camp] = await Promise.all([requireAdmin(), getActiveCamp()]);

  if (input.mode === 'zones') {
    return clearAdminOccupancyRpc({
      adminUserId: admin.userId,
      campId: camp.id,
      mode: 'zones',
      zoneIds: input.zoneIds,
    });
  }

  if (input.mode === 'groups') {
    return clearAdminOccupancyRpc({
      adminUserId: admin.userId,
      campId: camp.id,
      mode: 'groups',
      zoneId: input.zoneId,
      groupIds: input.groupIds,
    });
  }

  return clearAdminOccupancyRpc({
    adminUserId: admin.userId,
    campId: camp.id,
    mode: 'slots',
    zoneId: input.zoneId,
    slotIds: input.slotIds,
  });
}
