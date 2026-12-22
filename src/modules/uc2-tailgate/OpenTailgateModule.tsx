import { useEffect, useState } from 'react';
import {
  BatteryFull,
  BellRing,
  CheckCircle2,
  CloudUpload,
  DoorClosed,
  DoorOpen,
  Inbox,
  MapPin,
  ShieldAlert,
  ShieldCheck,
  Signal,
  Siren,
  Smartphone,
  Volume2,
  VolumeX,
  Wifi,
  WifiOff,
} from 'lucide-react';

import { ModuleHeader } from '@/components/layout/ModuleHeader';
import { ToneBadge } from '@/components/layout/StatusBadge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { cn, formatClock, formatTime } from '@/lib/utils';
import {
  FLEET_IDS,
  MODULE_META,
  useDemoStore,
  type DoorState,
  type FleetId,
  type FleetUnitState,
  type TailgateMode,
} from '@/store/useDemoStore';
import { primeBuzzer, startBuzzer, stopBuzzer } from '@/utils/buzzerAudio';

/* ------------------------------------------------------------------ */
/*  Static configuration                                               */
/* ------------------------------------------------------------------ */

const MODES: Record<
  TailgateMode,
  { code: string; tab: string; title: string; info: string; tag: string }
> = {
  '2A': {
    code: '2A',
    tab: '2A · Solar RFID Gate',
    title: 'Solar RFID Gate',
    info: 'Passive UHF RFID Tailgate + Solar RFID Gate. Event tercatat saat truk melewati gate.',
    tag: 'CHECKPOINT',
  },
  '2B': {
    code: '2B',
    tab: '2B · Proximity Sensor 24V',
    title: 'Proximity Sensor 24V',
    info: 'Heavy-Duty Proximity Sensor / Limit Switch 24V. Deteksi kontinu sepanjang jalur hauling.',
    tag: 'REAL-TIME',
  },
};

const FLEET_INFO: Record<
  FleetId,
  { brand: string; type: string; capacity: string; routeLabel: string; gps: string; mapT: number }
> = {
  'DT-017': {
    brand: 'Scania G460',
    type: 'Dump Truck',
    capacity: '32 ton',
    routeLabel: 'KM 4.2 · Jalur Hauling Utara',
    gps: '-0.8421°, 116.7234°',
    mapT: 0.34,
  },
  'DT-100': {
    brand: 'Volvo FMX 480',
    type: 'Dump Truck',
    capacity: '40 ton',
    routeLabel: 'KM 6.1 · Tanjakan Selatan',
    gps: '-0.8517°, 116.7410°',
    mapT: 0.64,
  },
};

/* ------------------------------------------------------------------ */
/*  Mini haul-road map (SVG)                                           */
/* ------------------------------------------------------------------ */

const ROUTE_POINTS: [number, number][] = [
  [14, 106],
  [46, 88],
  [76, 96],
  [102, 70],
  [130, 58],
  [158, 78],
  [194, 54],
  [226, 40],
];

