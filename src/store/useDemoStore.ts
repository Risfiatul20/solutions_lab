import { create } from 'zustand';
import { persist } from 'zustand/middleware';

import { DATA_MODE } from '@/config/integration';
import {
  MqttAdapter,
  createHardwareAdapter,
  type HardwareDataAdapter,
  type HardwareModule,
  type HardwarePayload,
  type HardwareVariant,
} from '@/services/hardwareAdapter';

/* ------------------------------------------------------------------ */
/*  Types                                                              */
/* ------------------------------------------------------------------ */

export type ModuleId = 'dashboard' | 'uc1' | 'uc2' | 'uc3' | 'uc4';
export type UseCaseId = 'UC1' | 'UC2' | 'UC3' | 'UC4';
export type Tone = 'emerald' | 'amber' | 'rose' | 'cyan' | 'slate';

export type LogStatus =
  | 'FIT'
  | 'RETEST'
  | 'UNFIT'
  | 'OPEN'
  | 'CLOSED'
  | 'SESUAI'
  | 'SALAH UNIT'
  | 'KURANG'
  | 'LEBIH'
  | 'UPDATED'
  | 'VERIFIED'
  | 'INFO';

export interface LogEntry {
  id: string;
  timestamp: string; // ISO-8601
  module: UseCaseId;
  moduleLabel: string;
  unit: string;
  detail: string;
  status: LogStatus;
  tone: Tone;
  /** true setelah item antrean offline berhasil naik ke log utama */
  syncedFromOffline?: boolean;
  /** envelope yang dikirim / diantrekan untuk aksi ini */
  payload?: HardwarePayload;
}

export type NewLogEntry = Omit<LogEntry, 'id' | 'timestamp'> & { timestamp?: string };

export type FatigueStatus = 'FIT' | 'RETEST' | 'UNFIT';
export type FatigueMethod = 'PVT' | 'Biometric';

export interface OperatorVitals {
  spo2: number;
  hr: number;
  hrv: number;
  pupilLeft: number;
  pupilRight: number;
  redness: 'Tidak ada' | 'Ringan' | 'Sedang';
}

export interface Operator {
  id: string;
  rfid: string;
  name: string;
  role: string;
  shift: string;
  baselineMs: number;
  initials: string;
  vitals: OperatorVitals;
}

export interface FatigueResult {
  operatorId: string;
  operatorName: string;
  status: FatigueStatus;
  method: FatigueMethod;
  avgMs?: number;
  lapses?: number;
  falseStarts?: number;
  baselineMs?: number;
  spo2?: number;
  hr?: number;
  hrv?: number;
  pupilReflex?: number | null;
  sqiValid?: boolean;
  timestamp: string;
}

export type FleetId = 'DT-017' | 'DT-100';
export type TailgateMode = '2B' | '2A';
export type DoorState = 'OPEN' | 'CLOSED';

export interface FleetUnitState {
  door: DoorState;
  lastEventAt: string | null;
}

export type TruckId = 'T-01' | 'T-02';
export type LoadingStatus = 'IDLE' | 'LOADING' | 'COMPLETE';
export type PairingMode = '3A' | '3B';
export type PairingStatus = 'SESUAI' | 'SALAH_UNIT' | 'KURANG' | 'LEBIH';

export interface TruckSpec {
  id: TruckId;
  side: 'Kiri' | 'Kanan';
  title: string;
  capacityClass: string;
  target: number;
  payloadTons: number;
  tagline: string;
}

export interface PairingState {
  activeTruck: TruckId | null;
  fillCount: number;
  status: LoadingStatus;
  completedAt: string | null;
  startedAt: string | null;
}

export type StockpileMode = '4A' | '4B';

export interface StockpileState {
  initialVolume: number;
  currentVolume: number;
  lastScanAt: string | null;
  scanCount: number;
  /** Persisted cut progress (%) so the 3D module resumes in sync with the saved scan. */
  cutPercent: number;
}

export type ThemeMode = 'dark' | 'light';

export interface DemoState {
  /* shell */
  activeModule: ModuleId;
  demoEpoch: number;
  setActiveModule: (module: ModuleId) => void;
  theme: ThemeMode;
  setTheme: (theme: ThemeMode) => void;
  toggleTheme: () => void;
  sidebarCollapsed: boolean;
  toggleSidebar: () => void;

  /* connectivity + offline store-and-forward (automatic, read-only UI) */
  isOffline: boolean;
  isSyncing: boolean;
  offlineQueue: LogEntry[];
  logs: LogEntry[];
  lastPayload: HardwarePayload | null;
  payloadHistory: HardwarePayload[];
  refreshConnectivity: () => Promise<void>;
  syncOfflineQueue: () => void;
  addLog: (entry: NewLogEntry, payload?: HardwarePayload) => void;

  /* UC1 — Kesiapan Kerja */
  operators: Operator[];
  fatigueByOperator: Record<string, FatigueResult>;
  recordFatigue: (result: Omit<FatigueResult, 'timestamp'>) => void;

