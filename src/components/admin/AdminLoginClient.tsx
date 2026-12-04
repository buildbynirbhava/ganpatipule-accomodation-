'use client';

import { RoleEntryScreen } from '@/components/homepage/RoleEntryScreen';

interface AdminLoginClientProps {
  initialError?: string | null;
  nextPath?: string | null;
}

export function AdminLoginClient({
  initialError = null,
  nextPath = null,
}: AdminLoginClientProps) {
  return (
    <RoleEntryScreen
      defaultOpenAdminLogin={true}
      initialError={initialError}
      nextPath={nextPath}
    />
  );
}
