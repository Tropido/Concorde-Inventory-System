/**
 * Scan feedback: a beep and a vibration. iPhones have no navigator.vibrate and only play Web Audio
 * after a tap, so the full-screen flash (components/scanner.tsx) is the feedback that always works;
 * the beep joins in once the first tap or gun keystroke on a scan screen has unlocked audio.
 * Browser only.
 */

let ctx: AudioContext | null = null;

function context() {
  const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  ctx ??= Ctor ? new Ctor() : null;
  return ctx;
}

/** Call from a user gesture. Safari: play through the silent switch, then start a silent sound. */
export function unlockAudio() {
  try {
    const session = (navigator as unknown as { audioSession?: { type: string } }).audioSession;
    if (session && session.type !== "playback") session.type = "playback";
    const c = context();
    if (!c || c.state === "running") return;
    void c.resume();
    const osc = c.createOscillator();
    const gain = c.createGain();
    gain.gain.value = 0;
    osc.connect(gain).connect(c.destination);
    osc.start();
    osc.stop(c.currentTime + 0.01);
  } catch {
    // No audio on this device: the flash and the vibration remain.
  }
}

/** High beep and a short buzz for ok; two low beeps and a double buzz for refused. */
export function feedback(ok: boolean, opts: { sound?: boolean; vibrate?: boolean } = {}) {
  const sound = opts.sound ?? true;
  const vibrate = opts.vibrate ?? true;
  if (vibrate) navigator.vibrate?.(ok ? 80 : [120, 60, 120]);
  if (!sound) return;
  try {
    const c = context();
    if (!c) return;
    if (c.state === "suspended") void c.resume(); // Android allows it without a gesture; iOS ignores it
    const beep = (at: number, freq: number) => {
      const osc = c.createOscillator();
      const gain = c.createGain();
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.25, c.currentTime + at);
      gain.gain.exponentialRampToValueAtTime(0.001, c.currentTime + at + 0.14);
      osc.connect(gain).connect(c.destination);
      osc.start(c.currentTime + at);
      osc.stop(c.currentTime + at + 0.15);
    };
    beep(0, ok ? 1320 : 220);
    if (!ok) beep(0.2, 220);
  } catch {
    // Audio blocked: the flash and the vibration remain.
  }
}
