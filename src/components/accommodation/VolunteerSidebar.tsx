'use client';

import { memo, useMemo } from 'react';
import { DESKS, getDeskObj } from '@/features/desks/constants';
import { computeZoneOccupancyStats } from '@/features/occupancy/stats';
import type { RealtimeConnectionState } from '@/hooks/useRealtimeSync';
import type { DeskId, SleepingSlotView, ZoneRecord } from '@/types/domain';

interface VolunteerSidebarProps {
  activeDeskId: DeskId;
  currentZoneId: string;
  viewMode: 'terminal' | 'map';
  zones: ZoneRecord[];
  slotsByZone: Record<string, SleepingSlotView[]>;
  connectionState: RealtimeConnectionState;
  isDrawerOpen: boolean;
  onCloseDrawer: () => void;
  onSelectZone: (zoneId: string) => void;
  onSwitchView: (mode: 'terminal' | 'map') => void;
  onGoHomepage: () => void;
}

export const VolunteerSidebar = memo(function VolunteerSidebar({
  activeDeskId,
  currentZoneId,
  viewMode,
  zones,
  slotsByZone,
  connectionState,
  isDrawerOpen,
  onCloseDrawer,
  onSelectZone,
  onSwitchView,
  onGoHomepage,
}: VolunteerSidebarProps) {
  const activeDesk = getDeskObj(activeDeskId);
  const orderedDesks = useMemo(
    () => [activeDesk, ...DESKS.filter((d) => d.id !== activeDeskId)],
    [activeDesk, activeDeskId]
  );

  const freeByZone = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const z of zones) {
      counts[z.id] = computeZoneOccupancyStats(z, slotsByZone[z.id] ?? []).freeTotal;
    }
    return counts;
  }, [zones, slotsByZone]);

  const dotClass =
    connectionState === 'connected'
      ? 'dot'
      : connectionState === 'connecting'
        ? 'dot reconnecting'
        : 'dot disconnected';

  const statusText =
    connectionState === 'connected'
      ? 'Synced with Admin'
      : connectionState === 'connecting'
        ? 'Syncing...'
        : 'Sync Disconnected';

  return (
    <>
      <div
        className={`mobile-drawer-backdrop${isDrawerOpen ? ' open' : ''}`}
        onClick={onCloseDrawer}
        aria-hidden={!isDrawerOpen}
      />
      <aside className={isDrawerOpen ? 'drawer-open' : ''}>
        <div>
          <div className="sidebar-header">
            <div className="sidebar-top-row">
              <h2>Ganpatipule Seminar</h2>
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                <button
                  type="button"
                  className="back-link-btn desktop-only-btn"
                  onClick={onGoHomepage}
                >
                  Go to Homepage
                </button>
                <button
                  type="button"
                  className="back-link-btn mobile-home-btn"
                  onClick={onGoHomepage}
                >
                  Homepage
                </button>
                <button
                  type="button"
                  className="mobile-drawer-close-btn"
                  onClick={onCloseDrawer}
                  aria-label="Close zones drawer"
                >
                  ✕
                </button>
              </div>
            </div>
            <div className="active-desk-bar">
              <span className="active-desk-label" id="sidebarCurrentDeskLabel">
                {activeDesk.shortBadge}
              </span>
              <span className="locked-desk-badge">Assigned Desk</span>
            </div>
          </div>
          <div className="nav-mode-tabs">
            <button
              type="button"
              className={`mode-btn${viewMode === 'terminal' ? ' active' : ''}`}
              id="tabTerminal"
              onClick={() => {
                onSwitchView('terminal');
                onCloseDrawer();
              }}
            >
              Terminal Desk
            </button>
            <button
              type="button"
              className={`mode-btn${viewMode === 'map' ? ' active' : ''}`}
              id="tabMap"
              onClick={() => {
                onSwitchView('map');
                onCloseDrawer();
              }}
            >
              2D Map Layout
            </button>
          </div>
        </div>

        <div className="tent-list" id="volTentList">
          {orderedDesks.map((desk) => {
            const editable = desk.id === activeDeskId;
            const deskZones = zones.filter((z) => z.deskId === desk.id);

            return (
              <div key={desk.id}>
                <div className="category-header">
                  <span className="category-label">{desk.label}</span>
                  <span
                    className={`scope-tag ${editable ? 'editable' : 'readonly'}`}
                  >
                    {editable ? 'Editable' : 'Non-Editable'}
                  </span>
                </div>

                {deskZones.map((z) => {
                  const freeCount = freeByZone[z.id] ?? 0;
                  return (
                    <button
                      key={z.id}
                      type="button"
                      className={`tent-item${editable ? '' : ' readonly-item'}${
                        z.id === currentZoneId ? ' active' : ''
                      }`}
                      onClick={() => {
                        onSelectZone(z.id);
                        onCloseDrawer();
                      }}
                    >
                      <span>{z.name}</span>
                      <span className="badge">{freeCount} free</span>
                    </button>
                  );
                })}
              </div>
            );
          })}
        </div>

        <div className="sidebar-footer">
          <div className="status-offline">
            <span className={dotClass}></span>
            <span>{statusText}</span>
          </div>
          <button
            type="button"
            className="back-link-btn desktop-only-btn"
            onClick={onGoHomepage}
          >
            Go to Homepage
          </button>
        </div>
      </aside>
    </>
  );
});
