// Sound, synthesised with WebAudio and nothing else: no audio files, no network.
// A low thruster hum while thrusting, a sonar ping for the scan pulse, a three-note chime
// when a discovery is logged, a thud on impact and a soft beep while the hull is critical.
// Everything is created lazily on the first user gesture; mute silences it all.

export function createAudio() {
  let context = null;
  let master = null;
  let humOscillator = null;
  let humGain = null;
  let muted = false;
  let lastAlarm = 0;

  function ensure() {
    if (context !== null) return true;
    try {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      if (!AudioContext) return false;
      context = new AudioContext();
      master = context.createGain();
      master.gain.value = muted ? 0 : 0.5;
      master.connect(context.destination);
      humOscillator = context.createOscillator();
      humOscillator.type = 'sawtooth';
      humOscillator.frequency.value = 52;
      const humFilter = context.createBiquadFilter();
      humFilter.type = 'lowpass';
      humFilter.frequency.value = 240;
      humGain = context.createGain();
      humGain.gain.value = 0;
      humOscillator.connect(humFilter);
      humFilter.connect(humGain);
      humGain.connect(master);
      humOscillator.start();
    } catch {
      context = null;
      return false;
    }
    return true;
  }

  /** Call from any user gesture (key or click) so the browser allows sound. */
  function unlock() {
    if (!ensure()) return;
    if (context.state === 'suspended') context.resume().catch(() => {});
  }

  function tone(frequency, startAt, duration, type, volume) {
    if (!ensure() || muted) return;
    const oscillator = context.createOscillator();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(frequency, startAt);
    const gain = context.createGain();
    gain.gain.setValueAtTime(0, startAt);
    gain.gain.linearRampToValueAtTime(volume, startAt + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, startAt + duration);
    oscillator.connect(gain);
    gain.connect(master);
    oscillator.start(startAt);
    oscillator.stop(startAt + duration + 0.05);
  }

  function sweep(fromFrequency, toFrequency, duration, type, volume) {
    if (!ensure() || muted) return;
    const now = context.currentTime;
    const oscillator = context.createOscillator();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(fromFrequency, now);
    oscillator.frequency.exponentialRampToValueAtTime(toFrequency, now + duration);
    const gain = context.createGain();
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    oscillator.connect(gain);
    gain.connect(master);
    oscillator.start(now);
    oscillator.stop(now + duration + 0.05);
  }

  return {
    unlock,
    setMuted(next) {
      muted = next;
      if (master !== null) master.gain.value = muted ? 0 : 0.5;
      if (muted && humGain !== null) humGain.gain.value = 0;
    },
    isMuted() {
      return muted;
    },
    /** Thrust hum follows the throttle: on while thrusting, silent otherwise. */
    setThrust(on) {
      if (!ensure() || humGain === null) return;
      humGain.gain.setTargetAtTime(on && !muted ? 0.055 : 0, context.currentTime, 0.06);
    },
    ping() {
      sweep(880, 220, 0.7, 'sine', 0.22);
    },
    chime() {
      if (!ensure()) return;
      const now = context.currentTime;
      tone(523.25, now, 0.5, 'sine', 0.2);
      tone(659.25, now + 0.12, 0.5, 'sine', 0.2);
      tone(783.99, now + 0.24, 0.8, 'sine', 0.22);
    },
    hit() {
      sweep(160, 50, 0.25, 'square', 0.25);
    },
    dock() {
      if (!ensure()) return;
      const now = context.currentTime;
      tone(392, now, 0.3, 'triangle', 0.16);
      tone(523.25, now + 0.1, 0.4, 'triangle', 0.16);
    },
    /** A short beep, at most once a second, while the hull is critical. */
    alarm(nowMs) {
      if (nowMs - lastAlarm < 1000) return;
      lastAlarm = nowMs;
      tone(1046, context === null ? 0 : context.currentTime, 0.12, 'square', 0.08);
    },
  };
}
