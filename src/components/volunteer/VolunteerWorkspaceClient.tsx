'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { getDeskObj, isForeignDorm } from '@/features/desks/constants';
import { getSlotDisplayLabel } from '@/features/accommodation/slots';
import { computeZoneOccupancyStats } from '@/features/occupancy/stats';
import { VolunteerSidebar } from '@/components/accommodation/VolunteerSidebar';
import { BedGrid, type BedFilterMode } from '@/components/beds/BedGrid';
import { AllocationActionPanel } from '@/components/beds/AllocationActionPanel';
import { CampMapBoard } from '@/components/maps/CampMapBoard';
import {
  AllocationSuccessModal,
  type AllocationSuccessSummary,
} from '@/components/modals/AllocationSuccessModal';
import { ReleaseBedModal } from '@/components/modals/ReleaseBedModal';
import { SessionToast } from '@/components/shared/SessionToast';
import { useRealtimeSync } from '@/hooks/useRealtimeSync';
import { useSessionToast } from '@/hooks/useSessionToast';
import type {
  DeskId,
  ReleaseReason,
  SleepingSlotView,
  VolunteerWorkspaceSnapshot,
} from '@/types/domain';

interface VolunteerWorkspaceClientProps {
  initialSnapshot: VolunteerWorkspaceSnapshot;
  didTakeover?: boolean;
  previousDeviceName?: string | null;
}

function applyDeskThemeVars(deskId: DeskId) {
  const desk = getDeskObj(deskId);
  const root = document.documentElement;
  root.style.setProperty('--theme-primary', desk.theme.primary);
  root.style.setProperty('--theme-light', desk.theme.light);
  root.style.setProperty('--theme-border', desk.theme.border);
  root.style.setProperty('--theme-badge', desk.theme.badge);
  root.style.setProperty('--theme-accent', desk.theme.accent);
  root.style.setProperty('--theme-accent-hover', desk.theme.accentHover);
  root.style.setProperty('--theme-ring', desk.theme.ring);
  root.style.setProperty('--theme-selected-bg', desk.theme.selectedBg);
  root.style.setProperty('--theme-selected-text', desk.theme.selectedText);
}

