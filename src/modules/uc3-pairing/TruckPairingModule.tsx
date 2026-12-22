import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { Html5Qrcode, Html5QrcodeSupportedFormats } from 'html5-qrcode';
import {
  Bug,
  Camera,
  CameraOff,
  CheckCircle2,
  Crosshair,
  Database,
  Keyboard,
  Loader2,
  Lock,
  Monitor,
  Plus,
  RefreshCw,
  RotateCcw,
  ScanLine,
  ShieldCheck,
  Truck,
} from 'lucide-react';

import { ModuleHeader } from '@/components/layout/ModuleHeader';
import { TONE_BADGE_CLASS, TONE_GLOW_CLASS, ToneBadge } from '@/components/layout/StatusBadge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Switch } from '@/components/ui/switch';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { cn, formatTime } from '@/lib/utils';
import {
  normalizeTruckLabel,
  recognizeTruckLabelFromVideo,
  recognizeTruckLabelFromVideoWithDebug,
  type TruckLabelDebug,
  type TruckLabelDetection,
} from '@/utils/truckLabelOcr';
import {
  TRUCKS,
  useDemoStore,
  type PairingMode,
  type PairingState,
  type TruckId,
} from '@/store/useDemoStore';

/* ------------------------------------------------------------------ */
/*  Constants & helpers                                                */
/* ------------------------------------------------------------------ */

const SCANNER_ID = 'uc3-scanner';
/** Anti-flicker guard: minimum gap between accepted camera detections. */
const DEBOUNCE_MS = 1500;
/** Local label OCR cadence and consecutive-frame confirmation. */
const OCR_INTERVAL_MS = 180;
const OCR_CONFIRM_FRAMES = 2;

/** Serializes camera teardown vs. next mount so getUserMedia never overlaps an old stream. */
let cameraReleaseQueue: Promise<void> = Promise.resolve();

function releaseCamera(scanner: Html5Qrcode, stop: boolean): void {
  cameraReleaseQueue = cameraReleaseQueue
    .then(async () => {
      if (stop) {
        try {
          await scanner.stop();
        } catch {
          /* scanner was not running */
        }
      }
      try {
        scanner.clear();
      } catch {
        /* host already gone */
      }
    })
    .catch(() => undefined);
}

type CamState = 'starting' | 'active' | 'error';

interface CamLast {
  truckId: TruckId;
  raw: string;
  method: 'qr' | 'ocr';
  at: number;
}

interface OcrDebugSnapshot {
  detection: TruckLabelDetection | null;
  debug: TruckLabelDebug;
  at: number;
}

/** Accepts QR/JSON payloads and OCR-looking variants ("TO1", "T-O1", "T 01", "T-0I"). */
function parseTruckCode(raw: string): TruckId | null {
  return normalizeTruckLabel(raw);
}

function friendlyCameraError(err: unknown): string {
  const text = err instanceof Error ? err.message : String(err ?? '');
  if (/NotAllowed|Permission|denied/i.test(text)) {
    return 'Izin kamera ditolak. Aktifkan izin kamera di address bar browser, lalu coba lagi.';
  }
  if (/NotFound|DevicesNotFound|no camera|Requested device not found/i.test(text)) {
    return 'Kamera tidak terdeteksi di perangkat ini. Gunakan tombol manual atau hotkey 1 / 2.';
  }
  if (/NotReadable|TrackStart|in use|Could not start|Starting video failed/i.test(text)) {
    return 'Kamera sedang dipakai aplikasi lain. Tutup aplikasi tersebut lalu coba lagi.';
  }
  return 'Kamera tidak dapat diakses. Kontrol manual dan hotkey tetap bekerja penuh.';
}

function Kbd({ children }: { children: ReactNode }) {
  return (
    <kbd className="inline-flex h-5 min-w-[22px] items-center justify-center rounded border border-input bg-muted px-1.5 font-mono text-[10px] font-semibold text-foreground shadow-[0_1px_0_0_rgba(161,161,170,0.25)]">
      {children}
    </kbd>
  );
}

/* ------------------------------------------------------------------ */
/*  Double-sided loading diagram (SVG, zero external assets)           */
/* ------------------------------------------------------------------ */

