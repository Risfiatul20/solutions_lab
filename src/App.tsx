import type { ComponentType } from 'react';

import { AppShell } from '@/components/layout/AppShell';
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

export default function App() {
  const activeModule = useDemoStore((s) => s.activeModule);
  const demoEpoch = useDemoStore((s) => s.demoEpoch);

  const ActiveView = MODULE_VIEWS[activeModule] ?? CentralDashboard;

  return (
    <AppShell>
      {/* keyed by module + demoEpoch → Reset Demo cleanly remounts the active module */}
      <div key={`${activeModule}-${demoEpoch}`} className="animate-slide-up">
        <ActiveView />
      </div>
    </AppShell>
  );
}
