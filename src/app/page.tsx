import { RoleEntryScreen } from '@/components/homepage/RoleEntryScreen';

export const dynamic = 'force-dynamic';

export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<{ toastTitle?: string; toastBody?: string }>;
}) {
  const sp = await searchParams;
  return (
    <RoleEntryScreen
      toastTitle={sp.toastTitle ?? null}
      toastBody={sp.toastBody ?? null}
    />
  );
}