  /* UC2 — Pintu Belakang Truk */
  tailgateMode: TailgateMode;
  fleet: Record<FleetId, FleetUnitState>;
  setTailgateMode: (mode: TailgateMode) => void;
  triggerDoor: (fleetId: FleetId, door: DoorState) => void;

  /* UC3 — Bucket Counting & Pairing Truk */
  pairingMode: PairingMode;
  setPairingMode: (mode: PairingMode) => void;
  pairing: PairingState;
  lockTruck: (truckId: TruckId) => void;
  addBucket: () => void;
  resetLoading: () => void;

  /* UC4 — Volume Stockpile 3D */
  stockpileMode: StockpileMode;
  setStockpileMode: (mode: StockpileMode) => void;
  stockpile: StockpileState;
  saveStockpileScan: (remainingVolume: number, excavatedVolume: number, cutPercent: number) => void;

  /* utilities */
  resetDemo: () => void;
}

/* ------------------------------------------------------------------ */
/*  Static domain data                                                 */
/* ------------------------------------------------------------------ */

export const MODULE_META: Record<UseCaseId, { name: string; full: string }> = {
  UC1: { name: 'Kesiapan Kerja', full: 'Kesiapan Kerja (Pre-Fatigue)' },
  UC2: { name: 'Pintu Belakang Truk', full: 'Pintu Belakang Truk' },
  UC3: { name: 'Bucket Counting', full: 'Bucket Counting & Pairing Truk' },
  UC4: { name: 'Volume Stockpile', full: 'Volume Stockpile 3D' },
};

export const OPERATORS: Operator[] = [
  {
    id: 'OP-001',
    rfid: '7A3F-91C2',
    name: 'Yuni Permata Sari',
    role: 'Operator Excavator',
    shift: 'Shift A · Pagi',
    baselineMs: 268,
    initials: 'YP',
    vitals: { spo2: 98, hr: 72, hrv: 58, pupilLeft: 3.1, pupilRight: 3.1, redness: 'Tidak ada' },
  },
  {
    id: 'OP-002',
    rfid: '4B8D-22E7',
    name: 'Nazwa Khairani',
    role: 'Operator Dump Truck',
    shift: 'Shift A · Pagi',
    baselineMs: 292,
    initials: 'NK',
    vitals: { spo2: 97, hr: 80, hrv: 44, pupilLeft: 3.0, pupilRight: 3.0, redness: 'Tidak ada' },
  },
  {
    id: 'OP-003',
    rfid: '9C1E-65A4',
    name: 'Risfiatul Adawiyah',
    role: 'Operator Dozer',
    shift: 'Shift B · Siang',
    baselineMs: 318,
    initials: 'RA',
    vitals: { spo2: 95, hr: 94, hrv: 24, pupilLeft: 3.4, pupilRight: 3.4, redness: 'Ringan' },
  },
  {
    id: 'OP-004',
    rfid: '2F6A-08B1',
    name: 'Ibnu Ardhian',
    role: 'Operator Hauling',
    shift: 'Shift B · Siang',
    baselineMs: 285,
    initials: 'IA',
    vitals: { spo2: 93, hr: 106, hrv: 17, pupilLeft: 4.1, pupilRight: 3.2, redness: 'Sedang' },
  },
];

export const FLEET_IDS: FleetId[] = ['DT-017', 'DT-100'];

export const TRUCKS: Record<TruckId, TruckSpec> = {
  'T-01': {
    id: 'T-01',
    side: 'Kiri',
    title: 'Truck 1 · Sisi Kiri',
    capacityClass: 'Kapasitas Sedang',
    target: 5,
    payloadTons: 32,
    tagline: '5x pengisian per ritase',
  },
  'T-02': {
    id: 'T-02',
    side: 'Kanan',
    title: 'Truck 2 · Sisi Kanan',
    capacityClass: 'Kapasitas Besar',
    target: 7,
    payloadTons: 48,
    tagline: '7x pengisian per ritase',
  },
};

export const INITIAL_STOCKPILE_VOLUME = 18450;

export const FLEET_GPS: Record<FleetId, { lat: number; lng: number }> = {
  'DT-017': { lat: -0.8421, lng: 116.7234 },
  'DT-100': { lat: -0.8517, lng: 116.741 },
};

export const FLEET_SPEED_KMH: Record<FleetId, number> = {
  'DT-017': 24,
  'DT-100': 18,
};

const FLEET_GATE_KM: Record<FleetId, string> = {
  'DT-017': 'KM 4.2',
  'DT-100': 'KM 6.1',
};

/* ------------------------------------------------------------------ */
/*  Pure helpers                                                       */
/* ------------------------------------------------------------------ */

export function verdictFromVitals(v: OperatorVitals): FatigueStatus {
  const pupilDiff = Math.abs(v.pupilLeft - v.pupilRight);
  if (v.spo2 < 94 || v.hr > 115 || v.hrv < 15 || v.redness === 'Sedang' || pupilDiff > 0.6) {
    return 'UNFIT';
  }
  if (v.spo2 < 96 || v.hr > 100 || v.hrv < 30 || v.redness === 'Ringan' || pupilDiff > 0.3) {
    return 'RETEST';
  }
  return 'FIT';
}

