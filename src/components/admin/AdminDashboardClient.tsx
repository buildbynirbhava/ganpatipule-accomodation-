'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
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
  const [snapshot, setSnapshot] = useState<AdminDashboardSnapshot>(initialSnapshot);
  const [subpanel, setSubpanel] = useState<'edit' | 'data' | 'detail'>('edit');
  const [detailZoneId, setDetailZoneId] = useState<string | null>(null);
  const refreshInFlightRef = useRef<Promise<void> | null>(null);

  const refreshAdminSnapshot = useCallback(async (forceFresh = false) => {
    if (refreshInFlightRef.current) {
      if (!forceFresh) {
        return refreshInFlightRef.current;
      }
      await refreshInFlightRef.current.catch(() => {});
    }

    const req = (async () => {
      try {
        const res = await fetch('/api/admin/overview', { cache: 'no-store' });
        if (res.status === 401) {
          window.location.replace('/admin/login');
          return;
        }
        if (!res.ok) return;
        const nextData = (await res.json()) as AdminDashboardSnapshot;
        setSnapshot(nextData);
      } catch {
        // Transient network error
      } finally {
        refreshInFlightRef.current = null;
      }
    })();

    refreshInFlightRef.current = req;
    return req;
  }, []);

  const handleRealtimeSync = useCallback(() => {
    void refreshAdminSnapshot(false);
  }, [refreshAdminSnapshot]);

  useRealtimeSync({
    channelName: 'admin-dashboard-live',
    tables: ['bed_slot_status', 'zones', 'sleeping_slots', 'desk_presence'],
    onSyncNeeded: handleRealtimeSync,
  });

  // Prevent browser Back/Forward cache (bfcache) from restoring stale Admin UI without auth check
  useEffect(() => {
    const handlePageShow = (e: PageTransitionEvent) => {
      if (e.persisted) {
        window.location.reload();
      }
    };
    window.addEventListener('pageshow', handlePageShow);
    return () => window.removeEventListener('pageshow', handlePageShow);
  }, []);

  async function terminateAdminAndNavigate(targetUrl: string) {
    try {
      await fetch('/api/auth/logout', { method: 'POST', keepalive: true });
    } catch {
      // Proceed even if network fails
    }
    window.location.assign(targetUrl);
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
            onClick={() => terminateAdminAndNavigate('/volunteer')}
          >
            Open Volunteer Desks
          </button>
          <button
            type="button"
            className="admin-tab-btn"
            onClick={() => terminateAdminAndNavigate('/')}
          >
            Go to Homepage
          </button>
          <button
            type="button"
            className="admin-tab-btn"
            onClick={() => terminateAdminAndNavigate('/admin/login')}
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
            onRefresh={() => refreshAdminSnapshot(true)}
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
            onRefresh={() => refreshAdminSnapshot(true)}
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
            onRefresh={() => refreshAdminSnapshot(true)}
          />
        )}
      </div>
    </section>
  );
}
