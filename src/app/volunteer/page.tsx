import { DeskGateClient } from '@/components/volunteer/DeskGateClient';
import { SupabaseConfigError } from '@/components/shared/SupabaseConfigError';
import { readWorkstationCookie } from '@/lib/auth/workstationCookie';
import { classifyDatabaseError } from '@/lib/supabase/config';
import { getDeskGateSnapshot } from '@/services/workspaceQueryService';

export const dynamic = 'force-dynamic';

export default async function VolunteerDeskGatePage() {
  try {
    const workstationId = await readWorkstationCookie();
    const snapshot = await getDeskGateSnapshot(workstationId);
    return <DeskGateClient initialSnapshot={snapshot} />;
  } catch (err) {
    return <SupabaseConfigError error={classifyDatabaseError(err)} backHref="/" />;
  }
}
