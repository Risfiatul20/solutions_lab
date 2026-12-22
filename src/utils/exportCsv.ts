import { MODULE_META, type LogEntry } from '@/store/useDemoStore';

const HEADERS = [
  'No',
  'Waktu (ISO 8601)',
  'Tanggal',
  'Jam',
  'Kode Use Case',
  'Modul',
  'Unit / ID',
  'Ringkasan',
  'Status',
  'Synced Offline',
] as const;

/** RFC 4180-safe cell escaping (comma, quote, newline, semicolon for ID locale Excel). */
function csvCell(value: string | number): string {
  const text = String(value);
  return /[",\r\n;]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function pad(n: number): string {
  return String(n).padStart(2, '0');
}

/** Builds a valid UTF-8 CSV (with BOM so Excel opens Indonesian text correctly). */
export function buildActivityCsv(logs: LogEntry[]): string {
  const rows = logs.map((log, index) => {
    const date = new Date(log.timestamp);
    const tanggal = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
    const jam = `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
    return [
      index + 1,
      log.timestamp,
      tanggal,
      jam,
      log.module,
      MODULE_META[log.module].full,
      log.unit,
      log.detail,
      log.status,
      log.syncedFromOffline ? 'Ya' : 'Tidak',
    ];
  });

  return (
    '\uFEFF' +
    [HEADERS, ...rows]
      .map((row) => row.map((cell) => csvCell(cell)).join(','))
      .join('\r\n') +
    '\r\n'
  );
}

/** Triggers a browser download of the activity log as `.csv`. */
export function downloadActivityCsv(logs: LogEntry[], filename?: string): void {
  const now = new Date();
  const stamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}`;
  const name = filename ?? `halcom-log-aktivitas-${stamp}.csv`;
  const blob = new Blob([buildActivityCsv(logs)], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = name;
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}