function pairingStatusFor(bucketCount: number, target: number): PairingStatus {
  if (bucketCount > target) return 'LEBIH';
  if (bucketCount === target) return 'SESUAI';
  return 'KURANG';
}

function newId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `id-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

function makeLog(entry: NewLogEntry): LogEntry {
  return {
    ...entry,
    id: newId(),
    timestamp: entry.timestamp ?? new Date().toISOString(),
    moduleLabel: entry.moduleLabel || MODULE_META[entry.module].name,
  };
}

function sortLogsDesc(logs: LogEntry[]): LogEntry[] {
  return [...logs].sort(
    (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime(),
  );
}

function makePayload(
  module: HardwareModule,
  variant: HardwareVariant,
  data: Record<string, unknown>,
  timestamp: string,
): HardwarePayload {
  return {
    eventId: newId(),
    module,
    variant,
    timestamp,
    isOfflineSynced: false,
    data,
  };
}

const TONE_BY_STATUS: Record<FatigueStatus, Tone> = {
  FIT: 'emerald',
  RETEST: 'amber',
  UNFIT: 'rose',
};

/** Legacy dummy operator names persisted by older localStorage versions. */
const LEGACY_OPERATOR_NAMES: Record<string, string> = {
  ['\u0042udi \u0053antoso']: 'Yuni Permata Sari',
  ['\u0052izky \u0050ratama']: 'Nazwa Khairani',
  ['\u0041ndi \u0053aputra']: 'Risfiatul Adawiyah',
  ['\u004aoko \u0053usilo']: 'Ibnu Ardhian',
};

function modernizeOperatorName(name: string): string {
  return LEGACY_OPERATOR_NAMES[name] ?? name;
}

/* ------------------------------------------------------------------ */
/*  Seed data                                                          */
/* ------------------------------------------------------------------ */

interface SeedSlice {
  logs: LogEntry[];
  fatigueByOperator: Record<string, FatigueResult>;
  fleet: Record<FleetId, FleetUnitState>;
  pairing: PairingState;
  stockpile: StockpileState;
}

function createSeed(): SeedSlice {
  const now = Date.now();
  const iso = (minutesAgo: number) => new Date(now - minutesAgo * 60_000).toISOString();
  const op = (id: string) => OPERATORS.find((o) => o.id === id) ?? OPERATORS[0];

  const logs: LogEntry[] = [
    makeLog({
      timestamp: iso(12),
      module: 'UC4',
      moduleLabel: MODULE_META.UC4.name,
      unit: 'Stockpile A',
      detail: 'Scan 4A — Volume Awal 18.450 m³ · baseline shift',
      status: 'VERIFIED',
      tone: 'cyan',
    }),
    makeLog({
      timestamp: iso(24),
      module: 'UC3',
      moduleLabel: MODULE_META.UC3.name,
      unit: 'T-01',
      detail: 'Ritase valid 5/5 bucket · Kapasitas Sedang · 32 ton · SESUAI',
      status: 'SESUAI',
      tone: 'emerald',
    }),
    makeLog({
      timestamp: iso(38),
      module: 'UC1',
      moduleLabel: MODULE_META.UC1.name,
      unit: 'Yuni Permata Sari',
      detail: 'PVT 5 stimulus — rata-rata 274 ms (baseline 268 ms), 0 lapse, 0 false start · FIT',
      status: 'FIT',
      tone: 'emerald',
    }),
    makeLog({
      timestamp: iso(52),
      module: 'UC2',
      moduleLabel: MODULE_META.UC2.name,
      unit: 'DT-017',
      detail: 'Pintu belakang TERTUTUP (CLOSED) — operator konfirmasi di KM 3.8',
      status: 'CLOSED',
      tone: 'emerald',
    }),
    makeLog({
      timestamp: iso(67),
      module: 'UC3',
      moduleLabel: MODULE_META.UC3.name,
      unit: 'T-02',
      detail: 'Ritase valid 7/7 bucket · Kapasitas Besar · 48 ton · SESUAI',
      status: 'SESUAI',
      tone: 'emerald',
    }),
    makeLog({
      timestamp: iso(84),
      module: 'UC1',
      moduleLabel: MODULE_META.UC1.name,
      unit: 'Nazwa Khairani',
      detail: 'Biometric — SpO2 97%, HR 80 bpm, HRV 44 ms · FIT',
      status: 'FIT',
      tone: 'emerald',
    }),
    makeLog({
      timestamp: iso(96),
      module: 'UC2',
      moduleLabel: MODULE_META.UC2.name,
      unit: 'DT-100',
      detail: 'Pintu belakang TERBUKA (OPEN) di KM 6.1 — buzzer kabin menyala',
      status: 'OPEN',
      tone: 'rose',
    }),
    makeLog({
      timestamp: iso(110),
      module: 'UC2',
      moduleLabel: MODULE_META.UC2.name,
      unit: 'DT-100',
      detail: 'Pintu belakang TERTUTUP (CLOSED) — buzzer kabin mati',
      status: 'CLOSED',
      tone: 'emerald',
    }),
    makeLog({
      timestamp: iso(128),
      module: 'UC1',
      moduleLabel: MODULE_META.UC1.name,
      unit: 'Risfiatul Adawiyah',
      detail: 'Biometric — SpO2 95%, HR 94 bpm, HRV 24 ms · ISTIRAHAT (RETEST)',
      status: 'RETEST',
      tone: 'amber',
    }),
    makeLog({
      timestamp: iso(145),
      module: 'UC3',
      moduleLabel: MODULE_META.UC3.name,
      unit: 'T-01',
      detail: 'Ritase valid 5/5 bucket · Kapasitas Sedang · 32 ton · SESUAI',
      status: 'SESUAI',
      tone: 'emerald',
    }),
    makeLog({
      timestamp: iso(170),
      module: 'UC1',
      moduleLabel: MODULE_META.UC1.name,
      unit: 'Ibnu Ardhian',
      detail: 'PVT 5 stimulus — rata-rata 548 ms, 2 lapse · UNFIT',
      status: 'UNFIT',
      tone: 'rose',
    }),
    makeLog({
      timestamp: iso(190),
      module: 'UC4',
      moduleLabel: MODULE_META.UC4.name,
      unit: 'Stockpile A',
      detail: 'Pengurangan 12% — Volume Sisa 17.982 m³ (Pengurangan 468 m³)',
      status: 'UPDATED',
      tone: 'cyan',
    }),
  ];

  const yuni = op('OP-001');
  const nazwa = op('OP-002');
  const risfiatul = op('OP-003');
  const ibnu = op('OP-004');

  const fatigueByOperator: Record<string, FatigueResult> = {
    [yuni.id]: {
      operatorId: yuni.id,
      operatorName: yuni.name,
      status: 'FIT',
      method: 'PVT',
      avgMs: 274,
      lapses: 0,
      falseStarts: 0,
      baselineMs: yuni.baselineMs,
      timestamp: iso(38),
    },
    [nazwa.id]: {
      operatorId: nazwa.id,
      operatorName: nazwa.name,
      status: 'FIT',
      method: 'Biometric',
      spo2: 97,
      hr: 80,
      hrv: 44,
      timestamp: iso(84),
    },
    [risfiatul.id]: {
      operatorId: risfiatul.id,
      operatorName: risfiatul.name,
      status: 'RETEST',
      method: 'Biometric',
      spo2: 95,
      hr: 94,
      hrv: 24,
      timestamp: iso(128),
    },
    [ibnu.id]: {
      operatorId: ibnu.id,
      operatorName: ibnu.name,
      status: 'UNFIT',
      method: 'PVT',
      avgMs: 548,
      lapses: 2,
      falseStarts: 0,
      baselineMs: ibnu.baselineMs,
      timestamp: iso(170),
    },
  };

  return {
    logs: sortLogsDesc(logs),
    fatigueByOperator,
    fleet: {
      'DT-017': { door: 'CLOSED', lastEventAt: iso(52) },
      'DT-100': { door: 'CLOSED', lastEventAt: iso(110) },
    },
    pairing: {
      activeTruck: null,
      fillCount: 0,
      status: 'IDLE',
      completedAt: null,
      startedAt: null,
    },
    stockpile: {
      initialVolume: INITIAL_STOCKPILE_VOLUME,
      currentVolume: INITIAL_STOCKPILE_VOLUME,
      lastScanAt: iso(12),
      scanCount: 1,
      cutPercent: 0,
    },
  };
}

/* ------------------------------------------------------------------ */
/*  Hardware adapter + automatic connectivity (online/offline)         */
/* ------------------------------------------------------------------ */

let adapterInstance: HardwareDataAdapter | null = null;
function getAdapter(): HardwareDataAdapter {
  if (!adapterInstance) adapterInstance = createHardwareAdapter(DATA_MODE);
  return adapterInstance;
}

const STORAGE_KEY = 'halcom-command-suite-v1';
const SYNC_DELAY_MS = 900;

/** Timer for automatic batch sync once the network comes back online. */
let syncTimer: ReturnType<typeof setTimeout> | null = null;
function clearSyncTimer() {
  if (syncTimer !== null) {
    clearTimeout(syncTimer);
    syncTimer = null;
  }
}

let refreshInFlight = false;
let connectivityStarted = false;
let connectivityPoll: ReturnType<typeof setInterval> | null = null;

function browserOnline(): boolean {
  return typeof navigator === 'undefined' ? true : navigator.onLine;
}

function payloadFromLog(log: LogEntry): HardwarePayload {
  const fallbackVariant: HardwareVariant =
    log.module === 'UC1' ? '1A' : log.module === 'UC2' ? '2B' : log.module === 'UC3' ? '3B' : '4A';
  return {
    eventId: log.id,
    module: log.module,
    variant: fallbackVariant,
    timestamp: log.timestamp,
    isOfflineSynced: false,
    data: { unit: log.unit, status: log.status, detail: log.detail },
  };
}

function uc3Data(
  variant: PairingMode,
  truckId: TruckId,
  spec: TruckSpec,
  bucketCount: number,
  startedAt: string,
): Record<string, unknown> {
  const base = {
    excavatorId: 'EX-01',
    loadingSide: spec.side === 'Kiri' ? 'LEFT' : 'RIGHT',
    truckCode: truckId,
    bucketCount,
    targetBuckets: spec.target,
    capacityProfile: spec.capacityClass,
    status: pairingStatusFor(bucketCount, spec.target),
    startedAt,
  };
  if (variant === '3A') {
    return { ...base, existingRfidId: `RFID-${truckId.replace('-', '')}` };
  }
  return { ...base, ocrConfidence: 0.98 };
}

/* ------------------------------------------------------------------ */
/*  Store                                                              */
/* ------------------------------------------------------------------ */

type PersistedDemoState = Pick<
  DemoState,
  | 'activeModule'
  | 'theme'
  | 'sidebarCollapsed'
  | 'offlineQueue'
  | 'logs'
  | 'fatigueByOperator'
  | 'tailgateMode'
  | 'fleet'
  | 'pairingMode'
  | 'pairing'
  | 'stockpileMode'
  | 'stockpile'
  | 'lastPayload'
  | 'payloadHistory'
>;

export const useDemoStore = create<DemoState>()(
  persist(
    (set, get) => {
      const seed = createSeed();

      const remember = (payload: HardwarePayload) => {
        set((s) => ({
          lastPayload: payload,
          payloadHistory: [payload, ...s.payloadHistory].slice(0, 20),
        }));
      };

      return {
        activeModule: 'dashboard',
        demoEpoch: 0,
        setActiveModule: (activeModule) => set({ activeModule }),

        /* ---------------- theme & shell prefs ---------------- */
        theme: 'dark',
        setTheme: (theme) => set({ theme }),
        toggleTheme: () => set((s) => ({ theme: s.theme === 'dark' ? 'light' : 'dark' })),
        sidebarCollapsed: false,
        toggleSidebar: () => set((s) => ({ sidebarCollapsed: !s.sidebarCollapsed })),

        /* ---------------- automatic connectivity ---------------- */
        isOffline: !browserOnline(),
        isSyncing: false,
        offlineQueue: [],
        logs: seed.logs,
        lastPayload: null,
        payloadHistory: [],

        refreshConnectivity: async () => {
          if (!browserOnline()) {
            clearSyncTimer();
            const state = get();
            if (!state.isOffline || state.isSyncing) set({ isOffline: true, isSyncing: false });
            return;
          }

          let reachable = true;
          if (DATA_MODE !== 'demo') {
            if (refreshInFlight) return;
            refreshInFlight = true;
            try {
              reachable = await getAdapter().healthCheck();
            } catch {
              reachable = false;
            } finally {
              refreshInFlight = false;
            }
            // Network may have dropped while the probe was in flight.
            if (!browserOnline()) reachable = false;
          }

          if (!reachable) {
            clearSyncTimer();
            const state = get();
            if (!state.isOffline || state.isSyncing) set({ isOffline: true, isSyncing: false });
            return;
          }

          const state = get();
          if (!state.isOffline) return;

          clearSyncTimer();
          if (state.offlineQueue.length === 0) {
            set({ isOffline: false, isSyncing: false });
            return;
          }

          // Back online with pending packets → short SYNCING state, then automatic batch sync.
          set({ isOffline: false, isSyncing: true });
          syncTimer = setTimeout(() => {
            syncTimer = null;
            if (!get().isOffline) get().syncOfflineQueue();
          }, SYNC_DELAY_MS);
        },

        syncOfflineQueue: () => {
          clearSyncTimer();
          const { offlineQueue } = get();
          if (offlineQueue.length === 0) {
            set({ isSyncing: false });
            return;
          }
          set({ isSyncing: true });
          const adapter = getAdapter();
          void Promise.all(
            offlineQueue.map(async (item) => {
              const source = item.payload ?? payloadFromLog(item);
              const payload: HardwarePayload = { ...source, isOfflineSynced: true };
              let ok = false;
              try {
                ok = await adapter.send(payload);
              } catch {
                ok = false;
              }
              return { item, payload, ok };
            }),
          ).then((results) => {
            const succeeded = results
              .filter((r) => r.ok)
              .map(({ item, payload }) => ({ ...item, payload, syncedFromOffline: true }));
            const failed = results.filter((r) => !r.ok).map(({ item, payload }) => ({ ...item, payload }));
            set((s) => ({
              logs: sortLogsDesc([...succeeded, ...s.logs]),
              offlineQueue: failed,
              isSyncing: false,
            }));
          });
        },

        addLog: (entry, payload) => {
          const full: LogEntry = { ...makeLog(entry), payload };
          if (payload) remember(payload);

          if (get().isOffline) {
            set((s) => ({ offlineQueue: [full, ...s.offlineQueue] }));
            return;
          }
          if (DATA_MODE === 'demo' || !payload) {
            set((s) => ({ logs: [full, ...s.logs] }));
            return;
          }

          const adapter = getAdapter();
          void adapter
            .send(payload)
            .then((ok) => {
              if (ok) {
                set((s) => ({ logs: sortLogsDesc([full, ...s.logs]) }));
              } else {
                set((s) => ({ offlineQueue: [full, ...s.offlineQueue] }));
              }
            })
            .catch(() => {
              set((s) => ({ offlineQueue: [full, ...s.offlineQueue] }));
            });
        },

        /* ---------------- UC1 ---------------- */
        operators: OPERATORS,
        fatigueByOperator: seed.fatigueByOperator,

        recordFatigue: (result) => {
          const timestamp = new Date().toISOString();
          const full: FatigueResult = { ...result, timestamp };
          const label =
            full.status === 'FIT'
              ? 'FIT'
              : full.status === 'RETEST'
                ? 'ISTIRAHAT (RETEST)'
                : 'UNFIT';
          const detail =
            full.method === 'PVT'
              ? `PVT 5 stimulus — rata-rata ${full.avgMs} ms (baseline ${full.baselineMs} ms), ${full.lapses} lapse, ${full.falseStarts} false start · ${label}`
              : `Biometric — SpO2 ${full.spo2}%, HR ${full.hr} bpm, HRV ${full.hrv} ms · ${label}`;

          const operator = OPERATORS.find((o) => o.id === full.operatorId);
          const shift = operator?.shift ?? 'Shift A · Pagi';
          const variant: HardwareVariant = full.method === 'PVT' ? '1A' : '1B';
          const data: Record<string, unknown> =
            full.method === 'PVT'
              ? {
                  operatorId: full.operatorId,
                  shift,
                  avgReactionMs: full.avgMs ?? 0,
                  lapses: full.lapses ?? 0,
                  falseStarts: full.falseStarts ?? 0,
                  status: full.status,
                }
              : {
                  operatorId: full.operatorId,
                  shift,
                  spo2Pct: full.spo2 ?? 0,
                  heartRateBpm: full.hr ?? 0,
                  hrvScore: full.hrv ?? 0,
                  pupilReflex: full.pupilReflex ?? null,
                  sqiValid: full.sqiValid ?? true,
                  status: full.status,
                };
          const payload = makePayload('UC1', variant, data, timestamp);

          set((s) => ({
            fatigueByOperator: { ...s.fatigueByOperator, [full.operatorId]: full },
          }));
          get().addLog(
            {
              timestamp,
              module: 'UC1',
              moduleLabel: MODULE_META.UC1.name,
              unit: full.operatorName,
              detail,
              status: full.status,
              tone: TONE_BY_STATUS[full.status],
            },
            payload,
          );
        },

        /* ---------------- UC2 ---------------- */
        tailgateMode: '2B',
        fleet: seed.fleet,
        setTailgateMode: (tailgateMode) => set({ tailgateMode }),

        triggerDoor: (fleetId, door) => {
          const timestamp = new Date().toISOString();
          const mode = get().tailgateMode;
          const buzzerActive = door === 'OPEN';
          const km = FLEET_GATE_KM[fleetId];
          const data: Record<string, unknown> =
            mode === '2A'
              ? {
                  truckCode: fleetId,
                  sensorType: 'RFID_GATE',
                  gateLocation: km,
                  tailgateState: door,
                  buzzerActive,
                }
              : {
                  truckCode: fleetId,
                  sensorType: 'PROXIMITY_24V',
                  speedKmh: FLEET_SPEED_KMH[fleetId],
                  tailgateState: door,
                  gps: FLEET_GPS[fleetId],
                  buzzerActive,
                };
          const payload = makePayload('UC2', mode, data, timestamp);
          const detail =
            door === 'OPEN'
              ? `${fleetId} — TERBUKA (OPEN) · ${mode} · ${km} · buzzer menyala`
              : `${fleetId} — TERTUTUP (CLOSED) · ${km} · buzzer mati`;

          set((s) => ({
            fleet: {
              ...s.fleet,
              [fleetId]: { door, lastEventAt: timestamp },
            },
          }));
          get().addLog(
            {
              timestamp,
              module: 'UC2',
              moduleLabel: MODULE_META.UC2.name,
              unit: fleetId,
              detail,
              status: door,
              tone: door === 'OPEN' ? 'rose' : 'emerald',
            },
            payload,
          );
        },

        /* ---------------- UC3 ---------------- */
        pairingMode: '3B',
        setPairingMode: (pairingMode) => set({ pairingMode }),
        pairing: seed.pairing,

        lockTruck: (truckId) => {
          const { pairing, pairingMode } = get();
          if (pairing.activeTruck === truckId) {
            if (pairing.status === 'IDLE') {
              const startedAt = pairing.startedAt ?? new Date().toISOString();
              set({ pairing: { ...pairing, status: 'LOADING', startedAt } });
            }
            return;
          }
          const timestamp = new Date().toISOString();
          const spec = TRUCKS[truckId];
          const nextPairing: PairingState = {
            activeTruck: truckId,
            fillCount: 0,
            status: 'LOADING',
            completedAt: null,
            startedAt: timestamp,
          };
          const payload = makePayload('UC3', pairingMode, uc3Data(pairingMode, truckId, spec, 0, timestamp), timestamp);
          set({ pairing: nextPairing });
          remember(payload);
        },

        addBucket: () => {
          const { pairing, logs, pairingMode } = get();
          const truckId = pairing.activeTruck;
          if (!truckId || pairing.status === 'COMPLETE') return;
          const spec = TRUCKS[truckId];
          const timestamp = new Date().toISOString();
          const startedAt = pairing.startedAt ?? timestamp;
          const next = Math.min(pairing.fillCount + 1, spec.target);

          if (next >= spec.target) {
            const completedAt = timestamp;
            set({
              pairing: {
                activeTruck: truckId,
                fillCount: spec.target,
                status: 'COMPLETE',
                completedAt,
                startedAt,
              },
            });
            // Guard: never double-record the same finished session.
            const alreadyLogged = logs.some(
              (l) =>
                l.module === 'UC3' &&
                l.unit === truckId &&
                l.status === 'SESUAI' &&
                l.timestamp === completedAt,
            );
            if (!alreadyLogged) {
              const payload = makePayload(
                'UC3',
                pairingMode,
                uc3Data(pairingMode, truckId, spec, spec.target, startedAt),
                completedAt,
              );
              get().addLog(
                {
                  timestamp: completedAt,
                  module: 'UC3',
                  moduleLabel: MODULE_META.UC3.name,
                  unit: truckId,
                  detail: `Ritase valid ${spec.target}/${spec.target} bucket · ${spec.capacityClass} · ${spec.payloadTons} ton · SESUAI`,
                  status: 'SESUAI',
                  tone: 'emerald',
                },
                payload,
              );
            }
            return;
          }

          const payload = makePayload('UC3', pairingMode, uc3Data(pairingMode, truckId, spec, next, startedAt), timestamp);
          set((s) => ({
            pairing: { ...pairing, fillCount: next, status: 'LOADING', startedAt },
            lastPayload: payload,
            payloadHistory: [payload, ...s.payloadHistory].slice(0, 20),
          }));
        },

        resetLoading: () =>
          set({
            pairing: {
              activeTruck: null,
              fillCount: 0,
              status: 'IDLE',
              completedAt: null,
              startedAt: null,
            },
          }),

        /* ---------------- UC4 ---------------- */
        stockpileMode: '4A',
        setStockpileMode: (stockpileMode) => set({ stockpileMode }),
        stockpile: seed.stockpile,

        saveStockpileScan: (remainingVolume, excavatedVolume, cutPercent) => {
          const timestamp = new Date().toISOString();
          const remaining = Math.max(0, Math.round(remainingVolume));
          const excavated = Math.max(0, Math.round(excavatedVolume));
          const pct = Math.round(cutPercent);
          const unit = 'Stockpile A';
          const mode = get().stockpileMode;
          const payload = makePayload(
            'UC4',
            mode,
            {
              siteZone: unit,
              scanMode: mode === '4A' ? 'FIXED_LIDAR' : 'MOBILE_SLAM',
              initialVolumeM3: INITIAL_STOCKPILE_VOLUME,
              remainingVolumeM3: remaining,
              cutVolumeM3: excavated,
              cutPercent: pct,
            },
            timestamp,
          );
          set((s) => ({
            stockpile: {
              initialVolume: INITIAL_STOCKPILE_VOLUME,
              currentVolume: remaining,
              lastScanAt: timestamp,
              scanCount: s.stockpile.scanCount + 1,
              cutPercent: pct,
            },
          }));
          get().addLog(
            {
              timestamp,
              module: 'UC4',
              moduleLabel: MODULE_META.UC4.name,
              unit,
              detail: `Scan ${mode} tersimpan — Volume Sisa ${remaining.toLocaleString('id-ID')} m³ · Pengurangan ${excavated.toLocaleString('id-ID')} m³ (${pct}%)`,
              status: 'UPDATED',
              tone: 'cyan',
            },
            payload,
          );
        },

        /* ---------------- utilities ---------------- */
        resetDemo: () => {
          clearSyncTimer();
          const fresh = createSeed();
          set((s) => ({
            ...fresh,
            activeModule: 'dashboard',
            isOffline: !browserOnline(),
            isSyncing: false,
            offlineQueue: [],
            lastPayload: null,
            payloadHistory: [],
            tailgateMode: '2B',
            pairingMode: '3B',
            stockpileMode: '4A',
            demoEpoch: s.demoEpoch + 1,
          }));
          void get().refreshConnectivity();
        },
      };
    },
    {
      name: STORAGE_KEY,
      version: 3,
      partialize: (state): PersistedDemoState => ({
        activeModule: state.activeModule,
        theme: state.theme,
        sidebarCollapsed: state.sidebarCollapsed,
        offlineQueue: state.offlineQueue,
        logs: state.logs,
        fatigueByOperator: state.fatigueByOperator,
        tailgateMode: state.tailgateMode,
        fleet: state.fleet,
        pairingMode: state.pairingMode,
        pairing: state.pairing,
        stockpileMode: state.stockpileMode,
        stockpile: state.stockpile,
        lastPayload: state.lastPayload,
        payloadHistory: state.payloadHistory,
      }),
      migrate: (persistedState) => {
        const p = (persistedState ?? {}) as Partial<PersistedDemoState> & {
          isOffline?: boolean;
          pairing?: Partial<PairingState>;
        };
        const migrateLog = (log: LogEntry): LogEntry => {
          let status = log.status as string;
          if (status === 'NEED REST') status = 'RETEST';
          if (status === 'COMPLETED') status = 'SESUAI';
          let detail = log.detail;
          detail = detail
            .replace(/NEED REST/g, 'RETEST')
            .replace(/READY TO HAUL/g, 'SESUAI')
            .replace(/Synced from Offline/g, 'Synced Offline');
          return {
            ...log,
            unit: modernizeOperatorName(log.unit),
            status: status as LogStatus,
            detail,
          };
        };
        const logs = (p.logs ?? []).map(migrateLog);
        const offlineQueue = p.offlineQueue?.map(migrateLog);
        let fatigueByOperator: Record<string, FatigueResult> | undefined;
        if (p.fatigueByOperator) {
          fatigueByOperator = {};
          for (const [id, result] of Object.entries(p.fatigueByOperator)) {
            fatigueByOperator[id] = {
              ...result,
              operatorName: modernizeOperatorName(result.operatorName),
            };
          }
        }
        delete p.isOffline;
        return {
          ...p,
          logs,
          ...(offlineQueue !== undefined ? { offlineQueue } : {}),
          ...(fatigueByOperator !== undefined ? { fatigueByOperator } : {}),
          pairingMode: p.pairingMode ?? '3B',
          pairing: {
            activeTruck: p.pairing?.activeTruck ?? null,
            fillCount: p.pairing?.fillCount ?? 0,
            status: p.pairing?.status ?? 'IDLE',
            completedAt: p.pairing?.completedAt ?? null,
            startedAt: p.pairing?.startedAt ?? null,
          },
          stockpileMode: p.stockpileMode ?? '4A',
          lastPayload: p.lastPayload ?? null,
          payloadHistory: p.payloadHistory ?? [],
        } as PersistedDemoState;
      },
    },
  ),
);

/* ------------------------------------------------------------------ */
/*  Automatic online/offline listeners + reachability polling          */
/* ------------------------------------------------------------------ */

export function initHardwareConnectivity(): void {
  if (connectivityStarted || typeof window === 'undefined') return;
  connectivityStarted = true;

  window.addEventListener('online', () => {
    void useDemoStore.getState().refreshConnectivity();
  });
  window.addEventListener('offline', () => {
    clearSyncTimer();
    useDemoStore.setState({ isOffline: true, isSyncing: false });
  });

  if (DATA_MODE === 'rest') {
    connectivityPoll = setInterval(() => {
      void useDemoStore.getState().refreshConnectivity();
    }, 15_000);
  } else if (DATA_MODE === 'mqtt') {
    const adapter = getAdapter();
    if (adapter instanceof MqttAdapter) {
      adapter.onStatusChange = () => {
        void useDemoStore.getState().refreshConnectivity();
      };
    }
    connectivityPoll = setInterval(() => {
      void useDemoStore.getState().refreshConnectivity();
    }, 4_000);
  }

  void useDemoStore.getState().refreshConnectivity();
}

export function disposeHardwareConnectivity(): void {
  if (connectivityPoll !== null) {
    clearInterval(connectivityPoll);
    connectivityPoll = null;
  }
  adapterInstance?.dispose?.();
  adapterInstance = null;
  connectivityStarted = false;
}

/* ------------------------------------------------------------------ */
/*  Cross-tab real-time sync via localStorage storage events           */
/* ------------------------------------------------------------------ */

let crossTabInstance: { storageKey: string; handler: (event: StorageEvent) => void } | null = null;

/**
 * Keeps every open tab in sync with the persisted Zustand store.
 * Returns a cleanup function that removes exactly the listener it added.
 */
export function initCrossTabSync(): () => void {
  if (typeof window === 'undefined') return () => undefined;

  // Never attach a duplicate listener (e.g. React StrictMode double-mount).
  if (crossTabInstance) {
    window.removeEventListener('storage', crossTabInstance.handler);
    crossTabInstance = null;
  }

  const handler = (event: StorageEvent) => {
    if (event.key !== STORAGE_KEY) return;
    if (event.storageArea && event.storageArea !== window.localStorage) return;
    // Zustand's own rehydrate avoids manual JSON parsing and version mismatches.
    try {
      void useDemoStore.persist.rehydrate().catch(() => undefined);
    } catch {
      /* malformed payload or storage unavailable — keep local state */
    }
  };

  crossTabInstance = { storageKey: STORAGE_KEY, handler };
  window.addEventListener('storage', handler);

  return () => {
    if (crossTabInstance?.handler === handler) {
      window.removeEventListener('storage', handler);
      crossTabInstance = null;
    }
  };
}
