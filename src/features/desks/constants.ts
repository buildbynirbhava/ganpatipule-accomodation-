import type { DeskDefinition, DeskId } from '@/types/domain';

export const DESKS: DeskDefinition[] = [
  {
    id: 'indian-female',
    label: 'Indian Female',
    shortBadge: '♀ Indian Female',
    gateTag: '♀ FEMALE • INDIAN',
    secClass: 'sec-if',
    cardClass: 'card-if',
    theme: {
      primary: '#9f1239',
      light: '#fff1f2',
      border: '#fda4af',
      badge: '#ffe4e6',
      accent: '#e11d48',
      accentHover: '#be123c',
      ring: 'rgba(225, 29, 72, 0.22)',
      selectedBg: '#881337',
      selectedText: '#ffffff',
    },
  },
  {
    id: 'indian-male',
    label: 'Indian Male',
    shortBadge: '♂ Indian Male',
    gateTag: '♂ MALE • INDIAN',
    secClass: 'sec-im',
    cardClass: 'card-im',
    theme: {
      primary: '#3730a3',
      light: '#eef2ff',
      border: '#a5b4fc',
      badge: '#e0e7ff',
      accent: '#4f46e5',
      accentHover: '#4338ca',
      ring: 'rgba(79, 70, 229, 0.22)',
      selectedBg: '#312e81',
      selectedText: '#ffffff',
    },
  },
  {
    id: 'foreign-female',
    label: 'Foreign Female',
    shortBadge: '♀ Foreign Female',
    gateTag: '♀ FEMALE • FOREIGN',
    secClass: 'sec-ff',
    cardClass: 'card-ff',
    theme: {
      primary: '#115e59',
      light: '#f0fdfa',
      border: '#5eead4',
      badge: '#ccfbf1',
      accent: '#0d9488',
      accentHover: '#0f766e',
      ring: 'rgba(13, 148, 136, 0.22)',
      selectedBg: '#134e4a',
      selectedText: '#ffffff',
    },
  },
  {
    id: 'foreign-male',
    label: 'Foreign Male',
    shortBadge: '♂ Foreign Male',
    gateTag: '♂ MALE • FOREIGN',
    secClass: 'sec-fm',
    cardClass: 'card-fm',
    theme: {
      primary: '#92400e',
      light: '#fffbeb',
      border: '#fcd34d',
      badge: '#fef3c7',
      accent: '#d97706',
      accentHover: '#b45309',
      ring: 'rgba(217, 119, 6, 0.22)',
      selectedBg: '#78350f',
      selectedText: '#ffffff',
    },
  },
];

export const VALID_DESK_IDS: DeskId[] = [
  'indian-female',
  'indian-male',
  'foreign-female',
  'foreign-male',
];

export const GROUP_CATEGORIES = [
  { value: 'Standard Group', label: 'Standard Family / Group' },
  { value: 'Senior Citizen', label: 'Senior Citizen Group' },
  { value: 'Medical Priority', label: 'Medical Priority' },
  { value: 'Foreign Delegation', label: 'Foreign Delegation' },
] as const;

export function getDeskObj(id: string): DeskDefinition {
  return DESKS.find((d) => d.id === id) ?? DESKS[0];
}

export function isValidDeskId(id: string): id is DeskId {
  return VALID_DESK_IDS.includes(id as DeskId);
}

export function isForeignDorm(deskId: DeskId, kind: 'tent' | 'dorm'): boolean {
  return (deskId === 'foreign-female' || deskId === 'foreign-male') && kind === 'dorm';
}
