import {
  ArrowLeft,
  Check,
  ExternalLink,
  Menu,
  MoonStar,
  SunMedium,
  Wifi,
  WifiOff,
} from 'lucide-react';

import {
  CABIN_NAV,
  CABIN_NAV_BY_ID,
  type CabinJobId,
} from '@/components/layout/module-nav';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { cn } from '@/lib/utils';
import { buildCabinUrl } from '@/modules/cabin/cabin-route';
import { useDemoStore } from '@/store/useDemoStore';

function NetworkPill() {
  const isOffline = useDemoStore((s) => s.isOffline);
  const isSyncing = useDemoStore((s) => s.isSyncing);
  const offlineQueue = useDemoStore((s) => s.offlineQueue);
  const queueCount = offlineQueue.length;

  return (
    <div
      data-testid="cabin-network-pill"
      data-status={isOffline ? 'offline' : 'online'}
      title="Status jaringan terdeteksi otomatis"
      className={cn(
        'flex h-9 shrink-0 items-center gap-1.5 rounded-lg border px-2 text-[11px] font-semibold shadow-sm sm:px-2.5',
        isOffline
          ? 'border-warning/40 bg-warning/10 text-warning'
          : 'border-success/30 bg-success/10 text-success',
      )}
    >
      {isOffline ? <WifiOff className="h-3.5 w-3.5" /> : <Wifi className="h-3.5 w-3.5" />}
      <span className="whitespace-nowrap">{isOffline ? 'Offline' : 'Online'}</span>
      {queueCount > 0 ? (
        <span
          data-testid="queue-count"
          className="rounded bg-warning/15 px-1.5 py-px font-mono text-[10px] font-bold tabular-nums text-warning"
        >
          {queueCount}
        </span>
      ) : null}
      {isSyncing ? <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-current" /> : null}
    </div>
  );
}

export function CabinHeader({
  job,
  onSelectJob,
  onExitCabin,
}: {
  job: CabinJobId;
  onSelectJob: (job: CabinJobId) => void;
  onExitCabin: () => void;
}) {
  const theme = useDemoStore((s) => s.theme);
  const toggleTheme = useDemoStore((s) => s.toggleTheme);
  const meta = CABIN_NAV_BY_ID[job];
  const JobIcon = meta.icon;

  const openNewTab = () => {
    const url = buildCabinUrl(job);
    window.open(url.toString(), '_blank', 'noopener,noreferrer');
  };

  return (
    <header className="sticky top-0 z-30 shrink-0 border-b border-border bg-background/90 pt-[env(safe-area-inset-top)] backdrop-blur-md">
      {/* Mobile: job name + network pill + one compact menu */}
      <div className="flex h-14 items-center gap-2 px-3 sm:hidden">
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-border bg-card text-foreground">
            <JobIcon className="h-4 w-4" />
          </span>
          <div className="min-w-0">
            <div className="truncate text-sm font-bold leading-tight text-foreground">
              {meta.label}
            </div>
            <div className="truncate text-[10px] leading-tight text-muted-foreground">
              {meta.uc} · {meta.description}
            </div>
          </div>
        </div>
        <NetworkPill />
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              variant="outline"
              size="icon"
              className="h-10 w-10 shrink-0"
              aria-label="Menu Mode Kabin"
            >
              <Menu className="h-4 w-4" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-64">
            <DropdownMenuLabel className="text-[10px] uppercase tracking-wider text-muted-foreground">
              Pindah Job
            </DropdownMenuLabel>
            {CABIN_NAV.map((item) => {
              const Icon = item.icon;
              return (
                <DropdownMenuItem
                  key={item.id}
                  onSelect={() => onSelectJob(item.id)}
                  className="min-h-11 gap-2.5"
                >
                  <Icon className="h-4 w-4 shrink-0 text-muted-foreground" />
                  <span className="min-w-0 flex-1 truncate text-sm font-medium">{item.label}</span>
                  {item.id === job ? <Check className="ml-auto h-4 w-4 text-foreground" /> : null}
                </DropdownMenuItem>
              );
            })}
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={toggleTheme} className="min-h-11 gap-2.5">
              {theme === 'dark' ? (
                <SunMedium className="h-4 w-4" />
              ) : (
                <MoonStar className="h-4 w-4" />
              )}
              <span>{theme === 'dark' ? 'Light Mode' : 'Dark Mode'}</span>
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={openNewTab} className="min-h-11 gap-2.5">
              <ExternalLink className="h-4 w-4" />
              <span>Buka Tab Baru</span>
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={onExitCabin} className="min-h-11 gap-2.5">
              <ArrowLeft className="h-4 w-4" />
              <span>Kembali ke Admin</span>
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      {/* Tablet & Desktop: single tidy row */}
      <div className="hidden h-14 items-center gap-2 px-4 sm:flex lg:gap-2.5 lg:px-6">
        <div className="flex min-w-0 flex-1 items-center gap-2.5">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-border bg-card text-foreground">
            <JobIcon className="h-4 w-4" />
          </span>
          <div className="min-w-0">
            <div className="truncate text-sm font-bold leading-tight text-foreground">
              {meta.label}
            </div>
            <div className="truncate text-[10px] leading-tight text-muted-foreground">
              {meta.uc} · {meta.description}
            </div>
          </div>
        </div>

        <NetworkPill />

        <div
          className="flex shrink-0 items-center gap-0.5 rounded-lg border border-border bg-card p-0.5 shadow-sm"
          role="group"
          aria-label="Pindah job Mode Kabin"
        >
          {CABIN_NAV.map((item) => {
            const active = item.id === job;
            return (
              <button
                key={item.id}
                type="button"
                title={item.label}
                aria-pressed={active}
                onClick={() => onSelectJob(item.id)}
                className={cn(
                  'h-8 whitespace-nowrap rounded-md px-2 text-[11px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                  active
                    ? 'bg-primary text-primary-foreground shadow-sm'
                    : 'text-muted-foreground hover:bg-accent hover:text-accent-foreground',
                )}
              >
                {item.short}
              </button>
            );
          })}
        </div>

        <Button
          variant="outline"
          size="icon"
          className="h-9 w-9 shrink-0"
          onClick={toggleTheme}
          aria-label={theme === 'dark' ? 'Aktifkan Light Mode' : 'Aktifkan Dark Mode'}
          title={theme === 'dark' ? 'Light Mode' : 'Dark Mode'}
        >
          {theme === 'dark' ? <SunMedium className="h-4 w-4" /> : <MoonStar className="h-4 w-4" />}
        </Button>

        <Button
          variant="outline"
          size="sm"
          className="h-9 shrink-0 gap-1.5 px-2.5"
          onClick={openNewTab}
          aria-label="Buka tab baru"
          title="Buka Tab Baru"
        >
          <ExternalLink className="h-3.5 w-3.5" />
          <span className="hidden lg:inline">Buka Tab Baru</span>
        </Button>

        <Button
          variant="outline"
          size="sm"
          className="h-9 shrink-0 gap-1.5 px-2.5"
          onClick={onExitCabin}
          aria-label="Kembali ke Admin"
          title="Kembali ke Admin"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span className="hidden lg:inline">Kembali ke Admin</span>
        </Button>
      </div>
    </header>
  );
}
