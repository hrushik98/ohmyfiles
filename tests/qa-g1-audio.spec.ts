// End-to-end checks for the audio tools. Every test drives the real page, downloads the result and measures
// the decoded audio (length, sample rate, channels, pitch, level) with ffprobe and ffmpeg, which the fixture
// generator already requires.
import { test, expect, type Page } from '@playwright/test';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, writeFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { collapseLoops } from '../src/tools/transcribe';

const ORIGIN = process.env.BASE_URL || 'http://localhost:4173';
const fixture = (name: string) => path.resolve('tests/fixtures', name);
const scratch = mkdtempSync(path.join(tmpdir(), 'qa-g1-audio-'));
let counter = 0;

// Console warnings and errors are bugs. Each test collects them and must end with none it did not expect.
let problems: string[] = [];
let expectedProblems: RegExp[] = [];

test.setTimeout(300000);
test.beforeEach(async ({ context, page }) => {
  problems = []; expectedProblems = [];
  // Fail fast on a missing control, but give page loads room: other builds and browsers share this machine.
  page.setDefaultTimeout(30000);
  page.setDefaultNavigationTimeout(120000);
  await context.route('**/*', async route => {
    const r = route.request(); const url = new URL(r.url());
    if (url.protocol === 'http:' || url.protocol === 'https:') { expect(url.origin).toBe(ORIGIN); expect(r.method()).toBe('GET'); expect(r.postData()).toBeNull(); expect(url.search).toBe(''); }
    await route.continue();
  });
  page.on('console', message => { if (message.type() === 'warning' || message.type() === 'error') problems.push(`${message.type()}: ${message.text()}`); });
  page.on('pageerror', error => problems.push(`pageerror: ${error.message}`));
});
test.afterEach(() => { expect(problems.filter(text => !expectedProblems.some(pattern => pattern.test(text)))).toEqual([]); });

