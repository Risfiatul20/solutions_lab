import { useEffect, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  CreditCard,
  Eye,
  Fingerprint,
  HeartPulse,
  Info,
  Play,
  RotateCcw,
  ShieldCheck,
  ShieldX,
  Square,
  Timer,
  Waves,
} from 'lucide-react';

import { ModuleHeader } from '@/components/layout/ModuleHeader';
import { ToneBadge } from '@/components/layout/StatusBadge';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { cn, formatTime } from '@/lib/utils';
import {
  verdictFromVitals,
  type FatigueStatus,
  type Operator,
  useDemoStore,
} from '@/store/useDemoStore';

/* ------------------------------------------------------------------ */
/*  Shared local UI helpers                                            */
/* ------------------------------------------------------------------ */

const TOTAL_STIMULI = 5;
const LAPSE_THRESHOLD_MS = 500;

const STATUS_TONE: Record<FatigueStatus, 'emerald' | 'amber' | 'rose'> = {
  FIT: 'emerald',
  RETEST: 'amber',
  UNFIT: 'rose',
};

const STATUS_DETAIL: Record<FatigueStatus, string> = {
  FIT: 'FIT',
  RETEST: 'ISTIRAHAT (RETEST)',
  UNFIT: 'UNFIT',
};

const VERDICT_META: Record<
  FatigueStatus,
  {
    title: string;
    subtitle: string;
    box: string;
    iconBox: string;
    icon: typeof ShieldCheck;
  }
> = {
  FIT: {
    title: 'FIT',
    subtitle: 'Operator layak melanjutkan shift.',
    box: 'border-success/60 bg-success/10 glow-emerald',
    iconBox: 'border-success/40 bg-success/15 text-success',
    icon: ShieldCheck,
  },
  RETEST: {
    title: 'RETEST',
    subtitle: 'ISTIRAHAT (RETEST) ±15 menit, lalu ulangi pemeriksaan.',
    box: 'border-warning/60 bg-warning/10 glow-amber',
    iconBox: 'border-warning/40 bg-warning/15 text-warning',
    icon: AlertTriangle,
  },
  UNFIT: {
    title: 'UNFIT',
    subtitle: 'Tidak layak kerja shift ini — laporkan ke pengawas.',
    box: 'border-destructive/60 bg-destructive/10 glow-rose',
    iconBox: 'border-destructive/40 bg-destructive/15 text-destructive',
    icon: ShieldX,
  },
};

export function pvtVerdict(
  avgMs: number,
  lapses: number,
  falseStarts: number,
  baselineMs: number,
): FatigueStatus {
  const ratio = avgMs / baselineMs;
  if (lapses >= 2 || ratio >= 1.8 || falseStarts >= 4) return 'UNFIT';
  if (lapses === 1 || ratio >= 1.35 || falseStarts >= 2) return 'RETEST';
  return 'FIT';
}

function average(values: number[]): number {
  if (values.length === 0) return 0;
  return Math.round(values.reduce((sum, v) => sum + v, 0) / values.length);
}

function toneForSpo2(value: number): 'emerald' | 'amber' | 'rose' | 'slate' {
  if (value < 94) return 'rose';
  if (value < 96) return 'amber';
  return 'emerald';
}

function toneForHr(value: number): 'emerald' | 'amber' | 'rose' | 'slate' {
  if (value > 115 || value < 50) return 'rose';
  if (value > 100) return 'amber';
  return 'emerald';
}

function toneForHrv(value: number): 'emerald' | 'amber' | 'rose' | 'slate' {
  if (value < 15) return 'rose';
  if (value < 30) return 'amber';
  return 'emerald';
}

const VALUE_TONE_CLASS: Record<'emerald' | 'amber' | 'rose' | 'slate', string> = {
  emerald: 'text-success',
  amber: 'text-warning',
  rose: 'text-destructive',
  slate: 'text-foreground/80',
};