function LoadingDiagram({ pairing }: { pairing: PairingState }) {
  const { activeTruck, status, fillCount } = pairing;
  const complete = status === 'COMPLETE';

  // Boom angle: negative = swing to the left (T-01), positive = swing to the right (T-02).
  const angle = activeTruck === 'T-01' ? -52 : activeTruck === 'T-02' ? 52 : 0;
  const rad = (angle * Math.PI) / 180;
  const bucketX = 400 + 12 * Math.cos(rad) + 112 * Math.sin(rad);
  const bucketY = 186 + 12 * Math.sin(rad) - 112 * Math.cos(rad);

  const leftActive = activeTruck === 'T-01';
  const rightActive = activeTruck === 'T-02';
  const leftStroke = leftActive ? (complete ? '#34d399' : '#e4e4e7') : '#52525b';
  const rightStroke = rightActive ? (complete ? '#34d399' : '#e4e4e7') : '#52525b';
  const leftFill = leftActive ? (complete ? 'rgba(16,185,129,0.20)' : 'rgba(228,228,231,0.16)') : 'rgba(24,24,27,0.92)';
  const rightFill = rightActive ? (complete ? 'rgba(16,185,129,0.20)' : 'rgba(228,228,231,0.16)') : 'rgba(24,24,27,0.92)';
  const activeStroke = complete ? '#34d399' : '#e4e4e7';

  return (
    <div className="panel-inset theme-dark relative overflow-hidden">
      <svg
        viewBox="0 0 800 256"
        className="h-auto w-full"
        role="img"
        aria-label={`Diagram double-sided loading. Ekskavator di tengah. Truk terkunci: ${
          activeTruck ?? 'belum ada'
        }, progres ${fillCount} dari ${activeTruck ? TRUCKS[activeTruck].target : 0}.`}
      >
        <defs>
          <pattern id="uc3-grid" width="25" height="25" patternUnits="userSpaceOnUse">
            <path d="M 25 0 L 0 0 0 25" fill="none" stroke="#27272a" strokeWidth="0.6" />
          </pattern>
          <linearGradient id="uc3-ground" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#18181b" />
            <stop offset="100%" stopColor="#09090b" />
          </linearGradient>
          <linearGradient id="uc3-truck" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#27272a" />
            <stop offset="100%" stopColor="#111113" />
          </linearGradient>
          <linearGradient id="uc3-boom" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#fcd34d" />
            <stop offset="100%" stopColor="#f59e0b" />
          </linearGradient>
          <filter id="uc3-glow" x="-40%" y="-40%" width="180%" height="180%">
            <feGaussianBlur stdDeviation="5" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>

        {/* backdrop + grid + haul road */}
        <rect width="800" height="256" fill="#09090b" />
        <rect width="800" height="256" fill="url(#uc3-grid)" opacity="0.65" />
        <rect y="212" width="800" height="44" fill="url(#uc3-ground)" />
        <line x1="0" y1="212" x2="800" y2="212" stroke="#3f3f46" strokeWidth="1.5" />
        <line
          x1="16"
          y1="236"
          x2="784"
          y2="236"
          stroke="#3f3f46"
          strokeWidth="2"
          strokeDasharray="18 14"
          opacity="0.7"
        />

        {/* zone captions */}
        <text x="150" y="28" textAnchor="middle" fontSize="10" fontWeight="700" letterSpacing="2" fill={leftActive ? activeStroke : '#a1a1aa'}>
          SISI KIRI · TRUCK 1
        </text>
        <text x="150" y="44" textAnchor="middle" fontSize="9" fill="#71717a">
          T-01 · Kapasitas Sedang · Target 5x
        </text>
        <text x="400" y="28" textAnchor="middle" fontSize="10" fontWeight="700" letterSpacing="2" fill="#d4d4d8">
          ZONA EKSKAVATOR
        </text>
        <text x="400" y="44" textAnchor="middle" fontSize="9" fill="#71717a">
          Double-Sided Loading · EX-01
        </text>
        <text x="650" y="28" textAnchor="middle" fontSize="10" fontWeight="700" letterSpacing="2" fill={rightActive ? activeStroke : '#a1a1aa'}>
          SISI KANAN · TRUCK 2
        </text>
        <text x="650" y="44" textAnchor="middle" fontSize="9" fill="#71717a">
          T-02 · Kapasitas Besar · Target 7x
        </text>

        {/* center guide line */}
        <line x1="400" y1="58" x2="400" y2="70" stroke="#3f3f46" strokeWidth="1" strokeDasharray="3 3" />
        <circle cx="400" cy="190" r="118" fill="none" stroke="#27272a" strokeWidth="1" strokeDasharray="4 8" opacity="0.8" />

        {/* ---------------- LEFT TRUCK (T-01) ---------------- */}
        <g>
          {leftActive ? (
            <rect x="34" y="106" width="206" height="112" rx="16" fill="none" stroke={activeStroke} strokeWidth="7" opacity="0.22" filter="url(#uc3-glow)" className="animate-pulse" />
          ) : null}
          <ellipse cx="162" cy="223" rx="118" ry="7" fill="#000" opacity="0.45" />
          {/* dump tray */}
          <path d="M54 122 Q54 112 64 112 L212 112 Q222 112 222 122 L216 190 L60 190 Z" fill={leftFill} stroke={leftStroke} strokeWidth="2" />
          <path d="M62 124 L212 124" stroke={leftStroke} strokeWidth="1" opacity="0.45" />
          <path d="M78 112 L72 190 M104 112 L98 190 M130 112 L124 190 M156 112 L150 190 M182 112 L176 190" stroke="#3f3f46" strokeWidth="1" opacity="0.5" />
          {/* label plate */}
          <rect x="74" y="130" width="128" height="46" rx="7" fill="#09090b" stroke={leftActive ? activeStroke : '#52525b'} strokeWidth="1.6" />
          <text x="138" y="155" textAnchor="middle" fontFamily="ui-monospace, Consolas, monospace" fontSize="27" fontWeight="800" fill={leftActive ? (complete ? '#6ee7b7' : '#f4f4f5') : '#d4d4d8'}>
            T-01
          </text>
          <text x="138" y="169" textAnchor="middle" fontSize="7.5" fontWeight="600" letterSpacing="1.2" fill="#a1a1aa">
            KAPASITAS SEDANG · 5x
          </text>
          {/* cab */}
          <path d="M226 204 L226 164 Q226 152 238 149 L262 143 Q280 143 283 162 L286 198 Q286 206 278 206 L232 206 Q226 206 226 204 Z" fill="url(#uc3-truck)" stroke={leftStroke} strokeWidth="2" />
          <path d="M240 158 L262 153 L264 172 L236 172 Z" fill="#3f3f46" opacity="0.35" stroke="#d4d4d8" strokeWidth="1" />
          <rect x="278" y="190" width="8" height="14" rx="2" fill="#fbbf24" />
          {/* wheels */}
          {[92, 160, 250].map((cx) => (
            <g key={cx}>
              <circle cx={cx} cy={218} r="19" fill="#111113" stroke="#71717a" strokeWidth="5" />
              <circle cx={cx} cy={218} r="6.5" fill="#3f3f46" stroke="#a1a1aa" strokeWidth="1.5" />
            </g>
          ))}
          {leftActive ? (
            <rect x="42" y="96" width="190" height="130" rx="14" fill="none" stroke={activeStroke} strokeWidth="1.8" strokeDasharray="9 6" className="animate-pulse" />
          ) : null}
          {leftActive ? (
            <g>
              <rect x="42" y="72" width="112" height="20" rx="5" fill={complete ? '#065f46' : '#27272a'} stroke={activeStroke} strokeWidth="1" />
              <text x="98" y="86" textAnchor="middle" fontSize="9" fontWeight="700" letterSpacing="1.4" fill={complete ? '#a7f3d0' : '#fafafa'}>
                {complete ? 'LOCK · SELESAI' : 'AI ZONE · LOCKED'}
              </text>
            </g>
          ) : null}
        </g>

        {/* ---------------- RIGHT TRUCK (T-02) ---------------- */}
        <g>
          {rightActive ? (
            <rect x="560" y="106" width="206" height="112" rx="16" fill="none" stroke={activeStroke} strokeWidth="7" opacity="0.22" filter="url(#uc3-glow)" className="animate-pulse" />
          ) : null}
          <ellipse cx="638" cy="223" rx="118" ry="7" fill="#000" opacity="0.45" />
          {/* dump tray */}
          <path d="M746 122 Q746 112 736 112 L588 112 Q578 112 578 122 L584 190 L740 190 Z" fill={rightFill} stroke={rightStroke} strokeWidth="2" />
          <path d="M738 124 L588 124" stroke={rightStroke} strokeWidth="1" opacity="0.45" />
          <path d="M722 112 L728 190 M696 112 L702 190 M670 112 L676 190 M644 112 L650 190 M618 112 L624 190" stroke="#3f3f46" strokeWidth="1" opacity="0.5" />
          {/* label plate */}
          <rect x="598" y="130" width="128" height="46" rx="7" fill="#09090b" stroke={rightActive ? activeStroke : '#52525b'} strokeWidth="1.6" />
          <text x="662" y="155" textAnchor="middle" fontFamily="ui-monospace, Consolas, monospace" fontSize="27" fontWeight="800" fill={rightActive ? (complete ? '#6ee7b7' : '#f4f4f5') : '#d4d4d8'}>
            T-02
          </text>
          <text x="662" y="169" textAnchor="middle" fontSize="7.5" fontWeight="600" letterSpacing="1.2" fill="#a1a1aa">
            KAPASITAS BESAR · 7x
          </text>
          {/* cab */}
          <path d="M574 204 L574 164 Q574 152 562 149 L538 143 Q520 143 517 162 L514 198 Q514 206 522 206 L568 206 Q574 206 574 204 Z" fill="url(#uc3-truck)" stroke={rightStroke} strokeWidth="2" />
          <path d="M560 158 L538 153 L536 172 L564 172 Z" fill="#3f3f46" opacity="0.35" stroke="#d4d4d8" strokeWidth="1" />
          <rect x="514" y="190" width="8" height="14" rx="2" fill="#fbbf24" />
          {/* wheels */}
          {[708, 640, 550].map((cx) => (
            <g key={cx}>
              <circle cx={cx} cy={218} r="19" fill="#111113" stroke="#71717a" strokeWidth="5" />
              <circle cx={cx} cy={218} r="6.5" fill="#3f3f46" stroke="#a1a1aa" strokeWidth="1.5" />
            </g>
          ))}
          {rightActive ? (
            <rect x="568" y="96" width="190" height="130" rx="14" fill="none" stroke={activeStroke} strokeWidth="1.8" strokeDasharray="9 6" className="animate-pulse" />
          ) : null}
          {rightActive ? (
            <g>
              <rect x="646" y="72" width="112" height="20" rx="5" fill={complete ? '#065f46' : '#27272a'} stroke={activeStroke} strokeWidth="1" />
              <text x="702" y="86" textAnchor="middle" fontSize="9" fontWeight="700" letterSpacing="1.4" fill={complete ? '#a7f3d0' : '#fafafa'}>
                {complete ? 'LOCK · SELESAI' : 'AI ZONE · LOCKED'}
              </text>
            </g>
          ) : null}
        </g>

        {/* dim the truck that is NOT the active target */}
        {leftActive ? <rect x="28" y="60" width="270" height="190" fill="#09090b" opacity="0.42" rx="10" /> : null}
        {rightActive ? <rect x="502" y="60" width="270" height="190" fill="#09090b" opacity="0.42" rx="10" /> : null}

        {/* ---------------- EXCAVATOR (center) ---------------- */}
        <g>
          <ellipse cx="400" cy="226" rx="60" ry="6" fill="#000" opacity="0.5" />
          {/* boom + stick + bucket, pivoting at (400,186) */}
          <g
            style={{
              transform: `rotate(${angle}deg)`,
              transformOrigin: '400px 186px',
              transition: 'transform 700ms cubic-bezier(0.34, 1.25, 0.64, 1)',
            }}
          >
            <line x1="409" y1="176" x2="405" y2="134" stroke="#a1a1aa" strokeWidth="2.5" strokeLinecap="round" />
            <path d="M393 186 L407 186 L404 119 L396 119 Z" fill="url(#uc3-boom)" stroke="#78350f" strokeWidth="1.4" />
            <path d="M397 124 L403 76 L412 78 L405 126 Z" fill="#fbbf24" stroke="#78350f" strokeWidth="1.4" />
            <circle cx="400" cy="186" r="6" fill="#18181b" stroke="#fde68a" strokeWidth="2.4" />
            <circle cx="400" cy="123" r="4.5" fill="#18181b" stroke="#fde68a" strokeWidth="2" />
            <circle cx="407" cy="77" r="4" fill="#18181b" stroke="#fde68a" strokeWidth="2" />
            {/* bucket */}
            <path d="M398 70 L418 70 L426 86 L416 96 L398 88 Z" fill="#d4d4d8" stroke="#71717a" strokeWidth="1.6" />
            <path d="M398 88 L394 94 M406 92 L402 99 M414 95 L412 102" stroke="#d4d4d8" strokeWidth="2.4" strokeLinecap="round" />
          </g>

          {/* machine house */}
          <rect x="366" y="172" width="68" height="40" rx="8" fill="url(#uc3-truck)" stroke="#a1a1aa" strokeWidth="2" />
          <rect x="397" y="177" width="28" height="19" rx="3" fill="#3f3f46" opacity="0.4" stroke="#d4d4d8" strokeWidth="1.2" />
          <rect x="368" y="166" width="18" height="8" rx="2" fill="#fbbf24" />
          <rect x="420" y="160" width="5" height="14" rx="1.5" fill="#a1a1aa" />
          <rect x="364" y="192" width="10" height="20" rx="3" fill="#f59e0b" />
          {/* tracks */}
          <rect x="350" y="209" width="100" height="23" rx="11.5" fill="#111113" stroke="#a1a1aa" strokeWidth="2.5" />
          {[366, 383, 400, 417, 434].map((cx) => (
            <circle key={cx} cx={cx} cy={220.5} r="5.6" fill="#27272a" stroke="#71717a" strokeWidth="1.8" />
          ))}
          <text x="400" y="250" textAnchor="middle" fontSize="8.5" fontWeight="600" letterSpacing="1.6" fill="#71717a">
            EXCAVATOR · TETAP DI TENGAH
          </text>
        </g>

        {/* falling bucket material while loading (SMIL, no JS timers) */}
        {activeTruck && status === 'LOADING'
          ? [0, 0.3, 0.6].map((begin) => (
              <circle key={begin} r="3.4" fill={complete ? '#34d399' : '#fbbf24'}>
                <animate
                  attributeName="cx"
                  values={`${bucketX};${bucketX}`}
                  dur="0.9s"
                  begin={`${begin}s`}
                  repeatCount="indefinite"
                />
                <animate
                  attributeName="cy"
                  values={`${bucketY + 8};${bucketY + 82}`}
                  dur="0.9s"
                  begin={`${begin}s`}
                  repeatCount="indefinite"
                />
                <animate
                  attributeName="opacity"
                  values="0;1;0.9;0"
                  keyTimes="0;0.15;0.8;1"
                  dur="0.9s"
                  begin={`${begin}s`}
                  repeatCount="indefinite"
                />
              </circle>
            ))
          : null}

        {/* idle indicator */}
        {!activeTruck ? (
          <g>
            <rect x="330" y="66" width="140" height="22" rx="6" fill="#18181b" stroke="#52525b" strokeWidth="1" />
            <text x="400" y="80.5" textAnchor="middle" fontSize="8.5" fontWeight="700" letterSpacing="1.4" fill="#fbbf24">
              BOOM STANDBY · MENUNGGU TRUK
            </text>
          </g>
        ) : null}
      </svg>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  Module                                                             */
/* ------------------------------------------------------------------ */

export function TruckPairingModule() {
  const pairing = useDemoStore((s) => s.pairing);
  const pairingMode = useDemoStore((s) => s.pairingMode);
  const setPairingMode = useDemoStore((s) => s.setPairingMode);
  const logs = useDemoStore((s) => s.logs);
  const lockTruck = useDemoStore((s) => s.lockTruck);
  const addBucket = useDemoStore((s) => s.addBucket);
  const resetLoading = useDemoStore((s) => s.resetLoading);

  const [camState, setCamState] = useState<CamState>('starting');
  const [camError, setCamError] = useState<string>('');
  const [camAttempt, setCamAttempt] = useState(0);
  const [camLast, setCamLast] = useState<CamLast | null>(null);
  const [ocrDebugOn, setOcrDebugOn] = useState(false);
  const [ocrDebug, setOcrDebug] = useState<OcrDebugSnapshot | null>(null);

  const scannerRef = useRef<Html5Qrcode | null>(null);
  const lastAcceptedRef = useRef<{ truckId: TruckId; at: number } | null>(null);
  const ocrDebugRef = useRef(false);
  const debugGrayRef = useRef<HTMLCanvasElement | null>(null);
  const debugBinaryRef = useRef<HTMLCanvasElement | null>(null);

  const handleOcrDebugChange = useCallback((checked: boolean) => {
    ocrDebugRef.current = checked;
    setOcrDebugOn(checked);
    if (!checked) setOcrDebug(null);
  }, []);

  // Paint the latest diagnostic frame into the two mini canvases. The
  // ImageData comes from the exact same pipeline pass that produced detection.
  useEffect(() => {
    const paint = (canvas: HTMLCanvasElement | null, image: ImageData | null | undefined) => {
      if (!canvas) return;
      if (!image) {
        const ctx = canvas.getContext('2d');
        ctx?.clearRect(0, 0, canvas.width, canvas.height);
        return;
      }
      if (canvas.width !== image.width || canvas.height !== image.height) {
        canvas.width = image.width;
        canvas.height = image.height;
      }
      canvas.getContext('2d')?.putImageData(image, 0, 0);
    };
    paint(debugGrayRef.current, ocrDebug?.debug.gray);
    paint(debugBinaryRef.current, ocrDebug?.debug.binary);
  }, [ocrDebug, ocrDebugOn]);

  /* ---------------- Live webcam + QR/label decoding ---------------- */
  useEffect(() => {
    let cancelled = false;
    let active = false;
    let startPending = false;
    let lastErr: unknown = 'Kamera tidak tersedia';
    let instance: Html5Qrcode | null = null;
    let ocrTimer: number | null = null;
    let ocrCandidate: { truckId: TruckId; count: number } | null = null;

    setCamState('starting');
    setCamError('');
    setOcrDebug(null);
    lastAcceptedRef.current = null;

    const handleDecoded = (decodedText: string, method: 'qr' | 'ocr' = 'qr') => {
      if (cancelled) return;
      const truckId = parseTruckCode(decodedText);
      if (!truckId) return;

      const now = performance.now();
      const last = lastAcceptedRef.current;
      // Debounce: ignore any detection inside the 1.5 s cooldown window.
      if (last && now - last.at < DEBOUNCE_MS) return;
      lastAcceptedRef.current = { truckId, at: now };
      setCamLast({ truckId, raw: decodedText, method, at: Date.now() });

      const current = useDemoStore.getState().pairing;
      if (current.activeTruck !== truckId) {
        useDemoStore.getState().lockTruck(truckId);
      }
    };

    /**
     * Local label OCR loop (3B only): draws raw video frames to an offscreen
     * canvas every ~180 ms, requires two matching frames, then feeds the same
     * debounce/lock path as QR decoding. Runs entirely in-browser.
     */
    const startOcrLoop = () => {
      if (ocrTimer !== null) return;
      const canvas = document.createElement('canvas');
      const maybeContext = canvas.getContext('2d', { willReadFrequently: true });
      if (!maybeContext) return;
      const context: CanvasRenderingContext2D = maybeContext;

      function tick() {
        ocrTimer = null;
        if (cancelled || !active) return;
        ocrTimer = window.setTimeout(tick, OCR_INTERVAL_MS);

        if (useDemoStore.getState().pairingMode !== '3B' || document.hidden) {
          ocrCandidate = null;
          return;
        }
        const video = document.getElementById(SCANNER_ID)?.querySelector('video');
        if (!video || video.readyState < 2 || !video.videoWidth) return;

        let detection: TruckLabelDetection | null = null;
        const debugRequested = ocrDebugRef.current;
        try {
          if (debugRequested) {
            const analysis = recognizeTruckLabelFromVideoWithDebug(video, canvas, context);
            detection = analysis?.detection ?? null;
            setOcrDebug(analysis ? { detection, debug: analysis.debug, at: Date.now() } : null);
          } else {
            detection = recognizeTruckLabelFromVideo(video, canvas, context);
          }
        } catch {
          detection = null;
          if (debugRequested) setOcrDebug(null);
        }
        if (!detection) {
          ocrCandidate = null;
          return;
        }
        if (ocrCandidate && ocrCandidate.truckId === detection.truckId) {
          ocrCandidate.count += 1;
        } else {
          ocrCandidate = { truckId: detection.truckId, count: 1 };
        }
        if (ocrCandidate.count >= OCR_CONFIRM_FRAMES) {
          handleDecoded(detection.truckId, 'ocr');
        }
      }

      ocrTimer = window.setTimeout(tick, OCR_INTERVAL_MS);
    };

    const stopOcrLoop = () => {
      if (ocrTimer !== null) {
        window.clearTimeout(ocrTimer);
        ocrTimer = null;
      }
      ocrCandidate = null;
    };

    const tryStart = async (facingMode: 'environment' | 'user'): Promise<boolean> => {
      const host = document.getElementById(SCANNER_ID);
      if (!host) return false;
      host.innerHTML = '';
      const scanner = new Html5Qrcode(SCANNER_ID, {
        formatsToSupport: [
          Html5QrcodeSupportedFormats.QR_CODE,
          Html5QrcodeSupportedFormats.CODE_128,
        ],
        verbose: false,
      });
      instance = scanner;
      scannerRef.current = scanner;
      startPending = true;
      try {
        await scanner.start(
          { facingMode },
          {
            fps: 10,
            qrbox: { width: 220, height: 140 },
            aspectRatio: 1.777,
            disableFlip: false,
          },
          (decodedText) => handleDecoded(decodedText, 'qr'),
          () => undefined,
        );
      } catch (err) {
        lastErr = err;
        if (scannerRef.current === scanner) scannerRef.current = null;
        try {
          scanner.clear();
        } catch {
          /* instance never started */
        }
        return false;
      } finally {
        startPending = false;
      }
      if (cancelled) {
        releaseCamera(scanner, true);
        return false;
      }
      active = true;
      return true;
    };

    const boot = async () => {
      if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
        if (!cancelled) {
          setCamState('error');
          setCamError(
            'Browser tidak mengizinkan akses kamera pada konteks ini. Gunakan tombol manual atau hotkey 1 / 2.',
          );
        }
        return;
      }
      await cameraReleaseQueue;
      if (cancelled) return;
      // Phones / tablets use the rear camera first; laptops default to the webcam.
      const preferEnvironment =
        typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
      const preferred = preferEnvironment ? 'environment' : 'user';
      let ok = await tryStart(preferred);
      if (!ok && !cancelled) ok = await tryStart(preferred === 'environment' ? 'user' : 'environment');
      if (cancelled) {
        if (ok && instance) releaseCamera(instance, true);
        return;
      }
      if (ok) {
        active = true;
        setCamState('active');
        startOcrLoop();
      } else {
        setCamState('error');
        setCamError(friendlyCameraError(lastErr));
      }
    };

    void boot();

    return () => {
      cancelled = true;
      const wasActive = active;
      active = false;
      stopOcrLoop();
      setOcrDebug(null);
      const scanner = scannerRef.current;
      scannerRef.current = null;
      if (!scanner) return;
      if (wasActive) {
        releaseCamera(scanner, true);
      } else if (!startPending) {
        releaseCamera(scanner, false);
      }
    };
  }, [camAttempt]);

  /* ---------------- Pitching safety-net hotkeys ---------------- */
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target) {
        const tag = target.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable) {
          return;
        }
      }
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      // Never hijack keys while a dialog (e.g. Reset Demo) is open.
      if (document.querySelector('[role="dialog"]')) return;

      const isSpace = e.code === 'Space' || e.key === ' ';
      if (isSpace) {
        e.preventDefault();
        if (!e.repeat) useDemoStore.getState().addBucket();
        return;
      }
      if (e.repeat) return;

      switch (e.key) {
        case '1':
          e.preventDefault();
          useDemoStore.getState().lockTruck('T-01');
          break;
        case '2':
          e.preventDefault();
          useDemoStore.getState().lockTruck('T-02');
          break;
        case '+':
          e.preventDefault();
          useDemoStore.getState().addBucket();
          break;
        case 'r':
        case 'R':
          e.preventDefault();
          useDemoStore.getState().resetLoading();
          break;
        default:
          break;
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const handleLock = useCallback(
    (truckId: TruckId) => {
      lockTruck(truckId);
    },
    [lockTruck],
  );

  const { activeTruck, fillCount, status } = pairing;
  const spec = activeTruck ? TRUCKS[activeTruck] : null;
  const complete = status === 'COMPLETE';
  const target = spec?.target ?? 0;
  const haulsToday = logs.filter((l) => l.module === 'UC3' && l.status === 'SESUAI').length;
  const nextBucketFinishes = !!spec && !complete && fillCount + 1 >= spec.target;
  const cameraDenied = camState === 'error' && /izin|ditolak|permission|notallowed/i.test(camError);
  const scanStatus =
    camState === 'starting'
      ? 'Menghubungkan kamera…'
      : camState === 'error'
        ? cameraDenied
          ? 'Kamera ditolak — izinkan akses lalu coba lagi.'
          : 'Kamera tidak tersedia — gunakan hotkey.'
        : camLast && activeTruck === camLast.truckId
          ? `Terdeteksi ${camLast.truckId}`
          : 'Mencari kode T-01 / T-02…';

  const debugGlyphsText = ocrDebug
    ? ocrDebug.debug.glyphs.length
      ? ocrDebug.debug.glyphs.map((glyph) => `${glyph.kind}·${glyph.score.toFixed(2)}`).join(' → ')
      : '—'
    : '—';
  const debugCandidates = ocrDebug ? ocrDebug.debug.candidates.slice(-3).reverse() : [];
  const debugStatusText = !ocrDebug
    ? 'Menunggu frame kamera…'
    : ocrDebug.detection
      ? `Terdeteksi ${ocrDebug.detection.truckId} (conf ${ocrDebug.detection.confidence.toFixed(2)})`
      : ocrDebug.debug.rejectReason ?? 'Belum ada kandidat T-01 / T-02';

  return (
    <div className="space-y-5">
      <ModuleHeader
        code="UC 3"
        eyebrow="Approved · Produktivitas Loading"
        title="Bucket Counting & Pairing Truk"
        description="Validasi unit truk & target bucket."
        info="Ekskavator EX-01 di tengah antara T-01 (kiri) dan T-02 (kanan). Mode 3A membaca RFID, mode 3B membaca label truk via kamera kabin dengan debounce 1500 ms. Satu truk terkunci eksklusif; hasil valid masuk log sebagai SESUAI."
      >
        <Tabs value={pairingMode} onValueChange={(v) => setPairingMode(v as PairingMode)}>
          <TabsList className="h-9">
            <TabsTrigger value="3A" className="text-[11px]">
              3A · Bucket Counting (RFID)
            </TabsTrigger>
            <TabsTrigger value="3B" className="text-[11px]">
              3B · Edge AI OCR + Bucket
            </TabsTrigger>
          </TabsList>
        </Tabs>
      </ModuleHeader>

      <div className="grid grid-cols-12 gap-5">
        {/* ============ Live webcam ============ */}
        <Card className="col-span-12 overflow-hidden xl:col-span-7">
          <CardHeader className="flex-row items-start justify-between gap-3 space-y-0 pb-3">
            <div className="min-w-0">
              <CardTitle className="flex items-center gap-2 text-sm">
                <Camera className="h-4 w-4 text-info" />
                {pairingMode === '3B' ? 'Edge AI OCR + Bucket' : 'Bucket Counting (RFID)'}
                {pairingMode === '3B' ? (
                  <span className="hidden font-normal text-muted-foreground sm:inline">· Live Webcam</span>
                ) : null}
              </CardTitle>
              <CardDescription className="mt-0.5 text-xs">
                Arahkan label T-01 / T-02 ke kamera.
              </CardDescription>
            </div>
            <ToneBadge
              tone={camState === 'active' ? 'cyan' : 'amber'}
              pulse={camState === 'active'}
              className="shrink-0"
            >
              {camState === 'active' ? 'ACTIVE SCAN' : camState === 'starting' ? 'STANDBY' : 'CAMERA OFFLINE'}
            </ToneBadge>
          </CardHeader>

          <CardContent>
            <div className="theme-dark relative h-[228px] w-full overflow-hidden rounded-lg border border-border bg-background ring-1 ring-inset ring-border/60 sm:h-[252px] 2xl:h-[280px]">
              {/* html5-qrcode mounts its own <video> inside this uncontrolled node */}
              <div
                id={SCANNER_ID}
                className={cn(
                  'absolute inset-0 h-full w-full transition-opacity duration-300',
                  camState === 'active' ? 'opacity-100' : 'opacity-0',
                )}
              />

              {/* HUD overlay */}
              {camState === 'active' ? (
                <div className="pointer-events-none absolute inset-0 z-10">
                  <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_42%,rgba(9,9,11,0.72)_100%)]" />

                  {/* reticle + scan line */}
                  <div className="absolute bottom-[20%] left-[18%] right-[18%] top-[20%]">
                    <div className="absolute -left-px -top-px h-8 w-8 rounded-tl-md border-l-2 border-t-2 border-info" />
                    <div className="absolute -right-px -top-px h-8 w-8 rounded-tr-md border-r-2 border-t-2 border-info" />
                    <div className="absolute -bottom-px -left-px h-8 w-8 rounded-bl-md border-b-2 border-l-2 border-info" />
                    <div className="absolute -bottom-px -right-px h-8 w-8 rounded-br-md border-b-2 border-r-2 border-info" />
                    <div className="absolute inset-0 overflow-hidden">
                      <div className="scanline h-12 w-full animate-scan-line" />
                    </div>
                    <div className="absolute -top-6 left-1/2 -translate-x-1/2 whitespace-nowrap rounded border border-info/30 bg-background/70 px-2 py-0.5 font-mono text-[9px] font-semibold tracking-[0.18em] text-info">
                      AREA SCAN LABEL
                    </div>
                    <Crosshair className="absolute left-1/2 top-1/2 h-5 w-5 -translate-x-1/2 -translate-y-1/2 text-info/50" />
                  </div>

                  {/* top-left live tag */}
                  <div className="absolute left-3 top-3 flex items-center gap-2 rounded-md border border-input bg-background/70 px-2 py-1 font-mono text-[10px] font-semibold tracking-wider text-foreground backdrop-blur">
                    <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-destructive" />
                    LIVE · CAM-01
                  </div>
                  {/* top-right AI tag */}
                  <div className="absolute right-3 top-3 flex items-center gap-1.5 rounded-md border border-info/30 bg-background/70 px-2 py-1 font-mono text-[10px] font-semibold tracking-wider text-info backdrop-blur">
                    <ScanLine className="h-3 w-3" />
                    AI VISION · v2.4
                  </div>
                  {/* bottom detection tag */}
                  <div className="absolute bottom-3 left-3 right-3 flex items-center justify-between gap-2">
                    <div
                      className={cn(
                        'flex items-center gap-2 rounded-md border px-2.5 py-1.5 font-mono text-[10px] font-bold uppercase tracking-wider backdrop-blur',
                        activeTruck
                          ? complete
                            ? 'border-success/50 bg-success/15 text-success'
                            : 'border-info/50 bg-info/15 text-info'
                          : 'border-warning/40 bg-background/80 text-warning',
                      )}
                    >
                      <span
                        className={cn(
                          'h-1.5 w-1.5 rounded-full',
                          activeTruck
                            ? complete
                              ? 'bg-success'
                              : 'animate-pulse bg-info'
                            : 'animate-pulse bg-warning',
                        )}
                      />
                      {activeTruck
                        ? complete
                          ? `TARGET TERKUNCI: ${activeTruck} · SESUAI`
                          : `TARGET TERKUNCI: ${activeTruck} · ${fillCount}/${target} · KURANG`
                        : 'MENCARI LABEL KODE T-01 / T-02…'}
                    </div>
                    <span className="hidden rounded-md border border-input bg-background/70 px-2 py-1 font-mono text-[10px] text-foreground/80 backdrop-blur sm:inline">
                      DEBOUNCE 1.5s
                    </span>
                  </div>
                </div>
              ) : null}

              {/* graceful fallback */}
              {camState !== 'active' ? (
                <div className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-2 bg-background/85 bg-command-grid px-6 text-center">
                  <div className="flex h-12 w-12 items-center justify-center rounded-full border border-input bg-card">
                    {camState === 'starting' ? (
                      <Loader2 className="h-5 w-5 animate-spin text-info" />
                    ) : (
                      <CameraOff className="h-5 w-5 text-muted-foreground" />
                    )}
                  </div>
                  <div className="text-sm font-semibold text-foreground">
                    {camState === 'starting'
                      ? 'Menghubungkan kamera…'
                      : cameraDenied
                        ? 'Kamera ditolak — mode fallback aktif'
                        : 'Kamera tidak tersedia — mode fallback aktif'}
                  </div>
                  <p className="max-w-sm text-xs leading-relaxed text-muted-foreground">
                    {camState === 'starting'
                      ? 'Izinkan akses kamera untuk memulai scan.'
                      : camError}
                  </p>
                  {camState === 'error' ? (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => setCamAttempt((n) => n + 1)}
                      className="mt-1"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      Coba Aktifkan Kamera
                    </Button>
                  ) : null}
                  <div className="mt-1 flex flex-wrap items-center justify-center gap-1.5 text-[10px] text-muted-foreground">
                    <Keyboard className="h-3 w-3" />
                    Fallback hotkey <Kbd>1</Kbd> / <Kbd>2</Kbd> · <Kbd>Space</Kbd> · <Kbd>R</Kbd>
                  </div>
                </div>
              ) : null}
            </div>

            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground">
              <span
                role="status"
                aria-live="polite"
                data-testid="uc3-scan-status"
                className={cn(
                  'flex items-center gap-1.5 font-medium',
                  camState === 'active' ? 'text-info' : camState === 'error' ? 'text-warning' : '',
                )}
              >
                {camState === 'starting' ? (
                  <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" />
                ) : (
                  <ScanLine className="h-3.5 w-3.5 shrink-0" />
                )}
                {scanStatus}
              </span>
              {camLast ? (
                <span className="tabular text-[10px] text-info/90">
                  Terakhir: {camLast.truckId} · {camLast.method === 'ocr' ? 'OCR lokal' : 'QR'} ·{' '}
                  {formatTime(new Date(camLast.at).toISOString())}
                </span>
              ) : camState === 'active' ? (
                <span className="text-[10px]">Arahkan label ke area scan</span>
              ) : null}
            </div>

            {pairingMode === '3B' ? (
              <div
                className="mt-3 rounded-lg border border-border/70 bg-muted/25 px-3 py-2"
                data-testid="uc3-ocr-debug"
              >
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 text-xs font-semibold text-foreground">
                      <Bug className="h-3.5 w-3.5 shrink-0 text-info" />
                      Debug OCR
                      <span className="rounded border border-border/70 px-1.5 py-px font-mono text-[9px] font-medium uppercase tracking-wider text-muted-foreground">
                        lokal
                      </span>
                    </div>
                    <p className="mt-0.5 text-[10px] leading-snug text-muted-foreground">
                      Default OFF · memakai pipeline OCR yang sama, tanpa request tambahan.
                    </p>
                  </div>
                  <Switch
                    checked={ocrDebugOn}
                    onCheckedChange={handleOcrDebugChange}
                    aria-label="Debug OCR"
                    data-testid="uc3-ocr-debug-toggle"
                  />
                </div>

                {ocrDebugOn ? (
                  <div
                    className="mt-2.5 space-y-2 border-t border-border/60 pt-2.5"
                    data-testid="uc3-ocr-debug-panel"
                  >
                    <div className="grid grid-cols-2 gap-2">
                      <figure className="min-w-0 overflow-hidden rounded-md border border-border/70 bg-black/60">
                        <canvas
                          ref={debugGrayRef}
                          width={320}
                          height={180}
                          data-testid="uc3-ocr-debug-gray"
                          className="block h-20 w-full object-contain sm:h-24"
                        />
                        <figcaption className="border-t border-border/60 px-2 py-1 font-mono text-[9px] uppercase tracking-[0.14em] text-muted-foreground">
                          Grayscale
                        </figcaption>
                      </figure>
                      <figure className="min-w-0 overflow-hidden rounded-md border border-border/70 bg-black/60">
                        <canvas
                          ref={debugBinaryRef}
                          width={320}
                          height={180}
                          data-testid="uc3-ocr-debug-binary"
                          className="block h-20 w-full object-contain [image-rendering:pixelated] sm:h-24"
                        />
                        <figcaption className="border-t border-border/60 px-2 py-1 font-mono text-[9px] uppercase tracking-[0.14em] text-muted-foreground">
                          Adaptive threshold{ocrDebug ? ` · ${ocrDebug.debug.pass}` : ''}
                        </figcaption>
                      </figure>
                    </div>

                    {ocrDebug ? (
                      <div className="space-y-1.5 font-mono text-[10px] leading-relaxed text-muted-foreground">
                        <div
                          className="flex flex-wrap items-center gap-x-3 gap-y-1"
                          data-testid="uc3-ocr-debug-meta"
                        >
                          <span>
                            Komponen{' '}
                            <b className="text-foreground">{ocrDebug.debug.rawComponents}</b> mentah ·{' '}
                            <b className="text-foreground">{ocrDebug.debug.keptComponents}</b> lolos filter
                          </span>
                          <span>
                            Glyph <b className="text-foreground">{ocrDebug.debug.glyphs.length}</b>
                          </span>
                          <span>
                            {ocrDebug.debug.width}×{ocrDebug.debug.height}px
                          </span>
                        </div>
                        <div className="break-words" data-testid="uc3-ocr-debug-glyphs">
                          <span className="text-foreground/80">Urutan glyph:</span>{' '}
                          <span className="text-foreground">{debugGlyphsText}</span>
                        </div>
                        <div className="space-y-0.5" data-testid="uc3-ocr-debug-candidates">
                          <span className="text-foreground/80">Kandidat terakhir:</span>
                          {debugCandidates.length ? (
                            debugCandidates.map((candidate, idx) => (
                              <div
                                key={`${candidate.code}-${idx}`}
                                className="break-words pl-2 text-muted-foreground"
                              >
                                <span className="text-info">{candidate.code}</span> · {candidate.glyphs} ·{' '}
                                {candidate.reason}
                              </div>
                            ))
                          ) : (
                            <span className="text-foreground"> —</span>
                          )}
                        </div>
                        <div className="break-words" data-testid="uc3-ocr-debug-status">
                          <span className="text-foreground/80">Status:</span>{' '}
                          <span className={cn(ocrDebug.detection ? 'text-success' : 'text-warning')}>
                            {debugStatusText}
                          </span>
                        </div>
                      </div>
                    ) : (
                      <p className="text-[11px] text-muted-foreground">
                        Menunggu frame kamera untuk dianalisis…
                      </p>
                    )}
                  </div>
                ) : null}
              </div>
            ) : null}
          </CardContent>
        </Card>

        {/* ============ Operator cabin display ============ */}
        <Card
          className={cn(
            'theme-dark relative col-span-12 flex flex-col overflow-hidden transition-all duration-300 xl:col-span-5',
            complete
              ? 'glow-emerald border-success/60'
              : activeTruck
                ? 'glow-cyan border-info/40'
                : '',
          )}
        >
          {complete ? (
            <div className="pointer-events-none absolute inset-x-0 top-0 h-32 bg-gradient-to-b from-success/20 to-transparent" />
          ) : activeTruck ? (
            <div className="pointer-events-none absolute inset-x-0 top-0 h-32 bg-gradient-to-b from-info/10 to-transparent" />
          ) : null}

          <CardHeader className="relative flex-row items-start justify-between gap-3 space-y-0 pb-3">
            <div>
              <CardTitle className="flex items-center gap-2 text-sm">
                <Monitor className="h-4 w-4 text-info" />
                Display Kabin Operator
              </CardTitle>
              <CardDescription className="mt-0.5 text-xs">
                Layar kabin ekskavator.
              </CardDescription>
            </div>
            <ToneBadge
              tone={complete ? 'emerald' : activeTruck ? 'cyan' : 'slate'}
              pulse={!!activeTruck && !complete}
              title={complete ? 'SESUAI' : activeTruck ? 'KURANG' : 'IDLE'}
              className="shrink-0"
            >
              {complete ? 'SESUAI' : activeTruck ? (fillCount === 0 ? 'LOCKED' : 'KURANG') : 'IDLE'}
            </ToneBadge>
          </CardHeader>

          <CardContent className="relative flex flex-1 flex-col justify-between gap-4">
            {!activeTruck || !spec ? (
              <div className="flex min-h-[232px] flex-1 flex-col items-center justify-center rounded-lg border border-dashed border-input bg-background/50 p-6 text-center">
                <div className="font-mono text-6xl font-bold tracking-tight text-muted-foreground/60">
                  T-??
                </div>
                <div className="micro-label mt-4 text-muted-foreground">Menunggu Kode Truk</div>
                <p className="mt-1.5 max-w-xs text-xs text-muted-foreground">
                  Pindai label atau tekan <Kbd>1</Kbd> / <Kbd>2</Kbd>.
                </p>
                <div className="mt-4 flex items-center gap-1.5 text-[10px] text-warning/80">
                  <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-warning" />
                  Boom standby
                </div>
              </div>
            ) : (
              <>
                <div className="flex items-end justify-between gap-3">
                  <div>
                    <div className="micro-label">Truk Terkunci</div>
                    <div
                      className={cn(
                        'mt-1 font-mono text-6xl font-bold leading-none tracking-tight',
                        complete
                          ? 'text-glow-emerald text-success'
                          : 'text-glow-cyan text-info',
                      )}
                    >
                      {activeTruck}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="micro-label">Progres Pengisian</div>
                    <div
                      className={cn(
                        'mt-1 font-mono text-4xl font-bold leading-none tabular-nums',
                        complete ? 'text-success' : 'text-foreground',
                      )}
                    >
                      {fillCount}
                      <span className="text-xl font-semibold text-muted-foreground">/{target}</span>
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <span className={cn('rounded-md border px-2 py-1 text-[11px] font-semibold', complete ? TONE_BADGE_CLASS.emerald : TONE_BADGE_CLASS.cyan)}>
                    {spec.capacityClass}
                  </span>
                  <span className="rounded-md border border-input bg-background/60 px-2 py-1 text-[11px] font-semibold text-foreground/80">
                    Target {spec.target}x pengisian
                  </span>
                  <span className="rounded-md border border-input bg-background/60 px-2 py-1 text-[11px] font-semibold text-foreground/80">
                    {spec.side} · {spec.payloadTons} ton
                  </span>
                </div>

                {/* segmented progress blocks */}
                <div
                  className="grid gap-1.5"
                  style={{ gridTemplateColumns: `repeat(${spec.target}, minmax(0, 1fr))` }}
                  aria-label={`Progres ${fillCount} dari ${target} bucket`}
                >
                  {Array.from({ length: spec.target }).map((_, i) => {
                    const filled = i < fillCount;
                    return (
                      <div
                        key={i}
                        className={cn(
                          'flex h-11 items-center justify-center rounded-md border font-mono text-xs font-bold transition-all duration-300',
                          filled
                            ? complete
                              ? 'border-success/80 bg-success text-background shadow-[0_0_18px_-2px_rgba(16,185,129,0.85)]'
                              : 'border-info/70 bg-info text-background shadow-[0_0_16px_-3px_rgba(228,228,231,0.85)]'
                            : 'border-input bg-background/60 text-muted-foreground/70',
                        )}
                      >
                        {i + 1}
                      </div>
                    );
                  })}
                </div>

                {complete ? (
                  <div className={cn('rounded-lg border border-success/60 bg-success/15 p-3 text-center', TONE_GLOW_CLASS.emerald)}>
                    <div className="flex items-center justify-center gap-2 text-sm font-extrabold tracking-wide text-success">
                      <CheckCircle2 className="h-5 w-5" />
                      SESUAI — TARGET TERPENUHI
                    </div>
                    <div className="mt-1 flex items-center justify-center gap-1.5 text-[11px] text-success/85">
                      <Database className="h-3 w-3" />
                      Ritase {activeTruck} ({spec.target}/{spec.target}) tercatat otomatis.
                    </div>
                  </div>
                ) : (
                  <div className="rounded-lg border border-border bg-background/60 px-3 py-2.5 text-center text-xs leading-relaxed text-muted-foreground">
                    {fillCount === 0
                      ? 'Truk terkunci. Tambah bucket untuk mulai.'
                      : `KURANG ${spec.target - fillCount} bucket lagi.`}
                  </div>
                )}
              </>
            )}
          </CardContent>
        </Card>

        {/* ============ Double-sided loading diagram ============ */}
        <Card className="col-span-12 overflow-hidden xl:col-span-7">
          <CardHeader className="flex-row items-start justify-between gap-3 space-y-0 pb-3">
            <div>
              <CardTitle className="flex items-center gap-2 text-sm">
                <Crosshair className="h-4 w-4 text-info" />
                Double-Sided Loading Map
              </CardTitle>
              <CardDescription className="mt-0.5 text-xs">
                Boom mengikuti truk terkunci.
              </CardDescription>
            </div>
            <ToneBadge tone={activeTruck ? 'cyan' : 'slate'} pulse={!!activeTruck && !complete} className="shrink-0">
              {activeTruck ? 'AI ZONE LOCK' : 'NO TARGET'}
            </ToneBadge>
          </CardHeader>
          <CardContent>
            <LoadingDiagram pairing={pairing} />
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground">
              <span className="flex items-center gap-1.5">
                <ShieldCheck className="h-3.5 w-3.5 text-success" />
                Satu target terkunci.
              </span>
              <span className="tabular">
                {activeTruck && spec
                  ? `Boom → ${spec.side.toUpperCase()} · ${activeTruck}`
                  : 'Boom → standby (0°)'}
              </span>
            </div>
          </CardContent>
        </Card>

        {/* ============ Manual control + hotkeys ============ */}
        <Card className="col-span-12 xl:col-span-5">
          <CardHeader className="flex-row items-start justify-between gap-3 space-y-0 pb-3">
            <div>
              <CardTitle className="flex items-center gap-2 text-sm">
                <Truck className="h-4 w-4 text-info" />
                Kontrol Operator
              </CardTitle>
              <CardDescription className="mt-0.5 text-xs">
                Ritase SESUAI hari ini: <span className="tabular font-semibold text-success">{haulsToday}</span>
              </CardDescription>
            </div>
            <ToneBadge tone="amber" className="shrink-0">
              MANUAL OVERRIDE
            </ToneBadge>
          </CardHeader>

          <CardContent className="space-y-3">
            {/* truck lock buttons */}
            <div className="grid grid-cols-2 gap-2.5">
              {(['T-01', 'T-02'] as TruckId[]).map((id, index) => {
                const t = TRUCKS[id];
                const active = activeTruck === id;
                const isComplete = active && complete;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => handleLock(id)}
                    aria-pressed={active}
                    className={cn(
                      'group relative overflow-hidden rounded-lg border p-3 text-left transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                      active
                        ? isComplete
                          ? 'glow-emerald border-success/60 bg-success/10'
                          : 'glow-cyan border-info/60 bg-info/10'
                        : 'border-input bg-background/50 hover:border-muted-foreground/50 hover:bg-card',
                    )}
                  >
                    <span className="absolute right-2.5 top-2.5">
                      <Kbd>{index + 1}</Kbd>
                    </span>
                    <div className="flex items-center gap-1.5">
                      <Lock
                        className={cn(
                          'h-3.5 w-3.5',
                          active
                            ? isComplete
                              ? 'text-success'
                              : 'text-info'
                            : 'text-muted-foreground',
                        )}
                      />
                      <span
                        className={cn(
                          'font-mono text-2xl font-bold leading-none tracking-tight',
                          active
                            ? isComplete
                              ? 'text-success'
                              : 'text-info'
                            : 'text-foreground',
                        )}
                      >
                        {id}
                      </span>
                    </div>
                    <div className="mt-2 text-[11px] font-semibold text-foreground/80">
                      {t.capacityClass}
                    </div>
                    <div className="mt-0.5 text-[10px] text-muted-foreground">
                      {t.title} · Target {t.target}x
                    </div>
                  </button>
                );
              })}
            </div>

            {/* bucket + reset */}
            <div className="grid grid-cols-[1fr_auto] gap-2.5">
              <Button
                size="lg"
                variant={nextBucketFinishes ? 'success' : 'default'}
                disabled={!activeTruck || complete}
                onClick={() => addBucket()}
                className="h-12 justify-between px-4"
              >
                <span className="flex items-center gap-2">
                  <Plus className="h-4 w-4" />
                  {complete
                    ? 'Target Tercapai'
                    : nextBucketFinishes
                      ? 'Selesaikan Ritase (+1)'
                      : 'Tambah +1 Bucket'}
                </span>
                <span className="flex items-center gap-1.5 font-mono text-[10px] font-semibold opacity-80">
                  <Kbd>Space</Kbd>
                </span>
              </Button>
              <Button
                size="lg"
                variant="outline"
                onClick={() => resetLoading()}
                disabled={!activeTruck && fillCount === 0}
                className="h-12 px-3.5"
                title="Reset sesi loading (R)"
              >
                <RotateCcw className="h-4 w-4" />
                <span className="hidden sm:inline">Reset</span>
                <Kbd>R</Kbd>
              </Button>
            </div>

            {/* compact hotkey line */}
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[10px] text-muted-foreground">
              <span className="flex items-center gap-1">
                <Kbd>1</Kbd> T-01
              </span>
              <span className="flex items-center gap-1">
                <Kbd>2</Kbd> T-02
              </span>
              <span className="flex items-center gap-1">
                <Kbd>+</Kbd>/<Kbd>Space</Kbd> +1
              </span>
              <span className="flex items-center gap-1">
                <Kbd>R</Kbd> Reset
              </span>
              {camLast ? (
                <span className="tabular ml-auto text-info/90">
                  Kamera: {camLast.truckId} · {formatTime(new Date(camLast.at).toISOString())}
                </span>
              ) : null}
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
