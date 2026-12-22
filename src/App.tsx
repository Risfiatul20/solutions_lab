import { useEffect, useState, type ComponentType } from 'react';

import { AppShell } from '@/components/layout/AppShell';
import type { CabinJobId } from '@/components/layout/module-nav';
import { BriefingKioskCabinView } from '@/modules/cabin/BriefingKioskCabinView';
import { DumpTruckCabinView } from '@/modules/cabin/DumpTruckCabinView';
import { ExcavatorCabinView } from '@/modules/cabin/ExcavatorCabinView';
import { MobileLvCabinView } from '@/modules/cabin/MobileLvCabinView';
import {
  parseCabinJob,
  writeAdminUrl,
  writeCabinUrl,
} from '@/modules/cabin/cabin-route';
import { CentralDashboard } from '@/modules/dashboard/CentralDashboard';
import { OpenTailgateModule } from '@/modules/uc2-tailgate/OpenTailgateModule';
import { PreFatigueModule } from '@/modules/uc1-fatigue/PreFatigueModule';
import { TruckPairingModule } from '@/modules/uc3-pairing/TruckPairingModule';
import { Stockpile3DModule } from '@/modules/uc4-stockpile/Stockpile3DModule';
import { useDemoStore, type ModuleId } from '@/store/useDemoStore';

const MODULE_VIEWS: Record<ModuleId, ComponentType> = {
  dashboard: CentralDashboard,
  uc1: PreFatigueModule,
  uc2: OpenTailgateModule,
  uc3: TruckPairingModule,
  uc4: Stockpile3DModule,
};

const CABIN_VIEWS: Record<CabinJobId, ComponentType> = {
  excavator: ExcavatorCabinView,
  truck: DumpTruckCabinView,
  lv: MobileLvCabinView,
  briefing: BriefingKioskCabinView,
};

export default function App() {
  const activeModule = useDemoStore((s) => s.activeModule);
  const demoEpoch = useDemoStore((s) => s.demoEpoch);

  const [cabinJob, setCabinJob] = useState<CabinJobId | null>(() =>
    parseCabinJob(window.location.search),
  );

  useEffect(() => {
    const syncFromLocation = () => {
      const search = window.location.search;
      const next = parseCabinJob(search);
      setCabinJob(next);

      if (next) {
        const params = new URLSearchParams(search);
        if (params.get('mode') !== 'cabin' || params.get('job') !== next) {
          writeCabinUrl(next, true);
        }
      }
    };

    syncFromLocation();
    window.addEventListener('popstate', syncFromLocation);
    return () => window.removeEventListener('popstate', syncFromLocation);
  }, []);

  const openCabin = (job: CabinJobId) => {
    writeCabinUrl(job);
    setCabinJob(job);
  };

  const exitCabin = () => {
    writeAdminUrl();
    setCabinJob(null);
  };

  if (cabinJob) {
    const ActiveCabinView = CABIN_VIEWS[cabinJob];

    return (
      <AppShell
        cabinJob={cabinJob}
        onOpenCabin={openCabin}
        onExitCabin={exitCabin}
      >
        <div key={`cabin-${cabinJob}-${demoEpoch}`} className="flex flex-1 flex-col animate-slide-up">
          <ActiveCabinView />
        </div>
      </AppShell>
    );
  }

  const ActiveView = MODULE_VIEWS[activeModule] ?? CentralDashboard;

  return (
    <AppShell onOpenCabin={openCabin} onExitCabin={exitCabin}>
      {/* keyed by module + demoEpoch → Reset Demo cleanly remounts the active module */}
      <div key={`${activeModule}-${demoEpoch}`} className="animate-slide-up">
        <ActiveView />
      </div>
    </AppShell>
  );
}
