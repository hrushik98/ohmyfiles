import { mkdir, writeFile, readFile } from 'node:fs/promises';

const meta = JSON.parse(await readFile(new URL('../audio_meta.json', import.meta.url), 'utf8'));
const rate = 44100;
const duration = meta.voices.reduce((sum, voice) => sum + voice.duration_s, 0);
const bpm = 112;
const beat = 60 / bpm;
const samples = Math.ceil(duration * rate);
const left = new Float32Array(samples);
const right = new Float32Array(samples);
const toHz = (note) => 440 * 2 ** ((note - 69) / 12);
const progression = [
  [52, 55, 59, 62],
  [48, 52, 55, 59],
  [43, 50, 55, 59],
  [50, 54, 57, 62],
];
const seqNotes = progression.flat();
const clamp = (value) => Math.max(-1, Math.min(1, value));

for (let i = 0; i < samples; i += 1) {
  const t = i / rate;
  const beatPosition = t / beat;
  const beatIndex = Math.floor(beatPosition);
  const beatPhase = beatPosition - beatIndex;
  const barIndex = Math.floor(beatIndex / 4);
  const chord = progression[barIndex % progression.length];
  let l = 0;
  let r = 0;

  for (let n = 0; n < chord.length; n += 1) {
    const hz = toHz(chord[n]);
    const phase = 2 * Math.PI * hz * t;
    const breath = 0.82 + 0.18 * Math.sin(2 * Math.PI * 0.12 * t + n * 0.9);
    const pad = (Math.sin(phase) + 0.22 * Math.sin(phase * 2.002)) * breath * 0.008;
    l += pad * (n === 0 ? 1.05 : 1);
    r += pad * (n === 3 ? 1.07 : 1);
  }

  const eighthPosition = t / (beat / 2);
  const eighthIndex = Math.floor(eighthPosition);
  const eighthPhase = eighthPosition - eighthIndex;
  const note = toHz(seqNotes[eighthIndex % seqNotes.length] + 12);
  const pluckEnvelope = Math.exp(-eighthPhase * 8.5);
  const pluck = (Math.sin(2 * Math.PI * note * eighthPhase * (beat / 2))
    + 0.20 * Math.sin(2 * Math.PI * note * 2 * eighthPhase * (beat / 2)))
    * pluckEnvelope * 0.026;
  l += pluck * (eighthIndex % 2 ? 0.78 : 1.08);
  r += pluck * (eighthIndex % 2 ? 1.08 : 0.78);

  const kick = Math.exp(-beatPhase * 14) * Math.sin(2 * Math.PI * (72 - 25 * beatPhase) * beatPhase * beat) * 0.075;
  l += kick;
  r += kick;

  if (beatIndex % 4 === 1 || beatIndex % 4 === 3) {
    const snareEnvelope = Math.exp(-beatPhase * 24);
    const noise = Math.sin(i * 12.9898) * 0.65 + Math.sin(i * 78.233) * 0.35;
    const snap = noise * snareEnvelope * 0.010;
    l += snap;
    r += snap;
  }

  if (eighthIndex % 2 === 1) {
    const hatEnvelope = Math.exp(-eighthPhase * 45);
    const noise = Math.sin(i * 51.17) * 0.55 + Math.sin(i * 91.7) * 0.45;
    const hat = noise * hatEnvelope * 0.005;
    l += hat;
    r += hat * 0.92;
  }

  const fadeIn = Math.min(1, t / 0.45);
  const fadeOut = Math.min(1, (duration - t) / 1.25);
  const fade = Math.min(fadeIn, fadeOut);
  left[i] = clamp(l * fade);
  right[i] = clamp(r * fade);
}

const dataBytes = samples * 4;
const wav = Buffer.allocUnsafe(44 + dataBytes);
wav.write('RIFF', 0);
wav.writeUInt32LE(36 + dataBytes, 4);
wav.write('WAVE', 8);
wav.write('fmt ', 12);
wav.writeUInt32LE(16, 16);
wav.writeUInt16LE(1, 20);
wav.writeUInt16LE(2, 22);
wav.writeUInt32LE(rate, 24);
wav.writeUInt32LE(rate * 4, 28);
wav.writeUInt16LE(4, 32);
wav.writeUInt16LE(16, 34);
wav.write('data', 36);
wav.writeUInt32LE(dataBytes, 40);
for (let i = 0; i < samples; i += 1) {
  wav.writeInt16LE(Math.round(left[i] * 32767), 44 + i * 4);
  wav.writeInt16LE(Math.round(right[i] * 32767), 46 + i * 4);
}

const out = new URL('../assets/audio/ohmyfiles-pulse.wav', import.meta.url);
await mkdir(new URL('../assets/audio/', import.meta.url), { recursive: true });
await writeFile(out, wav);
console.log(`Original ${bpm} BPM tech pulse: ${duration.toFixed(3)}s → ${out.pathname}`);
