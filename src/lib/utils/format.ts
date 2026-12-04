export function formatTimestampIST(isoOrDate: string | Date | null | undefined): string {
  if (!isoOrDate) return '—';
  const date = typeof isoOrDate === 'string' ? new Date(isoOrDate) : isoOrDate;
  if (Number.isNaN(date.getTime())) return String(isoOrDate);

  return date.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    timeZone: 'Asia/Kolkata',
  });
}

export function deriveDeviceNameFromUserAgent(ua: string | null): string {
  if (!ua) return 'Volunteer Workstation';
  if (/iPad/i.test(ua)) return 'Counter iPad';
  if (/iPhone/i.test(ua)) return 'Counter iPhone';
  if (/Android/i.test(ua)) return 'Counter Android Tablet';
  if (/Windows/i.test(ua)) return 'Counter Windows PC';
  if (/Macintosh/i.test(ua)) return 'Counter Mac';
  if (/Linux/i.test(ua)) return 'Counter Linux Terminal';
  return 'Counter Device';
}
