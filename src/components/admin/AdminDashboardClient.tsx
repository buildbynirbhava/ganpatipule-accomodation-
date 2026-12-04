'use client';

import { useCallback, useState } from 'react';
import { useRouter } from 'next/navigation';
import { AdminZoneEditor } from './AdminZoneEditor';
import { AdminOverviewGrid } from './AdminOverviewGrid';
import { AdminTentDetail } from './AdminTentDetail';
import { useRealtimeSync } from '@/hooks/useRealtimeSync';
import type { AdminDashboardSnapshot } from '@/types/domain';

interface AdminDashboardClientProps {
  initialSnapshot: AdminDashboardSnapshot;
}

export function AdminDashboardClient({
  initialSnapshot,
}: AdminDashboardClientProps) {
  const router = useRouter();
  const [snapshot, setSnapshot] = useState<AdminDashboardSnapshot>(initialSnapshot);
  const [subpanel, setSubpanel] = useState<'edit' | 'data' | 'detail'>('edit');
  const [detailZoneId, setDetailZoneId] = useState<string | null>(null);

  const refreshAdminSnapshot = useCallback(async () => {
    try {
      const res = await fetch('/api/admin/overview', { cache: 'no-store' });
      if (res.status === 401) {
        router.replace('/admin/login');
        return;
      }
      if (!res.ok) return;
      const nextData = (await res.json()) as AdminDashboardSnapshot;
      setSnapshot(nextData);
    } catch {
      // Transient network error
    }
  }, [router]);

  useRealtimeSync({
    channelName: 'admin-dashboard-live',
    tables: ['bed_slot_status', 'zones', 'sleeping_slots', 'desk_presence'],
    onSyncNeeded: refreshAdminSnapshot,
  });

  async function handleLogout() {
    try {
      await fetch('/api/auth/logout', { method: 'POST' });
    } catch {
      // Ignore error
    }
    router.push('/admin/login');
    router.refresh();
  }

  const detailZone = detailZoneId
    ? snapshot.zones.find((z) => z.id === detailZoneId) ?? null
    : null;

  return (
    <section className="screen active" id="screenAdmin">
      <header className="admin-topbar">
        <div className="admin-panel-title">
          Admin Panel • Ganpatipule Seminar
        </div>
        <div className="admin-nav-group">
          <button
            type="button"
            className={`admin-tab-btn${subpanel === 'edit' ? ' active' : ''}`}
            id="adminTabEdit"
            onClick={() => {
              setDetailZoneId(null);
              setSubpanel('edit');
            }}
          >
            1. Edit Tents &amp; Beds
          </button>
          <button
            type="button"
            className="admin-tab-btn"
            onClick={() => router.push('/volunteer')}
          >
            Open Volunteer Desks
          </button>
          <button
            type="button"
            className="admin-tab-btn"
            onClick={() => router.push('/')}
          >
            Go to Homepage
          </button>
          <button
            type="button"
            className="admin-tab-btn"
            onClick={handleLogout}
          >
            Sign Out
          </button>
        </div>
      </header>

      <div className="admin-shell">
        {subpanel === 'edit' ? (
          <AdminZoneEditor
            zones={snapshot.zones}
            slotsByZone={snapshot.slotsByZone}
            onSwitchToDataOverview={() => {
              setDetailZoneId(null);
              setSubpanel('data');
            }}
            onRefresh={refreshAdminSnapshot}
          />
        ) : subpanel === 'detail' && detailZone ? (
          <AdminTentDetail
            zone={detailZone}
            slots={snapshot.slotsByZone[detailZone.id] ?? []}
            representatives={snapshot.representativesByZone[detailZone.id] ?? []}
            onBackToOverview={() => {
              setDetailZoneId(null);
              setSubpanel('data');
            }}
          />
        ) : (
          <AdminOverviewGrid
            zones={snapshot.zones}
            slotsByZone={snapshot.slotsByZone}
            representativesByZone={snapshot.representativesByZone}
            onOpenZoneDetail={(zId) => {
              setDetailZoneId(zId);
              setSubpanel('detail');
            }}
            onBackToEdit={() => {
              setDetailZoneId(null);
              setSubpanel('edit');
            }}
          />
        )}
      </div>
    </section>
  );
}
