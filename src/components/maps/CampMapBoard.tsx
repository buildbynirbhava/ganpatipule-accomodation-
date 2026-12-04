'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { DeskId, MapPositionRecord, ZoneRecord } from '@/types/domain';

interface CampMapBoardProps {
  zones: ZoneRecord[];
  activeDeskId: DeskId;
  mapPositions: Record<string, MapPositionRecord>;
  onSelectZoneFromMap: (zoneId: string) => void;
  onPersistPosition: (zoneId: string, left: number, top: number) => void;
  onResetPositions: () => void;
}

const BOARD_WIDTH = 1160;
const BOARD_HEIGHT = 760;

function getFallbackPosition(zoneId: string, idx: number): { left: number; top: number } {
  const preset: Record<string, { left: number; top: number }> = {
    'z-tent-16': { left: 450, top: 684 },
    'z-tent-17': { left: 320, top: 649 },
    'z-tent-18': { left: 380, top: 599 },
    'z-tent-19': { left: 380, top: 310 },
    'z-tent-20': { left: 420, top: 250 },
    'z-dorm-f1': { left: 620, top: 205 },
    'z-dorm-f2': { left: 695, top: 205 },
    'z-dorm-m1': { left: 620, top: 265 },
    'z-dorm-m2': { left: 695, top: 265 },
    'z-tent-21': { left: 1013, top: 80 },
    'z-tent-22': { left: 1043, top: 150 },
    'z-tent-23': { left: 1043, top: 350 },
    'z-tent-24': { left: 923, top: 370 },
    'z-tent-25': { left: 843, top: 430 },
  };
  if (preset[zoneId]) return preset[zoneId];
  const col = idx % 8;
  const row = Math.floor(idx / 8);
  return { left: 180 + col * 85, top: 470 + row * 56 };
}

function clampZoom(z: number) {
  return Math.max(0.25, Math.min(1.6, z));
}

