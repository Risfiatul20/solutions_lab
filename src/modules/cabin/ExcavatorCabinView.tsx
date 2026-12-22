import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Plus,
  RotateCcw,
  ShieldAlert,
  Truck,
} from 'lucide-react';

import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { cn } from '@/lib/utils';
import {
  TRUCKS,
  useDemoStore,
  type TruckId,
  type TruckSpec,
} from '@/store/useDemoStore';

type GuardAction =
  | { kind: 'switch'; truckId: TruckId }
  | { kind: 'overload' };

type StatusKind = 'waiting' | 'kurang' | 'sesuai' | 'error';

const STATUS_META: Record<
  StatusKind,
  { box: string; iconBox: string; bar: string; icon: typeof CheckCircle2 }
> = {
  waiting: {
    box: 'border-border bg-card text-foreground',
    iconBox: 'border-border bg-muted text-muted-foreground',
    bar: 'bg-muted-foreground/35',
    icon: Truck,
  },
  kurang: {
    box: 'glow-amber border-warning/60 bg-warning/10 text-warning',
    iconBox: 'border-warning/40 bg-warning/15 text-warning',
    bar: 'bg-warning',
    icon: AlertTriangle,
  },
  sesuai: {
    box: 'glow-emerald border-success/60 bg-success/10 text-success',
    iconBox: 'border-success/40 bg-success/15 text-success',
    bar: 'bg-success',
    icon: CheckCircle2,
  },
  error: {
    box: 'glow-rose border-destructive/60 bg-destructive/10 text-destructive',
    iconBox: 'border-destructive/40 bg-destructive/15 text-destructive',
    bar: 'bg-destructive',
    icon: ShieldAlert,
  },
};

function lookupSpec(truckId: string | null): TruckSpec | undefined {
  if (!truckId) return undefined;
  return (TRUCKS as Record<string, TruckSpec | undefined>)[truckId];
}