function VerdictBanner({
  status,
  metrics,
}: {
  status: FatigueStatus;
  metrics: { label: string; value: string; unit?: string }[];
}) {
  const meta = VERDICT_META[status];
  const Icon = meta.icon;
  return (
    <div className={cn('animate-slide-up rounded-xl border p-4', meta.box)}>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex min-w-0 items-start gap-3">
          <div
            className={cn(
              'flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border',
              meta.iconBox,
            )}
          >
            <Icon className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <div className="micro-label text-[10px] opacity-70">Hasil Kesiapan Kerja</div>
            <div className="mt-0.5 text-xl font-extrabold tracking-tight text-foreground sm:text-2xl">
              {meta.title}
            </div>
            <div className="mt-1 max-w-md text-xs leading-relaxed text-foreground/80">
              {meta.subtitle}
            </div>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-4 sm:gap-6">
          {metrics.map((m) => (
            <div key={m.label}>
              <div className="micro-label text-[10px] opacity-70">{m.label}</div>
              <div className="mt-1 font-mono text-2xl font-bold leading-none tabular-nums text-foreground">
                {m.value}
                {m.unit ? (
                  <span className="ml-1 text-xs font-semibold text-muted-foreground">{m.unit}</span>
                ) : null}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function StatBox({
  label,
  value,
  unit,
  tone = 'slate',
  hint,
}: {
  label: string;
  value: string;
  unit?: string;
  tone?: 'emerald' | 'amber' | 'rose' | 'cyan' | 'slate';
  hint?: string;
}) {
  const toneText: Record<string, string> = {
    emerald: 'text-success',
    amber: 'text-warning',
    rose: 'text-destructive',
    cyan: 'text-info',
    slate: 'text-foreground',
  };
  return (
    <div className="panel-inset px-3 py-2.5">
      <div className="micro-label text-[10px]">{label}</div>
      <div className={cn('mt-1.5 font-mono text-2xl font-bold leading-none tabular-nums', toneText[tone])}>
        {value}
        {unit ? <span className="ml-1 text-[11px] font-semibold text-muted-foreground">{unit}</span> : null}
      </div>
      {hint ? <div className="mt-1 text-[10px] text-muted-foreground">{hint}</div> : null}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  Tab 1A — Live PVT & Reaction Time                                  */
/* ------------------------------------------------------------------ */

type PvtPhase = 'idle' | 'waiting' | 'stimulus' | 'feedback' | 'done';

interface PvtFeedback {
  kind: 'hit' | 'lapse' | 'false';
  title: string;
  text: string;
}

function PvtTest({ operator }: { operator: Operator }) {
  const recordFatigue = useDemoStore((s) => s.recordFatigue);

  const [phase, setPhase] = useState<PvtPhase>('idle');
  const [results, setResults] = useState<number[]>([]);
  const [falseStarts, setFalseStarts] = useState(0);
  const [feedback, setFeedback] = useState<PvtFeedback | null>(null);

  const phaseRef = useRef<PvtPhase>('idle');
  const resultsRef = useRef<number[]>([]);
  const falseStartsRef = useRef(0);
  const stimulusAtRef = useRef(0);
  const waitTimerRef = useRef<number | null>(null);
  const feedbackTimerRef = useRef<number | null>(null);
  const respondRef = useRef<() => void>(() => undefined);

  const setPhaseSafe = (next: PvtPhase) => {
    phaseRef.current = next;
    setPhase(next);
  };

  const clearTimers = () => {
    if (waitTimerRef.current !== null) {
      window.clearTimeout(waitTimerRef.current);
      waitTimerRef.current = null;
    }
    if (feedbackTimerRef.current !== null) {
      window.clearTimeout(feedbackTimerRef.current);
      feedbackTimerRef.current = null;
    }
  };

  const finishTest = (allResults: number[], totalFalseStarts: number) => {
    clearTimers();
    setPhaseSafe('done');
    const avg = average(allResults);
    const lapses = allResults.filter((rt) => rt > LAPSE_THRESHOLD_MS).length;
    const verdict = pvtVerdict(avg, lapses, totalFalseStarts, operator.baselineMs);
    recordFatigue({
      operatorId: operator.id,
      operatorName: operator.name,
      status: verdict,
      method: 'PVT',
      avgMs: avg,
      lapses,
      falseStarts: totalFalseStarts,
      baselineMs: operator.baselineMs,
    });
  };

  const scheduleNextStimulus = () => {
    setPhaseSafe('waiting');
    const delay = 1200 + Math.random() * 1800;
    waitTimerRef.current = window.setTimeout(() => {
      waitTimerRef.current = null;
      // performance.now() = high-resolution clock for real millisecond accuracy.
      stimulusAtRef.current = performance.now();
      setPhaseSafe('stimulus');
    }, delay);
  };

  const beginTest = () => {
    clearTimers();
    resultsRef.current = [];
    falseStartsRef.current = 0;
    setResults([]);
    setFalseStarts(0);
    setFeedback(null);
    scheduleNextStimulus();
  };

  /** Handles both pointer and Spacebar responses (single source of truth). */
  const respond = () => {
    const current = phaseRef.current;

    if (current === 'waiting') {
      // Pressed before the stimulus appeared → false start, same trial is re-armed.
      if (waitTimerRef.current !== null) {
        window.clearTimeout(waitTimerRef.current);
        waitTimerRef.current = null;
      }
      falseStartsRef.current += 1;
      setFalseStarts(falseStartsRef.current);
      setPhaseSafe('feedback');
      setFeedback({
        kind: 'false',
        title: 'TERLALU CEPAT!',
        text: 'False start — stimulus belum muncul.',
      });
      feedbackTimerRef.current = window.setTimeout(() => {
        feedbackTimerRef.current = null;
        setFeedback(null);
        scheduleNextStimulus();
      }, 1100);
      return;
    }

    if (current !== 'stimulus') return;

    const rt = Math.max(1, Math.round(performance.now() - stimulusAtRef.current));
    const nextResults = [...resultsRef.current, rt];
    resultsRef.current = nextResults;
    setResults(nextResults);

    const isLapse = rt > LAPSE_THRESHOLD_MS;
    setPhaseSafe('feedback');
    setFeedback({
      kind: isLapse ? 'lapse' : 'hit',
      title: `${rt} ms`,
      text: isLapse
        ? 'LAPSE (> 500 ms) — respons melambat'
        : rt <= operator.baselineMs
          ? 'Respons cepat — di bawah baseline operator'
          : 'Respons tercatat — di atas baseline operator',
    });

    feedbackTimerRef.current = window.setTimeout(() => {
      feedbackTimerRef.current = null;
      setFeedback(null);
      if (nextResults.length >= TOTAL_STIMULI) {
        finishTest(nextResults, falseStartsRef.current);
      } else {
        scheduleNextStimulus();
      }
    }, 750);
  };

  respondRef.current = respond;

  // Spacebar listener (capture only while a test is running).
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code !== 'Space' && e.key !== ' ') return;
      const target = e.target as HTMLElement | null;
      if (target) {
        const tag = target.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA' || target.isContentEditable) return;
      }
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (document.querySelector('[role="dialog"]')) return;

      const current = phaseRef.current;
      if (current === 'waiting' || current === 'stimulus') {
        e.preventDefault(); // stop page scroll
        if (!e.repeat) respondRef.current();
      } else if (current === 'feedback') {
        e.preventDefault(); // swallow space while feedback is showing
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Cleanup every timer when leaving the tab/module or switching operator.
  useEffect(() => {
    return () => {
      if (waitTimerRef.current !== null) window.clearTimeout(waitTimerRef.current);
      if (feedbackTimerRef.current !== null) window.clearTimeout(feedbackTimerRef.current);
    };
  }, []);

  const lapses = results.filter((rt) => rt > LAPSE_THRESHOLD_MS).length;
  const avg = results.length > 0 ? average(results) : 0;
  const verdict = phase === 'done' ? pvtVerdict(avg, lapses, falseStarts, operator.baselineMs) : null;
  const trialNumber = Math.min(results.length + 1, TOTAL_STIMULI);
  const running = phase === 'waiting' || phase === 'stimulus' || phase === 'feedback';

  const phaseBadge: { text: string; tone: 'slate' | 'amber' | 'cyan' | 'emerald' | 'rose' } =
    phase === 'idle'
      ? { text: 'SIAP', tone: 'slate' }
      : phase === 'waiting'
        ? { text: 'MENUNGGU STIMULUS', tone: 'amber' }
        : phase === 'stimulus'
          ? { text: 'RESPON SEKARANG', tone: 'cyan' }
          : phase === 'feedback'
            ? feedback?.kind === 'false'
              ? { text: 'FALSE START', tone: 'rose' }
              : { text: 'TERCATAT', tone: 'emerald' }
            : { text: 'SELESAI · 5/5', tone: 'emerald' };

  return (
    <div className="space-y-4">
      {/* status row */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <ToneBadge tone={phaseBadge.tone} pulse={running}>
            {phaseBadge.text}
          </ToneBadge>
          <span className="text-xs text-muted-foreground">
            Baseline {operator.name.split(' ')[0]}:{' '}
            <span className="tabular font-semibold text-foreground">{operator.baselineMs} ms</span>
          </span>
        </div>
        <div className="flex items-center gap-1.5" aria-label={`Stimulus ${results.length} dari ${TOTAL_STIMULI}`}>
          {Array.from({ length: TOTAL_STIMULI }).map((_, i) => {
            const rt = results[i];
            const isActive = rt === undefined && i === results.length && running;
            const cls =
              rt !== undefined
                ? rt > LAPSE_THRESHOLD_MS
                  ? 'border-warning/60 bg-warning/15 text-warning'
                  : 'border-success/50 bg-success/15 text-success'
                : isActive
                  ? 'border-info/70 bg-info/15 text-info animate-pulse'
                  : 'border-input bg-background/60 text-muted-foreground/70';
            return (
              <div
                key={i}
                className={cn(
                  'flex h-7 min-w-[46px] items-center justify-center rounded-md border px-1.5 font-mono text-[11px] font-semibold tabular-nums',
                  cls,
                )}
              >
                {rt !== undefined ? rt : `#${i + 1}`}
              </div>
            );
          })}
        </div>
      </div>

      {/* stimulus arena */}
      <div
        role="button"
        tabIndex={0}
        aria-label="Area stimulus PVT — klik atau tekan Spacebar saat area berubah terang"
        onPointerDown={(e) => {
          if (e.pointerType === 'mouse' && e.button !== 0) return;
          respondRef.current();
        }}
        className={cn(
          'relative flex h-[236px] select-none flex-col items-center justify-center overflow-hidden rounded-xl border-2 px-5 text-center outline-none transition-colors duration-75 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background',
          phase === 'idle' && 'border-input bg-background/70',
          phase === 'waiting' && 'cursor-pointer border-warning/50 bg-warning/[0.07]',
          phase === 'stimulus' &&
            'glow-cyan cursor-pointer border-info bg-info text-background shadow-[0_0_70px_-10px_rgba(228,228,231,0.85)]',
          phase === 'feedback' &&
            (feedback?.kind === 'false'
              ? 'border-destructive/70 bg-destructive/15'
              : feedback?.kind === 'lapse'
                ? 'border-warning/70 bg-warning/15'
                : 'border-success/70 bg-success/15'),
          phase === 'done' && 'border-input bg-background/70',
        )}
      >
        {/* subtle corner ticks for idle/other states */}
        {phase !== 'stimulus' ? (
          <>
            <span className="pointer-events-none absolute left-3 top-3 h-4 w-4 rounded-tl border-l-2 border-t-2 border-input" />
            <span className="pointer-events-none absolute right-3 top-3 h-4 w-4 rounded-tr border-r-2 border-t-2 border-input" />
            <span className="pointer-events-none absolute bottom-3 left-3 h-4 w-4 rounded-bl border-b-2 border-l-2 border-input" />
            <span className="pointer-events-none absolute bottom-3 right-3 h-4 w-4 rounded-br border-b-2 border-r-2 border-input" />
          </>
        ) : null}

        {phase === 'idle' ? (
          <>
            <div className="flex h-12 w-12 items-center justify-center rounded-full border border-info/30 bg-info/10">
              <Timer className="h-5 w-5 text-info" />
            </div>
            <div className="mt-3 text-lg font-semibold tracking-tight text-foreground">
              Tes Reaksi Visual — 5 Stimulus
            </div>
            <p className="mt-1 max-w-md text-xs text-muted-foreground">
              Tunggu area berubah terang, lalu klik atau tekan{' '}
              <kbd className="rounded border border-input bg-muted px-1.5 py-0.5 font-mono text-[10px] text-foreground">
                Spacebar
              </kbd>
              .
            </p>
            <Button
              className="mt-4"
              onClick={(e) => {
                e.stopPropagation();
                beginTest();
              }}
            >
              <Play className="h-4 w-4" />
              Mulai Tes
            </Button>
          </>
        ) : null}

        {phase === 'waiting' ? (
          <>
            <div className="flex items-center gap-2.5">
              <span className="relative flex h-3 w-3">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-warning opacity-70" />
                <span className="relative inline-flex h-3 w-3 rounded-full bg-warning" />
              </span>
              <span className="micro-label text-warning">Stimulus {trialNumber} / {TOTAL_STIMULI}</span>
            </div>
            <div className="mt-3 text-4xl font-bold tracking-tight text-warning sm:text-5xl">
              TUNGGU…
            </div>
            <p className="mt-2 text-xs text-muted-foreground">
              Jangan tekan sebelum area terang — terlalu awal dihitung{' '}
              <span className="text-destructive">false start</span>.
            </p>
          </>
        ) : null}

        {phase === 'stimulus' ? (
          <>
            <div className="text-xs font-extrabold uppercase tracking-[0.32em] text-background/80">
              Stimulus {trialNumber} / {TOTAL_STIMULI}
            </div>
            <div className="mt-1 text-5xl font-black tracking-tight text-background sm:text-6xl">
              TEKAN!
            </div>
            <div className="mt-2 rounded-full border border-border bg-background/10 px-3 py-1 text-[11px] font-bold uppercase tracking-widest text-background">
              Klik area · atau tekan Spacebar
            </div>
          </>
        ) : null}

        {phase === 'feedback' && feedback ? (
          <>
            <div
              className={cn(
                'font-mono text-4xl font-bold leading-none tabular-nums sm:text-5xl',
                feedback.kind === 'false'
                  ? 'text-destructive'
                  : feedback.kind === 'lapse'
                    ? 'text-warning'
                    : 'text-success',
              )}
            >
              {feedback.title}
            </div>
            <div
              className={cn(
                'mt-3 text-xs font-semibold',
                feedback.kind === 'false'
                  ? 'text-destructive/90'
                  : feedback.kind === 'lapse'
                    ? 'text-warning/90'
                    : 'text-success/90',
              )}
            >
              {feedback.text}
            </div>
            <div className="mt-2 text-[11px] text-muted-foreground">
              {feedback.kind === 'false'
                ? 'Stimulus yang sama akan diulang…'
                : results.length >= TOTAL_STIMULI
                  ? 'Menghitung hasil akhir…'
                  : 'Bersiap untuk stimulus berikutnya…'}
            </div>
          </>
        ) : null}

        {phase === 'done' ? (
          <>
            <div className="flex h-12 w-12 items-center justify-center rounded-full border border-success/30 bg-success/10">
              <CheckCircle2 className="h-5 w-5 text-success" />
            </div>
            <div className="mt-3 text-lg font-semibold tracking-tight text-foreground">
              5 dari 5 stimulus selesai
            </div>
            <p className="mt-1 text-xs text-muted-foreground">
              Rata-rata reaksi <span className="tabular text-foreground">{avg} ms</span> · hasil
              tersimpan ke log HSE.
            </p>
            <Button
              variant="outline"
              className="mt-3"
              onClick={(e) => {
                e.stopPropagation();
                beginTest();
              }}
            >
              <RotateCcw className="h-4 w-4" />
              Ulangi Tes
            </Button>
          </>
        ) : null}

        {running ? (
          <div className="pointer-events-none absolute bottom-2.5 left-1/2 -translate-x-1/2 text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
            {phase === 'stimulus' ? '' : 'Area respons aktif'}
          </div>
        ) : null}
      </div>

      {/* live metrics */}
      <div className="grid grid-cols-3 gap-2.5">
        <StatBox
          label="Rata-rata Reaksi"
          value={results.length > 0 ? String(avg) : '—'}
          unit="ms"
          tone={results.length === 0 ? 'slate' : avg >= operator.baselineMs * 1.35 ? 'amber' : 'emerald'}
          hint={`Baseline ${operator.baselineMs} ms`}
        />
        <StatBox
          label="Lapse (> 500 ms)"
          value={String(lapses)}
          unit="x"
          tone={lapses > 0 ? 'amber' : 'slate'}
          hint="Ambang batas 500 ms"
        />
        <StatBox
          label="False Start"
          value={String(falseStarts)}
          unit="x"
          tone={falseStarts > 0 ? 'rose' : 'slate'}
          hint="Respon sebelum stimulus"
        />
      </div>

      {verdict ? (
        <VerdictBanner
          status={verdict}
          metrics={[
            { label: 'Rata-rata', value: String(avg), unit: 'ms' },
            { label: 'Lapse', value: String(lapses), unit: 'x' },
            { label: 'False Start', value: String(falseStarts), unit: 'x' },
          ]}
        />
      ) : (
        <div className="flex items-center gap-2 rounded-lg border border-border bg-background/40 px-3 py-2.5 text-[11px] text-muted-foreground">
          <Info className="h-3.5 w-3.5 shrink-0 text-info" />
          <span>
            <span className="font-semibold text-success">FIT</span> &lt;1,35× baseline ·{' '}
            <span className="font-semibold text-warning">RETEST</span> 1 lapse / ≥1,35× ·{' '}
            <span className="font-semibold text-destructive">UNFIT</span> ≥2 lapse / ≥1,8×.
          </span>
        </div>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  Tab 1B — Biometric Vital-Sign Station                             */
/* ------------------------------------------------------------------ */

const WAVE_SAMPLES = 120;
const PPG_DURATION_MS = 5200;
const PPG_TICK_MS = 70;

type BioStatus = 'idle' | 'measuring' | 'done';

function BiometricTest({ operator }: { operator: Operator }) {
  const recordFatigue = useDemoStore((s) => s.recordFatigue);
  const vitals = operator.vitals;

  const [status, setStatus] = useState<BioStatus>('idle');
  const [progress, setProgress] = useState(0);
  const [samples, setSamples] = useState<number[]>(() => new Array<number>(WAVE_SAMPLES).fill(0));
  const [live, setLive] = useState({ spo2: 0, hr: 0, hrv: 0 });

  const phaseRef = useRef(0);
  const samplesRef = useRef<number[]>(new Array<number>(WAVE_SAMPLES).fill(0));
  const startAtRef = useRef(0);
  const lastTickRef = useRef(0);
  const timerRef = useRef<number | null>(null);

  const stopTimer = () => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
  };

  const finishMeasurement = () => {
    stopTimer();
    setStatus('done');
    setProgress(100);
    setLive({ spo2: vitals.spo2, hr: vitals.hr, hrv: vitals.hrv });
    const verdict = verdictFromVitals(vitals);
    recordFatigue({
      operatorId: operator.id,
      operatorName: operator.name,
      status: verdict,
      method: 'Biometric',
      spo2: vitals.spo2,
      hr: vitals.hr,
      hrv: vitals.hrv,
      pupilReflex: null,
      sqiValid: true,
    });
  };

  const startMeasurement = () => {
    stopTimer();
    phaseRef.current = 0;
    samplesRef.current = new Array<number>(WAVE_SAMPLES).fill(0);
    setSamples(samplesRef.current);
    setLive({ spo2: Math.max(85, vitals.spo2 - 2), hr: vitals.hr + 6, hrv: Math.round(vitals.hrv * 0.85) });
    setProgress(0);
    setStatus('measuring');
    startAtRef.current = performance.now();
    lastTickRef.current = startAtRef.current;

    timerRef.current = window.setInterval(() => {
      const now = performance.now();
      const elapsed = now - startAtRef.current;
      const p = Math.min(1, elapsed / PPG_DURATION_MS);
      const dt = Math.min(0.12, Math.max(0.03, (now - lastTickRef.current) / 1000));
      lastTickRef.current = now;

      // Advance the PPG phase by real elapsed time, shaped to the operator's HR.
      phaseRef.current += (vitals.hr / 60) * Math.PI * 2 * dt;
      const phase = phaseRef.current;
      const wave =
        Math.sin(phase) * 0.55 +
        Math.sin(2 * phase + 0.6) * 0.22 +
        Math.sin(3 * phase + 1.1) * 0.06 +
        (Math.random() - 0.5) * 0.035;
      samplesRef.current = [...samplesRef.current.slice(1), wave];
      setSamples(samplesRef.current);

      const wobble = Math.random() - 0.5;
      const spo2Live = Math.round(vitals.spo2 - (1 - p) * 2 + wobble * 0.9);
      const hrLive = Math.round(vitals.hr + Math.sin(phase * 0.22) * (1 + (1 - p) * 5) + wobble * 2);
      const hrvLive = Math.round(vitals.hrv * (0.85 + 0.15 * p) + wobble * 3);
      setLive({
        spo2: Math.min(100, Math.max(80, spo2Live)),
        hr: Math.max(45, hrLive),
        hrv: Math.max(5, hrvLive),
      });
      setProgress(Math.round(p * 100));

      if (p >= 1) finishMeasurement();
    }, PPG_TICK_MS);
  };

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) window.clearInterval(timerRef.current);
    };
  }, []);

  const measuring = status === 'measuring';
  const done = status === 'done';

  const shown = done ? vitals : live;
  const spo2Value = status === 'idle' ? null : shown.spo2;
  const hrValue = status === 'idle' ? null : shown.hr;
  const hrvValue = status === 'idle' ? null : shown.hrv;

  const verdict = done ? verdictFromVitals(vitals) : null;

  // PPG polyline / area path
  const linePath = samples
    .map((value, i) => {
      const x = (i / (WAVE_SAMPLES - 1)) * 360;
      const y = 46 - value * 34;
      return `${i === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`;
    })
    .join(' ');
  const areaPath = `${linePath} L 360 96 L 0 96 Z`;
  const lastValue = samples[samples.length - 1] ?? 0;
  const dotX = 360;
  const dotY = 46 - lastValue * 34;

  // Pupillometry simulation derived from operator profile
  const redness = vitals.redness;
  const pupilDiff = Math.abs(vitals.pupilLeft - vitals.pupilRight);
  const reflex =
    redness === 'Sedang'
      ? { text: 'Melambat', tone: 'rose' as const }
      : redness === 'Ringan'
        ? { text: 'Melambat ringan', tone: 'amber' as const }
        : { text: 'Normal', tone: 'emerald' as const };
  const rednessCheck =
    redness === 'Sedang'
      ? { text: 'Sedang', tone: 'rose' as const }
      : redness === 'Ringan'
        ? { text: 'Ringan', tone: 'amber' as const }
        : { text: 'Tidak ada', tone: 'emerald' as const };
  const symmetry =
    pupilDiff > 0.6
      ? { text: 'Anisocoria', tone: 'rose' as const }
      : pupilDiff > 0.3
        ? { text: 'Asimetris ringan', tone: 'amber' as const }
        : { text: 'Simetris', tone: 'emerald' as const };

  const pupilStage =
    progress < 45 ? 'Memindai refleks pupil…' : progress < 80 ? 'Memeriksa sklera…' : 'Menganalisis simetri…';

  return (
    <div className="space-y-4">
      {/* PPG waveform panel */}
      <div className="panel-inset theme-dark relative overflow-hidden p-3">
        <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Waves className="h-4 w-4 text-info" />
            <span className="micro-label text-[10px]">Gelombang PPG · Finger Pulse Oximeter</span>
          </div>
          <ToneBadge
            tone={measuring ? 'cyan' : done ? 'emerald' : 'slate'}
            pulse={measuring}
            className="text-[10px]"
          >
            {measuring ? 'MENGUKUR' : done ? 'SELESAI' : 'SIAP'}
          </ToneBadge>
        </div>

        <div className="relative h-[112px] w-full overflow-hidden rounded-md bg-background/80">
          <svg
            viewBox="0 0 360 96"
            preserveAspectRatio="none"
            className="h-full w-full"
            role="img"
            aria-label="Grafik gelombang PPG real-time"
          >
            <defs>
              <linearGradient id="ppg-line" x1="0" y1="0" x2="1" y2="0">
                <stop offset="0%" stopColor="#a1a1aa" stopOpacity="0.25" />
                <stop offset="35%" stopColor="#e4e4e7" />
                <stop offset="100%" stopColor="#d4d4d8" />
              </linearGradient>
              <linearGradient id="ppg-area" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#e4e4e7" stopOpacity="0.28" />
                <stop offset="100%" stopColor="#e4e4e7" stopOpacity="0" />
              </linearGradient>
            </defs>
            {/* grid */}
            {[24, 48, 72].map((y) => (
              <line key={y} x1="0" y1={y} x2="360" y2={y} stroke="#27272a" strokeWidth="0.6" />
            ))}
            {[60, 120, 180, 240, 300].map((x) => (
              <line key={x} x1={x} y1="0" x2={x} y2="96" stroke="#27272a" strokeWidth="0.6" />
            ))}
            <path d={areaPath} fill="url(#ppg-area)" />
            <path
              d={linePath}
              fill="none"
              stroke="url(#ppg-line)"
              strokeWidth="2.4"
              strokeLinecap="round"
              strokeLinejoin="round"
              style={{ filter: 'drop-shadow(0 0 5px rgba(228,228,231,0.65))' }}
            />
            {status !== 'idle' ? <circle cx={dotX} cy={dotY} r="3.2" fill="#e4e4e7" /> : null}
          </svg>

          {status === 'idle' ? (
            <div className="absolute inset-0 flex items-center justify-center">
              <span className="rounded-md border border-border bg-background/80 px-3 py-1 text-[11px] text-muted-foreground">
                Tempelkan jari — gelombang tampil setelah mulai
              </span>
            </div>
          ) : null}
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-3">
          <Button
            size="sm"
            onClick={startMeasurement}
            disabled={measuring}
            variant={done ? 'outline' : 'default'}
          >
            {measuring ? (
              <>
                <Activity className="h-3.5 w-3.5 animate-pulse" />
                Mengukur…
              </>
            ) : done ? (
              <>
                <RotateCcw className="h-3.5 w-3.5" />
                Ulangi Ukur
              </>
            ) : (
              <>
                <Fingerprint className="h-3.5 w-3.5" />
                Mulai Ukur
              </>
            )}
          </Button>
          {measuring ? (
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                stopTimer();
                setStatus('idle');
                setProgress(0);
                samplesRef.current = new Array<number>(WAVE_SAMPLES).fill(0);
                setSamples(samplesRef.current);
                setLive({ spo2: 0, hr: 0, hrv: 0 });
              }}
            >
              <Square className="h-3 w-3" />
              Batalkan
            </Button>
          ) : null}
          <div className="min-w-[140px] flex-1">
            <Progress value={progress} className="h-1.5" />
          </div>
          <span className="tabular w-12 text-right text-xs text-muted-foreground">{progress}%</span>
        </div>
      </div>

      {/* metric cards */}
      <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
        <div className="panel-inset p-3">
          <div className="flex items-center justify-between">
            <span className="micro-label text-[10px]">SpO2</span>
            <HeartPulse className="h-3.5 w-3.5 text-info" />
          </div>
          <div
            className={cn(
              'mt-2 font-mono text-3xl font-bold leading-none tabular-nums',
              spo2Value === null ? 'text-muted-foreground/70' : VALUE_TONE_CLASS[toneForSpo2(spo2Value)],
            )}
          >
            {spo2Value === null ? '--' : spo2Value}
            <span className="ml-1 text-xs font-semibold text-muted-foreground">%</span>
          </div>
          <div className="mt-1.5 text-[10px] text-muted-foreground">Normal 95 – 100%</div>
        </div>

        <div className="panel-inset p-3">
          <div className="flex items-center justify-between">
            <span className="micro-label text-[10px]">Heart Rate</span>
            <Activity className="h-3.5 w-3.5 text-success" />
          </div>
          <div
            className={cn(
              'mt-2 font-mono text-3xl font-bold leading-none tabular-nums',
              hrValue === null ? 'text-muted-foreground/70' : VALUE_TONE_CLASS[toneForHr(hrValue)],
            )}
          >
            {hrValue === null ? '--' : hrValue}
            <span className="ml-1 text-xs font-semibold text-muted-foreground">bpm</span>
          </div>
          <div className="mt-1.5 text-[10px] text-muted-foreground">Normal 60 – 100 bpm</div>
        </div>

        <div className="panel-inset p-3">
          <div className="flex items-center justify-between">
            <span className="micro-label text-[10px]">HRV Index</span>
            <Waves className="h-3.5 w-3.5 text-warning" />
          </div>
          <div
            className={cn(
              'mt-2 font-mono text-3xl font-bold leading-none tabular-nums',
              hrvValue === null ? 'text-muted-foreground/70' : VALUE_TONE_CLASS[toneForHrv(hrvValue)],
            )}
          >
            {hrvValue === null ? '--' : hrvValue}
            <span className="ml-1 text-xs font-semibold text-muted-foreground">ms</span>
          </div>
          <div className="mt-1.5 text-[10px] text-muted-foreground">Sehat ≥ 30 ms</div>
        </div>

        <div className="panel-inset p-3">
          <div className="flex items-center justify-between">
            <span className="micro-label text-[10px]">Pupillometry</span>
            <Eye className="h-3.5 w-3.5 text-info" />
          </div>
          <div
            className={cn(
              'mt-2 font-mono text-xl font-bold leading-none tracking-tight',
              done ? VALUE_TONE_CLASS[reflex.tone] : measuring ? 'text-info' : 'text-muted-foreground/70',
            )}
          >
            {done ? reflex.text.toUpperCase() : measuring ? 'MEMINDAI' : '--'}
          </div>
          <div className="mt-1.5 text-[10px] text-muted-foreground">
            {done
              ? `${vitals.pupilLeft} / ${vitals.pupilRight} mm · sklera ${redness.toLowerCase()}`
              : measuring
                ? pupilStage
                : 'Refleks pupil & sklera'}
          </div>
        </div>
      </div>

      {/* pupillometry validation strip */}
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        {[
          { label: 'Refleks Pupil', check: reflex },
          { label: 'Kemerahan Sklera', check: rednessCheck },
          { label: 'Simetri Pupil', check: symmetry },
        ].map(({ label, check }) => {
          const active = done;
          return (
            <div
              key={label}
              className={cn(
                'flex items-center justify-between rounded-lg border px-3 py-2 transition-colors',
                active
                  ? check.tone === 'emerald'
                    ? 'border-success/30 bg-success/[0.07]'
                    : check.tone === 'amber'
                      ? 'border-warning/30 bg-warning/[0.07]'
                      : 'border-destructive/30 bg-destructive/[0.07]'
                  : 'border-border bg-background/40',
              )}
            >
              <div className="flex items-center gap-2">
                {active ? (
                  check.tone === 'emerald' ? (
                    <CheckCircle2 className="h-3.5 w-3.5 text-success" />
                  ) : (
                    <AlertTriangle
                      className={cn(
                        'h-3.5 w-3.5',
                        check.tone === 'amber' ? 'text-warning' : 'text-destructive',
                      )}
                    />
                  )
                ) : (
                  <Eye className="h-3.5 w-3.5 text-muted-foreground/70" />
                )}
                <span className="text-[11px] font-medium text-foreground/80">{label}</span>
              </div>
              <span
                className={cn(
                  'font-mono text-[11px] font-semibold',
                  active ? VALUE_TONE_CLASS[check.tone] : 'text-muted-foreground/70',
                )}
              >
                {active ? check.text : measuring ? '…' : '—'}
              </span>
            </div>
          );
        })}
      </div>

      {verdict ? (
        <VerdictBanner
          status={verdict}
          metrics={[
            { label: 'SpO2', value: String(vitals.spo2), unit: '%' },
            { label: 'HR', value: String(vitals.hr), unit: 'bpm' },
            { label: 'HRV', value: String(vitals.hrv), unit: 'ms' },
          ]}
        />
      ) : (
        <div className="flex items-center gap-2 rounded-lg border border-border bg-background/40 px-3 py-2.5 text-[11px] text-muted-foreground">
          <Info className="h-3.5 w-3.5 shrink-0 text-info" />
          <span>SpO2, HR, HRV, lalu validasi pupil otomatis menentukan status.</span>
        </div>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  Module shell                                                       */
/* ------------------------------------------------------------------ */

export function PreFatigueModule() {
  const operators = useDemoStore((s) => s.operators);
  const fatigueByOperator = useDemoStore((s) => s.fatigueByOperator);

  const [selectedId, setSelectedId] = useState<string>(operators[0]?.id ?? 'OP-001');
  const selectedOperator = operators.find((op) => op.id === selectedId) ?? operators[0];

  const counts = { FIT: 0, RETEST: 0, UNFIT: 0 } as Record<FatigueStatus, number>;
  for (const op of operators) {
    const res = fatigueByOperator[op.id];
    if (res) counts[res.status] += 1;
  }

  return (
    <div className="space-y-5">
      <ModuleHeader
        code="UC 1"
        eyebrow="Approved · Kesiapan Kerja"
        title="Kesiapan Kerja (Pre-Fatigue)"
        description="Uji kesiapan operator sebelum shift."
        info="Pemeriksaan objektif sebelum shift tanpa wearable. 1A Psychomotor Vigilance Task (PVT 5 stimulus), 1B SpO2, HR, HRV & pupil opsional. Hasil otomatis masuk log."
      />

      {/* ---------------- Operator check-in ---------------- */}
      <Card>
        <CardHeader className="flex-row flex-wrap items-center justify-between gap-3 space-y-0 pb-3">
          <div>
            <CardTitle className="flex items-center gap-2 text-sm">
              <CreditCard className="h-4 w-4 text-info" />
              Check-In Operator
              <span className="font-normal text-muted-foreground">· Tap RFID / NFC</span>
            </CardTitle>
            <CardDescription className="mt-0.5 text-xs">
              Pilih kartu untuk memuat profil & baseline.
            </CardDescription>
          </div>
          {selectedOperator ? (
            <div className="flex items-center gap-2 rounded-lg border border-info/30 bg-info/[0.07] px-3 py-1.5 text-xs">
              <span className="relative flex h-2 w-2">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-info opacity-70" />
                <span className="relative inline-flex h-2 w-2 rounded-full bg-info" />
              </span>
              <span className="text-muted-foreground">Operator aktif:</span>
              <span className="font-semibold text-info">
                {selectedOperator.name} · {selectedOperator.id}
              </span>
            </div>
          ) : null}
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {operators.map((op) => {
              const selected = op.id === selectedOperator?.id;
              const last = fatigueByOperator[op.id];
              return (
                <button
                  key={op.id}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => setSelectedId(op.id)}
                  className={cn(
                    'relative rounded-lg border p-3.5 text-left transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                    selected
                      ? 'glow-cyan border-info/60 bg-info/10'
                      : 'border-border bg-background/40 hover:border-input hover:bg-card/70',
                  )}
                >
                  <div className="flex items-start gap-2.5">
                    <div
                      className={cn(
                        'flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border font-mono text-sm font-bold',
                        selected
                          ? 'border-info/60 bg-info/20 text-info'
                          : 'border-input bg-muted text-foreground/80',
                      )}
                    >
                      {op.initials}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <div className="break-words text-sm font-semibold leading-tight text-foreground">
                            {op.name}
                          </div>
                          <div className="mt-0.5 text-[11px] leading-snug text-muted-foreground">
                            {op.role}
                          </div>
                          <div className="text-[10px] leading-snug text-muted-foreground">
                            {op.shift}
                          </div>
                        </div>
                        {last ? (
                          <ToneBadge
                            tone={STATUS_TONE[last.status]}
                            title={STATUS_DETAIL[last.status]}
                            className="shrink-0 text-[10px]"
                          >
                            {last.status}
                          </ToneBadge>
                        ) : null}
                      </div>
                      <div className="mt-2 flex items-center justify-between gap-2 font-mono text-[10px] text-muted-foreground">
                        <span className="flex items-center gap-1 whitespace-nowrap">
                          <CreditCard className="h-3 w-3" />
                          {op.rfid}
                        </span>
                        <span className="whitespace-nowrap">
                          Base <span className="text-foreground/80">{op.baselineMs} ms</span>
                        </span>
                      </div>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </CardContent>
      </Card>

      {/* ---------------- Test station + shift summary ---------------- */}
      {selectedOperator ? (
        <div className="grid grid-cols-12 gap-5">
          <Tabs defaultValue="pvt" className="col-span-12 xl:col-span-7">
            <Card>
              <CardHeader className="flex-row flex-wrap items-center justify-between gap-3 space-y-0 pb-4">
                <div>
                  <CardTitle className="flex items-center gap-2 text-sm">
                    <HeartPulse className="h-4 w-4 text-info" />
                    Stasiun Pemeriksaan
                  </CardTitle>
                  <CardDescription className="mt-0.5 text-xs">
                    Hasil otomatis tercatat di log.
                  </CardDescription>
                </div>
                <TabsList className="grid h-auto w-full grid-cols-1 gap-1 sm:inline-flex sm:h-10 sm:w-auto">
                  <TabsTrigger
                    value="pvt"
                    title="Psychomotor Vigilance Task"
                    aria-label="1A · Desktop PVT Terminal — Psychomotor Vigilance Task"
                    className="w-full sm:w-auto"
                  >
                    <Timer className="h-3.5 w-3.5" />
                    1A · Desktop PVT Terminal
                  </TabsTrigger>
                  <TabsTrigger
                    value="biometric"
                    title="SpO2, HR, HRV & Pupil Opsional"
                    aria-label="1B · Biometric Vital-Sign Station — SpO2, HR, HRV & Pupil Opsional"
                    className="w-full sm:w-auto"
                  >
                    <HeartPulse className="h-3.5 w-3.5" />
                    1B · Biometric Vital-Sign Station
                  </TabsTrigger>
                </TabsList>
              </CardHeader>
              <CardContent>
                <TabsContent value="pvt" className="mt-0">
                  <PvtTest key={`pvt-${selectedOperator.id}`} operator={selectedOperator} />
                </TabsContent>
                <TabsContent value="biometric" className="mt-0">
                  <BiometricTest key={`bio-${selectedOperator.id}`} operator={selectedOperator} />
                </TabsContent>
              </CardContent>
            </Card>
          </Tabs>

          <Card className="col-span-12 flex flex-col xl:col-span-5">
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-2 text-sm">
                <ShieldCheck className="h-4 w-4 text-info" />
                Ringkasan Kesiapan Shift
              </CardTitle>
              <CardDescription className="mt-0.5 text-xs">
                Status terakhir per operator.
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-1 flex-col gap-4">
              <div className="grid grid-cols-3 gap-2.5">
                {(['FIT', 'RETEST', 'UNFIT'] as FatigueStatus[]).map((status) => {
                  const tone = STATUS_TONE[status];
                  const valueClass =
                    tone === 'emerald'
                      ? 'text-success'
                      : tone === 'amber'
                        ? 'text-warning'
                        : 'text-destructive';
                  const dotClass =
                    tone === 'emerald'
                      ? 'bg-success'
                      : tone === 'amber'
                        ? 'bg-warning'
                        : 'bg-destructive';
                  return (
                    <div key={status} className="panel-inset p-3" title={STATUS_DETAIL[status]}>
                      <div className="flex items-center gap-1.5">
                        <span className={cn('h-1.5 w-1.5 rounded-full', dotClass)} />
                        <span className="micro-label text-[10px]">{status}</span>
                      </div>
                      <div className={cn('mt-2 font-mono text-3xl font-bold leading-none tabular-nums', valueClass)}>
                        {counts[status]}
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="space-y-2">
                {operators.map((op) => {
                  const res = fatigueByOperator[op.id];
                  return (
                    <div
                      key={op.id}
                      className="flex items-center gap-3 rounded-lg border border-border bg-background/40 px-3 py-2.5"
                    >
                      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-input bg-muted font-mono text-[11px] font-bold text-foreground">
                        {op.initials}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="break-words text-xs font-semibold leading-snug text-foreground">
                          {op.name}
                        </div>
                        <div className="truncate text-[10px] text-muted-foreground">
                          {res
                            ? `${res.method === 'PVT' ? `PVT ${res.avgMs} ms` : `Biometric ${res.spo2}% / ${res.hr} bpm`} · ${formatTime(res.timestamp)}`
                            : 'Belum ada pemeriksaan'}
                        </div>
                      </div>
                      {res ? (
                        <ToneBadge
                          tone={STATUS_TONE[res.status]}
                          title={STATUS_DETAIL[res.status]}
                          className="shrink-0 text-[10px]"
                        >
                          {res.status}
                        </ToneBadge>
                      ) : (
                        <span className="text-[10px] text-muted-foreground/70">—</span>
                      )}
                    </div>
                  );
                })}
              </div>

              {counts.UNFIT > 0 ? (
                <Alert variant="destructive" className="py-2.5">
                  <AlertTriangle className="h-4 w-4" />
                  <AlertTitle className="text-xs">
                    {counts.UNFIT} operator berstatus UNFIT
                  </AlertTitle>
                  <AlertDescription className="text-[11px] text-destructive/80">
                    Tidak diizinkan bekerja hingga dinyatakan FIT.
                  </AlertDescription>
                </Alert>
              ) : null}
            </CardContent>
          </Card>
        </div>
      ) : null}
    </div>
  );
}
