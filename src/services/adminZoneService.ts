import 'server-only';
import { getVerifiedAdminSession } from '@/lib/auth/adminAuth';
import { getActiveCamp } from '@/repositories/campRepository';
import { archiveZoneRpc, upsertZoneRpc } from '@/repositories/adminRepository';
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
    capacity: params.capacity,
  });
}

export async function updateAdminZoneServer(params: {
  zoneId: string;
  name: string;
  deskId: DeskId;
  kind: ZoneKind;
  bunkCount: number;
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
