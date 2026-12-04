import { initAudio, sfx, tone, noise, mtof } from './audio';

// Original late-night loop: soft major-seventh chords, sparse marimba-ish lead.
initAudio('dominoes', {
  bpm: 88,
  chords: [[55, 59, 62, 66], [52, 55, 59, 62], [57, 60, 64, 67], [50, 54, 57, 60]],
  lead: [[0, 0, 83, 0, 79, 0, 0, 74], [0, 0, 79, 0, 0, 76, 0, 0], [0, 0, 81, 0, 84, 0, 79, 0], [0, 78, 0, 0, 74, 0, 0, 0]],
  wave: 'sine',
});
export type Fx = 'clack' | 'draw' | 'pass' | 'win' | 'lose' | 'select' | 'click' | 'illegal' | 'deal';
export function play(k: Fx) {
  sfx(t => {
    switch (k) {
      case 'clack': tone(t, 420, 0.18, 0.05, 'square', 200); noise(t, 0.14, 0.05, 2600); tone(t + 0.02, 120, 0.12, 0.1, 'sine', 70); break;
      case 'draw': noise(t, 0.08, 0.1, 900); tone(t, 260, 0.06, 0.08, 'triangle', 180); break;
      case 'pass': tone(t, 300, 0.08, 0.14, 'sine', 200); break;
      case 'win': [67, 71, 74, 79, 83].forEach((m, i) => tone(t + i * 0.1, mtof(m), 0.1, 0.6, 'triangle')); break;
      case 'lose': [67, 63, 58, 55].forEach((m, i) => tone(t + i * 0.15, mtof(m), 0.09, 0.5, 'triangle')); break;
      case 'select': tone(t, 700, 0.05, 0.05, 'sine'); break;
      case 'click': tone(t, 880, 0.05, 0.05, 'sine'); break;
      case 'illegal': tone(t, 130, 0.08, 0.12, 'square'); break;
      case 'deal': for (let i = 0; i < 5; i++) noise(t + i * 0.06, 0.07, 0.05, 2200); break;
    }
  });
}
export { unlock, getPrefs, setMusic, setSfx } from './audio';
