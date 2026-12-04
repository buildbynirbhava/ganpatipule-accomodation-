export type DeskId =
  | 'indian-female'
  | 'indian-male'
  | 'foreign-female'
  | 'foreign-male';

export type ZoneKind = 'tent' | 'dorm';
export type SlotTier = 'standard' | 'lower' | 'upper' | 'floor';
export type OccupancyStatus = 'available' | 'occupied';
export type ReleaseReason = 'mistake' | 'user-request';

export interface DeskTheme {
  primary: string;
  light: string;
  border: string;
  badge: string;
  accent: string;
  accentHover: string;
  ring: string;
  selectedBg: string;
  selectedText: string;
}

export interface DeskDefinition {
  id: DeskId;
  label: string;
  shortBadge: string;
  gateTag: string;
  secClass: string;
  cardClass: string;
  theme: DeskTheme;
}

export interface ZoneRecord {
  id: string;
  campId: string;
  deskId: DeskId;
  name: string;
  kind: ZoneKind;
  bunkCount: number;
  capacity: number;
  displayOrder: number;
}

export interface SleepingSlotView {
  id: string;
  zoneId: string;
  slotKey: string;
  label: string;
  shortNum: string;
  tier: SlotTier;
  bunkIndex: number | null;
  floorNumber: number | null;
  sortOrder: number;
  status: OccupancyStatus;
  changeTag: ReleaseReason | null;
  // Rep details are ONLY populated when authorized (own editable desk or Admin)
  repName: string;
  repId: string;
  tag: string;
  allocatedAt: string;
}

export interface ZoneOccupancyStats {
  total: number;
  freeTotal: number;
  occTotal: number;
  bunkCount: number;
  bunkBedsCount: number;
  occBunk: number;
  freeBunk: number;
  floorCount: number;
  occFloor: number;
  freeFloor: number;
}

export interface DeskPresenceInfo {
  deskId: DeskId;
  activeWorkstationId: string | null;
  activeDeviceName: string | null;
  startedAt: string | null;
  isCurrentDevice: boolean;
}

export interface MapPositionRecord {
  zoneId: string;
  left: number;
  top: number;
}

export interface RepresentativeSummary {
  groupId: string;
  repName: string;
  repId: string;
  tag: string;
  allocatedAt: string;
  beds: string[];
}

export interface VolunteerWorkspaceSnapshot {
  campId: string;
  campName: string;
  activeDeskId: DeskId;
  workstationId: string;
  deviceName: string;
  zones: ZoneRecord[];
  slotsByZone: Record<string, SleepingSlotView[]>;
  mapPositions: Record<string, MapPositionRecord>;
  deskPresence: Record<DeskId, DeskPresenceInfo>;
}

export interface AdminDashboardSnapshot {
  campId: string;
  campName: string;
  adminEmail: string;
  zones: ZoneRecord[];
  slotsByZone: Record<string, SleepingSlotView[]>;
  representativesByZone: Record<string, RepresentativeSummary[]>;
  deskPresence: Record<DeskId, DeskPresenceInfo>;
}

export interface DatabaseErrorInfo {
  kind: 'missing_env' | 'schema_missing' | 'connection_error' | 'unauthorized';
  title: string;
  message: string;
  details?: string;
}
