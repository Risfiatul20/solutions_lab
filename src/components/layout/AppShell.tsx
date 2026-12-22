import { useEffect, useState, type ReactNode } from 'react';
import {
  Activity,
  Menu,
  MoonStar,
  Monitor,
  PanelLeftClose,
  PanelLeftOpen,
  RotateCcw,
  Search,
  SunMedium,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';

import { CabinHeader } from '@/components/layout/CabinHeader';
import { CommandPalette } from '@/components/layout/CommandPalette';
import { HardwareInspectorDialog } from '@/components/layout/HardwareInspectorDialog';
import {
  CABIN_NAV,
  MODULE_NAV,
  MODULE_NAV_BY_ID,
  type CabinJobId,
  type CabinNavItem,
  type ModuleNavItem,
} from '@/components/layout/module-nav';
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from '@/components/ui/breadcrumb';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Kbd } from '@/components/ui/kbd';
import { Separator } from '@/components/ui/separator';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { DATA_MODE } from '@/config/integration';
import { cn } from '@/lib/utils';
import { initCrossTabSync, useDemoStore, type ModuleId } from '@/store/useDemoStore';

interface NavBadge {
  label: string;
  tone: 'success' | 'warning' | 'danger' | 'info';
  title: string;
}

const BADGE_TONE: Record<NavBadge['tone'], string> = {
  success: 'border-success/30 bg-success/10 text-success',
  warning: 'border-warning/30 bg-warning/10 text-warning',
  danger: 'border-destructive/30 bg-destructive/10 text-destructive',
  info: 'border-info/30 bg-info/10 text-info',
};

function BrandMark({ className }: { className?: string }) {
  return (
    <div
      className={cn(
        'relative flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground shadow-sm',
        className,
      )}
    >
      <svg viewBox="0 0 32 32" className="h-5 w-5" aria-hidden="true">
        <path
          d="M8 6v20M24 6v20M8 16h16"
          fill="none"
          stroke="currentColor"
          strokeWidth="3.2"
          strokeLinecap="round"
        />
        <circle cx="24" cy="8" r="2.4" fill="currentColor" opacity="0.65" />
      </svg>
    </div>
  );
}

function SidebarItem({
  item,
  active,
  collapsed,
  badges,
  onNavigate,
}: {
  item: ModuleNavItem;
  active: boolean;
  collapsed: boolean;
  badges: NavBadge[];
  onNavigate: (id: ModuleId) => void;
}) {
  const Icon = item.icon;
  const primaryBadge = badges[0];

  const button = (
    <button
      type="button"
      onClick={() => onNavigate(item.id)}
      aria-current={active ? 'page' : undefined}
      aria-label={item.label}
      className={cn(
        'group relative flex w-full items-center gap-2.5 rounded-md py-2 text-left text-[13px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sidebar-ring',
        collapsed ? 'justify-center px-2' : 'px-2.5',
        active
          ? 'bg-sidebar-accent font-semibold text-sidebar-accent-foreground'
          : 'font-medium text-sidebar-foreground/75 hover:bg-sidebar-accent/60 hover:text-sidebar-foreground',
      )}
    >
      {active ? (
        <span
          aria-hidden="true"
          className="absolute inset-y-1.5 left-0 w-0.5 rounded-full bg-sidebar-primary"
        />
      ) : null}
      <span className="relative shrink-0">
        <Icon
          className={cn(
            'h-[17px] w-[17px]',
            active ? 'text-sidebar-primary' : 'text-muted-foreground group-hover:text-sidebar-foreground',
          )}
        />
        {collapsed && primaryBadge ? (
          <span
            aria-hidden="true"
            className={cn(
              'absolute -right-0.5 -top-0.5 h-1.5 w-1.5 rounded-full',
              primaryBadge.tone === 'danger'
                ? 'bg-destructive'
                : primaryBadge.tone === 'warning'
                  ? 'bg-warning'
                  : primaryBadge.tone === 'success'
                    ? 'bg-success'
                    : 'bg-info',
            )}
          />
        ) : null}
      </span>
      {collapsed ? null : (
        <>
          <span className="min-w-0 flex-1 truncate">{item.label}</span>
          {badges.length > 0 ? (
            <span className="flex shrink-0 items-center gap-1">
              {badges.map((badge) => (
                <span
                  key={badge.label}
                  title={badge.title}
                  className={cn(
                    'rounded border px-1.5 py-px font-mono text-[9px] font-bold uppercase leading-4 tracking-wide',
                    BADGE_TONE[badge.tone],
                  )}
                >
                  {badge.label}
                </span>
              ))}
            </span>
          ) : null}
        </>
      )}
    </button>
  );

  if (!collapsed) return button;

  return (
    <Tooltip>
      <TooltipTrigger asChild>{button}</TooltipTrigger>
      <TooltipContent side="right" className="flex items-center gap-2">
        <span>{item.label}</span>
        {badges.map((badge) => (
          <span
            key={badge.label}
            className={cn('font-mono text-[10px] font-bold', BADGE_TONE[badge.tone].split(' ').pop())}
          >
            {badge.label}
          </span>
        ))}
      </TooltipContent>
    </Tooltip>
  );
}

