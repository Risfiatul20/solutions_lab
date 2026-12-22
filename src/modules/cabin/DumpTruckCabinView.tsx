import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  BellRing,
  CheckCircle2,
  Clock,
  DoorClosed,
  DoorOpen,
  Gauge,
  MapPin,
  ShieldAlert,
  Siren,
  Truck,
  Volume2,
  VolumeX,
} from 'lucide-react';

import { ToneBadge } from '@/components/layout/StatusBadge';
import { Button } from '@/components/ui/button';
import { cn, formatTime } from '@/lib/utils';
import {
  FLEET_GPS,
  FLEET_SPEED_KMH,
  TRUCKS,
  useDemoStore,
  type DoorState,
  type FleetId,
  type PairingState,
  type TruckId,
  type TruckSpec,
} from '@/store/useDemoStore';
import { primeBuzzer, startBuzzer, stopBuzzer } from '@/utils/buzzerAudio';

const TRUCK_IDS = Object.keys(TRUCKS) as TruckId[];

const TRUCK_TO_FLEET: Record<TruckId, FleetId> = {
  'T-01': 'DT-017',
  'T-02': 'DT-100',
};

type PairingKind = 'waiting' | 'loading' | 'complete' | 'error';

const PAIRING_META: Record<
  PairingKind,
  { box: string; bar: string; icon: typeof CheckCircle2 }
> = {
  waiting: {
    box: 'border-border bg-background/50 text-foreground',
    bar: 'bg-muted-foreground/35',
    icon: Clock,
  },
  loading: {
    box: 'glow-amber border-warning/60 bg-warning/10 text-warning',
    bar: 'bg-warning',
    icon: AlertTriangle,
  },
  complete: {
    box: 'glow-emerald border-success/60 bg-success/10 text-success',
    bar: 'bg-success',
    icon: CheckCircle2,
  },
  error: {
    box: 'glow-rose border-destructive/60 bg-destructive/10 text-destructive',
    bar: 'bg-destructive',
    icon: ShieldAlert,
  },
};

function lookupTruck(truckId: string | null): TruckSpec | undefined {
  if (!truckId) return undefined;
  return (TRUCKS as Record<string, TruckSpec | undefined>)[truckId];
}

function describePairing(
  selectedTruck: TruckId,
  spec: TruckSpec,
  pairing: PairingState,
): { kind: PairingKind; label: string; detail: string; progress: number; pct: number } {
  const { activeTruck, fillCount, status } = pairing;

  if (!activeTruck) {
    return {
      kind: 'waiting',
      label: 'MENUNGGU',
      detail: 'Belum ada target dari kabin excavator.',
      progress: 0,
      pct: 0,
    };
  }

  const activeSpec = lookupTruck(activeTruck);
  if (!activeSpec) {
    return {
      kind: 'error',
      label: 'SALAH UNIT',
      detail: 'Kode truk aktif tidak dikenali. Periksa sesi pairing.',
      progress: 0,
      pct: 0,
    };
  }

  if (activeTruck !== selectedTruck) {
    return {
      kind: 'error',
      label: 'SALAH UNIT',
      detail: `Truk aktif ${activeTruck} (${activeSpec.side}), bukan ${selectedTruck}.`,
      progress: 0,
      pct: 0,
    };
  }

  if (fillCount > spec.target) {
    return {
      kind: 'error',
      label: `LEBIH ${fillCount}/${spec.target}`,
      detail: 'Muatan melebihi target — periksa sebelum jalan.',
      progress: spec.target,
      pct: 100,
    };
  }

  if (status === 'COMPLETE' || fillCount >= spec.target) {
    return {
      kind: 'complete',
      label: `SELESAI ${spec.target}/${spec.target} · SILAKAN JALAN`,
      detail: 'Ritase valid — pintu aman, operator silakan jalan.',
      progress: spec.target,
      pct: 100,
    };
  }

  return {
    kind: 'loading',
    label: `SEDANG DIISI ${fillCount}/${spec.target}`,
    detail: `${selectedTruck} terkunci — ${spec.target - fillCount} bucket lagi.`,
    progress: fillCount,
    pct: Math.min(100, Math.round((fillCount / spec.target) * 100)),
  };
}

