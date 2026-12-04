'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { DESKS } from '@/features/desks/constants';
import { computeZoneOccupancyStats } from '@/features/occupancy/stats';
import { DeskTakeoverModal } from '@/components/modals/DeskTakeoverModal';
import { SessionToast } from '@/components/shared/SessionToast';
import { useRealtimeSync } from '@/hooks/useRealtimeSync';
import { useSessionToast } from '@/hooks/useSessionToast';
import type { DeskGateSnapshot } from '@/services/workspaceQueryService';
import type { DeskId } from '@/types/domain';

interface DeskGateClientProps {
  initialSnapshot: DeskGateSnapshot;
}

export function DeskGateClient({ initialSnapshot }: DeskGateClientProps) {
  const router = useRouter();
  const { toast, showToast, hideToast } = useSessionToast();

  const [pendingTakeover, setPendingTakeover] = useState<{
    deskId: DeskId;
    deskLabel: string;
    activeDeviceName: string;
  } | null>(null);
  const [enteringDesk, setEnteringDesk] = useState(false);

  useEffect(() => {
    for (const desk of DESKS) {
      router.prefetch(`/volunteer/${desk.id}`);
    }
  }, [router]);

  const handleRealtimeSync = useCallback(() => {
    router.refresh();
  }, [router]);

  const connectionState = useRealtimeSync({
    channelName: 'desk-gate-live',
    tables: ['bed_slot_status', 'zones', 'sleeping_slots', 'desk_presence'],
    onSyncNeeded: handleRealtimeSync,
  });

  async function enterDesk(deskId: DeskId, confirmTakeover: boolean) {
    setEnteringDesk(true);
    try {
      const res = await fetch('/api/workstations/enter', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ deskId, confirmTakeover }),
      });

      const data = await res.json();

      if (res.status === 409 && data.code === 'DESK_ALREADY_ACTIVE') {
        setPendingTakeover({
          deskId,
          deskLabel: data.conflict.desk_label,
          activeDeviceName: data.conflict.active_device_name,
        });
        setEnteringDesk(false);
        return;
      }

      if (!res.ok) {
        showToast('Unable to Enter Desk', data.error ?? 'Failed to start desk session.', false);
        setEnteringDesk(false);
        return;
      }

      setPendingTakeover(null);
      const query = data.didTakeover
        ? `?takeover=1&prev=${encodeURIComponent(data.loggedOutDeviceName ?? 'another device')}`
        : '';
      router.push(`/volunteer/${deskId}${query}`);
    } catch {
      showToast('Connection Error', 'Failed to reach server to enter desk.', false);
      setEnteringDesk(false);
    }
  }

  return (
    <>
      <SessionToast toast={toast} onClose={hideToast} />

      <section className="screen active" id="screenDeskGate">
        <div className="desk-gate-modal">
          <div className="gate-top-bar">
            <button
              type="button"
              className="back-link-btn"
              onClick={() => router.push('/')}
            >
              ← Role Selection
            </button>
            <span className="sync-status-pill">
              {connectionState === 'connected'
                ? '● 4 DESKS LIVE SYNCED'
                : connectionState === 'connecting'
                  ? '● CONNECTING LIVE SYNC...'
                  : '● SYNC OFFLINE'}
            </span>
          </div>

          <div className="desk-gate-heading">
            <h1>Select Your Main Desk</h1>
            <p>
              Your chosen desk becomes your main editable section. The other 3
              sections remain non-editable (view-only).
            </p>
          </div>

          <div className="desk-cards-grid">
            {DESKS.map((desk) => {
              const dz = initialSnapshot.zones.filter((z) => z.deskId === desk.id);
              let totalBeds = 0;
              let freeBeds = 0;
              for (const z of dz) {
                const st = computeZoneOccupancyStats(
                  z,
                  initialSnapshot.slotsByZone[z.id] ?? []
                );
                totalBeds += st.total;
                freeBeds += st.freeTotal;
              }

              const presence = initialSnapshot.deskPresence[desk.id];
              const activeElsewhere =
                Boolean(presence?.activeDeviceName) && !presence?.isCurrentDevice;

              return (
                <button
                  key={desk.id}
                  type="button"
                  className={`desk-select-card ${desk.cardClass}`}
                  disabled={enteringDesk}
                  onClick={() => enterDesk(desk.id, false)}
                >
                  <div>
                    <div className="desk-card-top">
                      <span className="desk-tag">{desk.gateTag}</span>
                      <span className="desk-enter">Enter →</span>
                    </div>
                    <div className="desk-name">{desk.label}</div>
                    <div
                      className="desk-zones-preview"
                      id={`gate-preview-${desk.id}`}
                    >
                      {dz.length > 0
                        ? dz.map((z) => z.name).join(', ')
                        : 'No zones configured yet'}
                    </div>
                    {activeElsewhere ? (
                      <div
                        className="desk-active-indicator"
                        id={`gate-active-${desk.id}`}
                      >
                        ● Active on {presence.activeDeviceName}
                      </div>
                    ) : null}
                  </div>
                  <div className="desk-card-footer">
                    <span id={`gate-zones-${desk.id}`}>
                      {dz.length} {dz.length === 1 ? 'Zone' : 'Zones'}
                    </span>
                    <span
                      className="desk-free-pill"
                      id={`gate-free-${desk.id}`}
                    >
                      {freeBeds} / {totalBeds} Free
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      <DeskTakeoverModal
        open={Boolean(pendingTakeover)}
        deskLabel={pendingTakeover?.deskLabel ?? ''}
        activeDeviceName={pendingTakeover?.activeDeviceName ?? ''}
        loading={enteringDesk}
        onCancel={() => setPendingTakeover(null)}
        onConfirm={() => {
          if (pendingTakeover) {
            enterDesk(pendingTakeover.deskId, true);
          }
        }}
      />
    </>
  );
}