function CabinSidebarItem({
  item,
  collapsed,
  onOpenCabin,
}: {
  item: CabinNavItem;
  collapsed: boolean;
  onOpenCabin: (job: CabinJobId) => void;
}) {
  const Icon = item.icon;
  const button = (
    <button
      type="button"
      onClick={() => onOpenCabin(item.id)}
      aria-label={item.label}
      title={item.label}
      className={cn(
        'group flex w-full items-center gap-2.5 rounded-md py-2 text-left text-[13px] font-medium text-sidebar-foreground/75 transition-colors hover:bg-sidebar-accent/60 hover:text-sidebar-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sidebar-ring',
        collapsed ? 'justify-center px-2' : 'px-2.5',
      )}
    >
      <Icon className="h-[17px] w-[17px] shrink-0 text-muted-foreground group-hover:text-sidebar-foreground" />
      {collapsed ? null : (
        <>
          <span className="min-w-0 flex-1 truncate">{item.label}</span>
          <span className="shrink-0 rounded border border-border px-1.5 py-px font-mono text-[9px] font-bold uppercase leading-4 tracking-wide text-muted-foreground">
            {item.code}
          </span>
        </>
      )}
    </button>
  );

  if (!collapsed) return button;

  return (
    <Tooltip>
      <TooltipTrigger asChild>{button}</TooltipTrigger>
      <TooltipContent side="right">{item.label}</TooltipContent>
    </Tooltip>
  );
}