export function ExcavatorCabinView() {
  const pairing = useDemoStore((s) => s.pairing);
  const lockTruck = useDemoStore((s) => s.lockTruck);

  const [overrideArmed, setOverrideArmed] = useState(false);
  const [guard, setGuard] = useState<GuardAction | null>(null);

  const activeTruck = pairing.activeTruck;
  const activeSpec = lookupSpec(activeTruck);
  const invalidUnit = activeTruck !== null && !activeSpec;
  const fillCount = pairing.fillCount;
  const target = activeSpec?.target ?? 0;
  const overTarget = !!activeSpec && fillCount > activeSpec.target;
  const complete =
    !!activeSpec && !overTarget && (pairing.status === 'COMPLETE' || fillCount >= activeSpec.target);

  const statusKind: StatusKind = !activeTruck
    ? 'waiting'
    : invalidUnit || overTarget
      ? 'error'
      : complete
        ? 'sesuai'
        : 'kurang';

  const statusLabel =
    statusKind === 'waiting'
      ? 'MENUNGGU UNIT'
      : invalidUnit
        ? 'SALAH UNIT'
        : overTarget
          ? 'LEBIH'
          : complete
            ? 'SESUAI'
            : 'KURANG';

  const statusHint =
    statusKind === 'waiting'
      ? 'Pilih T-01 atau T-02 untuk mengunci unit truk.'
      : invalidUnit
        ? 'Kode unit tidak dikenali. Reset sesi lalu pilih ulang.'
        : overTarget
          ? `Jumlah bucket melebihi target ${target}. Periksa muatan sebelum jalan.`
          : complete
            ? `Ritase valid — ${activeSpec?.target}/${activeSpec?.target} bucket tercatat.`
            : `${Math.max(0, target - fillCount)} bucket lagi menuju target ${target}.`;

  const statusMeta = STATUS_META[statusKind];
  const StatusIcon = statusMeta.icon;
  const pct = target > 0 ? Math.min(100, Math.round((fillCount / target) * 100)) : 0;

  const applyLock = useCallback(
    (truckId: TruckId) => {
      lockTruck(truckId);
      setOverrideArmed(false);
      setGuard(null);
    },
    [lockTruck],
  );

  const handleLock = useCallback(
    (truckId: TruckId) => {
      const current = useDemoStore.getState().pairing;
      if (current.activeTruck === truckId) {
        useDemoStore.getState().lockTruck(truckId);
        setOverrideArmed(false);
        return;
      }
      if (current.activeTruck && current.status !== 'COMPLETE' && !overrideArmed) {
        setGuard({ kind: 'switch', truckId });
        return;
      }
      applyLock(truckId);
    },
    [applyLock, overrideArmed],
  );

  const handleAdd = useCallback(() => {
    const current = useDemoStore.getState().pairing;
    if (!current.activeTruck) return;
    const spec = lookupSpec(current.activeTruck);
    if (!spec) return;
    if (current.status === 'COMPLETE' || current.fillCount >= spec.target) {
      setGuard({ kind: 'overload' });
      return;
    }
    useDemoStore.getState().addBucket();
  }, []);

  const handleReset = useCallback(() => {
    useDemoStore.getState().resetLoading();
    setOverrideArmed(false);
    setGuard(null);
  }, []);

  /* Desktop hotkeys: 1 / 2 / + / Space / R */
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const targetEl = e.target as HTMLElement | null;
      if (targetEl) {
        const tag = targetEl.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || targetEl.isContentEditable) {
          return;
        }
      }
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (document.querySelector('[role="dialog"]')) return;

      const isSpace = e.code === 'Space' || e.key === ' ';
      if (isSpace || e.key === '+') {
        e.preventDefault();
        if (e.repeat) return;
        handleAdd();
        return;
      }
      if (e.repeat) return;

      if (e.key === '1') {
        e.preventDefault();
        handleLock('T-01');
      } else if (e.key === '2') {
        e.preventDefault();
        handleLock('T-02');
      } else if (e.key.toLowerCase() === 'r') {
        e.preventDefault();
        handleReset();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleAdd, handleLock, handleReset]);

  const confirmGuard = () => {
    if (!guard) return;
    if (guard.kind === 'switch') {
      applyLock(guard.truckId);
    } else {
      handleReset();
    }
    setGuard(null);
  };

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-3.5">
      {/* Full-width status block */}
      <section
        aria-live="polite"
        aria-label={`Status pairing: ${statusLabel}`}
        className={cn('relative overflow-hidden rounded-2xl border p-4 sm:p-5', statusMeta.box)}
      >
        <div className="relative flex items-center gap-3">
          <div
            className={cn(
              'flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border',
              statusMeta.iconBox,
            )}
          >
            <StatusIcon
              className={cn('h-6 w-6', (statusKind === 'error' || statusKind === 'kurang') && 'animate-pulse')}
            />
          </div>
          <div className="min-w-0 flex-1">
            <div className="micro-label text-[10px] opacity-70">Status Pairing Bucket</div>
            <div className="mt-0.5 break-words text-3xl font-extrabold leading-none tracking-tight sm:text-4xl">
              {statusLabel}
            </div>
            <div className="mt-1.5 text-xs leading-snug opacity-85">{statusHint}</div>
          </div>
        </div>
      </section>

      {/* Giant telemetry + thick progress bar */}
      <section className="panel p-4 sm:p-5">
        <div className="grid grid-cols-2 gap-2.5">
          <div className="rounded-xl border border-border bg-background/50 px-3 py-3 text-center">
            <div className="micro-label text-[10px]">Unit Aktif</div>
            <div className="mt-1.5 whitespace-nowrap font-mono text-4xl font-extrabold leading-none tracking-tight tabular-nums text-foreground sm:text-5xl">
              {activeTruck ?? 'T-??'}
            </div>
          </div>
          <div className="rounded-xl border border-border bg-background/50 px-3 py-3 text-center">
            <div className="micro-label text-[10px]">Sisi Pengisian</div>
            <div className="mt-1.5 whitespace-nowrap font-mono text-3xl font-extrabold leading-none tracking-tight tabular-nums text-foreground sm:text-4xl">
              {activeSpec ? activeSpec.side.toUpperCase() : '—'}
            </div>
          </div>
        </div>

        <div className="mt-2.5 rounded-xl border border-border bg-background/50 p-3 sm:p-4">
          <div className="flex items-end justify-between gap-3">
            <div className="min-w-0">
              <div className="micro-label text-[10px]">Progres Bucket</div>
              <div className="mt-1 whitespace-nowrap font-mono text-5xl font-extrabold leading-none tracking-tight tabular-nums text-foreground sm:text-6xl">
                {fillCount}
                <span className="text-2xl font-bold text-muted-foreground sm:text-3xl">
                  {' '}
                  / {target}
                </span>
              </div>
            </div>
            <div
              className={cn(
                'shrink-0 font-mono text-2xl font-bold tabular-nums sm:text-3xl',
                statusKind === 'sesuai'
                  ? 'text-success'
                  : statusKind === 'error'
                    ? 'text-destructive'
                    : statusKind === 'kurang'
                      ? 'text-warning'
                      : 'text-muted-foreground',
              )}
            >
              {pct}%
            </div>
          </div>

          <div
            className="mt-3 h-4 w-full overflow-hidden rounded-full bg-muted"
            role="progressbar"
            aria-label="Progres bucket"
            aria-valuemin={0}
            aria-valuemax={Math.max(target, 1)}
            aria-valuenow={Math.min(fillCount, Math.max(target, 1))}
          >
            <div
              className={cn('h-full rounded-full transition-all duration-300', statusMeta.bar)}
              style={{ width: `${pct}%` }}
            />
          </div>

          {activeSpec ? (
            <div className="mt-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 font-mono text-[11px] tabular-nums text-muted-foreground">
              <span>{activeSpec.capacityClass}</span>
              <span>
                Target {activeSpec.target}x · {activeSpec.payloadTons} ton
              </span>
            </div>
          ) : null}
        </div>
      </section>

      {/* Field touch controls */}
      <section className="panel p-3.5 sm:p-4">
        <div className="grid grid-cols-2 gap-2.5">
          <Button
            type="button"
            variant={activeTruck === 'T-01' ? (complete ? 'success' : 'default') : 'outline'}
            aria-pressed={activeTruck === 'T-01'}
            onClick={() => handleLock('T-01')}
            className="min-h-[56px] flex-col gap-0.5 py-2 text-sm font-bold"
          >
            <span className="font-mono text-base leading-none">T-01</span>
            <span className="text-[10px] font-semibold opacity-75">(5x)</span>
          </Button>
          <Button
            type="button"
            variant={activeTruck === 'T-02' ? (complete ? 'success' : 'default') : 'outline'}
            aria-pressed={activeTruck === 'T-02'}
            onClick={() => handleLock('T-02')}
            className="min-h-[56px] flex-col gap-0.5 py-2 text-sm font-bold"
          >
            <span className="font-mono text-base leading-none">T-02</span>
            <span className="text-[10px] font-semibold opacity-75">(7x)</span>
          </Button>

          <Button
            type="button"
            size="lg"
            onClick={handleAdd}
            disabled={!activeTruck}
            className="col-span-2 min-h-[60px] text-base font-extrabold"
          >
            <Plus className="h-5 w-5" />
            +1 Bucket
          </Button>

          <Button
            type="button"
            variant={overrideArmed ? 'warning' : 'outline'}
            aria-pressed={overrideArmed}
            onClick={() => setOverrideArmed((v) => !v)}
            title="Aktifkan/nonaktifkan override pengaman"
            className="min-h-[52px] font-bold"
          >
            <ShieldAlert className="h-4 w-4" />
            Override
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={handleReset}
            disabled={!activeTruck && fillCount === 0}
            className="min-h-[52px] font-bold"
          >
            <RotateCcw className="h-4 w-4" />
            Reset
          </Button>
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[10px] text-muted-foreground">
          <span className="font-mono">
            Hotkey: 1 · 2 · + / Space · R
          </span>
          {overrideArmed ? (
            <span className="font-semibold uppercase tracking-wider text-warning">
              Override aktif — konfirmasi dilewati
            </span>
          ) : (
            <span>Pengaman salah unit aktif</span>
          )}
        </div>
      </section>

      {/* Safety guard dialog */}
      <Dialog
        open={guard !== null}
        onOpenChange={(open) => {
          if (!open) setGuard(null);
        }}
      >
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <div className="mb-1 flex h-10 w-10 items-center justify-center rounded-lg border border-destructive/30 bg-destructive/10">
              <ShieldAlert className="h-5 w-5 text-destructive" />
            </div>
            <DialogTitle>
              {guard?.kind === 'switch' ? 'Salah Unit — Ganti Truk?' : 'Kelebihan Muatan'}
            </DialogTitle>
            <DialogDescription>
              {guard?.kind === 'switch'
                ? `Unit ${activeTruck ?? '—'} masih berstatus loading (${fillCount}/${target}). Beralih ke ${guard.truckId} saat loading berisiko salah unit.`
                : `Target ${activeTruck ?? 'truk'} sudah ${target}/${target} bucket. Menambah bucket lagi berisiko kelebihan muatan. Reset sesi untuk memulai ritase baru.`}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="flex-col-reverse gap-2 sm:flex-row">
            <Button
              type="button"
              variant="outline"
              onClick={() => setGuard(null)}
              className="min-h-[48px]"
            >
              Batal
            </Button>
            <Button
              type="button"
              variant="destructive"
              onClick={confirmGuard}
              className="min-h-[48px]"
            >
              {guard?.kind === 'switch' ? 'Override & Ganti' : 'Reset Sesi'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
