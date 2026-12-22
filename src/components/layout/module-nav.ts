import {
  HeartPulse,
  LayoutDashboard,
  Mountain,
  ScanLine,
  ShieldAlert,
  type LucideIcon,
} from 'lucide-react';

import type { ModuleId } from '@/store/useDemoStore';

export interface ModuleNavItem {
  id: ModuleId;
  /** Sidebar label */
  label: string;
  /** Breadcrumb / topbar label */
  crumb: string;
  /** Short supporting line */
  sub: string;
  code: string;
  icon: LucideIcon;
  keywords: string;
}

export const MODULE_NAV: ModuleNavItem[] = [
  {
    id: 'dashboard',
    label: 'Dashboard Terpusat',
    crumb: 'Dashboard Terpusat',
    sub: 'Ringkasan Lintas Modul',
    code: 'OV',
    icon: LayoutDashboard,
    keywords: 'dashboard terpusat overview ringkasan kpi log aktivitas ekspor csv reset',
  },
  {
    id: 'uc1',
    label: 'UC 1 · Kesiapan Kerja',
    crumb: 'UC 1 · Kesiapan Kerja',
    sub: 'Uji Kesiapan Operator',
    code: '01',
    icon: HeartPulse,
    keywords: 'kesiapan kerja pre-fatigue pvt biomedis operator rfid hrv spo2',
  },
  {
    id: 'uc2',
    label: 'UC 2 · Pintu Belakang',
    crumb: 'UC 2 · Pintu Belakang',
    sub: 'Pemantauan Pintu & Alarm',
    code: '02',
    icon: ShieldAlert,
    keywords: 'pintu belakang truk open tailgate armada hauling buzzer offline queue emulator dt-017 dt-100',
  },
  {
    id: 'uc3',
    label: 'UC 3 · Bucket Counting',
    crumb: 'UC 3 · Bucket Counting',
    sub: 'Validasi Pairing Truk',
    code: '03',
    icon: ScanLine,
    keywords: 'bucket counting pairing truk webcam loading ritase t-01 t-02 cabin display ai ocr rfid',
  },
  {
    id: 'uc4',
    label: 'UC 4 · Volume Stockpile',
    crumb: 'UC 4 · Volume Stockpile',
    sub: 'Pemetaan 3D LiDAR',
    code: '04',
    icon: Mountain,
    keywords: 'volume stockpile 3d lidar fixed mobile slam heatmap point cloud simulasi scan',
  },
];

export const MODULE_NAV_BY_ID: Record<ModuleId, ModuleNavItem> = MODULE_NAV.reduce(
  (acc, item) => {
    acc[item.id] = item;
    return acc;
  },
  {} as Record<ModuleId, ModuleNavItem>,
);
