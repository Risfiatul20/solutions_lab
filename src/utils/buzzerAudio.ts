/**
 * Cabin buzzer generator — 100% local, zero audio assets.
 * Native Web Audio API: two stacked oscillators (square 880 Hz + sawtooth 1320 Hz)
 * pulsed every 520 ms gives a harsh industrial "beep-beep" alarm.
 *
 * Browser autoplay policy: call `primeBuzzer()` inside a click/tap handler
 * (user gesture) so the shared AudioContext is unlocked before `startBuzzer()`.
 */

let ctx: AudioContext | null = null;
let loopId: number | null = null;
let playing = false;
let activeOscillators: OscillatorNode[] = [];

type WindowWithWebkitAudio = Window & typeof globalThis & { webkitAudioContext?: typeof AudioContext };

function getContext(): AudioContext | null {
  if (ctx) return ctx;
  try {
    const Ctor =
      window.AudioContext ?? (window as WindowWithWebkitAudio).webkitAudioContext;
    if (!Ctor) return null;
    ctx = new Ctor();
    return ctx;
  } catch {
    return null;
  }
}

function scheduleBeep(context: AudioContext, at: number): void {
  const gain = context.createGain();
  gain.gain.setValueAtTime(0.0001, at);
  gain.gain.exponentialRampToValueAtTime(0.11, at + 0.012);
  gain.gain.setValueAtTime(0.11, at + 0.3);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.4);
  gain.connect(context.destination);

  // Slight downward chirp adds the "industrial piezo" character.
  const high = context.createOscillator();
  high.type = 'square';
  high.frequency.setValueAtTime(940, at);
  high.frequency.exponentialRampToValueAtTime(880, at + 0.36);

  const harmonic = context.createOscillator();
  harmonic.type = 'sawtooth';
  harmonic.frequency.setValueAtTime(1320, at);

  high.connect(gain);
  harmonic.connect(gain);

  high.start(at);
  harmonic.start(at);
  high.stop(at + 0.42);
  harmonic.stop(at + 0.42);

  activeOscillators.push(high, harmonic);
  high.onended = () => {
    activeOscillators = activeOscillators.filter((osc) => osc !== high && osc !== harmonic);
    try {
      gain.disconnect();
    } catch {
      /* already disconnected */
    }
  };
}

/** Unlock / resume the AudioContext. Must be called from a user gesture handler. */
export function primeBuzzer(): void {
  const context = getContext();
  if (context && context.state === 'suspended') {
    void context.resume().catch(() => undefined);
  }
}

/** Start the repeating buzzer. Safe to call repeatedly — only one loop ever runs. */
export function startBuzzer(): void {
  const context = getContext();
  if (!context) return;
  if (context.state === 'suspended') {
    void context.resume().catch(() => undefined);
  }
  if (playing) return;
  playing = true;
  scheduleBeep(context, context.currentTime + 0.02);
  loopId = window.setInterval(() => {
    if (ctx && playing) scheduleBeep(ctx, ctx.currentTime + 0.02);
  }, 520);
}

/** Stop the loop and silence any beeps that are still in flight. */
export function stopBuzzer(): void {
  playing = false;
  if (loopId !== null) {
    window.clearInterval(loopId);
    loopId = null;
  }
  for (const osc of activeOscillators) {
    try {
      osc.stop();
    } catch {
      /* already stopped */
    }
  }
  activeOscillators = [];
}

export function isBuzzerPlaying(): boolean {
  return playing;
}
