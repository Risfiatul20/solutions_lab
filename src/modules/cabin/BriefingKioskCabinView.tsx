import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  CreditCard,
  HeartPulse,
  Play,
  ShieldCheck,
  ShieldX,
  Timer,
} from 'lucide-react';

import { ToneBadge } from '@/components/layout/StatusBadge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { cn, formatTime } from '@/lib/utils';
import { pvtVerdict } from '@/modules/uc1-fatigue/PreFatigueModule';
import {
  useDemoStore,
  verdictFromVitals,
  type FatigueResult,
  type FatigueStatus,
  type Operator,
  type Tone,
} from '@/store/useDemoStore';

const TOTAL_STIMULI = 5;
const LAPSE_THRESHOLD_MS = 500;

const STATUS_TONE: Record<FatigueStatus, Tone> = {
  FIT: 'emerald',
  RETEST: 'amber',
  UNFIT: 'rose',
};

const STATUS_META: Record<
  FatigueStatus | 'NONE',
  {
    label: string;
    detail: string;
    box: string;
    bar: string;
    boxIcon: string;
    icon: typeof ShieldCheck;
  }
> = {
  FIT: {
    label: 'FIT',
    detail: 'Operator layak melanjutkan shift.',
    box: 'glow-emerald border-success/60 bg-success/10 text-success',
    bar: 'bg-success',
    boxIcon: 'border-success/40 bg-success/15',
    icon: ShieldCheck,
  },
  RETEST: {
    label: 'RETEST',
    detail: 'Istirahat ±15 menit, lalu ulangi pemeriksaan.',
    box: 'glow-amber border-warning/60 bg-warning/10 text-warning',
    bar: 'bg-warning',
    boxIcon: 'border-warning/40 bg-warning/15',
    icon: AlertTriangle,
  },
  UNFIT: {
    label: 'UNFIT',
    detail: 'Tidak layak kerja shift ini — laporkan ke pengawas.',
    box: 'glow-rose border-destructive/60 bg-destructive/10 text-destructive',
    bar: 'bg-destructive',
    boxIcon: 'border-destructive/40 bg-destructive/15',
    icon: ShieldX,
  },
  NONE: {
    label: 'BELUM TES',
    detail: 'Belum ada hasil — pilih operator lalu mulai pemeriksaan.',
    box: 'border-border bg-card text-foreground',
    bar: 'bg-muted-foreground/35',
    boxIcon: 'border-border bg-muted text-muted-foreground',
    icon: ClipboardCheck,
  },
};

type PvtPhase = 'waiting' | 'stimulus' | 'feedback' | 'done';

interface PvtFeedback {
  kind: 'hit' | 'lapse' | 'false';
  title: string;
  text: string;
}

interface PvtOutcome {
  avgMs: number;
  lapses: number;
  falseStarts: number;
  status: FatigueStatus;
}

function outcomeTone(status: FatigueStatus) {
  return STATUS_META[status];
}

/* ------------------------------------------------------------------ */
/*  Quick 5-stimulus PVT inside a modal (reuses existing verdict)      */
/* ------------------------------------------------------------------ */

