import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  ChevronDown,
  ChevronRight,
  ClipboardCheck,
  CloudUpload,
  Download,
  HeartPulse,
  Inbox,
  ListTree,
  Mountain,
  RotateCcw,
  Search,
  ShieldAlert,
  X,
} from 'lucide-react';

import { ModuleHeader } from '@/components/layout/ModuleHeader';
import { ToneBadge } from '@/components/layout/StatusBadge';
import { Badge, type BadgeProps } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { cn, formatDateShort, formatNumber, formatTime } from '@/lib/utils';
import {
  MODULE_META,
  useDemoStore,
  type LogEntry,
  type Tone,
  type UseCaseId,
} from '@/store/useDemoStore';
import { downloadActivityCsv } from '@/utils/exportCsv';

type FilterValue = 'ALL' | UseCaseId;
type StatusFilter = 'ALL' | 'FIT' | 'RETEST' | 'UNFIT' | 'OPEN' | 'CLOSED' | 'SESUAI' | 'SYNCED';

const TONE_STYLES: Record<Tone, { iconBox: string; badge: NonNullable<BadgeProps['variant']> }> = {
  emerald: {
    iconBox: 'border-success/25 bg-success/10 text-success',
    badge: 'success',
  },
  amber: {
    iconBox: 'border-warning/25 bg-warning/10 text-warning',
    badge: 'warning',
  },
  rose: {
    iconBox: 'border-destructive/25 bg-destructive/10 text-destructive',
    badge: 'destructive',
  },
  cyan: {
    iconBox: 'border-info/25 bg-info/10 text-info',
    badge: 'cyan',
  },
  slate: {
    iconBox: 'border-border bg-muted text-muted-foreground',
    badge: 'secondary',
  },
};

function KpiCard({
  label,
  icon,
  tone,
  value,
  unit,
  badgeLabel,
}: {
  label: string;
  icon: typeof HeartPulse;
  tone: Tone;
  value: string;
  unit: string;
  badgeLabel: string;
}) {
  const Icon = icon;
  const s = TONE_STYLES[tone];
  return (
    <Card className="col-span-12 sm:col-span-6 xl:col-span-3">
      <CardContent className="flex flex-col gap-2.5 p-5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-medium text-muted-foreground">{label}</span>
          <span className={cn('flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border', s.iconBox)}>
            <Icon className="h-4 w-4" />
          </span>
        </div>
        <div className="flex items-baseline gap-2">
          <span className="kpi-number">{value}</span>
          <span className="font-mono text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            {unit}
          </span>
        </div>
        <div>
          <Badge variant={s.badge} className="max-w-full truncate font-mono">
            {badgeLabel}
          </Badge>
        </div>
      </CardContent>
    </Card>
  );
}

function ModuleStripButton({
  code,
  name,
  summary,
  icon,
  iconClass,
  onClick,
}: {
  code: UseCaseId;
  name: string;
  summary: string;
  icon: typeof HeartPulse;
  iconClass: string;
  onClick: () => void;
}) {
  const Icon = icon;
  return (
    <button
      type="button"
      onClick={onClick}
      className="panel group flex h-full flex-col gap-3 p-4 text-left transition-colors hover:border-primary/40 hover:bg-accent/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <span className="flex w-full items-center justify-between gap-2">
        <span className="flex min-w-0 items-center gap-2">
          <span className="rounded-md border border-border bg-muted/60 px-1.5 py-0.5 font-mono text-[10px] font-bold text-primary">
            {code}
          </span>
          <span className="truncate text-sm font-semibold text-foreground">{name}</span>
        </span>
        <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-primary" />
      </span>
      <span className="mt-auto flex w-full items-center justify-between gap-2">
        <span className="tabular truncate rounded-md border border-border bg-muted/40 px-2 py-0.5 text-[10px] font-medium text-muted-foreground">
          {summary}
        </span>
        <span className={cn('flex h-7 w-7 shrink-0 items-center justify-center rounded-md border', iconClass)}>
          <Icon className="h-3.5 w-3.5" />
        </span>
      </span>
    </button>
  );
}

const FILTERS: { value: FilterValue; label: string }[] = [
  { value: 'ALL', label: 'Semua' },
  { value: 'UC1', label: 'UC1' },
  { value: 'UC2', label: 'UC2' },
  { value: 'UC3', label: 'UC3' },
  { value: 'UC4', label: 'UC4' },
];

