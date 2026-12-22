import { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Mountain,
  Radio,
  Save,
  ScanLine,
} from 'lucide-react';

import { ToneBadge } from '@/components/layout/StatusBadge';
import { Button } from '@/components/ui/button';
import { Slider } from '@/components/ui/slider';
import { cn, formatNumber, formatTime } from '@/lib/utils';
import { computeVolumes } from '@/modules/uc4-stockpile/Stockpile3DModule';
import { useDemoStore } from '@/store/useDemoStore';

function clampCut(value: number): number {
  return Math.max(0, Math.min(100, Math.round(value)));
}

interface SavedNote {
  cut: number;
  remaining: number;
  at: string;
}

export function MobileLvCabinView() {
  const stockpile = useDemoStore((s) => s.stockpile);
  const saveStockpileScan = useDemoStore((s) => s.saveStockpileScan);
  const isOffline = useDemoStore((s) => s.isOffline);

  const [cut, setCut] = useState<number>(() =>
    clampCut(useDemoStore.getState().stockpile.cutPercent),
  );
  const [savedNote, setSavedNote] = useState<SavedNote | null>(null);

  // This cabin represents UC 4B · Mobile LiDAR SLAM.
  useEffect(() => {
    const state = useDemoStore.getState();
    if (state.stockpileMode !== '4B') state.setStockpileMode('4B');
  }, []);

  // Real-time sync when another tab saves a scan.
  useEffect(() => {
    setCut(clampCut(stockpile.cutPercent));
  }, [stockpile.cutPercent, stockpile.lastScanAt]);

  const volumes = useMemo(() => computeVolumes(cut / 100), [cut]);
  const savedMatches = savedNote !== null && savedNote.cut === cut;

  const handleSave = () => {
    saveStockpileScan(volumes.remaining, volumes.excavated, cut);
    const at = useDemoStore.getState().stockpile.lastScanAt ?? new Date().toISOString();
    setSavedNote({ cut, remaining: volumes.remaining, at });
  };

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-3.5">
      {/* Mini header inside content */}
      <section className="panel flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 sm:px-4">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-border bg-background/60 text-foreground">
            <Radio className="h-4 w-4" />
          </span>
          <div className="min-w-0">
            <div className="micro-label text-[10px]">Mode Aktif</div>
            <div className="truncate text-xs font-semibold text-foreground">
              4B · Mobile LiDAR SLAM
            </div>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-3">
          <div className="text-right font-mono text-[11px] leading-tight tabular-nums text-muted-foreground">
            <div>Scan #{stockpile.scanCount}</div>
            <div>
              {stockpile.lastScanAt ? `Terakhir ${formatTime(stockpile.lastScanAt)}` : 'Belum ada scan'}
            </div>
          </div>
          <ToneBadge tone="cyan" pulse className="hidden sm:inline-flex">
            4B · SLAM
          </ToneBadge>
        </div>
      </section>

      {/* Big volume hero */}
      <section className="panel relative overflow-hidden p-4 text-center sm:p-5">
        <div className="flex items-center justify-center gap-2">
          <Mountain className="h-4 w-4 text-muted-foreground" />
          <span className="micro-label text-[10px]">Volume Sisa · Stockpile A</span>
        </div>
        <div className="mt-2 font-mono text-5xl font-extrabold leading-none tracking-tight tabular-nums text-foreground sm:text-6xl">
          {formatNumber(volumes.remaining)}
          <span className="ml-1.5 text-xl font-bold text-muted-foreground sm:text-2xl">m³</span>
        </div>
        <div className="mt-2 text-[11px] text-muted-foreground">
          Baseline {formatNumber(volumes.initial)} m³
        </div>

        <div className="mt-4 grid grid-cols-2 gap-2.5">
          <div className="rounded-xl border border-border bg-background/50 px-3 py-3">
            <div className="micro-label text-[10px]">Volume Terkeruk</div>
            <div className="mt-1.5 whitespace-nowrap font-mono text-2xl font-extrabold leading-none tabular-nums text-foreground sm:text-3xl">
              {formatNumber(volumes.excavated)}
              <span className="ml-1 text-xs font-semibold text-muted-foreground">m³</span>
            </div>
          </div>
          <div className="rounded-xl border border-border bg-background/50 px-3 py-3">
            <div className="micro-label text-[10px]">Pengurangan</div>
            <div className="mt-1.5 whitespace-nowrap font-mono text-2xl font-extrabold leading-none tabular-nums text-foreground sm:text-3xl">
              {volumes.excavatedPct.toFixed(1)}
              <span className="ml-1 text-xs font-semibold text-muted-foreground">%</span>
            </div>
          </div>
        </div>
      </section>

      {/* Cut simulation */}
      <section className="panel p-4 sm:p-5">
        <div className="flex items-end justify-between gap-3">
          <div className="min-w-0">
            <div className="micro-label text-[10px]">Simulasi Pengerukan</div>
            <div className="mt-0.5 text-[11px] text-muted-foreground">
              Geser untuk memangkas sisi kanan stockpile
            </div>
          </div>
          <div className="shrink-0 font-mono text-4xl font-extrabold leading-none tabular-nums text-foreground">
            {cut}
            <span className="text-lg font-bold text-muted-foreground">%</span>
          </div>
        </div>

        <Slider
          className="mt-4"
          value={[cut]}
          min={0}
          max={100}
          step={1}
          onValueChange={(value) => setCut(clampCut(value[0] ?? 0))}
          aria-label="Progres pengerukan stockpile"
        />

        <div className="mt-4 grid grid-cols-5 gap-1.5">
          {[0, 25, 50, 75, 100].map((preset) => {
            const active = cut === preset;
            return (
              <button
                key={preset}
                type="button"
                onClick={() => setCut(preset)}
                aria-pressed={active}
                className={cn(
                  'min-h-[44px] rounded-lg border font-mono text-xs font-bold tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                  active
                    ? 'border-primary bg-primary text-primary-foreground shadow-sm'
                    : 'border-input bg-background/50 text-muted-foreground hover:bg-accent hover:text-foreground',
                )}
              >
                {preset}%
              </button>
            );
          })}
        </div>

        <div
          className="mt-3 h-4 w-full overflow-hidden rounded-full bg-muted"
          role="progressbar"
          aria-label="Progres simulasi pengerukan"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={cut}
        >
          <div
            className="h-full rounded-full bg-primary transition-all duration-200"
            style={{ width: `${cut}%` }}
          />
        </div>
      </section>

      {/* Save action */}
      <section className="space-y-2.5">
        <Button
          type="button"
          size="lg"
          onClick={handleSave}
          className="min-h-[58px] w-full text-base font-extrabold"
        >
          <Save className="h-5 w-5" />
          Simpan Scan
        </Button>

        {savedMatches && savedNote ? (
          <div
            data-testid="cabin-scan-saved"
            className={cn(
              'flex items-start gap-2 rounded-lg border px-3 py-2.5 text-[11px] leading-relaxed',
              isOffline
                ? 'border-warning/40 bg-warning/10 text-warning'
                : 'border-success/40 bg-success/10 text-success',
            )}
          >
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
            <span>
              Scan tersimpan{' '}
              <span className="font-mono font-semibold tabular-nums">{formatTime(savedNote.at)}</span>{' '}
              — sisa{' '}
              <span className="font-mono font-semibold tabular-nums">
                {formatNumber(savedNote.remaining)} m³
              </span>{' '}
              {isOffline ? '· antrean offline' : '· dashboard diperbarui'}.
            </span>
          </div>
        ) : (
          <div className="flex items-center justify-between gap-2 px-1 text-[11px] text-muted-foreground">
            <span className="inline-flex items-center gap-1.5">
              <ScanLine className="h-3.5 w-3.5 shrink-0" />
              Scan masuk log &amp; sinkron ke dashboard.
            </span>
            <span
              className={cn(
                'shrink-0 font-semibold',
                isOffline ? 'text-warning' : 'text-success',
              )}
            >
              {isOffline ? 'Offline' : 'Online'}
            </span>
          </div>
        )}
      </section>
    </div>
  );
}