export function CampMapBoard({
  zones,
  activeDeskId,
  mapPositions,
  onSelectZoneFromMap,
  onPersistPosition,
  onResetPositions,
}: CampMapBoardProps) {
  const [localDragPositions, setLocalDragPositions] = useState<
    Record<string, { left: number; top: number }>
  >({});
  const [isMobileViewport, setIsMobileViewport] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });

  const containerRef = useRef<HTMLDivElement>(null);

  const dragNodeRef = useRef<{
    zoneId: string;
    startX: number;
    startY: number;
    origLeft: number;
    origTop: number;
    moved: boolean;
    curLeft: number;
    curTop: number;
  } | null>(null);

  const touchStateRef = useRef<{
    mode: 'none' | 'pan' | 'pinch';
    startX: number;
    startY: number;
    origPanX: number;
    origPanY: number;
    moved: boolean;
    startDist: number;
    startZoom: number;
    midX: number;
    midY: number;
  }>({
    mode: 'none',
    startX: 0,
    startY: 0,
    origPanX: 0,
    origPanY: 0,
    moved: false,
    startDist: 0,
    startZoom: 1,
    midX: 0,
    midY: 0,
  });

  const clampPan = useCallback(
    (nextX: number, nextY: number, currentZoom: number) => {
      const el = containerRef.current;
      if (!el) return { x: nextX, y: nextY };
      const cw = el.clientWidth;
      const ch = el.clientHeight;
      const scaledW = BOARD_WIDTH * currentZoom;
      const scaledH = BOARD_HEIGHT * currentZoom;

      const minX = Math.min(0, cw - scaledW - 16);
      const maxX = Math.max(0, (cw - scaledW) / 2);
      const minY = Math.min(0, ch - scaledH - 16);
      const maxY = 16;

      return {
        x: Math.max(minX, Math.min(maxX, nextX)),
        y: Math.max(minY, Math.min(maxY, nextY)),
      };
    },
    []
  );

  const fitMapToContainer = useCallback(() => {
    if (typeof window === 'undefined') return;
    const mobile = window.innerWidth <= 768;
    setIsMobileViewport(mobile);

    if (!mobile) {
      setZoom(1);
      setPan({ x: 0, y: 0 });
      return;
    }

    const cw = containerRef.current?.clientWidth || window.innerWidth - 20;
    const fit = clampZoom((cw - 16) / BOARD_WIDTH);
    setZoom(fit);
    setPan({ x: 0, y: 8 });
  }, []);

  useEffect(() => {
    fitMapToContainer();
    window.addEventListener('resize', fitMapToContainer);
    return () => window.removeEventListener('resize', fitMapToContainer);
  }, [fitMapToContainer]);

  function handleZoomBy(delta: number) {
    setZoom((prev) => {
      const next = clampZoom(prev + delta);
      setPan((p) => clampPan(p.x, p.y, next));
      return next;
    });
  }

  return (
    <div className="map-wrapper-col">
      <div className="map-toolbar">
        <span>
          {isMobileViewport
            ? 'Pinch or zoom • Drag to pan • Tap any zone to open'
            : 'Drag any tent or dorm block to reposition for this year\u2019s layout • Click to open zone'}
        </span>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
          <div className="mobile-map-zoom-controls">
            <button
              type="button"
              className="map-zoom-btn"
              onClick={() => handleZoomBy(-0.15)}
              aria-label="Zoom out map"
            >
              −
            </button>
            <span className="map-zoom-label">{Math.round(zoom * 100)}%</span>
            <button
              type="button"
              className="map-zoom-btn"
              onClick={() => handleZoomBy(0.15)}
              aria-label="Zoom in map"
            >
              +
            </button>
            <button
              type="button"
              className="map-zoom-btn"
              onClick={fitMapToContainer}
            >
              Fit
            </button>
          </div>
          <button
            type="button"
            className="back-link-btn"
            onClick={() => {
              setLocalDragPositions({});
              onResetPositions();
              if (isMobileViewport) fitMapToContainer();
            }}
          >
            Reset Map Positions
          </button>
        </div>
      </div>

      <div
        className="map-canvas-container"
        ref={containerRef}
        onTouchStart={(e) => {
          if (!isMobileViewport) return;
          if (e.touches.length === 1) {
            const t = e.touches[0];
            touchStateRef.current = {
              ...touchStateRef.current,
              mode: 'pan',
              startX: t.clientX,
              startY: t.clientY,
              origPanX: pan.x,
              origPanY: pan.y,
              moved: false,
            };
          } else if (e.touches.length === 2) {
            const [t1, t2] = [e.touches[0], e.touches[1]];
            const dist = Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY);
            const midX = (t1.clientX + t2.clientX) / 2;
            const midY = (t1.clientY + t2.clientY) / 2;
            touchStateRef.current = {
              ...touchStateRef.current,
              mode: 'pinch',
              startDist: dist || 1,
              startZoom: zoom,
              origPanX: pan.x,
              origPanY: pan.y,
              midX,
              midY,
              moved: true,
            };
          }
        }}
        onTouchMove={(e) => {
          if (!isMobileViewport) return;
          const st = touchStateRef.current;
          if (st.mode === 'pan' && e.touches.length === 1) {
            const t = e.touches[0];
            const dx = t.clientX - st.startX;
            const dy = t.clientY - st.startY;
            if (Math.abs(dx) > 5 || Math.abs(dy) > 5) st.moved = true;
            setPan(clampPan(st.origPanX + dx, st.origPanY + dy, zoom));
          } else if (st.mode === 'pinch' && e.touches.length === 2) {
            const [t1, t2] = [e.touches[0], e.touches[1]];
            const dist = Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY);
            const scaleFactor = dist / st.startDist;
            const nextZoom = clampZoom(st.startZoom * scaleFactor);
            setZoom(nextZoom);
            setPan((p) => clampPan(p.x, p.y, nextZoom));
          }
        }}
        onTouchEnd={(e) => {
          if (!isMobileViewport) return;
          if (e.touches.length === 0) {
            touchStateRef.current.mode = 'none';
          }
        }}
      >
        <div
          className="camp-map-board"
          id="volMapBoard"
          style={
            isMobileViewport
              ? {
                  transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
                  transformOrigin: '0 0',
                }
              : undefined
          }
        >
          <div className="entrance-node map-node" style={{ cursor: 'default' }}>
            🚪 ENTRANCE
          </div>
          <div
            className="map-node"
            style={{
              bottom: '310px',
              left: '240px',
              background: '#334155',
              color: '#fff',
              padding: '6px 20px',
              cursor: 'default',
            }}
          >
            Gents WC | Ladies Washroom Row
          </div>
          <div
            className="map-node node-facility"
            style={{ top: '145px', left: '550px', cursor: 'default' }}
          >
            🍽️ FOREIGN DINING
          </div>
          <div
            className="map-node node-stage"
            style={{ top: '95px', right: '175px', cursor: 'default' }}
          >
            🎪 MAIN PENDAL
          </div>
          <div
            className="map-node node-facility"
            style={{ top: '470px', right: '155px', cursor: 'default' }}
          >
            🍽️ INDIAN DINING
          </div>

          {zones.map((z, idx) => {
            const dbPos = mapPositions[z.id] ?? getFallbackPosition(z.id, idx);
            const pos = localDragPositions[z.id] ?? dbPos;
            const nodeCls = `map-node ${
              z.kind === 'dorm' ? 'node-tent-dorm' : 'node-tent-ind'
            }${z.deskId !== activeDeskId ? ' node-readonly' : ''}`;

            return (
              <div
                key={z.id}
                className={nodeCls}
                style={{ left: `${pos.left}px`, top: `${pos.top}px` }}
                onClick={() => {
                  if (isMobileViewport && !touchStateRef.current.moved) {
                    onSelectZoneFromMap(z.id);
                  }
                }}
                onPointerDown={(e) => {
                  if (isMobileViewport || e.pointerType === 'touch') return;
                  e.currentTarget.setPointerCapture(e.pointerId);
                  dragNodeRef.current = {
                    zoneId: z.id,
                    startX: e.clientX,
                    startY: e.clientY,
                    origLeft: pos.left,
                    origTop: pos.top,
                    moved: false,
                    curLeft: pos.left,
                    curTop: pos.top,
                  };
                }}
                onPointerMove={(e) => {
                  if (isMobileViewport) return;
                  const d = dragNodeRef.current;
                  if (!d || d.zoneId !== z.id) return;
                  const dx = e.clientX - d.startX;
                  const dy = e.clientY - d.startY;
                  if (Math.abs(dx) > 4 || Math.abs(dy) > 4) d.moved = true;
                  const nextLeft = Math.round(
                    Math.max(10, Math.min(1040, d.origLeft + dx))
                  );
                  const nextTop = Math.round(
                    Math.max(10, Math.min(700, d.origTop + dy))
                  );
                  d.curLeft = nextLeft;
                  d.curTop = nextTop;
                  setLocalDragPositions((prev) => ({
                    ...prev,
                    [z.id]: { left: nextLeft, top: nextTop },
                  }));
                }}
                onPointerUp={(e) => {
                  if (isMobileViewport) return;
                  const d = dragNodeRef.current;
                  if (!d || d.zoneId !== z.id) return;
                  e.currentTarget.releasePointerCapture(e.pointerId);
                  dragNodeRef.current = null;
                  if (!d.moved) {
                    onSelectZoneFromMap(z.id);
                  } else {
                    onPersistPosition(z.id, d.curLeft, d.curTop);
                  }
                }}
              >
                {z.name}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