export function AppShell({
  children,
  cabinJob = null,
  onOpenCabin,
  onExitCabin,
}: {
  children: ReactNode;
  cabinJob?: CabinJobId | null;
  onOpenCabin?: (job: CabinJobId) => void;
  onExitCabin?: () => void;
}) {
  const activeModule = useDemoStore((s) => s.activeModule);
  const setActiveModule = useDemoStore((s) => s.setActiveModule);
  const theme = useDemoStore((s) => s.theme);
  const toggleTheme = useDemoStore((s) => s.toggleTheme);
  const sidebarCollapsed = useDemoStore((s) => s.sidebarCollapsed);
  const toggleSidebar = useDemoStore((s) => s.toggleSidebar);
  const isOffline = useDemoStore((s) => s.isOffline);
  const isSyncing = useDemoStore((s) => s.isSyncing);
  const offlineQueue = useDemoStore((s) => s.offlineQueue);
  const logs = useDemoStore((s) => s.logs);
  const fatigueByOperator = useDemoStore((s) => s.fatigueByOperator);
  const resetDemo = useDemoStore((s) => s.resetDemo);

  const [mobileOpen, setMobileOpen] = useState(false);
  const [commandOpen, setCommandOpen] = useState(false);
  const [inspectorOpen, setInspectorOpen] = useState(false);
  const [resetOpen, setResetOpen] = useState(false);

  // Apply theme class to <html> (tokens flip automatically).
  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle('dark', theme === 'dark');
    root.style.colorScheme = theme;
  }, [theme]);

  // Real-time cross-tab sync: another tab writing localStorage rehydrates this store.
  useEffect(() => initCrossTabSync(), []);

  // Global shortcuts: Ctrl/Cmd+K → command palette, D → toggle theme (ignored while typing or in dialog).
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const key = e.key.toLowerCase();
      if ((e.metaKey || e.ctrlKey) && key === 'k') {
        e.preventDefault();
        setCommandOpen((open) => !open);
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (key !== 'd') return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (document.querySelector('[role="dialog"]')) return;
      e.preventDefault();
      useDemoStore.getState().toggleTheme();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const meta = MODULE_NAV_BY_ID[activeModule];
  const queueCount = offlineQueue.length;

  const fatigueList = Object.values(fatigueByOperator);
  const unfitCount = fatigueList.filter((r) => r.status === 'UNFIT').length;
  const retestCount = fatigueList.filter((r) => r.status === 'RETEST').length;
  const openIncidents = logs.filter((l) => l.module === 'UC2' && l.status === 'OPEN').length;

  const badgesFor = (id: ModuleId): NavBadge[] => {
    if (id === 'uc1') {
      if (unfitCount > 0) return [{ label: `UNFIT ${unfitCount}`, tone: 'danger', title: 'Operator berstatus UNFIT' }];
      if (retestCount > 0) return [{ label: `RETEST ${retestCount}`, tone: 'warning', title: 'Operator perlu istirahat (RETEST)' }];
      return [{ label: 'FIT', tone: 'success', title: 'Semua operator FIT' }];
    }
    if (id === 'uc2') {
      const out: NavBadge[] = [];
      if (openIncidents > 0) out.push({ label: `${openIncidents}`, tone: 'danger', title: `${openIncidents} pintu TERBUKA (OPEN)` });
      if (queueCount > 0) out.push({ label: `${queueCount}`, tone: 'warning', title: `${queueCount} paket di antrean offline` });
      return out;
    }
    if (id === 'uc3') return [{ label: 'LIVE AI', tone: 'info', title: 'Deteksi AI aktif' }];
    return [];
  };

  const navigate = (id: ModuleId) => {
    setActiveModule(id);
    setMobileOpen(false);
  };

  const openCabin = (job: CabinJobId) => {
    setMobileOpen(false);
    onOpenCabin?.(job);
  };

  const confirmReset = () => {
    resetDemo();
    setResetOpen(false);
  };

  const overlays = (
    <>
      <CommandPalette
        open={commandOpen}
        onOpenChange={setCommandOpen}
        onOpenInspector={() => setInspectorOpen(true)}
        onResetRequest={() => setResetOpen(true)}
        cabinJob={cabinJob}
        onOpenCabin={openCabin}
        onOpenModule={(id) => {
          setActiveModule(id);
          if (cabinJob) onExitCabin?.();
        }}
      />

      <HardwareInspectorDialog open={inspectorOpen} onOpenChange={setInspectorOpen} />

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
            <Button variant="destructive" onClick={confirmReset}>
              <RotateCcw className="h-3.5 w-3.5" />
              Ya, Reset Data
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );

  if (cabinJob) {
    return (
      <TooltipProvider delayDuration={150}>
        <div className="bg-command-grid flex min-h-[100dvh] flex-col">
          <CabinHeader
            job={cabinJob}
            onSelectJob={openCabin}
            onExitCabin={() => onExitCabin?.()}
          />
          <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col px-3 pb-[calc(env(safe-area-inset-bottom)+1.25rem)] pt-3 sm:px-5 sm:pt-4">
            {children}
          </main>
        </div>
        {overlays}
      </TooltipProvider>
    );
  }

  return (
    <TooltipProvider delayDuration={150}>
      <div className="bg-command-grid min-h-full">
        {/* ---------------- Mobile backdrop ---------------- */}
        {mobileOpen ? (
          <button
            type="button"
            aria-label="Tutup navigasi"
            className="fixed inset-0 z-40 bg-black/50 backdrop-blur-sm lg:hidden"
            onClick={() => setMobileOpen(false)}
          />
        ) : null}

        {/* ---------------- Sidebar ---------------- */}
        <aside
          className={cn(
            'fixed inset-y-0 left-0 z-50 flex flex-col border-r border-sidebar-border bg-sidebar text-sidebar-foreground transition-[width,transform] duration-200 lg:translate-x-0',
            sidebarCollapsed ? 'w-[68px]' : 'w-[272px]',
            mobileOpen ? 'translate-x-0' : '-translate-x-full',
          )}
        >
          <div
            className={cn(
              'flex h-14 shrink-0 items-center gap-2.5 border-b border-sidebar-border',
              sidebarCollapsed ? 'justify-center px-2' : 'px-4',
            )}
          >
            <BrandMark />
            {sidebarCollapsed ? null : (
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-bold leading-none tracking-tight text-sidebar-foreground">
                  Halcom Solution Lab
                </div>
                <div className="mt-1 truncate text-[10px] leading-none text-muted-foreground">
                  Migas &amp; Pertambangan
                </div>
              </div>
            )}
            <button
              type="button"
              className="rounded-md p-1.5 text-muted-foreground hover:bg-sidebar-accent hover:text-sidebar-foreground lg:hidden"
              onClick={() => setMobileOpen(false)}
              aria-label="Tutup sidebar"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <nav className="flex-1 space-y-5 overflow-y-auto overflow-x-hidden px-2.5 py-4" aria-label="Navigasi modul">
            <div>
              {sidebarCollapsed ? null : (
                <div className="mb-1.5 px-2 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                  Dashboard
                </div>
              )}
              <div className="space-y-0.5">
                {MODULE_NAV.filter((i) => i.id === 'dashboard').map((item) => (
                  <SidebarItem
                    key={item.id}
                    item={item}
                    active={activeModule === item.id}
                    collapsed={sidebarCollapsed}
                    badges={badgesFor(item.id)}
                    onNavigate={navigate}
                  />
                ))}
              </div>
            </div>
            <div>
              {sidebarCollapsed ? (
                <Separator className="mx-auto mb-3 w-8" />
              ) : (
                <div className="mb-1.5 px-2 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                  Use Case
                </div>
              )}
              <div className="space-y-0.5">
                {MODULE_NAV.filter((i) => i.id !== 'dashboard').map((item) => (
                  <SidebarItem
                    key={item.id}
                    item={item}
                    active={activeModule === item.id}
                    collapsed={sidebarCollapsed}
                    badges={badgesFor(item.id)}
                    onNavigate={navigate}
                  />
                ))}
              </div>
            </div>
            <div>
              {sidebarCollapsed ? (
                <Separator className="mx-auto mb-3 w-8" />
              ) : (
                <div className="mb-1.5 px-2 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                  Mode Kabin
                </div>
              )}
              <div className="space-y-0.5">
                {CABIN_NAV.map((item) => (
                  <CabinSidebarItem
                    key={item.id}
                    item={item}
                    collapsed={sidebarCollapsed}
                    onOpenCabin={openCabin}
                  />
                ))}
              </div>
            </div>
          </nav>

          <div className={cn('shrink-0 border-t border-sidebar-border', sidebarCollapsed ? 'space-y-2 p-2' : 'space-y-2 p-3')}>
            {sidebarCollapsed ? (
              <>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <div className="flex justify-center py-1">
                      <span className="h-2 w-2 rounded-full bg-success" />
                    </div>
                  </TooltipTrigger>
                  <TooltipContent side="right">Standalone · Offline-Ready</TooltipContent>
                </Tooltip>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <Button
                      variant="outline"
                      size="icon"
                      aria-label="Reset Demo"
                      className="h-9 w-full"
                      onClick={() => setResetOpen(true)}
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                    </Button>
                  </TooltipTrigger>
                  <TooltipContent side="right">Reset Demo</TooltipContent>
                </Tooltip>
              </>
            ) : (
              <>
                <div className="flex items-center gap-2 px-1 text-[11px] font-medium text-muted-foreground">
                  <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-success" />
                  Standalone · Offline-Ready
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  className="w-full justify-start text-muted-foreground hover:border-destructive/40 hover:bg-destructive/10 hover:text-destructive"
                  onClick={() => setResetOpen(true)}
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Reset Demo
                </Button>
              </>
            )}
          </div>
        </aside>

        {/* ---------------- Main column ---------------- */}
        <div
          className={cn(
            'flex min-h-screen min-w-0 flex-col transition-[padding] duration-200',
            sidebarCollapsed ? 'lg:pl-[68px]' : 'lg:pl-[272px]',
          )}
        >
          <header className="sticky top-0 z-30 flex h-14 shrink-0 items-center gap-1.5 border-b border-border bg-background/85 px-3 backdrop-blur-md sm:gap-2 sm:px-4 lg:px-6">
            <button
              type="button"
              className="rounded-md p-2 text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground lg:hidden"
              onClick={() => setMobileOpen(true)}
              aria-label="Buka navigasi"
            >
              <Menu className="h-5 w-5" />
            </button>
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  className="hidden h-9 w-9 lg:inline-flex"
                  onClick={toggleSidebar}
                  aria-label={sidebarCollapsed ? 'Perluas sidebar' : 'Ciutkan sidebar'}
                >
                  {sidebarCollapsed ? <PanelLeftOpen className="h-4 w-4" /> : <PanelLeftClose className="h-4 w-4" />}
                </Button>
              </TooltipTrigger>
              <TooltipContent side="bottom">
                {sidebarCollapsed ? 'Perluas sidebar' : 'Ciutkan sidebar'}
              </TooltipContent>
            </Tooltip>
            <Separator orientation="vertical" className="mx-1 hidden h-5 sm:block" />

            <Breadcrumb className="min-w-0 flex-1">
              <BreadcrumbList className="flex-nowrap gap-1.5 sm:gap-2">
                <BreadcrumbItem className="hidden shrink-0 sm:inline-flex">
                  <BreadcrumbLink asChild>
                    <button type="button" onClick={() => navigate('dashboard')}>
                      Halcom Solution Lab
                    </button>
                  </BreadcrumbLink>
                </BreadcrumbItem>
                <BreadcrumbSeparator className="hidden sm:block" />
                <BreadcrumbItem className="min-w-0">
                  <BreadcrumbPage className="truncate">{meta.crumb}</BreadcrumbPage>
                </BreadcrumbItem>
              </BreadcrumbList>
            </Breadcrumb>

            {/* Command palette trigger (compact) */}
            <button
              type="button"
              onClick={() => setCommandOpen(true)}
              title="Buka Command Palette (Ctrl+K)"
              aria-label="Buka Command Palette"
              className="hidden h-9 items-center gap-1.5 rounded-lg border border-border bg-card px-2.5 text-[11px] font-medium text-muted-foreground shadow-sm transition-colors hover:bg-accent hover:text-accent-foreground sm:flex"
            >
              <Search className="h-3.5 w-3.5" />
              <Kbd>⌘K</Kbd>
            </button>
            <Button
              variant="outline"
              size="icon"
              className="h-9 w-9 sm:hidden"
              onClick={() => setCommandOpen(true)}
              aria-label="Buka Command Palette"
            >
              <Search className="h-4 w-4" />
            </Button>

            {/* Connection mode pill → Hardware Inspector */}
            <button
              type="button"
              data-testid="mode-pill"
              onClick={() => setInspectorOpen(true)}
              title="Buka Hardware Inspector"
              className="flex h-9 shrink-0 items-center gap-1.5 rounded-lg border border-border bg-card px-2.5 text-[11px] font-semibold tracking-wide text-foreground shadow-sm transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <span className="h-1.5 w-1.5 rounded-full bg-muted-foreground" />
              {DATA_MODE.toUpperCase()}
            </button>

            {/* Automatic network status (read-only) */}
            <div
              data-testid="network-pill"
              data-status={isOffline ? 'offline' : 'online'}
              title="Status jaringan terdeteksi otomatis"
              className={cn(
                'flex h-9 shrink-0 items-center gap-1.5 rounded-lg border px-2.5 text-[11px] font-semibold shadow-sm',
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

            <Button
              variant="outline"
              size="sm"
              className="h-9 shrink-0 gap-1.5 px-2 sm:px-2.5"
              onClick={() => openCabin('excavator')}
              aria-label="Buka Mode Kabin"
              title="Mode Kabin"
            >
              <Monitor className="h-4 w-4" />
              <span className="hidden md:inline">Mode Kabin</span>
            </Button>

            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="outline"
                  size="icon"
                  className="h-9 w-9 shrink-0"
                  onClick={toggleTheme}
                  aria-label={theme === 'dark' ? 'Aktifkan Light Mode' : 'Aktifkan Dark Mode'}
                >
                  {theme === 'dark' ? <SunMedium className="h-4 w-4" /> : <MoonStar className="h-4 w-4" />}
                </Button>
              </TooltipTrigger>
              <TooltipContent side="bottom">
                {theme === 'dark' ? 'Light Mode' : 'Dark Mode'} <Kbd className="ml-1">D</Kbd>
              </TooltipContent>
            </Tooltip>
          </header>

          <main className="mx-auto w-full max-w-[1600px] flex-1 p-4 sm:p-5 lg:p-6">{children}</main>

          <footer className="flex flex-wrap items-center justify-between gap-2 px-4 pb-4 text-[10px] text-muted-foreground sm:px-6">
            <span className="flex items-center gap-1.5">
              <Activity className="h-3 w-3 text-muted-foreground" />
              Halcom Solution Lab · Migas &amp; Pertambangan
            </span>
            <span className="font-mono">Simulasi lokal</span>
          </footer>
        </div>

        {overlays}
      </div>
    </TooltipProvider>
  );
}