export function DumpTruckCabinView() {
  const fleet = useDemoStore((s) => s.fleet);
  const pairing = useDemoStore((s) => s.pairing);
  const triggerDoor = useDemoStore((s) => s.triggerDoor);

  const [selectedTruck, setSelectedTruck] = useState<TruckId>('T-01');
  const [muted, setMuted] = useState(false);

  const fleetId = TRUCK_TO_FLEET[selectedTruck];
  const unit = fleet[fleetId];
  const open = unit.door === 'OPEN';
  const spec = TRUCKS[selectedTruck];
  const speed = FLEET_SPEED_KMH[fleetId];
  const gps = FLEET_GPS[fleetId];
  const pairingInfo = describePairing(selectedTruck, spec, pairing);
  const pairingMeta = PAIRING_META[pairingInfo.kind];
  const PairingIcon = pairingMeta.icon;

  useEffect(() => {
    setMuted(false);
  }, [selectedTruck]);

  /* Buzzer stays local & safe: failures never break the visual alarm. */
  useEffect(() => {
    if (!open || muted) {
      try {
        stopBuzzer();
      } catch {
        /* audio unavailable */
      }
      return undefined;
    }
    try {
      startBuzzer();
    } catch {
      /* autoplay blocked — visual pulse remains active */
    }
    return () => {
      try {
        stopBuzzer();
      } catch {
        /* audio unavailable */
      }
    };
  }, [open, muted, fleetId]);

  const testDoor = (door: DoorState) => {
    if (door === 'OPEN') {
      try {
        primeBuzzer();
      } catch {
        /* audio unavailable */
      }
      setMuted(false);
    } else {
      try {
        stopBuzzer();
      } catch {
        /* audio unavailable */
      }
    }
    triggerDoor(fleetId, door);
  };

  const stopBuzzerHere = () => {
    setMuted(true);
    try {
      stopBuzzer();
    } catch {
      /* audio unavailable */
    }
  };

  const resumeBuzzer = () => {
    try {
      primeBuzzer();
    } catch {
      /* audio unavailable */
    }
    setMuted(false);
  };

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-3.5">
      {/* Mini unit header: selector + speed + GPS in one compact strip */}
      <section className="panel flex flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2.5 sm:px-4">
        <div className="flex items-center gap-1.5" role="group" aria-label="Pilih unit truk">
          {TRUCK_IDS.map((truckId) => {
            const active = truckId === selectedTruck;
            const mappedFleet = TRUCK_TO_FLEET[truckId];
            return (
              <button
                key={truckId}
                type="button"
                aria-pressed={active}
                onClick={() => setSelectedTruck(truckId)}
                title={`${TRUCKS[truckId].title} · ${mappedFleet}`}
                className={cn(
                  'h-9 rounded-lg border px-2.5 font-mono text-xs font-bold tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                  active
                    ? 'border-primary bg-primary text-primary-foreground shadow-sm'
                    : 'border-input bg-background/50 text-muted-foreground hover:bg-accent hover:text-foreground',
                )}
              >
                {truckId}
                <span className="ml-1.5 font-sans text-[10px] font-semibold opacity-70">
                  {mappedFleet}
                </span>
              </button>
            );
          })}
        </div>

        <div className="ml-auto flex min-w-0 items-center gap-3 font-mono text-[11px] tabular-nums text-muted-foreground">
          <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap">
            <Gauge className="h-3.5 w-3.5" />
            {speed} km/jam
          </span>
          <span className="inline-flex min-w-0 items-center gap-1 whitespace-nowrap">
            <MapPin className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">
              {gps.lat.toFixed(4)}, {gps.lng.toFixed(4)}
            </span>
          </span>
        </div>
      </section>

      <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2">
        {/* -------------------- UC 2: Tailgate door -------------------- */}
        <section
          aria-live="polite"
          className={cn(
            'panel relative flex flex-col overflow-hidden p-4 sm:p-5',
            open && 'glow-rose border-destructive/60',
          )}
        >
          {open ? (
            <div className="pointer-events-none absolute inset-0 bg-[repeating-linear-gradient(135deg,rgba(244,63,94,0.07)_0px,rgba(244,63,94,0.07)_10px,transparent_10px,transparent_20px)]" />
          ) : null}

          <div className="relative flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="micro-label text-[10px]">Status Pintu Belakang</div>
              <div className="mt-1 flex items-center gap-1.5 text-xs text-muted-foreground">
                <Truck className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">
                  {selectedTruck} · {fleetId} · {spec.side}
                </span>
              </div>
            </div>
            <ToneBadge tone={open ? 'rose' : 'emerald'} pulse={open} className="shrink-0">
              {open ? 'OPEN' : 'CLOSED'}
            </ToneBadge>
          </div>

          <div
            className={cn(
              'relative mt-4 flex flex-1 flex-col items-center justify-center rounded-xl border px-4 py-6 text-center',
              open
                ? 'border-destructive/40 bg-destructive/[0.08]'
                : 'border-success/30 bg-success/[0.06]',
            )}
          >
            <span
              className={cn(
                'relative flex h-16 w-16 items-center justify-center rounded-full border',
                open
                  ? 'border-destructive/50 bg-destructive/15 text-destructive'
                  : 'border-success/40 bg-success/15 text-success',
              )}
            >
              {open ? (
                <>
                  <span className="absolute inset-0 animate-ping rounded-full border-2 border-destructive/60" />
                  <span className="absolute inset-0 rounded-full bg-destructive/15" />
                  <DoorOpen className="relative h-8 w-8" />
                </>
              ) : (
                <DoorClosed className="h-8 w-8" />
              )}
            </span>

            <div
              className={cn(
                'mt-3 font-mono text-5xl font-extrabold leading-none tracking-tight sm:text-6xl',
                open ? 'text-destructive' : 'text-success',
              )}
            >
              {open ? 'OPEN' : 'CLOSED'}
            </div>
            <p className="mt-2 max-w-xs text-xs leading-relaxed text-muted-foreground">
              {open
                ? 'Pintu belakang terbuka — berhenti dan tutup segera.'
                : 'Pintu belakang tertutup — armada aman berjalan.'}
            </p>

            {open ? (
              <div className="mt-3 inline-flex items-center gap-1.5 rounded-md border border-destructive/40 bg-destructive/10 px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider text-destructive">
                <Siren className="h-3.5 w-3.5 animate-pulse" />
                Indikator visual aktif
              </div>
            ) : null}
          </div>

          <div className="relative mt-4 space-y-2.5">
            {open ? (
              muted ? (
                <div className="space-y-2">
                  <div className="flex items-center gap-2 rounded-lg border border-warning/40 bg-warning/10 px-3 py-2 text-[11px] font-medium text-warning">
                    <VolumeX className="h-4 w-4 shrink-0" />
                    Buzzer dibisukan — pintu masih OPEN.
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={resumeBuzzer}
                    className="min-h-[52px] w-full border-warning/50 text-warning hover:bg-warning/10 hover:text-warning"
                  >
                    <Volume2 className="h-4 w-4" />
                    Bunyikan Lagi
                  </Button>
                </div>
              ) : (
                <Button
                  type="button"
                  variant="destructive"
                  onClick={stopBuzzerHere}
                  className="min-h-[52px] w-full"
                >
                  <VolumeX className="h-4 w-4" />
                  Hentikan Buzzer
                </Button>
              )
            ) : (
              <div className="flex min-h-[52px] items-center justify-center gap-2 rounded-md border border-border bg-muted/30 px-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                <BellRing className="h-4 w-4" />
                Buzzer Mati
              </div>
            )}

            <div className="grid grid-cols-2 gap-2.5">
              <Button
                type="button"
                variant={open ? 'outline' : 'destructive'}
                disabled={open}
                onClick={() => testDoor('OPEN')}
                className="min-h-[52px] font-bold"
              >
                <DoorOpen className="h-4 w-4" />
                Uji OPEN
              </Button>
              <Button
                type="button"
                variant="outline"
                disabled={!open}
                onClick={() => testDoor('CLOSED')}
                className={cn(
                  'min-h-[52px] font-bold',
                  open &&
                    'border-success/50 bg-success/10 text-success hover:bg-success/20 hover:text-success',
                )}
              >
                <DoorClosed className="h-4 w-4" />
                Uji CLOSED
              </Button>
            </div>

            {open ? (
              <p className="text-center text-[10px] leading-snug text-muted-foreground">
                Audio bisa diblokir browser HP — indikator visual tetap tampil.
              </p>
            ) : null}
          </div>
        </section>

        {/* -------------------- UC 3: Pairing / load info -------------------- */}
        <section
          aria-live="polite"
          aria-label={`Status muatan ${selectedTruck}: ${pairingInfo.label}`}
          className="panel relative flex flex-col overflow-hidden p-4 sm:p-5"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="micro-label text-[10px]">Status Muatan · UC 3</div>
              <div className="mt-1 flex items-center gap-1.5 text-xs text-muted-foreground">
                <Truck className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">
                  {spec.capacityClass} · {spec.side} · {spec.payloadTons} ton
                </span>
              </div>
            </div>
            <ToneBadge
              tone={
                pairingInfo.kind === 'complete'
                  ? 'emerald'
                  : pairingInfo.kind === 'loading'
                    ? 'amber'
                    : pairingInfo.kind === 'error'
                      ? 'rose'
                      : 'slate'
              }
              pulse={pairingInfo.kind === 'loading' || pairingInfo.kind === 'error'}
              className="shrink-0"
            >
              {selectedTruck}
            </ToneBadge>
          </div>

          <div
            className={cn(
              'mt-4 flex flex-1 flex-col justify-center rounded-xl border p-4',
              pairingMeta.box,
            )}
          >
            <div
              className={cn(
                'flex h-11 w-11 items-center justify-center rounded-lg border',
                pairingInfo.kind === 'complete'
                  ? 'border-success/40 bg-success/15'
                  : pairingInfo.kind === 'loading'
                    ? 'border-warning/40 bg-warning/15'
                    : pairingInfo.kind === 'error'
                      ? 'border-destructive/40 bg-destructive/15'
                      : 'border-border bg-muted/50 text-muted-foreground',
              )}
            >
              <PairingIcon
                className={cn(
                  'h-5 w-5',
                  (pairingInfo.kind === 'loading' || pairingInfo.kind === 'error') && 'animate-pulse',
                )}
              />
            </div>

            <div className="mt-3 font-mono text-2xl font-extrabold leading-tight tracking-tight tabular-nums sm:text-3xl">
              {pairingInfo.label}
            </div>
            <p className="mt-1.5 text-xs leading-relaxed opacity-85">{pairingInfo.detail}</p>

            <div className="mt-4 flex items-end justify-between gap-2 font-mono tabular-nums">
              <span className="text-3xl font-extrabold leading-none">
                {pairingInfo.progress}
                <span className="text-lg font-bold opacity-70"> / {spec.target}</span>
              </span>
              <span className="text-lg font-bold opacity-80">{pairingInfo.pct}%</span>
            </div>
            <div
              className="mt-2 h-4 w-full overflow-hidden rounded-full bg-background/60 ring-1 ring-inset ring-border"
              role="progressbar"
              aria-label={`Progres muatan ${selectedTruck}`}
              aria-valuemin={0}
              aria-valuemax={spec.target}
              aria-valuenow={pairingInfo.progress}
            >
              <div
                className={cn('h-full rounded-full transition-all duration-300', pairingMeta.bar)}
                style={{ width: `${pairingInfo.pct}%` }}
              />
            </div>
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
            <span className="inline-flex items-center gap-1">
              <Clock className="h-3.5 w-3.5" />
              {unit.lastEventAt
                ? `Event pintu ${formatTime(unit.lastEventAt)}`
                : 'Belum ada event pintu'}
            </span>
            <span className="font-mono">Sinkron Kabin Excavator</span>
          </div>
        </section>
      </div>
    </div>
  );
}