export function VolunteerWorkspaceClient({
  initialSnapshot,
  didTakeover = false,
  previousDeviceName = null,
}: VolunteerWorkspaceClientProps) {
  const router = useRouter();
  const { toast, showToast, hideToast } = useSessionToast();

  const [snapshot, setSnapshot] = useState<VolunteerWorkspaceSnapshot>(initialSnapshot);
  const [currentZoneId, setCurrentZoneId] = useState<string>(() => {
    const first = initialSnapshot.zones.find(
      (z) => z.deskId === initialSnapshot.activeDeskId
    );
    return first?.id ?? initialSnapshot.zones[0]?.id ?? '';
  });
  const [viewMode, setViewMode] = useState<'terminal' | 'map'>('terminal');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [allocSheetOpen, setAllocSheetOpen] = useState(false);
  const [selectedSlotKeys, setSelectedSlotKeys] = useState<string[]>([]);
  const [filterMode, setFilterMode] = useState<BedFilterMode>('all');
  const [searchQuery, setSearchQuery] = useState('');

  const [groupSize, setGroupSize] = useState(10);
  const [repName, setRepName] = useState('');
  const [repId, setRepId] = useState('');
  const [category, setCategory] = useState('Standard Group');
  const [allocSubmitting, setAllocSubmitting] = useState(false);
  const [confirmedCta, setConfirmedCta] = useState(false);
  const [allocError, setAllocError] = useState<string | null>(null);
  const [successSummary, setSuccessSummary] =
    useState<AllocationSuccessSummary | null>(null);

  const [pendingReleaseSlot, setPendingReleaseSlot] =
    useState<SleepingSlotView | null>(null);
  const [releaseSubmitting, setReleaseSubmitting] = useState(false);
  const [releaseError, setReleaseError] = useState<string | null>(null);

  const bedMatrixRef = useRef<HTMLDivElement>(null);
  const groupInputRef = useRef<HTMLInputElement>(null);
  const nameInputRef = useRef<HTMLInputElement>(null);
  const idInputRef = useRef<HTMLInputElement>(null);
  const tagSelectRef = useRef<HTMLSelectElement>(null);
  const confirmBtnRef = useRef<HTMLButtonElement>(null);
  const ctaTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const refreshInFlightRef = useRef<Promise<void> | null>(null);

  useEffect(() => {
    applyDeskThemeVars(snapshot.activeDeskId);
  }, [snapshot.activeDeskId]);

  useEffect(() => {
    if (didTakeover) {
      const prevDevice = previousDeviceName ?? 'another device';
      const desk = getDeskObj(snapshot.activeDeskId);
      showToast(
        `${desk.label} Desk Logged Out on ${prevDevice}`,
        `Another operator has entered the ${desk.label} desk. ${prevDevice} has been logged out from this desk and returned to the homepage.`,
        false
      );
    }
  }, [didTakeover, previousDeviceName, snapshot.activeDeskId, showToast]);

  useEffect(() => {
    return () => {
      if (ctaTimerRef.current) clearTimeout(ctaTimerRef.current);
    };
  }, []);

  const refreshWorkspace = useCallback(async () => {
    if (refreshInFlightRef.current) {
      return refreshInFlightRef.current;
    }

    const req = (async () => {
      try {
        const res = await fetch('/api/volunteer/workspace', { cache: 'no-store' });
        const data = await res.json();

        if (res.status === 401) {
          if (data.revokedByTakeover) {
            const title = encodeURIComponent(
              data.notificationTitle ?? 'Desk Logged Out'
            );
            const body = encodeURIComponent(
              data.notificationMessage ??
                'Another operator has entered this desk. You have been logged out from this desk.'
            );
            router.replace(`/?toastTitle=${title}&toastBody=${body}`);
          } else {
            router.replace('/volunteer');
          }
          return;
        }

        if (!res.ok) return;

        const nextSnapshot = data as VolunteerWorkspaceSnapshot;
        setSnapshot(nextSnapshot);

        setSelectedSlotKeys((prev) => {
          const zSlots = nextSnapshot.slotsByZone[currentZoneId] ?? [];
          const availSet = new Set(
            zSlots.filter((s) => s.status === 'available').map((s) => s.slotKey)
          );
          return prev.filter((k) => availSet.has(k));
        });
      } catch {
        // Transient network errors will recover on next realtime event / online
      } finally {
        refreshInFlightRef.current = null;
      }
    })();

    refreshInFlightRef.current = req;
    return req;
  }, [currentZoneId, router]);

  const connectionState = useRealtimeSync({
    channelName: `volunteer-workspace-${snapshot.activeDeskId}`,
    tables: [
      'bed_slot_status',
      'zones',
      'sleeping_slots',
      'map_positions',
      'desk_presence',
    ],
    onSyncNeeded: refreshWorkspace,
  });

  const currentZone =
    snapshot.zones.find((z) => z.id === currentZoneId) ??
    snapshot.zones.find((z) => z.deskId === snapshot.activeDeskId) ??
    snapshot.zones[0];

  const zoneSlots = useMemo(
    () => (currentZone ? snapshot.slotsByZone[currentZone.id] ?? [] : []),
    [currentZone, snapshot.slotsByZone]
  );
  const activeDesk = getDeskObj(snapshot.activeDeskId);
  const zoneDesk = currentZone ? getDeskObj(currentZone.deskId) : activeDesk;
  const isEditable = currentZone ? currentZone.deskId === snapshot.activeDeskId : false;
  const stats = currentZone
    ? computeZoneOccupancyStats(currentZone, zoneSlots)
    : null;

  const handleCloseDrawer = useCallback(() => setDrawerOpen(false), []);

  const handleSelectZone = useCallback(
    (zoneId: string) => {
      setCurrentZoneId(zoneId);
      setSelectedSlotKeys([]);
      setAllocError(null);
      setAllocSheetOpen(false);
      if (bedMatrixRef.current) {
        bedMatrixRef.current.scrollTop = 0;
      }
      if (typeof window !== 'undefined' && window.innerWidth <= 768) {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    },
    []
  );

  const handleSwitchView = useCallback((mode: 'terminal' | 'map') => {
    setViewMode(mode);
    setAllocSheetOpen(false);
  }, []);

  const handleJumpToActiveDesk = useCallback(() => {
    const first = snapshot.zones.find((z) => z.deskId === snapshot.activeDeskId);
    if (first) {
      handleSelectZone(first.id);
    }
  }, [snapshot.zones, snapshot.activeDeskId, handleSelectZone]);

  const handleGoHomepage = useCallback(async () => {
    try {
      await fetch('/api/workstations/leave', { method: 'POST', keepalive: true });
    } catch {
      // Proceed to homepage even if network fails
    }
    window.location.assign('/');
  }, []);

  function handleAutoSelect() {
    if (!currentZone || !isEditable) return;
    const needed = Math.max(1, groupSize);
    const eligibleKeys = zoneSlots
      .filter((s) => s.status === 'available')
      .map((s) => s.slotKey);

    if (eligibleKeys.length === 0) {
      setAllocError('No available beds left in this zone.');
      return;
    }

    const picked = eligibleKeys.slice(0, needed);
    setSelectedSlotKeys(picked);
    if (eligibleKeys.length < needed) {
      setAllocError(
        `Only ${eligibleKeys.length} beds available — selected all ${eligibleKeys.length}.`
      );
    } else {
      setAllocError(null);
    }
  }

  const handleSlotClick = useCallback(
    (slotKey: string) => {
      if (!currentZone) return;
      const slot = zoneSlots.find((s) => s.slotKey === slotKey);
      if (!slot) return;

      if (!isEditable) {
        showToast(
          'Non-Editable Section',
          `${currentZone.name} (${zoneDesk.label}) is view-only from ${activeDesk.label}.`,
          false
        );
        return;
      }

      if (slot.status === 'occupied') {
        setReleaseError(null);
        setPendingReleaseSlot(slot);
        return;
      }

      setSelectedSlotKeys((prev) =>
        prev.includes(slotKey)
          ? prev.filter((k) => k !== slotKey)
          : [...prev, slotKey]
      );
    },
    [currentZone, zoneSlots, isEditable, showToast, zoneDesk.label, activeDesk.label]
  );

  const handleToggleWholeBunk = useCallback(
    (bunkIndex: number) => {
      if (!currentZone || !isEditable || !isForeignDorm(currentZone.deskId, currentZone.kind)) {
        return;
      }

      const lowerKey = `L-${bunkIndex}`;
      const upperKey = `U-${bunkIndex}`;
      const lowerSlot = zoneSlots.find((s) => s.slotKey === lowerKey);
      const upperSlot = zoneSlots.find((s) => s.slotKey === upperKey);

      const availKeys: string[] = [];
      if (lowerSlot?.status === 'available') availKeys.push(lowerKey);
      if (upperSlot?.status === 'available') availKeys.push(upperKey);

      if (availKeys.length === 0) {
        setAllocError(
          `No available beds on Bunk ${bunkIndex} (L${bunkIndex} / U${bunkIndex}).`
        );
        return;
      }

      setAllocError(null);
      setSelectedSlotKeys((prev) => {
        const allSelected = availKeys.every((k) => prev.includes(k));
        if (allSelected) {
          return prev.filter((k) => !availKeys.includes(k));
        }
        const next = [...prev];
        for (const k of availKeys) {
          if (!next.includes(k)) next.push(k);
        }
        return next;
      });
    },
    [currentZone, isEditable, zoneSlots]
  );

  async function handleConfirmAllocation() {
    if (!currentZone || !isEditable) return;

    if (selectedSlotKeys.length === 0) {
      setAllocError('Please select at least one available bed.');
      groupInputRef.current?.focus();
      return;
    }
    const trimmedName = repName.trim();
    const trimmedId = repId.trim();
    if (!trimmedName) {
      setAllocError('Please enter Representative Name.');
      nameInputRef.current?.focus();
      return;
    }
    if (!trimmedId) {
      setAllocError('Please enter ID / Phone Number.');
      idInputRef.current?.focus();
      return;
    }

    setAllocSubmitting(true);
    setAllocError(null);

    try {
      const res = await fetch('/api/allocations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          zoneId: currentZone.id,
          slotKeys: selectedSlotKeys,
          repName: trimmedName,
          repId: trimmedId,
          category,
        }),
      });
      const data = await res.json();

      if (res.status === 401) {
        await refreshWorkspace();
        setAllocSubmitting(false);
        return;
      }

      if (!res.ok) {
        setAllocError(data.error ?? 'Failed to allocate beds.');
        await refreshWorkspace();
        setAllocSubmitting(false);
        return;
      }

      const { allocation } = data;
      const allocatedKeySet = new Set(selectedSlotKeys);
      const targetZoneId = currentZone.id;

      setSnapshot((prev) => ({
        ...prev,
        slotsByZone: {
          ...prev.slotsByZone,
          [targetZoneId]: (prev.slotsByZone[targetZoneId] ?? []).map((s) =>
            allocatedKeySet.has(s.slotKey)
              ? {
                  ...s,
                  status: 'occupied',
                  changeTag: null,
                  repName: trimmedName,
                  repId: trimmedId,
                  tag: category,
                  allocatedAt: allocation.allocatedAt,
                }
              : s
          ),
        },
      }));

      setSelectedSlotKeys([]);
      setRepName('');
      setRepId('');
      setAllocSheetOpen(false);

      setConfirmedCta(true);
      if (ctaTimerRef.current) clearTimeout(ctaTimerRef.current);
      ctaTimerRef.current = setTimeout(() => setConfirmedCta(false), 2200);

      showToast(
        'Bed Allocation Confirmed',
        `${allocation.slotLabels.length} bed(s) (${allocation.slotLabels.join(
          ', '
        )}) allocated to ${trimmedName} in ${allocation.zoneName}.`,
        true
      );

      setSuccessSummary({
        zoneName: allocation.zoneName,
        repName: trimmedName,
        repId: trimmedId,
        tag: category,
        bedLabels: allocation.slotLabels,
        timestamp: allocation.allocatedAt,
      });

      // Reconcile full server snapshot in background without delaying confirmation modal
      void refreshWorkspace();
    } catch {
      setAllocError('Network error while saving bed allocation.');
    } finally {
      setAllocSubmitting(false);
    }
  }

  async function handleConfirmRelease(reason: ReleaseReason) {
    if (!currentZone || !pendingReleaseSlot) return;
    setReleaseSubmitting(true);
    setReleaseError(null);

    try {
      const res = await fetch('/api/releases', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          zoneId: currentZone.id,
          slotKey: pendingReleaseSlot.slotKey,
          reason,
        }),
      });
      const data = await res.json();

      if (res.status === 401) {
        setPendingReleaseSlot(null);
        await refreshWorkspace();
        return;
      }

      if (!res.ok) {
        setReleaseError(data.error ?? 'Failed to release bed.');
        setReleaseSubmitting(false);
        return;
      }

      const releasedKey = pendingReleaseSlot.slotKey;
      const targetZoneId = currentZone.id;

      setSnapshot((prev) => ({
        ...prev,
        slotsByZone: {
          ...prev.slotsByZone,
          [targetZoneId]: (prev.slotsByZone[targetZoneId] ?? []).map((s) =>
            s.slotKey === releasedKey
              ? {
                  ...s,
                  status: 'available',
                  changeTag: reason,
                  repName: '',
                  repId: '',
                  tag: '',
                  allocatedAt: '',
                }
              : s
          ),
        },
      }));

      setPendingReleaseSlot(null);
      setSearchQuery('');
      setFilterMode('all');
      void refreshWorkspace();
    } catch {
      setReleaseError('Network error while releasing bed.');
    } finally {
      setReleaseSubmitting(false);
    }
  }

  async function handlePersistMapPosition(
    zoneId: string,
    left: number,
    top: number
  ) {
    try {
      await fetch('/api/map-positions', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ zoneId, left, top }),
      });
    } catch {
      // Realtime / next sync reconciles
    }
  }

  async function handleResetMapPositions() {
    try {
      await fetch('/api/map-positions', { method: 'DELETE' });
      await refreshWorkspace();
    } catch {
      // Ignore transient error
    }
  }

  if (!currentZone || !stats) {
    return (
      <section className="screen active" id="screenVolunteerWorkspace">
        <div className="entry-shell" style={{ margin: 'auto' }}>
          <div className="entry-header">
            <h1>No Zones Configured</h1>
            <p>
              The database currently has no active zones. Sign in as Admin to add
              tents or dormitories.
            </p>
          </div>
          <div style={{ textAlign: 'center' }}>
            <button
              type="button"
              className="back-link-btn"
              onClick={handleGoHomepage}
            >
              ← Go to Homepage
            </button>
          </div>
        </div>
      </section>
    );
  }

  const capSummary = isForeignDorm(currentZone.deskId, currentZone.kind)
    ? `${stats.bunkCount} Bunks (${stats.bunkBedsCount} L/U beds) + ${stats.floorCount} Floor Beds (${stats.total} Total)`
    : `Capacity: ${stats.total} Beds`;

  const selectedLabelsPreview =
    selectedSlotKeys.length > 0
      ? selectedSlotKeys
          .map((k) => getSlotDisplayLabel(currentZone, zoneSlots, k))
          .join(', ')
      : '';

  return (
    <>
      <SessionToast toast={toast} onClose={hideToast} />

      <section className="screen active" id="screenVolunteerWorkspace">
        <VolunteerSidebar
          activeDeskId={snapshot.activeDeskId}
          currentZoneId={currentZone.id}
          viewMode={viewMode}
          zones={snapshot.zones}
          slotsByZone={snapshot.slotsByZone}
          connectionState={connectionState}
          isDrawerOpen={drawerOpen}
          onCloseDrawer={handleCloseDrawer}
          onSelectZone={handleSelectZone}
          onSwitchView={handleSwitchView}
          onGoHomepage={handleGoHomepage}
        />

        <div className="vol-main">
          <header className="vol-header">
            <div className="vol-header-mobile-row">
              <button
                type="button"
                className="mobile-zones-btn"
                onClick={() => setDrawerOpen(true)}
              >
                ☰ Zones
              </button>

              <div
                className="header-title vol-header-title-wrap"
                id="volCurrentTentHeader"
              >
                <div className="header-title-row">
                  <h1>{currentZone.name}</h1>
                  <span
                    className={`permission-pill ${
                      isEditable ? 'editable' : 'readonly'
                    }`}
                  >
                    {isEditable ? '● Editable' : '👁 Non-Editable'}
                  </span>
                </div>
                <p>
                  <span className="desktop-only-btn">
                    {`${zoneDesk.label} Section • ${
                      currentZone.kind === 'dorm' ? 'Dormitory' : 'Tent'
                    } • ${capSummary}`}
                  </span>
                  <span className="mobile-only-subtitle">
                    {zoneDesk.id === activeDesk.id
                      ? `${activeDesk.label} • ${stats.freeTotal}/${stats.total} Free`
                      : `Active: ${activeDesk.label} • Viewing ${zoneDesk.label} (${stats.freeTotal}/${stats.total} Free)`}
                  </span>
                </p>
              </div>

              <button
                type="button"
                className="mobile-home-btn"
                onClick={handleGoHomepage}
              >
                Home
              </button>
            </div>

            <div className="search-container">
              <input
                type="text"
                className="search-input"
                id="volSearchInput"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search representative, bed or ID..."
              />
            </div>
          </header>

          <div
            className={`readonly-banner${!isEditable ? ' visible' : ''}`}
            id="volReadonlyBanner"
          >
            <span id="volReadonlyBannerText">
              {`Non-editable: You are assigned to ${activeDesk.label} Desk. ${zoneDesk.label} (${currentZone.name}) is view-only.`}
            </span>
            <button
              type="button"
              className="back-link-btn"
              onClick={handleJumpToActiveDesk}
            >
              Back to My Desk
            </button>
          </div>

          <div className="view-container">
            <div
              className={`view-panel${viewMode === 'terminal' ? ' active' : ''}`}
              id="volTerminalView"
            >
              <div className="workspace-body">
                <BedGrid
                  ref={bedMatrixRef}
                  zone={currentZone}
                  slots={zoneSlots}
                  isEditable={isEditable}
                  filterMode={filterMode}
                  searchQuery={searchQuery}
                  selectedSlotKeys={selectedSlotKeys}
                  onFilterChange={setFilterMode}
                  onSlotClick={handleSlotClick}
                  onToggleWholeBunk={handleToggleWholeBunk}
                />

                <AllocationActionPanel
                  activeDeskId={snapshot.activeDeskId}
                  zone={currentZone}
                  zoneSlots={zoneSlots}
                  freeCount={stats.freeTotal}
                  isEditable={isEditable}
                  selectedSlotKeys={selectedSlotKeys}
                  groupSize={groupSize}
                  repName={repName}
                  repId={repId}
                  category={category}
                  submitting={allocSubmitting}
                  confirmedCta={confirmedCta}
                  errorMsg={allocError}
                  isMobileSheetOpen={allocSheetOpen}
                  onCloseMobileSheet={() => setAllocSheetOpen(false)}
                  groupInputRef={groupInputRef}
                  nameInputRef={nameInputRef}
                  idInputRef={idInputRef}
                  tagSelectRef={tagSelectRef}
                  confirmBtnRef={confirmBtnRef}
                  onGroupSizeChange={setGroupSize}
                  onAutoSelect={handleAutoSelect}
                  onRepNameChange={setRepName}
                  onRepIdChange={setRepId}
                  onCategoryChange={setCategory}
                  onConfirmAllocation={handleConfirmAllocation}
                />
              </div>
            </div>

            <div
              className={`view-panel${viewMode === 'map' ? ' active' : ''}`}
              id="volMapView"
            >
              <CampMapBoard
                zones={snapshot.zones}
                activeDeskId={snapshot.activeDeskId}
                mapPositions={snapshot.mapPositions}
                onSelectZoneFromMap={(zId) => {
                  handleSelectZone(zId);
                  setViewMode('terminal');
                }}
                onPersistPosition={handlePersistMapPosition}
                onResetPositions={handleResetMapPositions}
              />
            </div>
          </div>
        </div>

        {viewMode === 'terminal' ? (
          <div className="mobile-sticky-cta-bar">
            <div className="mobile-sticky-cta-info">
              <div className="mobile-sticky-cta-count">
                {`Selected Beds: ${selectedSlotKeys.length}`}
              </div>
              <div className="mobile-sticky-cta-sub">
                {!isEditable
                  ? `View-only (${zoneDesk.label})`
                  : selectedSlotKeys.length === 0
                    ? 'Tap green beds or quick-fill'
                    : selectedLabelsPreview}
              </div>
            </div>
            <button
              type="button"
              className="mobile-sticky-cta-btn"
              disabled={!isEditable}
              onClick={() => setAllocSheetOpen(true)}
            >
              {!isEditable
                ? 'Non-Editable'
                : selectedSlotKeys.length > 0
                  ? `Allocate ${selectedSlotKeys.length} ${
                      selectedSlotKeys.length === 1 ? 'Bed' : 'Beds'
                    } →`
                  : 'Quick Fill / Form →'}
            </button>
          </div>
        ) : null}

        <nav className="mobile-bottom-nav" aria-label="Volunteer navigation">
          <button
            type="button"
            className={`mobile-bottom-nav-btn${
              viewMode === 'terminal' && !drawerOpen ? ' active' : ''
            }`}
            onClick={() => {
              setDrawerOpen(false);
              setViewMode('terminal');
            }}
          >
            <span className="mobile-bottom-nav-icon">🛏️</span>
            <span>Beds</span>
          </button>
          <button
            type="button"
            className={`mobile-bottom-nav-btn${
              viewMode === 'map' && !drawerOpen ? ' active' : ''
            }`}
            onClick={() => {
              setDrawerOpen(false);
              setAllocSheetOpen(false);
              setViewMode('map');
            }}
          >
            <span className="mobile-bottom-nav-icon">🗺️</span>
            <span>2D Map</span>
          </button>
          <button
            type="button"
            className={`mobile-bottom-nav-btn${drawerOpen ? ' active' : ''}`}
            onClick={() => {
              setAllocSheetOpen(false);
              setDrawerOpen((prev) => !prev);
            }}
          >
            <span className="mobile-bottom-nav-icon">☰</span>
            <span>Zones</span>
          </button>
        </nav>
      </section>

      <AllocationSuccessModal
        summary={successSummary}
        onClose={() => {
          setSuccessSummary(null);
          setTimeout(() => {
            if (
              typeof window !== 'undefined' &&
              window.innerWidth > 768 &&
              isEditable &&
              groupInputRef.current
            ) {
              groupInputRef.current.focus();
              groupInputRef.current.select();
            }
          }, 20);
        }}
      />

      <ReleaseBedModal
        zoneName={currentZone.name}
        slot={pendingReleaseSlot}
        loading={releaseSubmitting}
        errorMsg={releaseError}
        onCancel={() => setPendingReleaseSlot(null)}
        onConfirm={handleConfirmRelease}
      />
    </>
  );
}