function QuickPvt({ operator, onClose }: { operator: Operator; onClose: () => void }) {
  const recordFatigue = useDemoStore((s) => s.recordFatigue);

  const [phase, setPhase] = useState<PvtPhase>('waiting');
  const [trialResults, setTrialResults] = useState<number[]>([]);
  const [falseStarts, setFalseStarts] = useState(0);
  const [feedback, setFeedback] = useState<PvtFeedback | null>(null);
  const [outcome, setOutcome] = useState<PvtOutcome | null>(null);

  const phaseRef = useRef<PvtPhase>('waiting');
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
    const avgMs =
      allResults.length === 0
        ? 0
        : Math.round(allResults.reduce((sum, value) => sum + value, 0) / allResults.length);
    const lapses = allResults.filter((rt) => rt > LAPSE_THRESHOLD_MS).length;
    const status = pvtVerdict(avgMs, lapses, totalFalseStarts, operator.baselineMs);
    setOutcome({ avgMs, lapses, falseStarts: totalFalseStarts, status });
    setPhaseSafe('done');
    recordFatigue({
      operatorId: operator.id,
      operatorName: operator.name,
      status,
      method: 'PVT',
      avgMs,
      lapses,
      falseStarts: totalFalseStarts,
      baselineMs: operator.baselineMs,
    });
  };

  const scheduleNextStimulus = () => {
    setPhaseSafe('waiting');
    const delay = 900 + Math.random() * 1500;
    waitTimerRef.current = window.setTimeout(() => {
      waitTimerRef.current = null;
      stimulusAtRef.current = performance.now();
      setPhaseSafe('stimulus');
    }, delay);
  };

  const startTest = () => {
    clearTimers();
    resultsRef.current = [];
    falseStartsRef.current = 0;
    setTrialResults([]);
    setFalseStarts(0);
    setFeedback(null);
    setOutcome(null);
    scheduleNextStimulus();
  };

  const respond = () => {
    const current = phaseRef.current;

    if (current === 'waiting') {
      if (waitTimerRef.current !== null) {
        window.clearTimeout(waitTimerRef.current);
        waitTimerRef.current = null;
      }
      falseStartsRef.current += 1;
      setFalseStarts(falseStartsRef.current);
      setPhaseSafe('feedback');
      setFeedback({
        kind: 'false',
        title: 'TERLALU CEPAT',
        text: 'Tunggu sinyal muncul.',
      });
      feedbackTimerRef.current = window.setTimeout(() => {
        feedbackTimerRef.current = null;
        setFeedback(null);
        scheduleNextStimulus();
      }, 850);
      return;
    }

    if (current !== 'stimulus') return;

    const rt = Math.max(1, Math.round(performance.now() - stimulusAtRef.current));
    const nextResults = [...resultsRef.current, rt];
    resultsRef.current = nextResults;
    setTrialResults(nextResults);

    const isLapse = rt > LAPSE_THRESHOLD_MS;
    setPhaseSafe('feedback');
    setFeedback({
      kind: isLapse ? 'lapse' : 'hit',
      title: `${rt} ms`,
      text: isLapse ? 'LAPSE — respons melambat' : 'Respons tercatat',
    });

    feedbackTimerRef.current = window.setTimeout(
      () => {
        feedbackTimerRef.current = null;
        setFeedback(null);
        if (nextResults.length >= TOTAL_STIMULI) {
          finishTest(nextResults, falseStartsRef.current);
        } else {
          scheduleNextStimulus();
        }
      },
      isLapse ? 750 : 600,
    );
  };

  respondRef.current = respond;

  useEffect(() => {
    startTest();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Space' || e.key === ' ') {
        e.preventDefault();
        if (!e.repeat) respondRef.current();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      clearTimers();
      window.removeEventListener('keydown', onKeyDown);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const responseZoneClass =
    phase === 'stimulus'
      ? 'border-primary bg-primary text-primary-foreground shadow-lg'
      : feedback?.kind === 'hit'
        ? 'border-success/50 bg-success/10 text-success'
        : feedback?.kind === 'lapse'
          ? 'border-destructive/50 bg-destructive/10 text-destructive'
          : feedback?.kind === 'false'
            ? 'border-warning/50 bg-warning/10 text-warning'
            : 'border-border bg-background/50 text-foreground';

  const doneMeta = outcome ? outcomeTone(outcome.status) : null;

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent className="max-w-md p-5">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base">
            <Timer className="h-4 w-4" />
            PVT 5 Stimulus
          </DialogTitle>
          <DialogDescription className="text-xs">
            {operator.name} · baseline {operator.baselineMs} ms
          </DialogDescription>
        </DialogHeader>

        {phase === 'done' && outcome && doneMeta ? (
          <div className="space-y-3">
            <div className={cn('rounded-xl border p-4 text-center', doneMeta.box)}>
              <div className="font-mono text-4xl font-extrabold leading-none tracking-tight">
                {outcome.status}
              </div>
              <div className="mt-2 text-xs leading-relaxed opacity-85">{doneMeta.detail}</div>
              <div className="mt-3 grid grid-cols-3 gap-2 text-left">
                <div className="rounded-lg border border-border bg-background/50 px-2 py-2">
                  <div className="micro-label text-[9px]">Avg</div>
                  <div className="mt-1 font-mono text-lg font-bold leading-none tabular-nums">
                    {outcome.avgMs}
                    <span className="ml-0.5 text-[10px] font-semibold opacity-70">ms</span>
                  </div>
                </div>
                <div className="rounded-lg border border-border bg-background/50 px-2 py-2">
                  <div className="micro-label text-[9px]">Lapse</div>
                  <div className="mt-1 font-mono text-lg font-bold leading-none tabular-nums">
                    {outcome.lapses}
                  </div>
                </div>
                <div className="rounded-lg border border-border bg-background/50 px-2 py-2">
                  <div className="micro-label text-[9px]">False</div>
                  <div className="mt-1 font-mono text-lg font-bold leading-none tabular-nums">
                    {outcome.falseStarts}
                  </div>
                </div>
              </div>
            </div>
            <Button type="button" onClick={onClose} className="min-h-[52px] w-full font-bold">
              <CheckCircle2 className="h-4 w-4" />
              Selesai
            </Button>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2 font-mono text-[11px] tabular-nums text-muted-foreground">
              <span>
                Stimulus {Math.min(trialResults.length + 1, TOTAL_STIMULI)} / {TOTAL_STIMULI}
              </span>
              <span>{falseStarts > 0 ? `False start: ${falseStarts}` : 'Siap'}</span>
            </div>

            <div className="grid grid-cols-5 gap-1.5">
              {Array.from({ length: TOTAL_STIMULI }).map((_, index) => {
                const done = index < trialResults.length;
                const rt = trialResults[index];
                const lapse = typeof rt === 'number' && rt > LAPSE_THRESHOLD_MS;
                return (
                  <div
                    key={index}
                    className={cn(
                      'flex h-8 items-center justify-center rounded-md border font-mono text-[9px] font-bold tabular-nums',
                      done
                        ? lapse
                          ? 'border-destructive/60 bg-destructive/15 text-destructive'
                          : 'border-success/50 bg-success/15 text-success'
                        : 'border-input bg-background/50 text-muted-foreground/70',
                    )}
                  >
                    {done ? rt : index + 1}
                  </div>
                );
              })}
            </div>

            <button
              type="button"
              onPointerDown={(e) => {
                e.preventDefault();
                respondRef.current();
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  respondRef.current();
                }
              }}
              className={cn(
                'flex min-h-[220px] w-full flex-col items-center justify-center gap-2 rounded-2xl border-2 px-4 text-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                responseZoneClass,
              )}
            >
              {phase === 'stimulus' ? (
                <>
                  <span className="text-4xl font-extrabold tracking-tight sm:text-5xl">TEKAN!</span>
                  <span className="text-[11px] font-semibold opacity-80">Sentuh secepatnya</span>
                </>
              ) : phase === 'feedback' && feedback ? (
                <>
                  <span className="font-mono text-3xl font-extrabold leading-none tabular-nums sm:text-4xl">
                    {feedback.title}
                  </span>
                  <span className="text-xs font-semibold opacity-85">{feedback.text}</span>
                </>
              ) : (
                <>
                  <span className="text-xl font-extrabold tracking-wide">TUNGGU...</span>
                  <span className="text-[11px] font-medium text-muted-foreground">
                    Jangan tekan sebelum sinyal muncul
                  </span>
                </>
              )}
            </button>

            <Button
              type="button"
              variant="outline"
              onClick={onClose}
              className="min-h-[48px] w-full"
            >
              Batalkan
            </Button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

/* ------------------------------------------------------------------ */
/*  Kiosk Pos Briefing                                                 */
/* ------------------------------------------------------------------ */

function metricsFor(operator: Operator, result: FatigueResult | undefined) {
  if (!result) {
    return [
      { label: 'Baseline', value: String(operator.baselineMs), unit: 'ms' },
      { label: 'SpO2', value: String(operator.vitals.spo2), unit: '%' },
      { label: 'HR', value: String(operator.vitals.hr), unit: 'bpm' },
    ];
  }
  if (result.method === 'PVT') {
    return [
      { label: 'Avg PVT', value: String(result.avgMs ?? 0), unit: 'ms' },
      { label: 'Lapse', value: String(result.lapses ?? 0), unit: '' },
      { label: 'False Start', value: String(result.falseStarts ?? 0), unit: '' },
    ];
  }
  return [
    { label: 'SpO2', value: String(result.spo2 ?? 0), unit: '%' },
    { label: 'HR', value: String(result.hr ?? 0), unit: 'bpm' },
    { label: 'HRV', value: String(result.hrv ?? 0), unit: 'ms' },
  ];
}

export function BriefingKioskCabinView() {
  const operators = useDemoStore((s) => s.operators);
  const fatigueByOperator = useDemoStore((s) => s.fatigueByOperator);
  const recordFatigue = useDemoStore((s) => s.recordFatigue);

  const [selectedId, setSelectedId] = useState<string>(operators[0]?.id ?? 'OP-001');
  const [pvtOpen, setPvtOpen] = useState(false);

  const selectedOperator = operators.find((op) => op.id === selectedId) ?? operators[0];
  if (!selectedOperator) return null;

  const result = fatigueByOperator[selectedOperator.id];
  const statusKey: FatigueStatus | 'NONE' = result?.status ?? 'NONE';
  const meta = STATUS_META[statusKey];
  const StatusIcon = meta.icon;
  const metrics = metricsFor(selectedOperator, result);

  const counts: Record<FatigueStatus, number> = { FIT: 0, RETEST: 0, UNFIT: 0 };
  for (const op of operators) {
    const res = fatigueByOperator[op.id];
    if (res) counts[res.status] += 1;
  }

  const handleBiometric = () => {
    const v = selectedOperator.vitals;
    const status = verdictFromVitals(v);
    recordFatigue({
      operatorId: selectedOperator.id,
      operatorName: selectedOperator.name,
      status,
      method: 'Biometric',
      spo2: v.spo2,
      hr: v.hr,
      hrv: v.hrv,
      pupilReflex: Number(((v.pupilLeft + v.pupilRight) / 2).toFixed(1)),
      sqiValid: true,
    });
  };

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-3.5">
      {/* Mini header + shift counts */}
      <section className="panel flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 sm:px-4">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-border bg-background/60 text-foreground">
            <ClipboardCheck className="h-4 w-4" />
          </span>
          <div className="min-w-0">
            <div className="micro-label text-[10px]">Kiosk Pos Briefing</div>
            <div className="truncate text-xs font-semibold text-foreground">
              Check-in kesiapan operator
            </div>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          {(['FIT', 'RETEST', 'UNFIT'] as FatigueStatus[]).map((status) => {
            const tone = STATUS_TONE[status];
            return (
              <span
                key={status}
                className={cn(
                  'rounded-md border px-1.5 py-1 font-mono text-[10px] font-bold tabular-nums',
                  tone === 'emerald'
                    ? 'border-success/30 bg-success/10 text-success'
                    : tone === 'amber'
                      ? 'border-warning/30 bg-warning/10 text-warning'
                      : 'border-destructive/30 bg-destructive/10 text-destructive',
                )}
              >
                {status} {counts[status]}
              </span>
            );
          })}
        </div>
      </section>

      {/* Full-width verdict block */}
      <section
        aria-live="polite"
        aria-label={`Status kesiapan ${selectedOperator.name}: ${meta.label}`}
        className={cn('relative overflow-hidden rounded-2xl border p-4 sm:p-5', meta.box)}
      >
        <div className="relative flex items-center gap-3">
          <div
            className={cn(
              'flex h-14 w-14 shrink-0 items-center justify-center rounded-xl border',
              meta.boxIcon,
            )}
          >
            <StatusIcon className={cn('h-7 w-7', statusKey === 'UNFIT' && 'animate-pulse')} />
          </div>
          <div className="min-w-0 flex-1">
            <div className="break-words text-[11px] font-semibold uppercase leading-snug tracking-wider opacity-75">
              {selectedOperator.name} · {selectedOperator.role}
            </div>
            <div className="mt-0.5 text-4xl font-extrabold leading-none tracking-tight sm:text-5xl">
              {meta.label}
            </div>
            <div className="mt-1.5 text-xs leading-snug opacity-90">
              {meta.detail}
            </div>
          </div>
        </div>

        {result ? (
          <div className="relative mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-foreground/10 pt-2 text-[11px] opacity-80">
            <span>{result.method === 'PVT' ? 'PVT 5 stimulus' : 'Biometric'}</span>
            <span className="font-mono tabular-nums">{formatTime(result.timestamp)}</span>
          </div>
        ) : null}
      </section>

      {/* Metrics + primary actions */}
      <section className="panel p-4 sm:p-5">
        <div className="grid grid-cols-3 gap-2">
          {metrics.map((metric) => (
            <div key={metric.label} className="panel-inset px-2.5 py-2.5 text-center sm:px-3">
              <div className="micro-label text-[9px]">{metric.label}</div>
              <div className="mt-1.5 whitespace-nowrap font-mono text-2xl font-extrabold leading-none tabular-nums text-foreground sm:text-3xl">
                {metric.value}
                {metric.unit ? (
                  <span className="ml-0.5 text-[10px] font-semibold text-muted-foreground">
                    {metric.unit}
                  </span>
                ) : null}
              </div>
            </div>
          ))}
        </div>

        <div className="mt-3 grid grid-cols-2 gap-2.5">
          <Button
            type="button"
            size="lg"
            onClick={() => setPvtOpen(true)}
            className="min-h-[56px] px-3 text-sm font-extrabold"
          >
            <Play className="h-4 w-4" />
            Mulai PVT
          </Button>
          <Button
            type="button"
            size="lg"
            variant="outline"
            onClick={handleBiometric}
            className="min-h-[56px] px-3 text-sm font-extrabold"
          >
            <HeartPulse className="h-4 w-4" />
            Cek Biometrik
          </Button>
        </div>
        <p className="mt-2 text-center text-[10px] text-muted-foreground">
          PVT 5 stimulus memakai performance.now() · hasil otomatis masuk log &amp; dashboard.
        </p>
      </section>

      {/* Operator picker */}
      <section className="panel p-3.5 sm:p-4">
        <div className="mb-2.5 flex items-center justify-between gap-2">
          <div className="micro-label flex items-center gap-1.5 text-[10px]">
            <CreditCard className="h-3.5 w-3.5" />
            Pilih Operator
          </div>
          <span className="text-[10px] text-muted-foreground">Tap kartu RFID</span>
        </div>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {operators.map((op) => {
            const active = op.id === selectedOperator.id;
            const opResult = fatigueByOperator[op.id];
            return (
              <button
                key={op.id}
                type="button"
                aria-pressed={active}
                onClick={() => setSelectedId(op.id)}
                className={cn(
                  'flex min-h-[64px] items-center gap-3 rounded-xl border p-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                  active
                    ? 'border-primary bg-primary/10 ring-1 ring-primary'
                    : 'border-border bg-background/40 hover:bg-card',
                )}
              >
                <span
                  className={cn(
                    'flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border font-mono text-xs font-bold',
                    active
                      ? 'border-primary/40 bg-primary/15 text-foreground'
                      : 'border-input bg-muted text-foreground/80',
                  )}
                >
                  {op.initials}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block break-words text-sm font-semibold leading-snug text-foreground">
                    {op.name}
                  </span>
                  <span className="block break-words text-[10px] leading-snug text-muted-foreground">
                    {op.role} · {op.shift}
                  </span>
                </span>
                {opResult ? (
                  <ToneBadge tone={STATUS_TONE[opResult.status]} className="shrink-0 text-[10px]">
                    {opResult.status}
                  </ToneBadge>
                ) : (
                  <span className="shrink-0 rounded border border-border px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-muted-foreground">
                    Belum
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </section>

      {pvtOpen ? (
        <QuickPvt operator={selectedOperator} onClose={() => setPvtOpen(false)} />
      ) : null}
    </div>
  );
}