type Option = [label: string, value: string | boolean];
/** A control in the settings panel, found by the start of its label (a label that wraps a select also contains the option texts). */
const setting = (page: Page, label: string) => page.locator('fieldset.settings label').filter({ hasText: new RegExp('^' + label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')) }).locator('select, input').first();
async function open(page: Page, slug: string, files: string[], options: Option[] = []) {
  await page.goto('/audio/' + slug);
  await page.getByLabel('Select files', { exact: true }).setInputFiles(files.map(fixture));
  await setOptions(page, options);
}
async function setOptions(page: Page, options: Option[]) {
  for (const [label, value] of options) {
    const control = setting(page, label);
    if (typeof value === 'boolean') await control.setChecked(value);
    else if (await control.evaluate(element => element.tagName === 'SELECT')) await control.selectOption(value);
    else await control.fill(value);
  }
}
async function run(page: Page, button: string) {
  await page.getByRole('button', { name: button, exact: true }).click();
  await expect(page.getByRole('heading', { name: 'All done. All yours.' })).toBeVisible({ timeout: 100000 });
  const event = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download', exact: true }).first().click();
  const download = await event;
  return { name: download.suggestedFilename(), bytes: await readFile((await download.path())!), engine: await page.locator('.workspace, main').first().innerText() };
}
async function fails(page: Page, button: string, message: string | RegExp) {
  await page.getByRole('button', { name: button, exact: true }).click();
  await expect(page.getByRole('alert')).toContainText(message, { timeout: 60000 });
  await expect(page.getByRole('heading', { name: 'All done. All yours.' })).toHaveCount(0);
}

function save(bytes: Buffer, extension: string) { const file = path.join(scratch, `${counter += 1}.${extension}`); writeFileSync(file, bytes); return file; }
function probe(bytes: Buffer, extension: string) {
  const info = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_type,codec_name,sample_rate,channels,bit_rate:format=duration,bit_rate', '-of', 'json', save(bytes, extension)], { encoding: 'utf8' }));
  const audio = info.streams.find((s: { codec_type: string }) => s.codec_type === 'audio');
  return { codec: audio?.codec_name as string, sampleRate: Number(audio?.sample_rate), channels: Number(audio?.channels), duration: Number(info.format.duration), bitrate: Number(audio?.bit_rate || info.format.bit_rate), streams: info.streams.map((s: { codec_type: string }) => s.codec_type) as string[] };
}
const RATE = 16000;
/** Decodes to mono floats at 16 kHz. `channel` picks one channel of a stereo file instead of the mix. */
function decode(bytes: Buffer, extension: string, channel?: 0 | 1) {
  const pan = channel === undefined ? [] : ['-af', `pan=mono|c0=c${channel}`];
  const raw = execFileSync('ffmpeg', ['-v', 'error', '-i', save(bytes, extension), ...pan, '-ac', '1', '-ar', String(RATE), '-f', 'f32le', '-'], { maxBuffer: 1 << 28 });
  return new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength));
}
const slice = (samples: Float32Array, from: number, to: number) => samples.subarray(Math.round(from * RATE), Math.round(to * RATE));
const rms = (samples: Float32Array) => Math.sqrt(samples.reduce((sum, value) => sum + value * value, 0) / samples.length);
const peakDb = (samples: Float32Array) => 20 * Math.log10(samples.reduce((max, value) => Math.max(max, Math.abs(value)), 0));
/** Pitch of a clean tone, from its zero crossings. */
function pitch(samples: Float32Array) { let crossings = 0; for (let i = 1; i < samples.length; i += 1) if ((samples[i - 1] < 0) !== (samples[i] < 0)) crossings += 1; return crossings / 2 / (samples.length / RATE); }
function integratedLufs(bytes: Buffer, extension: string) {
  const log = spawnSync('ffmpeg', ['-hide_banner', '-nostats', '-i', save(bytes, extension), '-af', 'ebur128', '-f', 'null', '-'], { encoding: 'utf8', maxBuffer: 1 << 26 }).stderr;
  const matches = [...log.matchAll(/I:\s+(-?[0-9.]+) LUFS/g)];
  return Number(matches[matches.length - 1][1]);
}

test('convert: formats, bitrate, sample rate and channels are what was asked for', async ({ page }) => {
  // MP3 in, WAV out with the default "same as source" settings: nothing is upmixed or resampled.
  await open(page, 'convert', ['audio-tone.mp3']);
  await expect(setting(page, 'Sample rate')).toHaveValue('0');
  await expect(setting(page, 'Channels')).toHaveValue('0');
  let out = await run(page, 'Convert Audio');
  expect(out.name).toBe('audio-tone-convert.wav');
  expect(out.bytes.subarray(0, 4).toString()).toBe('RIFF');
  let info = probe(out.bytes, 'wav');
  expect(info).toMatchObject({ codec: 'pcm_s16le', sampleRate: 44100, channels: 1 });
  expect(info.duration).toBeGreaterThan(3.95); expect(info.duration).toBeLessThan(4.1);
  expect(Math.abs(pitch(slice(decode(out.bytes, 'wav'), 1, 3)) - 440)).toBeLessThan(2);

  // M4A in, MP3 out at 192 kbps.
  await open(page, 'convert', ['audio-tone.m4a'], [['Output format', 'mp3'], ['Audio bitrate', '192']]);
  out = await run(page, 'Convert Audio');
  expect(out.name).toBe('audio-tone-convert.mp3');
  info = probe(out.bytes, 'mp3');
  expect(info).toMatchObject({ codec: 'mp3', sampleRate: 44100, channels: 1 });
  expect(info.bitrate).toBe(192000);
  expect(Math.abs(pitch(slice(decode(out.bytes, 'mp3'), 1, 3)) - 440)).toBeLessThan(2);

  // Stereo WAV in, mono Opus out: both channels are still audible in the mix.
  await open(page, 'convert', ['audio-stereo-quiet.wav'], [['Output format', 'webm'], ['Audio bitrate', '64'], ['Channels', '1']]);
  out = await run(page, 'Convert Audio');
  expect(out.bytes.subarray(0, 4)).toEqual(Buffer.from([0x1a, 0x45, 0xdf, 0xa3]));
  info = probe(out.bytes, 'webm');
  expect(info).toMatchObject({ codec: 'opus', channels: 1, streams: ['audio'] });
  expect(info.duration).toBeGreaterThan(5.95); expect(info.duration).toBeLessThan(6.1);

  // 16 kHz mono speech forced to 44.1 kHz stereo.
  await open(page, 'convert', ['speech.wav'], [['Sample rate', '44100'], ['Channels', '2']]);
  info = probe((await run(page, 'Convert Audio')).bytes, 'wav');
  expect(info).toMatchObject({ codec: 'pcm_s16le', sampleRate: 44100, channels: 2 });
  await open(page, 'convert', ['audio-tone.flac'], [['Sample rate', '48000']]);
  info = probe((await run(page, 'Convert Audio')).bytes, 'wav');
  expect(info).toMatchObject({ sampleRate: 48000, channels: 1 });

  // OGG (Opus) in, and a file name outside ASCII.
  await open(page, 'convert', ['audio-tone.ogg']);
  expect(Math.abs(pitch(slice(decode((await run(page, 'Convert Audio')).bytes, 'wav'), 1, 3)) - 440)).toBeLessThan(2);
  await open(page, 'convert', ['音频-é.wav'], [['Output format', 'mp3']]);
  out = await run(page, 'Convert Audio');
  expect(out.name).toBe('音频-é-convert.mp3');
  expect(probe(out.bytes, 'mp3').duration).toBeCloseTo(4, 0);
});

test('convert: a mono source keeps its level when MP3 output is forced to stereo', async ({ page }) => {
  await open(page, 'convert', ['private-audio.wav'], [['Output format', 'mp3'], ['Channels', '2']]);
  const out = await run(page, 'Convert Audio');
  expect(probe(out.bytes, 'mp3')).toMatchObject({ codec: 'mp3', channels: 2 });
  const source = rms(slice(decode(await readFile(fixture('private-audio.wav')), 'wav'), 2, 8));
  for (const channel of [0, 1] as const) expect(rms(slice(decode(out.bytes, 'mp3', channel), 2, 8)) / source).toBeGreaterThan(0.93);
});

test('compress: smaller files, and the bitrate setting decides the size', async ({ page }) => {
  const input = (await readFile(fixture('private-audio.wav'))).length;
  await open(page, 'compress', ['private-audio.wav']);
  await expect(setting(page, 'Output format')).toHaveValue('webm');
  let out = await run(page, 'Compress Audio');
  expect(out.name).toBe('private-audio-compress.webm');
  expect(probe(out.bytes, 'webm')).toMatchObject({ codec: 'opus', channels: 1 });
  expect(probe(out.bytes, 'webm').duration).toBeCloseTo(10, 0);
  expect(out.bytes.length).toBeLessThan(input * 0.3);
  expect(Math.abs(pitch(slice(decode(out.bytes, 'webm'), 2, 8)) - 440)).toBeLessThan(2);

  const sizes: number[] = [];
  for (const bitrate of ['64', '320']) {
    await open(page, 'compress', ['private-audio.wav'], [['Output format', 'mp3'], ['Audio bitrate', bitrate]]);
    out = await run(page, 'Compress Audio');
    const info = probe(out.bytes, 'mp3');
    expect(info.codec).toBe('mp3'); expect(info.bitrate).toBe(Number(bitrate) * 1000); expect(info.duration).toBeCloseTo(10, 0);
    sizes.push(out.bytes.length);
  }
  expect(sizes[0]).toBeLessThan(input * 0.12);
  expect(sizes[1]).toBeGreaterThan(sizes[0] * 4);

  await open(page, 'compress', ['audio-stereo-quiet.wav'], [['Output format', 'webm'], ['Audio bitrate', '96'], ['Channels', '2'], ['Sample rate', '48000']]);
  expect(probe((await run(page, 'Compress Audio')).bytes, 'webm')).toMatchObject({ codec: 'opus', channels: 2, sampleRate: 48000 });
  // WAV cannot shrink anything and the page says so.
  await open(page, 'compress', ['private-audio.wav'], [['Output format', 'wav']]);
  await expect(page.getByText('WAV is uncompressed. Choose MP3 or WebM to reduce file size.')).toBeVisible();
});

test('trim: keeps exactly the chosen section', async ({ page }) => {
  // The sweep is at 200 + 300t Hz, so the section from 1 s to 3 s starts near 500 Hz and ends near 1100 Hz.
  await open(page, 'trim', ['audio-chirp.wav']);
  await expect(page.getByRole('img', { name: 'Audio waveform' })).toBeVisible();
  await expect(setting(page, 'End (seconds)')).toHaveValue('4');
  await setOptions(page, [['Start (seconds)', '1'], ['End (seconds)', '3']]);
  let out = await run(page, 'Trim Audio');
  expect(out.name).toBe('audio-chirp-trim.wav');
  let info = probe(out.bytes, 'wav');
  expect(info).toMatchObject({ codec: 'pcm_s16le', sampleRate: 44100, channels: 1 });
  expect(info.duration).toBeCloseTo(2, 2);
  let samples = decode(out.bytes, 'wav');
  expect(Math.abs(pitch(slice(samples, 0, 0.2)) - 530)).toBeLessThan(15);
  expect(Math.abs(pitch(slice(samples, 1.8, 2)) - 1070)).toBeLessThan(15);

  // Same cut through the MP3 encoder.
  await open(page, 'trim', ['audio-chirp.wav'], [['Start (seconds)', '1'], ['End (seconds)', '3'], ['Output format', 'mp3']]);
  out = await run(page, 'Trim Audio');
  expect(probe(out.bytes, 'mp3').duration).toBeGreaterThan(1.95); expect(probe(out.bytes, 'mp3').duration).toBeLessThan(2.1);
  samples = decode(out.bytes, 'mp3');
  expect(Math.abs(pitch(slice(samples, 0.9, 1.1)) - 800)).toBeLessThan(25);

  // An end past the file stops at the end. A reversed range is refused and the page stays usable.
  await open(page, 'trim', ['audio-chirp.wav'], [['Start (seconds)', '1'], ['End (seconds)', '30']]);
  info = probe((await run(page, 'Trim Audio')).bytes, 'wav');
  expect(info.duration).toBeCloseTo(3, 2);
  // Typed before the waveform is ready: the page must not put the end time back to the file length.
  await open(page, 'trim', ['audio-chirp.wav'], [['Start (seconds)', '3'], ['End (seconds)', '1']]);
  await fails(page, 'Trim Audio', 'Choose an end time greater than the start time.');
  await setOptions(page, [['Start (seconds)', '0.5'], ['End (seconds)', '1']]);
  expect(probe((await run(page, 'Trim Audio')).bytes, 'wav').duration).toBeCloseTo(0.5, 2);
  await open(page, 'trim', ['audio-chirp.wav'], [['Start (seconds)', '9'], ['End (seconds)', '12']]);
  await fails(page, 'Trim Audio', 'The start time is after the end of this 4.00 second file.');
});

test('extract audio: sound only, in every output format', async ({ page }) => {
  await open(page, 'extract-audio', ['private-video.mp4']);
  let out = await run(page, 'Extract Audio From Video');
  expect(out.name).toBe('private-video-extract-audio.wav');
  let info = probe(out.bytes, 'wav');
  expect(info).toMatchObject({ codec: 'pcm_s16le', streams: ['audio'] });
  expect(info.duration).toBeGreaterThan(1.9); expect(info.duration).toBeLessThan(2.15);
  expect(Math.abs(pitch(slice(decode(out.bytes, 'wav'), 0.5, 1.5)) - 440)).toBeLessThan(2);

  await open(page, 'extract-audio', ['private-video.mp4'], [['Output format', 'mp3']]);
  out = await run(page, 'Extract Audio From Video');
  info = probe(out.bytes, 'mp3');
  expect(info).toMatchObject({ codec: 'mp3', streams: ['audio'] });
  expect(Math.abs(pitch(slice(decode(out.bytes, 'mp3'), 0.5, 1.5)) - 440)).toBeLessThan(2);

  await open(page, 'extract-audio', ['video-opus.webm'], [['Output format', 'webm']]);
  out = await run(page, 'Extract Audio From Video');
  info = probe(out.bytes, 'webm');
  expect(info).toMatchObject({ codec: 'opus', channels: 2, streams: ['audio'] });
  expect(info.duration).toBeGreaterThan(2.9); expect(info.duration).toBeLessThan(3.1);

  await open(page, 'extract-audio', ['video-silent.mp4']);
  await fails(page, 'Extract Audio From Video', 'This video has no audio track to extract.');
  await page.getByRole('button', { name: 'Clear files' }).click();
  await expect(page.getByLabel('Select files', { exact: true })).toBeAttached();
});

test('merge: every file once, in the order shown, with an optional crossfade', async ({ page }) => {
  // Sweep (4 s, loud), 440 Hz tone (4 s), quiet stereo tones (6 s).
  await open(page, 'merge', ['audio-chirp.wav', 'audio-tone.mp3', 'audio-stereo-quiet.wav']);
  let out = await run(page, 'Merge Audio');
  expect(out.name).toBe('audio-chirp-merge.wav');
  let info = probe(out.bytes, 'wav');
  expect(info).toMatchObject({ codec: 'pcm_s16le', sampleRate: 48000, channels: 2 });
  expect(info.duration).toBeGreaterThan(13.95); expect(info.duration).toBeLessThan(14.15);
  let samples = decode(out.bytes, 'wav');
  expect(Math.abs(pitch(slice(samples, 1, 1.2)) - 530)).toBeLessThan(15);
  expect(Math.abs(pitch(slice(samples, 5, 7)) - 440)).toBeLessThan(2);
  expect(rms(slice(samples, 9.5, 13.5))).toBeLessThan(0.02);
  expect(rms(slice(samples, 9.5, 13.5))).toBeGreaterThan(0.002);

  // Move the sweep down one place: the tone now plays first.
  await open(page, 'merge', ['audio-chirp.wav', 'audio-tone.mp3']);
  await page.getByRole('button', { name: 'Move audio-chirp.wav down' }).click();
  await expect(page.getByRole('button', { name: 'Move audio-tone.mp3 down' })).toBeEnabled();
  await expect(page.getByRole('button', { name: 'Move audio-chirp.wav down' })).toBeDisabled();
  out = await run(page, 'Merge Audio');
  expect(out.name).toBe('audio-tone-merge.wav');
  samples = decode(out.bytes, 'wav');
  expect(Math.abs(pitch(slice(samples, 1, 3)) - 440)).toBeLessThan(2);
  expect(Math.abs(pitch(slice(samples, 5.1, 5.3)) - 560)).toBeLessThan(25);

  // A one second crossfade at each of the two joins shortens the result by two seconds.
  await open(page, 'merge', ['audio-chirp.wav', 'audio-tone.mp3', 'audio-stereo-quiet.wav'], [['Add crossfade between tracks', true], ['Crossfade length (seconds)', '1'], ['Output format', 'mp3'], ['Channels', '1']]);
  out = await run(page, 'Merge Audio');
  info = probe(out.bytes, 'mp3');
  expect(info).toMatchObject({ codec: 'mp3', channels: 1 });
  expect(info.duration).toBeGreaterThan(11.95); expect(info.duration).toBeLessThan(12.15);
  samples = decode(out.bytes, 'mp3');
  expect(Math.abs(pitch(slice(samples, 4.5, 6.5)) - 440)).toBeLessThan(2);

  await open(page, 'merge', ['audio-chirp.wav']);
  await fails(page, 'Merge Audio', 'Select at least two audio files to merge.');
});

test('normalize: peak lands on -1 dBFS and loudness on -14 LUFS', async ({ page }) => {
  const quiet = await readFile(fixture('audio-stereo-quiet.wav'));
  expect(peakDb(decode(quiet, 'wav', 0))).toBeLessThan(-35);
  await open(page, 'normalize', ['audio-stereo-quiet.wav']);
  await expect(setting(page, 'Normalization Level')).toHaveValue('peak');
  let out = await run(page, 'Normalize Audio');
  expect(out.name).toBe('audio-stereo-quiet-normalize.wav');
  let info = probe(out.bytes, 'wav');
  expect(info).toMatchObject({ codec: 'pcm_s16le', sampleRate: 48000, channels: 2 });
  expect(info.duration).toBeCloseTo(6, 1);
  for (const channel of [0, 1] as const) { const level = peakDb(decode(out.bytes, 'wav', channel)); expect(level).toBeGreaterThan(-1.6); expect(level).toBeLessThan(-0.8); }
  expect(Math.abs(pitch(slice(decode(out.bytes, 'wav', 0), 1, 5)) - 440)).toBeLessThan(2);
  expect(Math.abs(pitch(slice(decode(out.bytes, 'wav', 1), 1, 5)) - 880)).toBeLessThan(2);

  // A loud file is brought down to the same peak, never clipped.
  await open(page, 'normalize', ['audio-chirp.wav']);
  out = await run(page, 'Normalize Audio');
  expect(peakDb(decode(out.bytes, 'wav'))).toBeLessThan(-0.7);
  expect(peakDb(decode(out.bytes, 'wav'))).toBeGreaterThan(-1.6);

  for (const name of ['audio-stereo-quiet.wav', 'speech.wav']) {
    await open(page, 'normalize', [name], [['Normalization Level', 'loudness']]);
    out = await run(page, 'Normalize Audio');
    const lufs = integratedLufs(out.bytes, 'wav');
    expect(lufs).toBeGreaterThan(-15.5); expect(lufs).toBeLessThan(-12.5);
    expect(probe(out.bytes, 'wav').sampleRate).toBe(name === 'speech.wav' ? 16000 : 48000);
    expect(peakDb(decode(out.bytes, 'wav'))).toBeLessThan(-0.5);
  }
});

test('speed: length follows the multiplier and pitch follows the checkbox', async ({ page }) => {
  await open(page, 'speed', ['private-audio.wav']);
  await expect(setting(page, 'Speed multiplier (e.g. 1.5)')).toHaveValue('1.5');
  await expect(setting(page, 'Preserve pitch')).toBeChecked();
  let out = await run(page, 'Change Audio Speed');
  expect(out.name).toBe('private-audio-speed.wav');
  expect(probe(out.bytes, 'wav').duration).toBeGreaterThan(6.6); expect(probe(out.bytes, 'wav').duration).toBeLessThan(6.75);
  expect(Math.abs(pitch(slice(decode(out.bytes, 'wav'), 1, 5)) - 440)).toBeLessThan(3);

  await open(page, 'speed', ['private-audio.wav'], [['Speed multiplier (e.g. 1.5)', '0.5']]);
  out = await run(page, 'Change Audio Speed');
  expect(probe(out.bytes, 'wav').duration).toBeGreaterThan(19.9); expect(probe(out.bytes, 'wav').duration).toBeLessThan(20.1);
  expect(Math.abs(pitch(slice(decode(out.bytes, 'wav'), 2, 18)) - 440)).toBeLessThan(3);

  // Without pitch preservation the tone drops an octave at half speed and rises an octave at double speed.
  await open(page, 'speed', ['private-audio.wav'], [['Speed multiplier (e.g. 1.5)', '0.5'], ['Preserve pitch', false]]);
  out = await run(page, 'Change Audio Speed');
  expect(probe(out.bytes, 'wav').duration).toBeCloseTo(20, 1);
  expect(Math.abs(pitch(slice(decode(out.bytes, 'wav'), 2, 18)) - 220)).toBeLessThan(2);
  // A 48 kHz source used to come out at the wrong length here.
  await open(page, 'speed', ['audio-stereo-quiet.wav'], [['Speed multiplier (e.g. 1.5)', '2'], ['Preserve pitch', false], ['Output format', 'mp3']]);
  out = await run(page, 'Change Audio Speed');
  expect(probe(out.bytes, 'mp3')).toMatchObject({ codec: 'mp3', channels: 2, sampleRate: 48000 });
  expect(probe(out.bytes, 'mp3').duration).toBeGreaterThan(2.95); expect(probe(out.bytes, 'mp3').duration).toBeLessThan(3.1);
  expect(Math.abs(pitch(slice(decode(out.bytes, 'mp3', 0), 0.5, 2.5)) - 880)).toBeLessThan(3);

  await open(page, 'speed', ['private-audio.wav'], [['Speed multiplier (e.g. 1.5)', '1']]);
  await fails(page, 'Change Audio Speed', 'Choose a speed other than 1 to change the audio.');
});

test('fade: level ramps over the chosen seconds and the middle is untouched', async ({ page }) => {
  const source = rms(slice(decode(await readFile(fixture('private-audio.wav')), 'wav'), 4, 6));
  await open(page, 'fade', ['private-audio.wav']);
  await expect(setting(page, 'Fade in (seconds)')).toHaveValue('2');
  await expect(setting(page, 'Fade out (seconds)')).toHaveValue('2');
  await setOptions(page, [['Fade out (seconds)', '4']]);
  let out = await run(page, 'Fade Audio');
  expect(out.name).toBe('private-audio-fade.wav');
  expect(probe(out.bytes, 'wav').duration).toBeCloseTo(10, 2);
  let samples = decode(out.bytes, 'wav');
  const level = (from: number, to: number) => rms(slice(samples, from, to)) / source;
  expect(level(0, 0.1)).toBeLessThan(0.06);            // start of the 2 s fade in
  expect(Math.abs(level(0.95, 1.05) - 0.5)).toBeLessThan(0.05); // half way up
  expect(Math.abs(level(3, 5) - 1)).toBeLessThan(0.02);  // untouched middle
  expect(Math.abs(level(7.95, 8.05) - 0.5)).toBeLessThan(0.05); // half way down the 4 s fade out
  expect(level(9.9, 10)).toBeLessThan(0.03);

  // Fade out only, through the Opus encoder.
  await open(page, 'fade', ['private-audio.wav'], [['Fade in (seconds)', '0'], ['Fade out (seconds)', '2'], ['Output format', 'webm']]);
  out = await run(page, 'Fade Audio');
  samples = decode(out.bytes, 'webm');
  expect(Math.abs(level(0.5, 1.5) - 1)).toBeLessThan(0.05);
  expect(Math.abs(level(8.95, 9.05) - 0.5)).toBeLessThan(0.06);

  await open(page, 'fade', ['private-audio.wav'], [['Fade in (seconds)', '0'], ['Fade out (seconds)', '0']]);
  await fails(page, 'Fade Audio', 'Set a fade in or a fade out longer than 0 seconds.');
});

test('pitch: shifts by the chosen semitones and keeps the length', async ({ page }) => {
  await open(page, 'pitch', ['private-audio.wav']);
  await expect(setting(page, 'Pitch shift (semitones)')).toHaveValue('2');
  let out = await run(page, 'Change Pitch');
  expect(out.name).toBe('private-audio-pitch.wav');
  expect(probe(out.bytes, 'wav')).toMatchObject({ codec: 'pcm_s16le', sampleRate: 44100, channels: 1 });
  expect(Math.abs(probe(out.bytes, 'wav').duration - 10)).toBeLessThan(0.1);
  expect(Math.abs(pitch(slice(decode(out.bytes, 'wav'), 2, 8)) - 440 * 2 ** (2 / 12))).toBeLessThan(3);

  for (const [semitones, expected] of [['12', 880], ['-12', 220]] as const) {
    await open(page, 'pitch', ['private-audio.wav'], [['Pitch shift (semitones)', semitones]]);
    out = await run(page, 'Change Pitch');
    expect(Math.abs(probe(out.bytes, 'wav').duration - 10)).toBeLessThan(0.1);
    expect(Math.abs(pitch(slice(decode(out.bytes, 'wav'), 2, 8)) - expected)).toBeLessThan(4);
  }
  // 48 kHz stereo source, MP3 output.
  await open(page, 'pitch', ['audio-stereo-quiet.wav'], [['Pitch shift (semitones)', '-5'], ['Output format', 'mp3']]);
  out = await run(page, 'Change Pitch');
  expect(probe(out.bytes, 'mp3')).toMatchObject({ codec: 'mp3', channels: 2, sampleRate: 48000 });
  expect(Math.abs(probe(out.bytes, 'mp3').duration - 6)).toBeLessThan(0.1);
  expect(Math.abs(pitch(slice(decode(out.bytes, 'mp3', 0), 1, 5)) - 440 * 2 ** (-5 / 12))).toBeLessThan(3);

  await open(page, 'pitch', ['private-audio.wav'], [['Pitch shift (semitones)', '0']]);
  await fails(page, 'Change Pitch', 'Choose a pitch shift other than 0 semitones.');
});

test('reverse: the rising sweep comes out falling', async ({ page }) => {
  await open(page, 'reverse', ['audio-chirp.wav']);
  await expect(page.getByText('The whole track is reversed, start to end.')).toBeVisible();
  let out = await run(page, 'Reverse Audio');
  expect(out.name).toBe('audio-chirp-reverse.wav');
  expect(probe(out.bytes, 'wav')).toMatchObject({ codec: 'pcm_s16le', sampleRate: 44100, channels: 1 });
  expect(probe(out.bytes, 'wav').duration).toBeCloseTo(4, 2);
  const samples = decode(out.bytes, 'wav');
  expect(Math.abs(pitch(slice(samples, 0.4, 0.6)) - 1250)).toBeLessThan(20);
  expect(Math.abs(pitch(slice(samples, 3.4, 3.6)) - 350)).toBeLessThan(20);
  await open(page, 'reverse', ['audio-tone.m4a'], [['Output format', 'webm']]);
  out = await run(page, 'Reverse Audio');
  expect(probe(out.bytes, 'webm')).toMatchObject({ codec: 'opus', streams: ['audio'] });
});

test('transcribe: real speech becomes text, subtitles carry timestamps', async ({ page }) => {
  // The speech fixture comes from the macOS voice. The espeak-ng voice used elsewhere is too synthetic for the small model to read.
  test.skip(process.platform !== 'darwin', 'needs the macOS speech fixture');
  const words = (text: string) => text.toLowerCase().replace(/[^a-z]+/g, ' ').trim();
  await open(page, 'transcribe', ['speech.wav']);
  await expect(setting(page, 'Export format')).toHaveValue('txt');
  await expect(setting(page, 'Language')).toHaveValue('auto');
  let out = await run(page, 'Transcribe Audio');
  expect(out.name).toBe('speech-transcript.txt');
  expect(out.engine).toContain('Whisper tiny (on this device, English detected)');
  let text = words(out.bytes.toString('utf8'));
  expect(text).toContain('quick brown fox jumps over the lazy dog');
  expect(text).toContain('private files stay on this device');

  // Video in, SRT out.
  await open(page, 'transcribe', ['speech-video.mp4'], [['Export format', 'srt']]);
  out = await run(page, 'Transcribe Audio');
  expect(out.name).toBe('speech-video-transcript.srt');
  const srt = out.bytes.toString('utf8');
  expect(srt).toMatch(/^1\n00:00:00,\d{3} --> 00:00:0\d,\d{3}\n\S/);
  expect(words(srt)).toContain('lazy dog');

  // A WAV flavour the browser cannot decode goes through the FFmpeg fallback. WebVTT out, language set by hand.
  await open(page, 'transcribe', ['speech-adpcm.wav'], [['Export format', 'vtt'], ['Language', 'en']]);
  out = await run(page, 'Transcribe Audio');
  const vtt = out.bytes.toString('utf8');
  expect(vtt).toMatch(/^WEBVTT\n\n1\n00:00:00\.\d{3} --> 00:00:0\d\.\d{3}\n\S/);
  expect(words(vtt)).toContain('lazy dog');

  await open(page, 'transcribe', ['video-silent.mp4']);
  await fails(page, 'Transcribe Audio', 'This file has no audio track to transcribe.');

  // A tone is not speech. The model describes it as "(whistling)", which used to be saved as the transcript.
  await open(page, 'transcribe', ['audio-tone.mp3']);
  await fails(page, 'Transcribe Audio', 'No speech was recognised in this file.');
});

test('transcribe: offers only languages the small model can handle, and detects the one spoken', async ({ page }) => {
  test.skip(!['es', 'de', 'hi'].every(code => existsSync(fixture(`speech-${code}.wav`))), 'needs the macOS Spanish, German and Hindi voices');
  const words = (text: string) => text.toLowerCase().replace(/[^\p{L}]+/gu, ' ').trim();
  await page.goto('/audio/transcribe');
  await page.getByLabel('Select files', { exact: true }).setInputFiles(fixture('speech-es.wav'));
  // French, Hindi and Telugu were offered at baseline and gave unusable text.
  expect(await setting(page, 'Language').locator('option').evaluateAll(options => options.map(option => [(option as HTMLOptionElement).value, option.textContent]))).toEqual([['auto', 'Auto-detect'], ['en', 'English'], ['es', 'Spanish'], ['de', 'German'], ['it', 'Italian'], ['ru', 'Russian'], ['id', 'Indonesian']]);
  await expect(page.locator('fieldset.settings')).toContainText('English works best. Spanish, German, Italian, Russian and Indonesian come out as a rough draft');

  // Auto-detect on Spanish returned "No speech was recognised in this file." at baseline.
  let out = await run(page, 'Transcribe Audio');
  expect(out.engine).toContain('Whisper tiny (on this device, Spanish detected)');
  let text = words(out.bytes.toString('utf8'));
  for (const phrase of ['esta mañana hacía muy buen tiempo', 'caminando al mercado', 'pan fresco', 'por fin llegó']) expect(text).toContain(phrase);

  // German, chosen by hand, as subtitles.
  await open(page, 'transcribe', ['speech-de.wav'], [['Language', 'de'], ['Export format', 'srt']]);
  out = await run(page, 'Transcribe Audio');
  expect(out.engine).toContain('Whisper tiny (on this device, German)');
  text = words(out.bytes.toString('utf8'));
  for (const phrase of ['heute morgen war das wetter sehr schön', 'bahnhof']) expect(text).toContain(phrase);
  expect(out.bytes.toString('utf8')).toMatch(/^1\n00:00:00,\d{3} --> /);

  // A language that is not offered is named and stopped, instead of being turned into invented text.
  await open(page, 'transcribe', ['speech-hi.wav']);
  await fails(page, 'Transcribe Audio', 'This recording sounds like Hindi. The small model that runs on this device only gives usable text for English, Spanish, German, Italian, Russian and Indonesian, so nothing was transcribed.');

  // A wrong setting produced fluent invented English at baseline. The page stays usable and the right setting works.
  await open(page, 'transcribe', ['speech-es.wav'], [['Language', 'en']]);
  await fails(page, 'Transcribe Audio', 'This recording sounds like Spanish, but Language is set to English. Choose Spanish or Auto-detect and run it again.');
});

test('transcribe: a phrase the model repeats in a loop is kept once', () => {
  expect(collapseLoops("c'est un exemple, c'est un exemple, c'est un exemple, c'est un exemple.")).toBe("c'est un exemple.");
  expect(collapseLoops('We will start the project. We will start the project. We will start the project. Then lunch.')).toBe('We will start the project. Then lunch.');
  expect(collapseLoops('prima prima prima prima prima')).toBe('prima');
  expect(collapseLoops('bagi ini coa-cha-cha-cha-cha-cha-cha')).toBe('bagi ini coa-cha');
  // Ordinary speech is left alone: a word said twice, a repeated ending inside longer words, and a refrain said twice.
  for (const text of ['It was very very good.', 'A banana na na split.', 'Row your boat, row your boat, gently down the stream.']) expect(collapseLoops(text)).toBe(text);
});

test('transcribe: the page says what the first run downloads, and that later runs download nothing', async ({ page }) => {
  test.skip(process.platform !== 'darwin', 'needs the macOS speech fixture');
  await page.goto('/audio/transcribe');
  // Wait until the service worker answers for this page, as it does for a visitor a moment after the first load.
  const pack = await page.evaluate(async () => { await navigator.serviceWorker.ready; return (await fetch('/offline-pack.json')).json(); });
  await page.reload();
  await page.getByLabel('Select files', { exact: true }).setInputFiles(fixture('speech.wav'));
  const megabytes = `${(pack.groups.transcription.bytes / 1024 ** 2).toFixed(1)} MB`;
  const note = page.locator('.model-download-note');
  await expect(note).toHaveText(`One-time download: ${megabytes}Pressing Transcribe Audio first downloads the speech-to-text model, then keeps it on this device. Later runs need no download and work offline. Your file is never uploaded.`);
  // The note sits directly above the button it describes.
  expect(await note.evaluate(element => element.nextElementSibling?.textContent)).toContain('Transcribe Audio');
  await run(page, 'Transcribe Audio');
  await page.reload();
  await page.getByLabel('Select files', { exact: true }).setInputFiles(fixture('speech.wav'));
  await expect(note).toHaveText('Nothing to download: the speech-to-text model is already on this device.');
});

test('transcribe: works offline once the Transcription Model pack is cached', async ({ page, context }) => {
  // The speech fixture comes from the macOS voice. The espeak-ng voice used elsewhere is too synthetic for the small model to read.
  test.skip(process.platform !== 'darwin', 'needs the macOS speech fixture');
  await page.goto('/audio/transcribe');
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
    const pack = await (await fetch('/offline-pack.json')).json();
    const cache = await caches.open(pack.cacheName);
    await cache.addAll(pack.groups.transcription.assets);
  });
  await page.reload();
  await context.setOffline(true);
  await page.reload();
  await page.getByLabel('Select files', { exact: true }).setInputFiles(fixture('speech.wav'));
  const out = await run(page, 'Transcribe Audio');
  expect(out.bytes.toString('utf8').toLowerCase()).toContain('lazy dog');
  await context.setOffline(false);
});

