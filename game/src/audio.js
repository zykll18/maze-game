// audio.js — soft WebAudio chimes, synthesized live; no sound files.

let audioContext = null;
let soundEnabled = true;

export function setSoundEnabled(enabled) {
  soundEnabled = enabled;
}

/** One short sine note with a gentle decay. */
function playNote(frequency, seconds, delay = 0, volume = 0.08) {
  if (!soundEnabled) return;
  try {
    audioContext ??= new (window.AudioContext || window.webkitAudioContext)();
    const start = audioContext.currentTime + delay;
    const oscillator = audioContext.createOscillator();
    const gain = audioContext.createGain();
    oscillator.type = 'sine';
    oscillator.frequency.value = frequency;
    gain.gain.setValueAtTime(volume, start);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + seconds);
    oscillator.connect(gain).connect(audioContext.destination);
    oscillator.start(start);
    oscillator.stop(start + seconds);
  } catch {
    // A browser without audio still plays a silent, complete game.
  }
}

export function playStep() { playNote(220, 0.05, 0, 0.015); }
export function playBump() { playNote(110, 0.09, 0, 0.05); }
export function playGem() { playNote(880, 0.16); playNote(1318, 0.22, 0.07); }
export function playKey() { playNote(659, 0.18); playNote(988, 0.3, 0.1); }
export function playGate() { playNote(392, 0.25); playNote(523, 0.35, 0.12); }
export function playWin() {
  [523, 659, 784, 1046].forEach((note, i) => playNote(note, 0.4, i * 0.13, 0.09));
}