const ROUTE_D = ROUTE_POINTS.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p[0]} ${p[1]}`).join(' ');

function pointAlong(route: [number, number][], t: number): [number, number] {
  const segments = route.slice(1).map((point, i) => {
    const prev = route[i];
    return { a: prev, b: point, len: Math.hypot(point[0] - prev[0], point[1] - prev[1]) };
  });
  const total = segments.reduce((sum, seg) => sum + seg.len, 0);
  let remaining = Math.max(0, Math.min(1, t)) * total;
  for (const seg of segments) {
    if (remaining <= seg.len) {
      const k = seg.len === 0 ? 0 : remaining / seg.len;
      return [seg.a[0] + (seg.b[0] - seg.a[0]) * k, seg.a[1] + (seg.b[1] - seg.a[1]) * k];
    }
    remaining -= seg.len;
  }
  return route[route.length - 1];
}

function HaulMap({ fleet, openIds }: { fleet: Record<FleetId, FleetUnitState>; openIds: FleetId[] }) {
  return (
    <svg viewBox="0 0 240 128" className="h-auto w-full rounded-lg" role="img" aria-label="Mini-map jalur hauling dengan posisi GPS armada">
      <defs>
        <pattern id="uc2-map-grid" width="20" height="20" patternUnits="userSpaceOnUse">
          <path d="M 20 0 L 0 0 0 20" fill="none" stroke="#27272a" strokeWidth="0.5" />
        </pattern>
        <radialGradient id="uc2-pit-glow" cx="0.5" cy="0.5" r="0.5">
          <stop offset="0%" stopColor="#f59e0b" stopOpacity="0.3" />
          <stop offset="100%" stopColor="#f59e0b" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="uc2-crusher-glow" cx="0.5" cy="0.5" r="0.5">
          <stop offset="0%" stopColor="#e4e4e7" stopOpacity="0.3" />
          <stop offset="100%" stopColor="#e4e4e7" stopOpacity="0" />
        </radialGradient>
      </defs>

      <rect width="240" height="128" rx="10" fill="#09090b" />
      <rect width="240" height="128" rx="10" fill="url(#uc2-map-grid)" />

      {/* terrain hints */}
      <ellipse cx="26" cy="106" rx="38" ry="24" fill="url(#uc2-pit-glow)" />
      <ellipse cx="26" cy="106" rx="19" ry="11" fill="none" stroke="#f59e0b" strokeWidth="0.8" strokeDasharray="3 3" opacity="0.65" />
      <ellipse cx="222" cy="38" rx="34" ry="26" fill="url(#uc2-crusher-glow)" />
      <rect x="210" y="27" width="24" height="18" rx="4" fill="#3f3f46" opacity="0.3" stroke="#e4e4e7" strokeWidth="0.8" strokeDasharray="3 2" />

      {/* haul road */}
      <path d={ROUTE_D} fill="none" stroke="#3f3f46" strokeWidth="5.5" strokeLinecap="round" strokeLinejoin="round" />
      <path d={ROUTE_D} fill="none" stroke="#e4e4e7" strokeWidth="1.4" strokeDasharray="5 4" strokeLinecap="round" strokeLinejoin="round" opacity="0.75" />

      {/* checkpoint markers */}
      {[ROUTE_POINTS[1], ROUTE_POINTS[5]].map(([x, y], i) => (
        <circle key={i} cx={x} cy={y} r="2.4" fill="#18181b" stroke="#71717a" strokeWidth="1" />
      ))}

      {/* labels */}
      <text x="26" y="123" textAnchor="middle" fontSize="6.5" fontWeight="700" letterSpacing="1" fill="#b45309">
        PIT A
      </text>
      <text x="222" y="21" textAnchor="middle" fontSize="6.5" fontWeight="700" letterSpacing="1" fill="#52525b">
        CRUSHER
      </text>
      <text x="130" y="122" textAnchor="middle" fontSize="6" letterSpacing="1" fill="#52525b">
        HAUL ROAD · KM 0 — KM 8
      </text>

      {/* fleet positions */}
      {FLEET_IDS.map((id) => {
        const [x, y] = pointAlong(ROUTE_POINTS, FLEET_INFO[id].mapT);
        const isOpen = openIds.includes(id) && fleet[id].door === 'OPEN';
        const stroke = isOpen ? '#fda4af' : '#a1a1aa';
        return (
          <g key={id}>
            {isOpen ? (
              <>
                <circle cx={x} cy={y} r="5" fill="none" stroke="#fb7185" strokeWidth="1.6">
                  <animate attributeName="r" values="5;16" dur="1.5s" repeatCount="indefinite" />
                  <animate attributeName="opacity" values="0.95;0" dur="1.5s" repeatCount="indefinite" />
                </circle>
                <circle cx={x} cy={y} r="5" fill="#f43f5e" opacity="0.35" />
              </>
            ) : null}
            <circle cx={x} cy={y} r="4.4" fill={isOpen ? '#f43f5e' : '#34d399'} stroke="#09090b" strokeWidth="1.5" />
            <circle cx={x} cy={y} r="1.4" fill="#ffffff" />
            <text
              x={x}
              y={y - 8.5}
              textAnchor="middle"
              fontSize="6.8"
              fontWeight="700"
              fontFamily="ui-monospace, Consolas, monospace"
              fill={stroke}
            >
              {id}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

/* ------------------------------------------------------------------ */
/*  Helpers                                                            */
/* ------------------------------------------------------------------ */

function formatDuration(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

/* ------------------------------------------------------------------ */
/*  Module                                                             */
/* ------------------------------------------------------------------ */

export function OpenTailgateModule() {
  const tailgateMode = useDemoStore((s) => s.tailgateMode);
  const setTailgateMode = useDemoStore((s) => s.setTailgateMode);
  const fleet = useDemoStore((s) => s.fleet);
  const triggerDoor = useDemoStore((s) => s.triggerDoor);
  const isOffline = useDemoStore((s) => s.isOffline);
  const isSyncing = useDemoStore((s) => s.isSyncing);
  const offlineQueue = useDemoStore((s) => s.offlineQueue);
  const syncOfflineQueue = useDemoStore((s) => s.syncOfflineQueue);

  const [muted, setMuted] = useState(false);
  const [now, setNow] = useState<Date>(() => new Date());

  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const openIds = FLEET_IDS.filter((id) => fleet[id].door === 'OPEN');
  const anyOpen = openIds.length > 0;

  const primaryOpen: FleetId | null = anyOpen
    ? openIds.reduce((latest, id) => {
        const a = fleet[id].lastEventAt ?? '';
        const b = fleet[latest].lastEventAt ?? '';
        return a > b ? id : latest;
      })
    : null;
  const otherOpenIds = primaryOpen ? openIds.filter((id) => id !== primaryOpen) : [];

  /* Cabin buzzer: loops while any tailgate is OPEN and not muted. */
  useEffect(() => {
    if (anyOpen && !muted) {
      startBuzzer();
    } else {
      stopBuzzer();
    }
    return () => stopBuzzer();
  }, [anyOpen, muted]);

  const handleDoor = (fleetId: FleetId, door: DoorState) => {
    if (door === 'OPEN') {
      // Must run inside the click gesture so browser autoplay policy lets audio start.
      primeBuzzer();
      setMuted(false);
    }
    triggerDoor(fleetId, door);
  };

  const mode = MODES[tailgateMode];

  return (
    <div className="space-y-5">
      <ModuleHeader
        code="UC 2"
        eyebrow="Approved · Keamanan Armada"
        title="Pintu Belakang Truk"
        description="Pantau pintu terbuka & alarm real-time."
        info="Buzzer kabin Native Web Audio 880 Hz + 1320 Hz tanpa file eksternal. Saat offline, buzzer tetap lokal dan paket masuk Store-and-Forward lalu tersinkron otomatis. Backbone: LoRa + panel surya atau Wi-Fi/LTE eksisting — lihat Hardware Inspector."
      />

      <div className="grid grid-cols-12 gap-5">
        {/* ==================== LEFT COLUMN ==================== */}
        <div className="col-span-12 space-y-5 xl:col-span-8">
          {/* -------- Sensor mode selector -------- */}
          <Card>
            <CardContent className="p-4">
              <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                <span className="micro-label">Mode Sensor</span>
                <span className="text-[11px] text-muted-foreground">
                  Aktif:{' '}
                  <span className="font-semibold text-foreground">
                    {mode.code} · {mode.title}
                  </span>
                </span>
              </div>
              <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
                {(['2A', '2B'] as TailgateMode[]).map((key) => {
                  const m = MODES[key];
                  const active = tailgateMode === key;
                  return (
                    <button
                      key={key}
                      type="button"
                      aria-pressed={active}
                      title={m.info}
                      onClick={() => setTailgateMode(key)}
                      className={cn(
                        'rounded-lg border px-3 py-2.5 text-left transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                        active
                          ? 'glow-cyan border-info/60 bg-info/10'
                          : 'border-border bg-background/40 hover:border-input hover:bg-card/70',
                      )}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={cn(
                            'truncate text-xs font-semibold',
                            active ? 'text-foreground' : 'text-muted-foreground',
                          )}
                        >
                          {m.tab}
                        </span>
                        <ToneBadge tone={active ? 'cyan' : 'slate'} className="shrink-0 text-[9px]">
                          {m.tag}
                        </ToneBadge>
                      </div>
                    </button>
                  );
                })}
              </div>
              <p className="mt-2 text-[10px] text-muted-foreground">
                Info hardware: hover opsi · detail kontrak di Hardware Inspector.
              </p>
            </CardContent>
          </Card>

          {/* -------- Fleet control panel -------- */}
          <Card>
            <CardHeader className="flex-row items-start justify-between gap-3 space-y-0 pb-3">
              <div>
                <CardTitle className="flex items-center gap-2 text-sm">
                  <ShieldAlert className="h-4 w-4 text-info" />
                  Panel Kontrol Armada
                </CardTitle>
                <CardDescription className="mt-0.5 text-xs">
                  Simulasi sensor & alarm kabin.
                </CardDescription>
              </div>
              <ToneBadge tone={anyOpen ? 'rose' : 'emerald'} pulse={anyOpen} className="shrink-0">
                {anyOpen ? 'ALARM AKTIF' : 'ARMADA AMAN'}
              </ToneBadge>
            </CardHeader>

            <CardContent className="space-y-3">
              {/* active alarm banner */}
              {anyOpen && !muted ? (
                <div className="glow-rose flex flex-wrap items-center justify-between gap-3 rounded-lg border border-destructive/50 bg-destructive/10 px-4 py-3">
                  <div className="flex min-w-0 items-center gap-3">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-destructive/50 bg-destructive/20 text-destructive">
                      <Siren className="h-5 w-5 animate-pulse" />
                    </span>
                    <div className="min-w-0">
                      <div className="truncate text-sm font-bold tracking-tight text-destructive">
                        ALARM KABIN — {openIds.join(' & ')} TERBUKA (OPEN)
                      </div>
                      <div className="text-[11px] text-destructive/80">
                        Buzzer menyala{isOffline ? ' · paket masuk antrean offline' : ' · push terkirim'}.
                      </div>
                    </div>
                  </div>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setMuted(true)}
                    className="border-destructive/50 bg-background/40 text-destructive hover:bg-destructive/20 hover:text-foreground"
                  >
                    <VolumeX className="h-3.5 w-3.5" />
                    Hentikan Buzzer
                  </Button>
                </div>
              ) : null}

              {anyOpen && muted ? (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-warning/40 bg-warning/[0.07] px-4 py-2.5">
                  <div className="flex items-center gap-2 text-xs text-warning">
                    <VolumeX className="h-4 w-4" />
                    Buzzer dibisukan — pintu masih TERBUKA (OPEN).
                  </div>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      primeBuzzer();
                      setMuted(false);
                    }}
                    className="border-warning/40 text-warning hover:bg-warning/10"
                  >
                    <Volume2 className="h-3.5 w-3.5" />
                    Bunyikan Lagi
                  </Button>
                </div>
              ) : null}

              {/* fleet units */}
              <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
                {FLEET_IDS.map((id) => {
                  const unit = fleet[id];
                  const info = FLEET_INFO[id];
                  const open = unit.door === 'OPEN';
                  const openSeconds =
                    open && unit.lastEventAt
                      ? (now.getTime() - new Date(unit.lastEventAt).getTime()) / 1000
                      : 0;
                  return (
                    <div
                      key={id}
                      className={cn(
                        'relative flex flex-col overflow-hidden rounded-xl border p-4 transition-all duration-300',
                        open
                          ? 'glow-rose border-destructive/60 bg-destructive/10'
                          : 'border-border bg-background/50',
                      )}
                    >
                      {open ? (
                        <div className="pointer-events-none absolute inset-0 bg-[repeating-linear-gradient(135deg,rgba(244,63,94,0.07)_0px,rgba(244,63,94,0.07)_10px,transparent_10px,transparent_20px)]" />
                      ) : null}

                      <div className="relative flex flex-1 flex-col">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-mono text-2xl font-bold leading-none tracking-tight text-foreground">
                                {id}
                              </span>
                              <span className="rounded border border-input bg-card px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wider text-muted-foreground">
                                {info.brand}
                              </span>
                            </div>
                            <div className="mt-1.5 text-[11px] text-muted-foreground">
                              {info.type} · {info.capacity} · {info.routeLabel}
                            </div>
                          </div>
                          <ToneBadge
                            tone={open ? 'rose' : 'emerald'}
                            pulse={open}
                            title={open ? 'TERBUKA (OPEN)' : 'TERTUTUP (CLOSED)'}
                            className="shrink-0"
                          >
                            {open ? 'OPEN' : 'CLOSED'}
                          </ToneBadge>
                        </div>

                        {/* tailgate status strip */}
                        <div
                          className={cn(
                            'mt-3 flex items-center justify-between gap-3 rounded-lg border px-3 py-2.5',
                            open
                              ? 'border-destructive/40 bg-destructive/10'
                              : 'border-border bg-background/60',
                          )}
                        >
                          <div className="flex items-center gap-2.5">
                            <span
                              className={cn(
                                'flex h-8 w-8 items-center justify-center rounded-md border',
                                open
                                  ? 'border-destructive/50 bg-destructive/20 text-destructive'
                                  : 'border-input bg-card text-muted-foreground',
                              )}
                            >
                              {open ? (
                                <DoorOpen className="h-4 w-4" />
                              ) : (
                                <DoorClosed className="h-4 w-4" />
                              )}
                            </span>
                            <div>
                              <div className="micro-label text-[10px]">Pintu Belakang</div>
                              <div
                                className={cn(
                                  'font-mono text-sm font-bold tracking-wide',
                                  open ? 'text-destructive' : 'text-success',
                                )}
                              >
                                {open ? 'TERBUKA (OPEN)' : 'TERTUTUP (CLOSED)'}
                              </div>
                            </div>
                          </div>
                          <div className="text-right">
                            <div className="micro-label text-[10px]">
                              {open ? 'Durasi Terbuka' : 'Event Terakhir'}
                            </div>
                            <div
                              className={cn(
                                'tabular text-sm font-semibold',
                                open ? 'text-destructive' : 'text-foreground/80',
                              )}
                            >
                              {open
                                ? formatDuration(openSeconds)
                                : unit.lastEventAt
                                  ? formatTime(unit.lastEventAt)
                                  : '—'}
                            </div>
                            <div
                              className={cn(
                                'mt-0.5 text-[10px] font-semibold',
                                open && !muted ? 'text-destructive' : 'text-muted-foreground',
                              )}
                            >
                              Buzzer: {open && !muted ? 'Menyala' : 'Mati'}
                            </div>
                          </div>
                        </div>

                        {/* trigger buttons */}
                        <div className="mt-auto grid grid-cols-2 gap-2 pt-3">
                          <Button
                            variant="destructive"
                            disabled={open}
                            onClick={() => handleDoor(id, 'OPEN')}
                            className="h-10 disabled:opacity-70"
                            title={open ? 'Pintu sudah terbuka' : 'Simulasikan pintu belakang terbuka'}
                          >
                            <DoorOpen className="h-4 w-4" />
                            Simulasi OPEN
                          </Button>
                          <Button
                            variant="outline"
                            disabled={!open}
                            onClick={() => handleDoor(id, 'CLOSED')}
                            className={cn(
                              'h-10',
                              open
                                ? 'border-success/50 bg-success/10 text-success hover:bg-success/20 hover:text-success'
                                : 'disabled:opacity-45',
                            )}
                            title={open ? 'Tutup pintu & hentikan alarm' : 'Pintu sudah tertutup'}
                          >
                            <DoorClosed className="h-4 w-4" />
                            Simulasi CLOSED
                          </Button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

            </CardContent>
          </Card>

          {/* -------- Offline queue (only when active) -------- */}
          {isOffline || offlineQueue.length > 0 || isSyncing ? (
          <Card>
            <CardHeader className="flex-row items-start justify-between gap-3 space-y-0 pb-3">
              <div>
                <CardTitle className="flex items-center gap-2 text-sm">
                  <Inbox className="h-4 w-4 text-info" />
                  Antrean Offline
                </CardTitle>
                <CardDescription className="mt-0.5 text-xs">
                  Store-and-Forward lokal — sinkron otomatis saat Online.
                </CardDescription>
              </div>
              {offlineQueue.length > 0 ? (
                <ToneBadge tone="amber" pulse={isOffline} className="shrink-0">
                  {offlineQueue.length} MENUNGGU
                </ToneBadge>
              ) : (
                <ToneBadge tone={isOffline ? 'amber' : 'emerald'} className="shrink-0">
                  {isOffline ? 'OFFLINE' : 'KOSONG'}
                </ToneBadge>
              )}
            </CardHeader>

            <CardContent>
              {offlineQueue.length === 0 ? (
                <div className="flex items-center gap-3 rounded-lg border border-dashed border-warning/40 bg-warning/[0.05] px-4 py-3 text-xs text-muted-foreground">
                  <CloudUpload className="h-4 w-4 shrink-0 text-warning" />
                  {isOffline
                    ? 'Offline — aksi UC 2 baru akan masuk antrean ini.'
                    : 'Semua paket sudah tersinkron.'}
                </div>
              ) : (
                <div className="space-y-2">
                  <div className="max-h-56 space-y-2 overflow-y-auto pr-1">
                  {offlineQueue.map((item) => (
                    <div
                      key={item.id}
                      className="flex items-start gap-3 rounded-lg border border-warning/30 bg-warning/[0.05] px-3 py-2.5"
                    >
                      <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-warning/40 bg-warning/10 font-mono text-[9px] font-bold text-warning">
                        {item.module}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                          <span className="font-mono text-xs font-semibold text-foreground">
                            {item.unit}
                          </span>
                          <span className="rounded border border-warning/40 bg-warning/10 px-1.5 py-px text-[9px] font-bold uppercase tracking-wider text-warning">
                            {item.status}
                          </span>
                          <span className="text-[10px] text-muted-foreground">
                            {MODULE_META[item.module].name}
                          </span>
                        </div>
                        <div className="mt-1 truncate text-[11px] text-muted-foreground" title={item.detail}>
                          {item.detail}
                        </div>
                      </div>
                      <div className="shrink-0 text-right">
                        <div className="tabular text-[10px] text-muted-foreground">
                          {formatTime(item.timestamp)}
                        </div>
                        <div className="mt-0.5 text-[9px] font-semibold uppercase tracking-wider text-warning/90">
                          Queued
                        </div>
                      </div>
                    </div>
                  ))}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px] text-muted-foreground">
                    <span>
                      {isOffline
                        ? 'Menunggu sinyal — sinkron otomatis saat Online.'
                        : isSyncing
                          ? 'Menyinkronkan antrean…'
                          : 'Online — siap sinkronisasi.'}
                    </span>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={isOffline || isSyncing || offlineQueue.length === 0}
                      onClick={() => syncOfflineQueue()}
                      className="h-8 px-3 text-[11px]"
                    >
                      <CloudUpload className={cn('h-3.5 w-3.5', isSyncing && 'animate-spin')} />
                      {isSyncing ? 'Menyinkronkan…' : 'Sinkronkan Antrean'}
                    </Button>
                  </div>
                </div>
              )}

              {(isOffline || offlineQueue.length > 0) && (
                <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground">
                  <span>
                    {isOffline
                      ? 'Buzzer kabin & simulasi tetap berjalan lokal.'
                      : 'Online — antrean siap dikirim.'}
                  </span>
                  {offlineQueue.length === 0 ? (
                    <Button
                      size="sm"
                      variant="outline"
                      disabled
                      className="h-8 px-3 text-[11px]"
                    >
                      <CloudUpload className="h-3.5 w-3.5" />
                      Sinkronkan Antrean
                    </Button>
                  ) : null}
                </div>
              )}
            </CardContent>
          </Card>
          ) : null}
        </div>

        {/* ==================== RIGHT COLUMN: ANDROID EMULATOR ==================== */}
        <Card className="col-span-12 flex flex-col xl:col-span-4">
          <CardHeader className="flex-row items-start justify-between gap-3 space-y-0 pb-3">
            <div>
              <CardTitle className="flex items-center gap-2 text-sm">
                <Smartphone className="h-4 w-4 text-info" />
                Emulator HP Android
              </CardTitle>
              <CardDescription className="mt-0.5 text-xs">
                Push notification & mini-map GPS.
              </CardDescription>
            </div>
            <ToneBadge tone={isOffline ? 'amber' : 'emerald'} pulse={!isOffline} className="shrink-0">
              {isOffline ? 'OFFLINE' : 'ONLINE'}
            </ToneBadge>
          </CardHeader>

          <CardContent className="flex flex-1 flex-col items-center justify-center gap-4">
            {/* Phone frame */}
            <div className="theme-dark relative w-[248px] shrink-0 sm:w-[262px]">
              {/* side buttons */}
              <div className="absolute -right-[3px] top-24 h-12 w-[3px] rounded-r bg-border" />
              <div className="absolute -left-[3px] top-20 h-8 w-[3px] rounded-l bg-border" />
              <div className="absolute -left-[3px] top-32 h-14 w-[3px] rounded-l bg-border" />

              <div className="relative rounded-[2.5rem] border border-input bg-background p-[9px] shadow-[0_26px_60px_-18px_rgba(0,0,0,0.95),inset_0_0_0_1px_rgba(255,255,255,0.05)]">
                <div className="relative flex aspect-[9/18.3] flex-col overflow-hidden rounded-[2.05rem] bg-[#09090b]">
                  {/* punch-hole camera */}
                  <span className="absolute left-1/2 top-2 z-20 h-4 w-4 -translate-x-1/2 rounded-full bg-foreground ring-1 ring-border" />

                  {/* status bar */}
                  <div className="flex items-center justify-between px-4 pb-1 pt-2.5 text-[10px] font-semibold text-foreground">
                    <span className="tabular">{formatClock(now).slice(0, 5)}</span>
                    <span className="flex items-center gap-1">
                      {isOffline ? (
                        <>
                          <WifiOff className="h-3 w-3 text-warning" />
                          <span className="text-[8px] font-bold tracking-wider text-warning">OFFLINE</span>
                        </>
                      ) : (
                        <>
                          <Signal className="h-3 w-3" />
                          <Wifi className="h-3 w-3" />
                        </>
                      )}
                      <BatteryFull className="h-3.5 w-3.5 text-success" />
                    </span>
                  </div>

                  {/* app bar */}
                  <div className="flex items-center justify-between px-3.5 pb-2 pt-2">
                    <div className="flex items-center gap-2">
                      <div className="flex h-7 w-7 items-center justify-center rounded-lg border border-info/30 bg-info/15">
                        <ShieldAlert className="h-4 w-4 text-info" />
                      </div>
                      <div>
                        <div className="text-[11px] font-bold leading-none tracking-wide text-foreground">
                          HALCOM Safety
                        </div>
                        <div className="mt-1 text-[8px] leading-none text-muted-foreground">
                          Fleet Alert · Operator App
                        </div>
                      </div>
                    </div>
                    <span className="relative flex h-6 w-6 items-center justify-center rounded-full border border-input bg-card">
                      <BellRing className="h-3 w-3 text-foreground/80" />
                      {openIds.length > 0 ? (
                        <span className="absolute -right-1 -top-1 flex h-3.5 w-3.5 items-center justify-center rounded-full bg-destructive font-mono text-[8px] font-bold text-foreground">
                          {openIds.length}
                        </span>
                      ) : null}
                    </span>
                  </div>

                  {/* screen body */}
                  <div className="flex flex-1 flex-col gap-2.5 overflow-hidden px-3 pb-2 pt-1.5">
                    {primaryOpen ? (
                      <>
                        <div className="animate-slide-up overflow-hidden rounded-2xl border border-destructive/50 bg-gradient-to-b from-destructive/15 to-card shadow-[0_0_26px_-6px_rgba(244,63,94,0.65)]">
                          <div className="flex items-center justify-between bg-destructive/20 px-3 py-1.5">
                            <span className="flex items-center gap-1 text-[8.5px] font-bold uppercase tracking-widest text-destructive">
                              <Siren className="h-2.5 w-2.5" />
                              Darurat · Prioritas Tinggi
                            </span>
                            <span className="tabular text-[8.5px] text-destructive/80">
                              {fleet[primaryOpen].lastEventAt
                                ? formatTime(fleet[primaryOpen].lastEventAt as string)
                                : '—'}
                            </span>
                          </div>

                          <div className="p-3">
                            <div className="flex items-start justify-between gap-2">
                              <div>
                                <div className="text-[8.5px] font-semibold uppercase tracking-wider text-muted-foreground">
                                  Nomor Lambung
                                </div>
                                <div className="mt-0.5 font-mono text-3xl font-extrabold leading-none tracking-tight text-foreground">
                                  {primaryOpen}
                                </div>
                              </div>
                              <span className="flex items-center gap-1 rounded-md border border-destructive/60 bg-destructive/20 px-2 py-1 text-[8.5px] font-extrabold tracking-wider text-destructive">
                                <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-destructive" />
                                TERBUKA (OPEN)
                              </span>
                            </div>

                            <div className="mt-2 text-[10px] leading-snug text-destructive/90">
                              Pintu terbuka saat berjalan. Segera berhenti &amp; tutup.
                            </div>

                            <div className="mt-2.5 flex items-center justify-between gap-2 text-[9px] text-foreground/80">
                              <span className="flex items-center gap-1">
                                <MapPin className="h-3 w-3 text-destructive" />
                                {FLEET_INFO[primaryOpen].routeLabel}
                              </span>
                            </div>
                            <div className="tabular mt-0.5 text-[9px] text-muted-foreground">
                              GPS {FLEET_INFO[primaryOpen].gps}
                            </div>

                            <div className="mt-2 overflow-hidden rounded-lg border border-border">
                              <HaulMap fleet={fleet} openIds={openIds} />
                            </div>

                            <div
                              className={cn(
                                'mt-2 flex items-center justify-center gap-1.5 rounded-lg border px-2 py-1.5 text-center text-[9px] font-semibold leading-tight',
                                isOffline
                                  ? 'border-warning/40 bg-warning/10 text-warning'
                                  : 'border-success/40 bg-success/10 text-success',
                              )}
                            >
                              {isOffline ? (
                                <>
                                  <WifiOff className="h-3 w-3 shrink-0" />
                                  Offline — paket masuk antrean
                                </>
                              ) : (
                                <>
                                  <CheckCircle2 className="h-3 w-3 shrink-0" />
                                  Terkirim · alarm kabin aktif
                                </>
                              )}
                            </div>
                          </div>
                        </div>

                        {otherOpenIds.length > 0 ? (
                          <div className="flex items-center gap-2 rounded-xl border border-destructive/40 bg-destructive/10 px-3 py-2 text-[9px] font-semibold text-destructive">
                            <Siren className="h-3 w-3 animate-pulse" />
                            {otherOpenIds.length} truk lain juga OPEN: {otherOpenIds.join(', ')}
                          </div>
                        ) : null}
                      </>
                    ) : (
                      <>
                        <div className="animate-slide-up rounded-2xl border border-success/30 bg-gradient-to-b from-success/15 to-card p-3">
                          <div className="flex items-center gap-2.5">
                            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-success/40 bg-success/15">
                              <ShieldCheck className="h-4 w-4 text-success" />
                            </div>
                            <div>
                              <div className="text-xs font-bold tracking-wide text-success">
                                ZONA AMAN
                              </div>
                              <div className="text-[9px] text-muted-foreground">
                                Tidak ada open tailgate aktif
                              </div>
                            </div>
                          </div>
                          <div className="mt-2.5 overflow-hidden rounded-lg border border-border">
                            <HaulMap fleet={fleet} openIds={openIds} />
                          </div>
                          <div className="mt-2 text-[9px] leading-relaxed text-muted-foreground">
                            Semua pintu TERTUTUP (CLOSED). Tekan{' '}
                            <span className="font-semibold text-destructive">Simulasi OPEN</span> untuk alarm.
                          </div>
                        </div>

                        <div className="space-y-1.5">
                          {FLEET_IDS.map((id) => (
                            <div
                              key={id}
                              className="flex items-center gap-2 rounded-xl border border-border bg-card/60 px-3 py-2"
                            >
                              <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-success" />
                              <span className="whitespace-nowrap font-mono text-[11px] font-bold text-foreground">{id}</span>
                              <span className="tabular ml-auto truncate whitespace-nowrap text-[8.5px] text-muted-foreground">
                                {FLEET_INFO[id].gps}
                              </span>
                            </div>
                          ))}
                        </div>
                      </>
                    )}

                    {/* bottom gesture bar */}
                    <div className="mt-auto flex justify-center pt-1">
                      <span className="h-1 w-20 rounded-full bg-muted-foreground/40" />
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2 text-center text-[10px] text-muted-foreground">
              <Smartphone className="h-3 w-3 shrink-0" />
              Android 14 · layar simulasi lokal
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