test('audio tools work offline with the media and compatibility packs', async ({ page, context }) => {
  await page.goto('/audio/reverse');
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
    const pack = await (await fetch('/offline-pack.json')).json();
    const cache = await caches.open(pack.cacheName);
    await cache.addAll([...pack.groups.media.assets, ...pack.groups.compatibility.assets]);
  });
  await page.reload();
  await context.setOffline(true);
  await page.reload();
  await page.getByLabel('Select files', { exact: true }).setInputFiles(fixture('audio-chirp.wav'));
  const out = await run(page, 'Reverse Audio');
  expect(Math.abs(pitch(slice(decode(out.bytes, 'wav'), 0.4, 0.6)) - 1250)).toBeLessThan(20);
  await context.setOffline(false);
});

test('wrong input: clear message, page stays usable', async ({ page }) => {
  await page.goto('/audio/convert');
  const picker = page.getByLabel('Select files', { exact: true });
  await picker.setInputFiles(fixture('one.pdf'));
  await expect(page.getByRole('alert')).toContainText('The file signature does not match a supported format.');
  await expect(page.getByRole('button', { name: 'Convert Audio', exact: true })).toBeDisabled();
  await page.getByRole('button', { name: 'Clear files' }).click();
  await picker.setInputFiles(fixture('empty.pdf'));
  await expect(page.getByRole('alert')).toContainText('An empty file cannot be processed.');
  await page.getByRole('button', { name: 'Clear files' }).click();

  // Looks like a WAV, is not one. Both engines give up and the reason is shown.
  expectedProblems = [/Native media engine/];
  await picker.setInputFiles(fixture('audio-bad.wav'));
  await fails(page, 'Convert Audio', 'The compatibility engine could not read this file. It may be corrupted or use an unavailable codec.');
  await page.getByRole('button', { name: 'Clear files' }).click();
  await picker.setInputFiles(fixture('audio-tone.mp3'));
  expect(probe((await run(page, 'Convert Audio')).bytes, 'wav').codec).toBe('pcm_s16le');

  // A tool that always needs FFmpeg says so when the engine is switched off.
  await open(page, 'reverse', ['audio-chirp.wav'], [['Use local compatibility engine if needed', false]]);
  await fails(page, 'Reverse Audio', 'This needs the local compatibility engine.');
  await setOptions(page, [['Use local compatibility engine if needed', true]]);
  expect(probe((await run(page, 'Reverse Audio')).bytes, 'wav').duration).toBeCloseTo(4, 2);
});

const pages: [slug: string, file: string][] = [['convert', 'audio-tone.mp3'], ['compress', 'private-audio.wav'], ['trim', 'audio-chirp.wav'], ['extract-audio', 'private-video.mp4'], ['merge', 'audio-chirp.wav'], ['normalize', 'audio-chirp.wav'], ['speed', 'audio-chirp.wav'], ['fade', 'audio-chirp.wav'], ['pitch', 'audio-chirp.wav'], ['reverse', 'audio-chirp.wav'], ['transcribe', 'speech.wav']];
test('every audio page fits a phone and a desktop screen with a file loaded', async ({ page }) => {
  for (const viewport of [{ width: 390, height: 844 }, { width: 1280, height: 800 }]) {
    await page.setViewportSize(viewport);
    for (const [slug, file] of pages) {
      await open(page, slug, [file]);
      await expect(page.locator('fieldset.settings')).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${slug} at ${viewport.width}px`).toBe(true);
      const clipped = await page.locator('fieldset.settings label').evaluateAll(labels => labels.filter(label => { const box = label.getBoundingClientRect(); return box.right > innerWidth + 1 || box.left < -1; }).length);
      expect(clipped, `${slug} at ${viewport.width}px`).toBe(0);
    }
  }
});