const STATUS_FILTERS: { value: StatusFilter; label: string; match: (log: LogEntry) => boolean }[] = [
  { value: 'ALL', label: 'Semua Status', match: () => true },
  { value: 'FIT', label: 'FIT', match: (l) => l.status === 'FIT' },
  { value: 'RETEST', label: 'RETEST', match: (l) => l.status === 'RETEST' },
  { value: 'UNFIT', label: 'UNFIT', match: (l) => l.status === 'UNFIT' },
  { value: 'OPEN', label: 'OPEN', match: (l) => l.status === 'OPEN' },
  { value: 'CLOSED', label: 'CLOSED', match: (l) => l.status === 'CLOSED' },
  { value: 'SESUAI', label: 'SESUAI', match: (l) => l.status === 'SESUAI' },
  { value: 'SYNCED', label: 'Synced Offline', match: (l) => Boolean(l.syncedFromOffline) },
];

export function CentralDashboard() {
  const logs = useDemoStore((s) => s.logs);
  const offlineQueue = useDemoStore((s) => s.offlineQueue);
  const isOffline = useDemoStore((s) => s.isOffline);
  const isSyncing = useDemoStore((s) => s.isSyncing);
  const stockpile = useDemoStore((s) => s.stockpile);
  const setActiveModule = useDemoStore((s) => s.setActiveModule);
  const resetDemo = useDemoStore((s) => s.resetDemo);

  const [filter, setFilter] = useState<FilterValue>('ALL');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('ALL');
  const [search, setSearch] = useState('');
  const [resetOpen, setResetOpen] = useState(false);
  const [exportNote, setExportNote] = useState<string | null>(null);
  const exportTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (exportTimerRef.current !== null) window.clearTimeout(exportTimerRef.current);
    };
  }, []);

  /* ---------------- derived KPIs (single source of truth = logs + store) ---------------- */
  const kpi = useMemo(() => {
    const uc1Logs = logs.filter((l) => l.module === 'UC1');
    const fit = uc1Logs.filter((l) => l.status === 'FIT').length;
    const retest = uc1Logs.filter((l) => l.status === 'RETEST').length;
    const unfit = uc1Logs.filter((l) => l.status === 'UNFIT').length;

    const incidents = logs.filter((l) => l.module === 'UC2' && l.status === 'OPEN').length;
    const hauls = logs.filter((l) => l.module === 'UC3' && l.status === 'SESUAI').length;

    const excavatedTotal = Math.max(0, stockpile.initialVolume - stockpile.currentVolume);
    const excavatedPct =
      stockpile.initialVolume > 0 ? (excavatedTotal / stockpile.initialVolume) * 100 : 0;

    const moduleCounts: Record<UseCaseId, number> = { UC1: 0, UC2: 0, UC3: 0, UC4: 0 };
    for (const log of logs) moduleCounts[log.module] += 1;

    return {
      fit,
      retest,
      unfit,
      uc1Total: uc1Logs.length,
      incidents,
      hauls,
      excavatedTotal,
      excavatedPct,
      moduleCounts,
      queueCount: offlineQueue.length,
    };
  }, [logs, offlineQueue, stockpile]);

  const filteredLogs = useMemo(() => {
    const query = search.trim().toLowerCase();
    const statusDef = STATUS_FILTERS.find((s) => s.value === statusFilter) ?? STATUS_FILTERS[0];
    return logs.filter((log) => {
      if (filter !== 'ALL' && log.module !== filter) return false;
      if (!statusDef.match(log)) return false;
      if (!query) return true;
      const haystack = [
        log.unit,
        log.detail,
        log.status,
        log.module,
        log.moduleLabel,
        MODULE_META[log.module].full,
        log.syncedFromOffline ? 'synced offline' : '',
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(query);
    });
  }, [logs, filter, statusFilter, search]);

  const statusCounts = useMemo(() => {
    const scoped = filter === 'ALL' ? logs : logs.filter((l) => l.module === filter);
    const counts = Object.fromEntries(STATUS_FILTERS.map((d) => [d.value, 0])) as Record<StatusFilter, number>;
    counts.ALL = scoped.length;
    for (const def of STATUS_FILTERS) {
      if (def.value === 'ALL') continue;
      counts[def.value] = scoped.filter(def.match).length;
    }
    return counts;
  }, [logs, filter]);

  const statusDef = STATUS_FILTERS.find((s) => s.value === statusFilter) ?? STATUS_FILTERS[0];
  const hasActiveFilters = filter !== 'ALL' || statusFilter !== 'ALL' || search.trim().length > 0;

  const clearFilters = () => {
    setFilter('ALL');
    setStatusFilter('ALL');
    setSearch('');
  };

  const handleExport = () => {
    downloadActivityCsv(filteredLogs);
    const parts: string[] = [];
    if (filter !== 'ALL') parts.push(filter);
    if (statusFilter !== 'ALL') parts.push(statusDef.label);
    if (search.trim()) parts.push(`"${search.trim()}"`);
    setExportNote(
      `CSV terunduh · ${filteredLogs.length} baris${parts.length > 0 ? ` (${parts.join(' · ')})` : ''}`,
    );
    if (exportTimerRef.current !== null) window.clearTimeout(exportTimerRef.current);
    exportTimerRef.current = window.setTimeout(() => setExportNote(null), 3200);
  };

  const handleReset = () => {
    resetDemo();
    setResetOpen(false);
  };

  const currentTone: Tone = kpi.incidents > 0 ? 'rose' : 'emerald';
  const readinessTone: Tone = kpi.unfit > 0 ? 'rose' : kpi.retest > 0 ? 'amber' : 'emerald';

  return (
    <div className="space-y-5">
      <ModuleHeader
        eyebrow="Modul 5 · Standalone"
        title="Dashboard Terpusat"
        description="Ringkasan operasional lintas modul."
      >
        {exportNote ? (
          <span className="hidden items-center gap-1.5 rounded-lg border border-success/40 bg-success/10 px-2.5 py-1.5 text-[11px] font-medium text-success lg:flex">
            <span className="h-1.5 w-1.5 rounded-full bg-success" />
            {exportNote}
          </span>
        ) : null}
        <Button variant="outline" onClick={() => setResetOpen(true)}>
          <RotateCcw className="h-4 w-4" />
          Reset Demo
        </Button>
      </ModuleHeader>

      {/* ---------------- KPI Metric Row ---------------- */}
      <div className="grid grid-cols-12 gap-4">
        <KpiCard
          label="Kesiapan Kerja"
          icon={HeartPulse}
          tone={readinessTone}
          value={String(kpi.fit)}
          unit="FIT"
          badgeLabel={
            kpi.unfit > 0
              ? `${kpi.unfit} UNFIT · ${kpi.retest} RETEST`
              : kpi.retest > 0
                ? `${kpi.retest} RETEST`
                : 'Semua FIT'
          }
        />
        <KpiCard
          label="Keamanan Armada"
          icon={ShieldAlert}
          tone={currentTone}
          value={String(kpi.incidents)}
          unit="OPEN"
          badgeLabel={
            kpi.incidents > 0
              ? `${kpi.incidents} OPEN · ${kpi.queueCount} antrean`
              : `Aman · ${kpi.queueCount} antrean`
          }
        />
        <KpiCard
          label="Kepatuhan Loading"
          icon={ClipboardCheck}
          tone="cyan"
          value={String(kpi.hauls)}
          unit="RITASE"
          badgeLabel="Sesuai Target"
        />
        <KpiCard
          label="Volume Stockpile"
          icon={Mountain}
          tone="cyan"
          value={formatNumber(stockpile.currentVolume)}
          unit="m³"
          badgeLabel={`${kpi.excavatedPct.toFixed(1)}% pengurangan`}
        />
      </div>

      {/* ---------------- Module quick-jump cards ---------------- */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <ModuleStripButton
          code="UC1"
          name="Kesiapan Kerja"
          summary={`${kpi.fit} FIT · ${kpi.retest} RETEST · ${kpi.unfit} UNFIT`}
          icon={HeartPulse}
          iconClass="border-success/25 bg-success/10 text-success"
          onClick={() => setActiveModule('uc1')}
        />
        <ModuleStripButton
          code="UC2"
          name="Pintu Belakang Truk"
          summary={
            kpi.incidents > 0
              ? `${kpi.incidents} OPEN · ${kpi.queueCount} antrean`
              : `Aman · ${kpi.queueCount} antrean`
          }
          icon={ShieldAlert}
          iconClass="border-destructive/25 bg-destructive/10 text-destructive"
          onClick={() => setActiveModule('uc2')}
        />
        <ModuleStripButton
          code="UC3"
          name="Bucket Counting"
          summary={`${kpi.hauls} ritase · T-01 / T-02`}
          icon={ClipboardCheck}
          iconClass="border-info/25 bg-info/10 text-info"
          onClick={() => setActiveModule('uc3')}
        />
        <ModuleStripButton
          code="UC4"
          name="Volume Stockpile"
          summary={`${formatNumber(stockpile.currentVolume)} m³ · ${stockpile.scanCount}× scan`}
          icon={Mountain}
          iconClass="border-info/25 bg-info/10 text-info"
          onClick={() => setActiveModule('uc4')}
        />
      </div>

      {/* ---------------- Unified activity log ---------------- */}
      <Card>
        <CardHeader className="flex-col gap-3 space-y-0 pb-3 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <CardTitle className="flex items-center gap-2 text-sm">
              <ListTree className="h-4 w-4 text-primary" />
              Log Aktivitas Terpadu
            </CardTitle>
            <CardDescription className="mt-0.5 text-xs">
              Riwayat kronologis lintas use case.
            </CardDescription>
          </div>
          {kpi.queueCount > 0 ? (
            <span
              className={cn(
                'flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold',
                isSyncing
                  ? 'border-info/40 bg-info/10 text-info'
                  : 'border-warning/40 bg-warning/10 text-warning',
              )}
            >
              <CloudUpload className={cn('h-3 w-3', isSyncing && 'animate-spin')} />
              {isSyncing ? 'Syncing…' : `${kpi.queueCount} menunggu sinkron`}
            </span>
          ) : null}
        </CardHeader>

        <CardContent className="p-0">
          {/* Toolbar */}
          <div className="flex flex-wrap items-center gap-2 border-y border-border bg-muted/25 px-4 py-2.5">
            <div className="relative min-w-[160px] flex-1 sm:max-w-[220px]">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Cari log..."
                aria-label="Cari log aktivitas"
                className="h-9 w-full rounded-lg border border-input bg-card pl-8 pr-3 text-xs text-foreground shadow-sm outline-none transition-colors placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/40"
              />
            </div>

            <div className="flex items-center gap-0.5 rounded-lg border border-border bg-muted/50 p-1">
              {FILTERS.map((f) => {
                const active = filter === f.value;
                const count = f.value === 'ALL' ? logs.length : kpi.moduleCounts[f.value];
                return (
                  <button
                    key={f.value}
                    type="button"
                    onClick={() => setFilter(f.value)}
                    aria-pressed={active}
                    className={cn(
                      'flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                      active
                        ? 'bg-card text-foreground shadow-sm'
                        : 'text-muted-foreground hover:text-foreground',
                    )}
                  >
                    {f.label}
                    <span
                      className={cn(
                        'tabular rounded px-1 text-[10px]',
                        active ? 'bg-primary/10 text-primary' : 'bg-muted text-muted-foreground',
                      )}
                    >
                      {count}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="ml-auto flex flex-wrap items-center gap-2">
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-9 gap-1.5 text-xs font-medium"
                    aria-label="Filter status"
                  >
                    <span className="text-muted-foreground">Status:</span>
                    <span>{statusFilter === 'ALL' ? 'Semua' : statusDef.label}</span>
                    <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-56">
                  <DropdownMenuLabel>Filter Status</DropdownMenuLabel>
                  <DropdownMenuSeparator />
                  {STATUS_FILTERS.map((def) => {
                    const active = statusFilter === def.value;
                    return (
                      <DropdownMenuItem
                        key={def.value}
                        onSelect={() => setStatusFilter(def.value)}
                        className={cn('justify-between gap-3', active && 'bg-accent text-accent-foreground')}
                      >
                        <span>{def.label}</span>
                        <span className="tabular text-[10px] text-muted-foreground">
                          {statusCounts[def.value]}
                        </span>
                      </DropdownMenuItem>
                    );
                  })}
                </DropdownMenuContent>
              </DropdownMenu>

              {hasActiveFilters ? (
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-9 px-2 text-xs text-muted-foreground"
                  onClick={clearFilters}
                  title="Bersihkan semua filter"
                >
                  <X className="h-3.5 w-3.5" />
                  Reset
                </Button>
              ) : null}

              <Button size="sm" className="h-9" onClick={handleExport} disabled={filteredLogs.length === 0}>
                <Download className="h-3.5 w-3.5" />
                Ekspor CSV
              </Button>
            </div>
          </div>

          <div className="max-h-[420px] overflow-auto">
            <Table className="table-fixed">
              <TableHeader className="sticky top-0 z-10">
                <TableRow className="hover:bg-transparent">
                  <TableHead className="w-[112px] pl-5">Waktu</TableHead>
                  <TableHead className="w-[176px]">Modul</TableHead>
                  <TableHead className="w-[128px]">Unit / ID</TableHead>
                  <TableHead>Ringkasan</TableHead>
                  <TableHead className="w-[150px] pr-5 text-right">Status</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredLogs.length === 0 ? (
                  <TableRow className="hover:bg-transparent">
                    <TableCell colSpan={5} className="py-14 text-center">
                      <div className="flex flex-col items-center gap-2 text-muted-foreground">
                        <div className="flex h-11 w-11 items-center justify-center rounded-full border border-border bg-muted/50">
                          <Inbox className="h-5 w-5 text-muted-foreground" />
                        </div>
                        <div className="text-sm font-semibold text-foreground">
                          {hasActiveFilters ? 'Tidak ada log yang cocok' : 'Belum ada aktivitas'}
                        </div>
                        <div className="max-w-sm text-xs text-muted-foreground">
                          {hasActiveFilters
                            ? 'Ubah kata kunci atau bersihkan filter modul / status.'
                            : 'Jalankan salah satu use case untuk melihat log di sini.'}
                        </div>
                        {hasActiveFilters ? (
                          <Button variant="outline" size="sm" className="mt-1" onClick={clearFilters}>
                            Bersihkan Filter
                          </Button>
                        ) : null}
                      </div>
                    </TableCell>
                  </TableRow>
                ) : (
                  filteredLogs.map((log: LogEntry) => (
                    <TableRow key={log.id}>
                      <TableCell className="whitespace-nowrap pl-5">
                        <span className="tabular text-xs font-semibold text-foreground">
                          {formatTime(log.timestamp)}
                        </span>
                        <span className="ml-1.5 text-[10px] text-muted-foreground">
                          {formatDateShort(log.timestamp)}
                        </span>
                      </TableCell>

                      <TableCell>
                        <div className="flex min-w-0 items-center gap-2">
                          <span className="shrink-0 rounded border border-border bg-muted/60 px-1.5 py-0.5 font-mono text-[10px] font-bold text-primary">
                            {log.module}
                          </span>
                          <span className="truncate text-xs font-medium text-muted-foreground" title={log.moduleLabel}>
                            {log.moduleLabel}
                          </span>
                        </div>
                      </TableCell>

                      <TableCell>
                        <span
                          className="tabular block break-words text-xs font-medium leading-snug text-foreground"
                          title={log.unit}
                        >
                          {log.unit}
                        </span>
                      </TableCell>

                      <TableCell>
                        <span className="block truncate text-xs text-foreground/85" title={log.detail}>
                          {log.detail}
                        </span>
                      </TableCell>

                      <TableCell className="pr-5">
                        <div className="flex flex-col items-end gap-1">
                          <ToneBadge tone={log.tone} className="min-w-[104px] justify-center">
                            {log.status}
                          </ToneBadge>
                          {log.syncedFromOffline ? (
                            <span className="inline-flex min-w-[104px] items-center justify-center gap-1 rounded border border-warning/40 bg-warning/10 px-1.5 py-px text-[9px] font-bold uppercase tracking-wider text-warning">
                              <CloudUpload className="h-2.5 w-2.5" />
                              Synced Offline
                            </span>
                          ) : null}
                        </div>
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border px-4 py-2.5 text-[11px] text-muted-foreground">
            <span className="flex items-center gap-1.5">
              <Activity className="h-3.5 w-3.5 text-muted-foreground" />
              Menampilkan <span className="tabular font-semibold text-foreground">{filteredLogs.length}</span>{' '}
              dari <span className="tabular font-semibold text-foreground">{logs.length}</span> aktivitas
            </span>
            <span className="flex items-center gap-2">
              {isOffline ? (
                <span className="flex items-center gap-1.5 font-semibold text-warning">
                  <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-warning" />
                  Offline — {kpi.queueCount} antrean
                </span>
              ) : (
                <span className="flex items-center gap-1.5 font-semibold text-success">
                  <span className="h-1.5 w-1.5 rounded-full bg-success" />
                  Online — real-time
                </span>
              )}
            </span>
          </div>
        </CardContent>
      </Card>

      {/* ---------------- Reset confirmation dialog ---------------- */}
      <Dialog open={resetOpen} onOpenChange={setResetOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <div className="mb-1 flex h-10 w-10 items-center justify-center rounded-lg border border-destructive/30 bg-destructive/10">
              <RotateCcw className="h-5 w-5 text-destructive" />
            </div>
            <DialogTitle>Reset Data Demo?</DialogTitle>
            <DialogDescription>
              Log, antrean offline, hasil tes operator, status armada, sesi loading, dan stockpile
              dikembalikan ke data awal. Tindakan ini tidak dapat dibatalkan.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setResetOpen(false)}>
              Batal
            </Button>
            <Button variant="destructive" onClick={handleReset}>
              <RotateCcw className="h-3.5 w-3.5" />
              Ya, Reset Data
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
