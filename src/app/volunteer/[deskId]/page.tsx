import { redirect } from 'next/navigation';
import { isValidDeskId } from '@/features/desks/constants';
import { VolunteerWorkspaceClient } from '@/components/volunteer/VolunteerWorkspaceClient';
import { SupabaseConfigError } from '@/components/shared/SupabaseConfigError';
import { classifyDatabaseError } from '@/lib/supabase/config';
import { validateCurrentWorkstationSession } from '@/services/workstationService';
import { getVolunteerWorkspaceSnapshot } from '@/services/workspaceQueryService';

export const dynamic = 'force-dynamic';

export default async function VolunteerDeskWorkspacePage({
  params,
  searchParams,
}: {
  params: Promise<{ deskId: string }>;
  searchParams: Promise<{ takeover?: string; prev?: string }>;
}) {
  const [{ deskId }, sp] = await Promise.all([params, searchParams]);

  if (!isValidDeskId(deskId)) {
    redirect('/volunteer');
  }

  try {
    const validation = await validateCurrentWorkstationSession();

    if (!validation.valid || !validation.session) {
      if (validation.revokedByTakeover) {
        const title = encodeURIComponent(
          validation.notificationTitle ?? 'Desk Logged Out'
        );
        const body = encodeURIComponent(
          validation.notificationMessage ??
            'Another operator has entered this desk. You have been logged out from this desk.'
        );
        redirect(`/?toastTitle=${title}&toastBody=${body}`);
      }
      redirect('/volunteer');
    }

    if (validation.session.deskId !== deskId) {
      redirect(`/volunteer/${validation.session.deskId}`);
    }

    const snapshot = await getVolunteerWorkspaceSnapshot(validation.session);
    return (
      <VolunteerWorkspaceClient
        initialSnapshot={snapshot}
        didTakeover={sp.takeover === '1'}
        previousDeviceName={sp.prev ?? null}
      />
    );
  } catch (err) {
    if (
      typeof err === 'object' &&
      err !== null &&
      'digest' in err &&
      String((err as { digest: unknown }).digest).startsWith('NEXT_REDIRECT')
    ) {
      throw err;
    }
    return <SupabaseConfigError error={classifyDatabaseError(err)} backHref="/volunteer" />;
  }
}
