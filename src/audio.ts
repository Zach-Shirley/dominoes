// All sound is synthesised with Web Audio: no audio files, nothing to license.
// A tiny engine: configure a looping chord progression with an optional lead line, then call sfx helpers.

export interface MusicCfg {
  bpm: number;                 // beats per minute (one step = an eighth note)
  chords: number[][];          // one chord (midi notes) per bar of 8 steps
  lead?: number[][];           // per bar, 8 midi notes (0 = rest)
  bass?: boolean;
  wave?: OscillatorType;
  vol?: number;
}

let ctx: AudioContext | null = null;
let master: GainNode, sfxBus: GainNode, musicBus: GainNode, verb: ConvolverNode;
let KEY = 'game';
let cfg: MusicCfg | null = null;
const prefs = { music: true, sfx: true };
const MUSIC_VOL = 0.28;
let timer: number | null = null;
let nextT = 0, step = 0, bar = 0;

export function initAudio(key: string, music: MusicCfg) {
  KEY = key; cfg = music;
  prefs.music = localStorage.getItem(`${key}.music`) !== '0';
  prefs.sfx = localStorage.getItem(`${key}.sfx`) !== '0';
}

function ensure() {
  if (ctx) return ctx;
  const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  if (!AC) return null;
  ctx = new AC();
  master = ctx.createGain(); master.gain.value = 0.85; master.connect(ctx.destination);
  verb = ctx.createConvolver();
  const len = Math.floor(ctx.sampleRate * 2.2), buf = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) { const d = buf.getChannelData(ch); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.5); }
  verb.buffer = buf;
  const wet = ctx.createGain(); wet.gain.value = 0.35; verb.connect(wet).connect(master);
  sfxBus = ctx.createGain(); sfxBus.gain.value = prefs.sfx ? 0.8 : 0; sfxBus.connect(master);
  musicBus = ctx.createGain(); musicBus.gain.value = prefs.music ? (cfg?.vol ?? MUSIC_VOL) : 0; musicBus.connect(master); musicBus.connect(verb);
  return ctx;
}
export function unlock() {
  const c = ensure();
  if (!c) return;
  if (c.state === 'suspended') c.resume();
  if (!timer && cfg) startMusic();
}
export const getPrefs = () => ({ ...prefs });
export function setMusic(on: boolean) {
  prefs.music = on; localStorage.setItem(`${KEY}.music`, on ? '1' : '0');
  if (ctx) musicBus.gain.setTargetAtTime(on ? (cfg?.vol ?? MUSIC_VOL) : 0, ctx.currentTime, 0.1);
}
export function setSfx(on: boolean) {
  prefs.sfx = on; localStorage.setItem(`${KEY}.sfx`, on ? '1' : '0');
  if (ctx) sfxBus.gain.setTargetAtTime(on ? 0.8 : 0, ctx.currentTime, 0.05);
}

export const mtof = (m: number) => 440 * 2 ** ((m - 69) / 12);

/** Play a single enveloped oscillator note on a bus (defaults to the sfx bus). */
export function tone(t: number, f: number, vol: number, dur: number, type: OscillatorType = 'sine', f2?: number, bus?: AudioNode) {
  const c = ctx!;
  const o = c.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, t);
  if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + dur);
  const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.006); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(bus ?? sfxBus); o.start(t); o.stop(t + dur + 0.05);
}
export function noise(t: number, vol: number, dur: number, freq: number) {
  const c = ctx!;
  const b = c.createBuffer(1, Math.max(1, Math.floor(c.sampleRate * dur)), c.sampleRate);
  const d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  const n = c.createBufferSource(); n.buffer = b;
  const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = freq;
  const g = c.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  n.connect(f).connect(g).connect(sfxBus); n.start(t);
}
/** Run a sound effect: the callback gets the start time. No-op while sfx are off or audio is unavailable. */
export function sfx(fn: (t: number) => void) {
  const c = ensure(); if (!c || !prefs.sfx) return;
  fn(c.currentTime + 0.005);
}

function startMusic() {
  if (!ctx || !cfg) return;
  nextT = ctx.currentTime + 0.1; step = 0; bar = 0;
  timer = window.setInterval(schedule, 120);
}
function schedule() {
  if (!ctx || !cfg) return;
  const stepDur = 60 / cfg.bpm / 2;
  while (nextT < ctx.currentTime + 0.4) {
    const chord = cfg.chords[bar % cfg.chords.length];
    const wave = cfg.wave ?? 'triangle';
    if (step === 0) {
      if (cfg.bass !== false) tone(nextT, mtof(chord[0] - 12), 0.22, stepDur * 7.5, 'sine', undefined, musicBus);
      chord.forEach(n => tone(nextT, mtof(n), 0.035, stepDur * 8, 'sine', undefined, musicBus));
    }
    // soft arpeggio
    const arp = chord[(step % 4 === 0 ? 0 : step % 4 === 2 ? 2 : step % 3) % chord.length];
    tone(nextT, mtof(arp + 12), 0.05, stepDur * 1.4, wave, undefined, musicBus);
    const lead = cfg.lead?.[bar % cfg.lead.length]?.[step];
    if (lead) tone(nextT, mtof(lead), 0.07, stepDur * 2.2, 'sine', undefined, musicBus);
    nextT += stepDur;
    if (++step >= 8) { step = 0; bar++; }
  }
}
