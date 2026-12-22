import { Check, CloudUpload, Download, MoonStar, RotateCcw, Server, SunMedium } from 'lucide-react';

import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
  CommandShortcut,
} from '@/components/ui/command';
import { MODULE_NAV, CABIN_NAV, type CabinJobId } from '@/components/layout/module-nav';
import { useDemoStore, type ModuleId } from '@/store/useDemoStore';
import { downloadActivityCsv } from '@/utils/exportCsv';

export function CommandPalette({
  open,
  onOpenChange,
  onOpenInspector,
  onResetRequest,
  cabinJob = null,
  onOpenCabin,
  onOpenModule,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onOpenInspector: () => void;
  onResetRequest: () => void;
  cabinJob?: CabinJobId | null;
  onOpenCabin?: (job: CabinJobId) => void;
  onOpenModule?: (id: ModuleId) => void;
}) {
  const activeModule = useDemoStore((s) => s.activeModule);
  const setActiveModule = useDemoStore((s) => s.setActiveModule);
  const isOffline = useDemoStore((s) => s.isOffline);
  const isSyncing = useDemoStore((s) => s.isSyncing);
  const offlineQueue = useDemoStore((s) => s.offlineQueue);
  const syncOfflineQueue = useDemoStore((s) => s.syncOfflineQueue);
  const theme = useDemoStore((s) => s.theme);
  const toggleTheme = useDemoStore((s) => s.toggleTheme);
  const logs = useDemoStore((s) => s.logs);

  const queueCount = offlineQueue.length;
  const canSync = !isOffline && !isSyncing && queueCount > 0;

  const run = (action: () => void) => {
    onOpenChange(false);
    window.setTimeout(action, 0);
  };

  return (
    <CommandDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Command Palette Halcom"
      description="Cari modul atau jalankan aksi cepat"
    >
      <CommandInput placeholder="Cari modul atau aksi cepat..." />
      <CommandList>
        <CommandEmpty>Tidak ada hasil yang cocok.</CommandEmpty>
        <CommandGroup heading="Navigasi Modul">
          {MODULE_NAV.map((item) => {
            const Icon = item.icon;
            return (
              <CommandItem
                key={item.id}
                value={`${item.label} ${item.sub} ${item.keywords}`}
                onSelect={() =>
                  run(() => {
                    if (onOpenModule) onOpenModule(item.id);
                    else setActiveModule(item.id);
                  })
                }
              >
                <Icon />
                <span className="truncate">{item.label}</span>
                {activeModule === item.id ? <Check className="!text-primary" /> : null}
                <CommandShortcut>{item.code}</CommandShortcut>
              </CommandItem>
            );
          })}
        </CommandGroup>
        {onOpenCabin ? (
          <CommandGroup heading="Mode Kabin">
            {CABIN_NAV.map((item) => {
              const Icon = item.icon;
              return (
                <CommandItem
                  key={item.id}
                  value={`mode kabin ${item.label} ${item.description} ${item.keywords}`}
                  onSelect={() => run(() => onOpenCabin(item.id))}
                >
                  <Icon />
                  <span className="truncate">{item.label}</span>
                  {cabinJob === item.id ? <Check className="!text-primary" /> : null}
                  <CommandShortcut>{item.uc}</CommandShortcut>
                </CommandItem>
              );
            })}
          </CommandGroup>
        ) : null}
        <CommandSeparator />
        <CommandGroup heading="Aksi Cepat">
          <CommandItem
            value="Buka Hardware Inspector integrasi rest mqtt payload"
            onSelect={() => run(onOpenInspector)}
          >
            <Server />
            <span>Buka Hardware Inspector</span>
            <CommandShortcut>JSON</CommandShortcut>
          </CommandItem>
          <CommandItem
            value="Sinkronkan Antrean offline sync store and forward"
            disabled={!canSync}
            onSelect={() => run(() => syncOfflineQueue())}
          >
            <CloudUpload />
            <span>Sinkronkan Antrean</span>
            <CommandShortcut>{queueCount} paket</CommandShortcut>
          </CommandItem>
          <CommandItem
            value="Ekspor CSV export unduh log aktivitas laporan"
            onSelect={() => run(() => downloadActivityCsv(logs))}
          >
            <Download />
            <span>Ekspor CSV</span>
            <CommandShortcut>{logs.length} baris</CommandShortcut>
          </CommandItem>
          <CommandItem
            value="Ganti Tema ganti ke Light Mode ganti ke Dark Mode dark light tampilan"
            onSelect={() => run(toggleTheme)}
          >
            {theme === 'dark' ? <SunMedium /> : <MoonStar />}
            <span>Ganti Tema</span>
            <CommandShortcut>{theme === 'dark' ? 'Light' : 'Dark'}</CommandShortcut>
          </CommandItem>
          <CommandItem
            value="Reset Demo reset data demo seed ulang"
            onSelect={() => {
              onOpenChange(false);
              window.setTimeout(onResetRequest, 0);
            }}
          >
            <RotateCcw />
            <span>Reset Demo</span>
            <CommandShortcut>Seed</CommandShortcut>
          </CommandItem>
        </CommandGroup>
      </CommandList>
    </CommandDialog>
  );
}
