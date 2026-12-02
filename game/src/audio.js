// Small synthesised sounds (WebAudio, no files): a click, a chime for a forged root,
// a low buzz for a wrong word, and an arpeggio when the forge fuses a word.
export function createAudio() {
  let context = null;
  let muted = false;

  function ensure() {
    if (context) return context;
    try {
      const AudioContext = window.AudioContext ?? window.webkitAudioContext;
      context = new AudioContext();
    } catch {
      context = null;
    }
    return context;
  }

  function tone(frequency, start, duration, type = 'sine', volume = 0.12) {
    const ctx = ensure();
    if (!ctx || muted) return;
    if (ctx.state === 'suspended') void ctx.resume();
    const oscillator = ctx.createOscillator();
    const gain = ctx.createGain();
    oscillator.type = type;
    oscillator.frequency.value = frequency;
    gain.gain.setValueAtTime(0.0001, ctx.currentTime + start);
    gain.gain.exponentialRampToValueAtTime(volume, ctx.currentTime + start + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + start + duration);
    oscillator.connect(gain).connect(ctx.destination);
    oscillator.start(ctx.currentTime + start);
    oscillator.stop(ctx.currentTime + start + duration + 0.05);
  }

  return {
    unlock() {
      ensure();
    },
    setMuted(value) {
      muted = value;
    },
    isMuted() {
      return muted;
    },
    click() {
      tone(660, 0, 0.07, 'triangle', 0.08);
    },
    root() {
      tone(523.25, 0, 0.12);
      tone(783.99, 0.09, 0.18);
    },
    wrong() {
      tone(196, 0, 0.22, 'sawtooth', 0.06);
      tone(155.56, 0.1, 0.25, 'sawtooth', 0.05);
    },
    fuse() {
      [523.25, 659.25, 783.99, 1046.5].forEach((frequency, i) => tone(frequency, i * 0.09, 0.22));
    },
    end() {
      [392, 523.25, 659.25].forEach((frequency, i) => tone(frequency, i * 0.12, 0.3, 'triangle', 0.1));
    },
  };
}
