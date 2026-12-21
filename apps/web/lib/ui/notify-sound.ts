/**
 * A short two-note chime for new patient messages and new arrivals, made with
 * Web Audio (no sound file). Each device chooses on or off; the choice is kept
 * in this browser only. Browsers stay silent until the page has been clicked
 * once — that is their rule, not ours.
 */

const KEY = 'dt-notify-sound';
const EVENT = 'dt-notify-sound-change';

export function soundOn(): boolean {
  try {
    return localStorage.getItem(KEY) !== 'off';
  } catch {
    return true;
  }
}

export function setSoundOn(on: boolean): void {
  try {
    localStorage.setItem(KEY, on ? 'on' : 'off');
    window.dispatchEvent(new Event(EVENT));
  } catch {
    /* private mode: stays as it was */
  }
}

/** Call `cb` when the choice changes in this tab or another one. */
export function onSoundChange(cb: () => void): () => void {
  const storage = (e: StorageEvent) => e.key === KEY && cb();
  window.addEventListener(EVENT, cb);
  window.addEventListener('storage', storage);
  return () => {
    window.removeEventListener(EVENT, cb);
    window.removeEventListener('storage', storage);
  };
}

let ctx: AudioContext | null = null;

export function playChime(force = false): void {
  if (!force && !soundOn()) return;
  try {
    const Ctor =
      window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return;
    ctx ??= new Ctor();
    if (ctx.state === 'suspended') void ctx.resume();
    const now = ctx.currentTime;
    [880, 1318.5].forEach((freq, i) => {
      const osc = ctx!.createOscillator();
      const gain = ctx!.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      const start = now + i * 0.16;
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.25, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.35);
      osc.connect(gain).connect(ctx!.destination);
      osc.start(start);
      osc.stop(start + 0.4);
    });
  } catch {
    /* no audio on this device */
  }
}
