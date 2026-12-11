// Feature QA for the 14 video and GIF tools. Every test drives the real UI and reopens the downloaded result with
// ffprobe / ffmpeg (the same command line tools tests/fixtures.mjs already needs) to check what is really in it.
import { test, expect, type Page } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { unzipSync } from 'fflate';

const ORIGIN = process.env.BASE_URL || 'http://localhost:4173';
const fixture = (name: string) => path.resolve('tests/fixtures', name);
const clip = (name: string) => fixture('video/' + name);

let problems: string[] = [];
test.beforeEach(async ({ context, page }) => {
  // Same no-network guard as tests/tools.spec.ts: nothing may leave the origin and nothing may be uploaded.
  await context.route('**/*', async route => { const r = route.request(); const url = new URL(r.url()); if (url.protocol === 'http:' || url.protocol === 'https:') { expect(url.origin).toBe(ORIGIN); expect(r.method()).toBe('GET'); expect(r.postData()).toBeNull(); expect(url.search).toBe(''); } await route.continue(); });
  problems = [];
  page.on('console', message => { if (message.type() === 'error' || message.type() === 'warning') problems.push(`${message.type()}: ${message.text()}`); });
  page.on('pageerror', error => problems.push('pageerror: ' + error.message));
});
test.afterEach(() => { expect(problems, 'browser console must stay clean').toEqual([]); });

type Configure = (page: Page) => Promise<void>;
async function start(page: Page, slug: string, files: string[], configure?: Configure) {
  await page.goto('/' + slug);
  await page.getByLabel('Select files', { exact: true }).setInputFiles(files);
  if (configure) await configure(page);
  const name = (await page.locator('h1').first().innerText()).replace(/\.$/, '');
  await page.getByRole('button', { name, exact: true }).click();
}
/** Runs a tool to success and returns the names of the result files. */
async function run(page: Page, slug: string, files: string[], configure?: Configure) {
  await start(page, slug, files, configure);
  await expect(page.getByRole('heading', { name: 'All done. All yours.' })).toBeVisible({ timeout: 100000 });
  return page.locator('.output-file strong').allInnerTexts();
}
/** Runs a tool that must refuse the job and returns the message shown. */
async function fail(page: Page, slug: string, files: string[], configure?: Configure) {
  await start(page, slug, files, configure);
  await expect(page.getByRole('alert')).toBeVisible({ timeout: 100000 });
  await expect(page.getByRole('heading', { name: 'All done. All yours.' })).toHaveCount(0);
  return page.getByRole('alert').locator('p').first().innerText();
}
async function save(page: Page, index = 0) {
  const event = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download', exact: true }).nth(index).click();
  return (await (await event).path())!;
}
const engine = (page: Page) => page.locator('.results p.small').first().innerText();

interface Stream { codec_type: string; codec_name: string; width?: number; height?: number; channels?: number; sample_rate?: string; nb_read_frames?: string; tags?: Record<string, string> }
interface Probe { streams: Stream[]; format: { format_name: string; duration: string; tags?: Record<string, string> } }
function probe(file: string) {
  const data = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-count_frames', '-show_format', '-show_streams', '-of', 'json', file]).toString()) as Probe;
  const video = data.streams.find(s => s.codec_type === 'video');
  const audio = data.streams.find(s => s.codec_type === 'audio');
  return { data, video, audio, duration: Number(data.format.duration), frames: Number(video?.nb_read_frames ?? 0), container: data.format.format_name };
}
/** The frame shown at `time`, with rotation applied, squeezed to 100 x 100 so positions can be given in percent. */
function frame(file: string, time: number) {
  const raw = execFileSync('ffmpeg', ['-v', 'error', '-ss', String(time), '-i', file, '-frames:v', '1', '-vf', 'scale=100:100', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-']);
  expect(raw.length).toBe(100 * 100 * 3);
  const rgb = (x: number, y: number) => [raw[(y * 100 + x) * 3], raw[(y * 100 + x) * 3 + 1], raw[(y * 100 + x) * 3 + 2]];
  const colour = (x: number, y: number) => {
    const [r, g, b] = rgb(x, y);
    const high = (v: number) => v > 170; const low = (v: number) => v < 95;
    return high(r) && high(g) && high(b) ? 'white' : low(r) && low(g) && low(b) ? 'black' : high(r) && high(g) && low(b) ? 'yellow' : high(r) && low(g) && low(b) ? 'red' : low(r) && high(g) && low(b) ? 'green' : low(r) && low(g) && high(b) ? 'blue' : `other(${r},${g},${b})`;
  };
  const corners = () => [colour(12, 12), colour(88, 12), colour(12, 88), colour(88, 88)].join(' ');
  return { rgb, colour, corners, brightness: (x: number, y: number) => rgb(x, y).reduce((a, b) => a + b, 0) / 3 };
}
/** Picture number `index` (from 0) of a GIF, in the same form as `frame`. */
function gifFrame(file: string, index: number) {
  const raw = execFileSync('ffmpeg', ['-v', 'error', '-i', file, '-vf', `select=eq(n\\,${index}),scale=100:100`, '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-']);
  expect(raw.length).toBe(100 * 100 * 3);
  return (x: number, y: number) => { const [r, g, b] = [raw[(y * 100 + x) * 3], raw[(y * 100 + x) * 3 + 1], raw[(y * 100 + x) * 3 + 2]]; return r > 170 && g < 95 && b < 95 ? 'red' : r < 95 && g > 170 && b < 95 ? 'green' : r < 95 && g < 95 && b > 170 ? 'blue' : `other(${r},${g},${b})`; };
}
/** How strongly a tone of `frequency` Hz is present in a stretch of the audio, from 0 (absent) to about 0.5. */
function tone(file: string, frequency: number, from: number, length: number) {
  const raw = execFileSync('ffmpeg', ['-v', 'error', '-ss', String(from), '-t', String(length), '-i', file, '-vn', '-ac', '1', '-ar', '8000', '-f', 's16le', '-']);
  const count = Math.floor(raw.length / 2);
  let real = 0; let imaginary = 0;
  for (let i = 0; i < count; i++) { const sample = raw.readInt16LE(i * 2) / 32768; real += sample * Math.cos(2 * Math.PI * frequency * i / 8000); imaginary += sample * Math.sin(2 * Math.PI * frequency * i / 8000); }
  return count ? 2 * Math.hypot(real, imaginary) / count : 0;
}
/** Width and height of the picture as a player shows it, with any rotation flag applied. */
function shownSize(file: string) {
  const bmp = execFileSync('ffmpeg', ['-v', 'error', '-i', file, '-frames:v', '1', '-c:v', 'bmp', '-f', 'image2pipe', '-'], { maxBuffer: 64 * 1024 ** 2 });
  return [bmp.readInt32LE(18), Math.abs(bmp.readInt32LE(22))];
}
/** A hash of every decoded picture, to prove that a stream was copied without any change. */
const pictureHash = (file: string) => execFileSync('ffmpeg', ['-v', 'error', '-i', file, '-map', '0:v:0', '-f', 'md5', '-']).toString().trim();
const select = (label: string, value: string): Configure => async page => { await page.getByLabel(label).selectOption(value); };
const all = (...steps: Configure[]): Configure => async page => { for (const step of steps) await step(page); };
const fill = (label: string, value: string | number): Configure => async page => { await page.getByLabel(label).fill(String(value)); };
const tick = (label: string, on = true): Configure => async page => { await page.getByLabel(label).setChecked(on); };

test.describe('video-compress', () => {
  test('keeps the size of a small video instead of upscaling it to the default 720p', async ({ page }) => {
    expect(await run(page, 'video/compress', [clip('quad.mp4')])).toEqual(['quad-compressed.mp4']);
    const out = probe(await save(page));
    expect([out.video!.codec_name, out.video!.width, out.video!.height]).toEqual(['h264', 320, 240]);
    expect(out.audio!.codec_name).toBe('aac');
    expect(out.duration).toBeGreaterThan(2.9); expect(out.duration).toBeLessThan(3.2);
    expect(frame(await save(page), 0.5).corners()).toBe('red green blue yellow');
    await expect(page.locator('.output-file video')).toBeVisible();
  });
  test('shrinks a 720p video to 480p WebM with the chosen bitrates', async ({ page }) => {
    await run(page, 'video/compress', [clip('long-720p.mp4')], all(select('Output format', 'webm'), select('Maximum resolution', '480'), fill('Video bitrate', 600), select('Audio bitrate', '64')));
    const file = await save(page);
    const out = probe(file);
    expect(out.container).toContain('webm');
    expect(['vp9', 'vp8']).toContain(out.video!.codec_name);
    expect(['opus', 'vorbis']).toContain(out.audio!.codec_name);
    expect([out.video!.width, out.video!.height]).toEqual([854, 480]);
    expect(out.duration).toBeGreaterThan(11.8); expect(out.duration).toBeLessThan(12.3);
    // 12 s at 600 + 64 kbps is about 1 MB. The 3000 kbps source is 4.7 MB.
    expect((await readFile(file)).length).toBeLessThan(1.6 * 1024 ** 2);
  });
  test('compresses an AVI, which browser codecs cannot read, with the local FFmpeg engine', async ({ page }) => {
    await run(page, 'video/compress', [clip('clip.avi')], select('Maximum resolution', '360'));
    expect(await engine(page)).toContain('FFmpeg WASM');
    const out = probe(await save(page));
    expect([out.video!.codec_name, out.video!.width, out.video!.height, out.audio!.codec_name]).toEqual(['h264', 320, 240, 'aac']);
    expect(out.frames).toBe(51);
  });
});

test.describe('maximum resolution limits the short side', () => {
  test('an upright 720x1280 clip at 480p becomes 480x854, not 270x480', async ({ page }) => {
    await run(page, 'video/compress', [clip('tall-720x1280.mp4')], select('Maximum resolution', '480'));
    expect(await engine(page)).toContain('browser codecs');
    expect(shownSize(await save(page))).toEqual([480, 854]);
  });
  test('a clip recorded sideways with a rotation flag is treated by the size it is shown at', async ({ page }) => {
    expect(shownSize(clip('tall-flagged.mp4'))).toEqual([720, 1280]);
    await run(page, 'video/compress', [clip('tall-flagged.mp4')], select('Maximum resolution', '480'));
    expect(shownSize(await save(page))).toEqual([480, 854]);
    // 720p already fits a clip whose short side is 720, so the size is kept.
    await run(page, 'video/convert', [clip('tall-flagged.mp4')], select('Maximum resolution', '720'));
    expect(shownSize(await save(page))).toEqual([720, 1280]);
  });
  test('the local FFmpeg engine applies the same rule', async ({ page }) => {
    await run(page, 'video/compress', [clip('tall-540x960.avi')], select('Maximum resolution', '360'));
    expect(await engine(page)).toContain('FFmpeg WASM');
    expect(shownSize(await save(page))).toEqual([360, 640]);
  });
  test('turning a wide clip upright measures the turned picture, and a crop measures the cropped area', async ({ page }) => {
    await run(page, 'video/rotate', [clip('wide-1280x720.mp4')], all(select('Rotate', '90'), select('Maximum resolution', '480')));
    expect(shownSize(await save(page))).toEqual([480, 854]);
    // The preview selects the whole frame once it has measured the video, so the area is typed after it appears.
    await run(page, 'video/crop', [clip('wide-1280x720.mp4')], all(async p => { await expect(p.getByTestId('crop-box')).toBeVisible(); }, fill('Crop width', 600), fill('Crop height', 720), select('Maximum resolution', '480')));
    expect(shownSize(await save(page))).toEqual([480, 576]);
  });
});

test.describe('video-convert', () => {
  test('MP4 to WebM works (failed at baseline)', async ({ page }) => {
    expect(await run(page, 'video/convert', [fixture('private-video.mp4')], select('Output format', 'webm'))).toEqual(['private-video-converted.webm']);
    const out = probe(await save(page));
    expect(out.container).toContain('webm');
    expect(['vp9', 'vp8']).toContain(out.video!.codec_name);
    expect(['opus', 'vorbis']).toContain(out.audio!.codec_name);
    expect([out.video!.width, out.video!.height]).toEqual([640, 360]);
    expect(out.duration).toBeGreaterThan(1.9); expect(out.duration).toBeLessThan(2.2);
    expect(out.frames).toBe(48);
  });
  test('AVI to WebM and to MP4 through the local FFmpeg engine', async ({ page }) => {
    await run(page, 'video/convert', [clip('clip.avi')], select('Output format', 'webm'));
    expect(await engine(page)).toContain('FFmpeg WASM');
    const webm = probe(await save(page));
    expect([webm.video!.codec_name, webm.audio!.codec_name, webm.video!.width, webm.video!.height]).toEqual(['vp8', 'vorbis', 320, 240]);
    expect(webm.frames).toBeGreaterThanOrEqual(50); expect(webm.frames).toBeLessThanOrEqual(51);
    expect(webm.duration).toBeGreaterThan(1.95); expect(webm.duration).toBeLessThan(2.15);
    expect(frame(await save(page), 0.5).corners()).toBe('red green blue yellow');
    await run(page, 'video/convert', [clip('clip.avi')], all(fill('Video bitrate', 400), select('Audio bitrate', '96')));
    const mp4 = probe(await save(page));
    expect([mp4.video!.codec_name, mp4.audio!.codec_name, mp4.frames]).toEqual(['h264', 'aac', 51]);
  });
  test('fast remux copies the streams, and says so plainly when the container cannot hold them', async ({ page }) => {
    await run(page, 'video/convert', [clip('clip.mkv')], tick('Attempt fast remux'));
    await expect(page.getByLabel('Maximum resolution')).toHaveCount(0);
    const file = await save(page);
    const out = probe(file);
    expect(out.container).toContain('mp4');
    expect([out.video!.codec_name, out.audio!.codec_name, out.frames]).toEqual(['h264', 'aac', 75]);
    expect(pictureHash(file)).toBe(pictureHash(clip('clip.mkv')));
    const message = await fail(page, 'video/convert', [clip('clip.mkv')], all(tick('Attempt fast remux'), select('Output format', 'webm')));
    expect(message).toContain('cannot be placed in a WebM file without re-encoding');
    // The page stays usable: turn remux off and convert for real.
    await page.getByLabel('Attempt fast remux').setChecked(false);
    await page.getByRole('button', { name: 'Convert Video', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'All done. All yours.' })).toBeVisible({ timeout: 100000 });
    expect(probe(await save(page)).container).toContain('webm');
  });
  test('a sideways phone video stays upright, a silent MOV stays silent, and nothing is upscaled', async ({ page }) => {
    await run(page, 'video/convert', [clip('rotated.mp4')], select('Maximum resolution', '1080'));
    const upright = frame(await save(page), 0.5);
    const source = frame(clip('rotated.mp4'), 0.5);
    expect(upright.corners()).toBe(source.corners());
    expect(new Set(upright.corners().split(' ')).size).toBe(4);
    const shape = execFileSync('ffmpeg', ['-v', 'error', '-i', await save(page), '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'gray', '-']).length;
    expect(shape).toBe(240 * 320);
    await run(page, 'video/convert', [clip('silent.mov')], select('Output format', 'webm'));
    const silent = probe(await save(page));
    expect(silent.audio).toBeUndefined();
    expect([silent.video!.width, silent.video!.height]).toEqual([320, 240]);
  });
  test('without the compatibility engine an unreadable format is refused, with it the job runs', async ({ page }) => {
    await fail(page, 'video/convert', [clip('clip.avi')], tick('Use local compatibility engine if needed', false));
    await page.getByLabel('Use local compatibility engine if needed').setChecked(true);
    await page.getByRole('button', { name: 'Convert Video', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'All done. All yours.' })).toBeVisible({ timeout: 100000 });
  });
});

test.describe('video-trim', () => {
  test('accurate mode cuts exactly the chosen second', async ({ page }) => {
    expect(await run(page, 'video/trim', [clip('quad.mp4')], all(fill('Start (seconds)', 1), fill('End (seconds)', 2)))).toEqual(['quad-trimmed.mp4']);
    const file = await save(page);
    const out = probe(file);
    expect(out.frames).toBe(25);
    expect(out.duration).toBeGreaterThan(0.95); expect(out.duration).toBeLessThan(1.15);
    // The centre box fades from black to white over the 3 s source, so brightness tells which moment a frame is from.
    expect(frame(file, 0).brightness(50, 50)).toBeGreaterThan(60); expect(frame(file, 0).brightness(50, 50)).toBeLessThan(115);
    expect(frame(file, 0.9).brightness(50, 50)).toBeGreaterThan(135); expect(frame(file, 0.9).brightness(50, 50)).toBeLessThan(190);
  });
  test('fast mode copies without re-encoding, and WebM output re-encodes', async ({ page }) => {
    await run(page, 'video/trim', [clip('quad.mp4')], all(fill('Start (seconds)', 1), fill('End (seconds)', 2), tick('Fast mode')));
    const fast = probe(await save(page));
    expect(fast.video!.codec_name).toBe('h264');
    expect(fast.frames).toBeGreaterThanOrEqual(25); expect(fast.frames).toBeLessThanOrEqual(50);
    await run(page, 'video/trim', [clip('quad.mp4')], all(fill('Start (seconds)', 0.5), fill('End (seconds)', 1.5), select('Output format', 'webm')));
    const webm = probe(await save(page));
    expect(webm.container).toContain('webm');
    expect(webm.duration).toBeGreaterThan(0.95); expect(webm.duration).toBeLessThan(1.15);
  });
  test('an end time past the end trims to the end, and impossible ranges are refused', async ({ page }) => {
    await run(page, 'video/trim', [clip('quad.mp4')], all(fill('Start (seconds)', 2), fill('End (seconds)', 50)));
    const out = probe(await save(page));
    expect(out.frames).toBe(25);
    expect(await fail(page, 'video/trim', [clip('quad.mp4')], all(fill('Start (seconds)', 4), fill('End (seconds)', 5)))).toContain('past the end of this video, which is 3 seconds long');
    expect(await fail(page, 'video/trim', [clip('quad.mp4')], all(fill('Start (seconds)', 2), fill('End (seconds)', 1)))).toContain('Choose an end time greater than the start time');
  });
  test('trims an AVI with the local FFmpeg engine, in accurate and in fast mode', async ({ page }) => {
    await run(page, 'video/trim', [clip('clip.avi')], all(fill('Start (seconds)', 0.5), fill('End (seconds)', 1.5)));
    expect(await engine(page)).toContain('FFmpeg WASM');
    const out = probe(await save(page));
    expect([out.video!.codec_name, out.frames]).toEqual(['h264', 25]);
    await run(page, 'video/trim', [clip('clip.avi')], all(fill('Start (seconds)', 0), fill('End (seconds)', 1), tick('Fast mode')));
    const fast = probe(await save(page));
    expect(fast.duration).toBeGreaterThan(0.9); expect(fast.duration).toBeLessThan(1.6);
  });
});

test.describe('video-mix-audio', () => {
  test('replace swaps the sound and leaves the picture untouched', async ({ page }) => {
    expect(await run(page, 'video/mix-audio', [clip('quad.mp4'), clip('tone.mp3')])).toEqual(['quad-with-audio.mp4']);
    const file = await save(page);
    const out = probe(file);
    expect([out.video!.codec_name, out.audio!.codec_name, out.frames]).toEqual(['h264', 'aac', 75]);
    expect(out.duration).toBeGreaterThan(2.9); expect(out.duration).toBeLessThan(3.1);
    expect(pictureHash(file)).toBe(pictureHash(clip('quad.mp4')));
    // quad.mp4 is silent then 440 Hz from 1.5 s. tone.mp3 is 2 s of 880 Hz.
    expect(tone(file, 880, 0.3, 1)).toBeGreaterThan(0.05);
    expect(tone(file, 440, 1.6, 0.3)).toBeLessThan(0.01);
  });
  test('mix keeps both sounds, whichever order the files are given in, also as WebM', async ({ page }) => {
    await run(page, 'video/mix-audio', [clip('tone.mp3'), clip('quad.mp4')], all(select('Audio mode', 'mix'), select('Output format', 'webm'), select('Audio bitrate', '192')));
    const file = await save(page);
    const out = probe(file);
    expect([out.video!.codec_name, out.audio!.codec_name, out.video!.width]).toEqual(['vp8', 'vorbis', 320]);
    expect(out.duration).toBeGreaterThan(2.9); expect(out.duration).toBeLessThan(3.2);
    expect(tone(file, 880, 0.3, 1)).toBeGreaterThan(0.05);
    expect(tone(file, 440, 1.6, 0.3)).toBeGreaterThan(0.05);
    expect(tone(file, 880, 1.6, 0.3)).toBeGreaterThan(0.05);
    expect(tone(file, 880, 2.3, 0.5)).toBeLessThan(0.01);
    expect(tone(file, 440, 2.3, 0.5)).toBeGreaterThan(0.05);
  });
  test('adds sound to a silent video and refuses a wrong selection', async ({ page }) => {
    await run(page, 'video/mix-audio', [clip('silent.mov'), fixture('private-audio.wav')], select('Audio mode', 'mix'));
    const out = probe(await save(page));
    expect(out.audio!.codec_name).toBe('aac');
    expect(out.duration).toBeGreaterThan(1.4); expect(out.duration).toBeLessThan(1.7);
    expect(await fail(page, 'video/mix-audio', [clip('quad.mp4')])).toContain('Select exactly two files');
    expect(await fail(page, 'video/mix-audio', [clip('tone.mp3'), fixture('private-audio.wav')])).toContain('Neither file has a video track');
    expect(await fail(page, 'video/mix-audio', [clip('quad.mp4'), clip('silent.mov')])).toContain('has no audio track');
  });
});

test.describe('video-crop', () => {
  test('crops the typed area', async ({ page }) => {
    const names = await run(page, 'video/crop', [clip('quad.mp4')], async p => {
      await expect(p.getByTestId('crop-box')).toBeVisible();
      await p.getByLabel('Crop width').fill('160'); await p.getByLabel('Crop height').fill('90'); await p.getByLabel('X offset').fill('160'); await p.getByLabel('Y offset').fill('0');
    });
    expect(names).toEqual(['quad-cropped.mp4']);
    const file = await save(page);
    const out = probe(file);
    expect([out.video!.width, out.video!.height, out.frames]).toEqual([160, 90, 75]);
    expect(out.audio!.codec_name).toBe('aac');
    const picture = frame(file, 0.5);
    expect([picture.colour(30, 20), picture.colour(80, 20), picture.colour(80, 85), picture.colour(50, 85)]).toEqual(['green', 'green', 'green', 'green']);
  });
  test('dragging on the preview selects the area, and the overlay stays inside the preview', async ({ page }) => {
    await page.goto('/video/crop');
    await page.getByLabel('Select files', { exact: true }).setInputFiles(clip('quad.mp4'));
    await expect(page.getByTestId('crop-box')).toBeVisible();
    await expect(page.getByLabel('Crop width')).toHaveValue('320');
    await page.getByLabel('Crop preview').scrollIntoViewIfNeeded();
    const box = (await page.getByLabel('Crop preview').boundingBox())!;
    await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.5);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.8, box.y + box.height * 0.8, { steps: 4 });
    await page.mouse.move(box.x + box.width + 40, box.y + box.height + 40, { steps: 4 });
    await page.mouse.up();
    await expect(page.getByLabel('Crop width')).toHaveValue('160');
    await expect(page.getByLabel('Crop height')).toHaveValue('120');
    await expect(page.getByLabel('X offset')).toHaveValue('160');
    await expect(page.getByLabel('Y offset')).toHaveValue('120');
    // At baseline the dimming shadow of the selection covered the whole workspace.
    const heading = (await page.getByRole('heading', { name: 'Select crop area.' }).boundingBox())!;
    const shade = await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.tagName, [heading.x + 5, heading.y + 5]);
    expect(shade).toBe('H3');
    expect(await page.getByLabel('Crop preview').evaluate(video => getComputedStyle(video.parentElement!).overflow)).toBe('hidden');
    await page.getByLabel('Output format').selectOption('webm');
    await page.getByRole('button', { name: 'Crop Video', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'All done. All yours.' })).toBeVisible({ timeout: 100000 });
    const file = await save(page);
    const out = probe(file);
    expect([out.video!.width, out.video!.height]).toEqual([160, 120]);
    expect(frame(file, 0.2).colour(80, 80)).toBe('yellow');
  });
  test('odd sizes are rounded down on the FFmpeg path, and a crop that changes nothing is refused', async ({ page }) => {
    await run(page, 'video/crop', [clip('clip.avi')], all(fill('Crop width', 101), fill('Crop height', 75), fill('X offset', 0), fill('Y offset', 150)));
    expect(await engine(page)).toContain('FFmpeg WASM');
    const file = await save(page);
    const out = probe(file);
    expect([out.video!.width, out.video!.height]).toEqual([100, 74]);
    expect(frame(file, 0.5).colour(50, 50)).toBe('blue');
    expect(await fail(page, 'video/crop', [clip('quad.mp4')], async p => { await expect(p.getByLabel('Crop width')).toHaveValue('320'); })).toContain('The crop area covers the whole video');
    expect(await fail(page, 'video/crop', [clip('quad.mp4')], async p => { await expect(p.getByLabel('Crop width')).toHaveValue('320'); await p.getByLabel('X offset').fill('400'); })).toContain('outside the video, which is 320 x 240 pixels');
  });
});

test.describe('video-rotate', () => {
  // quad.mp4 corners, clockwise from top left: red, green, yellow, blue.
  const cases: [string, string, boolean, boolean, string, number[]][] = [
    ['90 clockwise', '90', false, false, 'blue red yellow green', [240, 320]],
    ['90 counter-clockwise', '270', false, false, 'green yellow red blue', [240, 320]],
    ['180', '180', false, false, 'yellow blue green red', [320, 240]],
    ['a horizontal flip only', '0', true, false, 'green red yellow blue', [320, 240]],
    ['a vertical flip only', '0', false, true, 'blue yellow red green', [320, 240]],
    ['270 with a vertical flip', '270', false, true, 'red blue green yellow', [240, 320]],
    ['180 with both flips', '180', true, true, 'red green blue yellow', [320, 240]],
  ];
  for (const [title, angle, flipH, flipV, corners, size] of cases) for (const source of ['quad.mp4', 'clip.avi']) {
    test(`${title} of ${source}`, async ({ page }) => {
      await run(page, 'video/rotate', [clip(source)], all(select('Rotate', angle), tick('Flip Horizontally', flipH), tick('Flip Vertically', flipV)));
      const file = await save(page);
      const out = probe(file);
      expect([out.video!.width, out.video!.height]).toEqual(size);
      expect(out.audio).toBeDefined();
      expect(frame(file, 0.5).corners()).toBe(corners);
    });
  }
  test('Remove Audio alone copies the picture, and with a rotation it also turns it', async ({ page }) => {
    await run(page, 'video/rotate', [clip('quad.mp4')], all(select('Rotate', '0'), tick('Remove Audio')));
    const file = await save(page);
    const muted = probe(file);
    expect(muted.audio).toBeUndefined();
    expect(muted.frames).toBe(75);
    expect(pictureHash(file)).toBe(pictureHash(clip('quad.mp4')));
    await run(page, 'video/rotate', [clip('quad.mp4')], all(tick('Remove Audio'), select('Output format', 'webm')));
    const turned = probe(await save(page));
    expect(turned.audio).toBeUndefined();
    expect([turned.video!.width, turned.video!.height]).toEqual([240, 320]);
    expect(turned.container).toContain('webm');
  });
  test('refuses to run when nothing is chosen', async ({ page }) => {
    expect(await fail(page, 'video/rotate', [clip('quad.mp4')], select('Rotate', '0'))).toContain('Choose a rotation, a flip or Remove Audio first');
  });
});

test.describe('video-thumbnails', () => {
  test('one frame per second as JPG images, also as a ZIP (hung at baseline)', async ({ page }) => {
    expect(await run(page, 'video/thumbnails', [clip('quad.mp4')])).toEqual(['quad-frame-001.jpg', 'quad-frame-002.jpg', 'quad-frame-003.jpg']);
    const levels: number[] = [];
    for (let i = 0; i < 3; i++) {
      const file = await save(page, i);
      expect((await readFile(file)).subarray(0, 3)).toEqual(Buffer.from([255, 216, 255]));
      const out = probe(file);
      expect([out.video!.codec_name, out.video!.width, out.video!.height]).toEqual(['mjpeg', 320, 240]);
      expect(frame(file, 0).corners()).toBe('red green blue yellow');
      levels.push(frame(file, 0).brightness(50, 50));
    }
    // Frames come from 0 s, 1 s and 2 s of the black-to-white fade.
    expect(levels[0]).toBeLessThan(30);
    expect(levels[1]).toBeGreaterThan(60); expect(levels[1]).toBeLessThan(115);
    expect(levels[2]).toBeGreaterThan(140); expect(levels[2]).toBeLessThan(200);
    await expect(page.locator('.output-file img.result-preview')).toHaveCount(3);
    const event = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Download ZIP' }).click();
    const zip = unzipSync(new Uint8Array(await readFile((await (await event).path())!)));
    // The shared ZIP download numbers its entries.
    expect(Object.keys(zip).sort().map(name => name.replace(/^\d+-/, ''))).toEqual(['quad-frame-001.jpg', 'quad-frame-002.jpg', 'quad-frame-003.jpg']);
    for (const data of Object.values(zip)) expect(Buffer.from(data.subarray(0, 3))).toEqual(Buffer.from([255, 216, 255]));
  });
  test('short intervals, long intervals and a WebM source', async ({ page }) => {
    expect(await run(page, 'video/thumbnails', [clip('portrait.webm')], fill('Extract a frame every N seconds', 0.5))).toHaveLength(4);
    const portrait = probe(await save(page, 3));
    expect([portrait.video!.width, portrait.video!.height]).toEqual([240, 320]);
    expect(await run(page, 'video/thumbnails', [clip('long-720p.mp4')], fill('Extract a frame every N seconds', 5))).toEqual(['long-720p-frame-001.jpg', 'long-720p-frame-002.jpg', 'long-720p-frame-003.jpg']);
    expect(probe(await save(page, 2)).video!.width).toBe(1280);
    expect(await run(page, 'video/thumbnails', [clip('quad.mp4')], fill('Extract a frame every N seconds', 60))).toEqual(['quad-frame-001.jpg']);
  });
  test('refuses an interval that would create too many images', async ({ page }) => {
    expect(await fail(page, 'video/thumbnails', [clip('long-720p.mp4')], fill('Extract a frame every N seconds', 0.01))).toContain('would create 1200 images');
  });
});

test.describe('video-merge', () => {
  test('joins clips of different size, frame rate and audio in the order shown (was a no-op at baseline)', async ({ page }) => {
    expect(await run(page, 'video/merge', [clip('quad.mp4'), clip('portrait.webm'), clip('silent.mov')])).toEqual(['quad-merged.mp4']);
    const file = await save(page);
    const out = probe(file);
    expect([out.video!.codec_name, out.video!.width, out.video!.height, out.audio!.codec_name]).toEqual(['h264', 320, 240, 'aac']);
    expect(out.duration).toBeGreaterThan(6.4); expect(out.duration).toBeLessThan(6.7);
    expect(out.frames).toBeGreaterThanOrEqual(161); expect(out.frames).toBeLessThanOrEqual(165);
    expect(frame(file, 0.5).corners()).toBe('red green blue yellow');
    // The portrait clip is fitted into the landscape frame with black bars at the sides.
    const middle = frame(file, 4);
    expect([middle.colour(5, 50), middle.colour(95, 50)]).toEqual(['black', 'black']);
    expect(middle.colour(50, 50)).not.toBe('black');
    expect(tone(file, 440, 1.8, 1)).toBeGreaterThan(0.05);
    expect(tone(file, 660, 3.3, 1.4)).toBeGreaterThan(0.01);
    expect(tone(file, 660, 5.3, 1)).toBeLessThan(0.005);
  });
  test('reordering with the arrows changes the result, WebM output works', async ({ page }) => {
    await run(page, 'video/merge', [clip('silent.mov'), clip('quad.mp4')], async p => { await p.getByRole('button', { name: 'Move quad.mp4 up' }).click(); await p.getByLabel('Output format').selectOption('webm'); await p.getByLabel('Video bitrate').fill('500'); });
    const file = await save(page);
    const out = probe(file);
    expect([out.video!.codec_name, out.audio!.codec_name]).toEqual(['vp8', 'vorbis']);
    expect(out.duration).toBeGreaterThan(4.4); expect(out.duration).toBeLessThan(4.7);
    expect(frame(file, 0.5).corners()).toBe('red green blue yellow');
    expect(frame(file, 4).corners()).not.toBe('red green blue yellow');
  });
  test('needs two videos and rejects a file without video', async ({ page }) => {
    expect(await fail(page, 'video/merge', [clip('quad.mp4')])).toContain('Select at least two videos to merge');
    expect(await fail(page, 'video/merge', [clip('quad.mp4'), clip('tone.mp3')])).toContain('"tone.mp3" has no video track');
  });
});

test.describe('video-loop', () => {
  test('repeats the video the chosen number of times, with a non-ASCII file name (was a no-op at baseline)', async ({ page }) => {
    expect(await run(page, 'video/loop', [clip('видео 影片.mp4')], fill('Loop Count', 3))).toEqual(['видео 影片-looped.mp4']);
    const file = await save(page);
    const out = probe(file);
    expect([out.video!.codec_name, out.frames]).toEqual(['h264', 225]);
    expect(out.duration).toBeGreaterThan(8.9); expect(out.duration).toBeLessThan(9.2);
    // Second pass: dark again at its start, bright at its end.
    expect(frame(file, 3.2).brightness(50, 50)).toBeLessThan(40);
    expect(frame(file, 5.8).brightness(50, 50)).toBeGreaterThan(200);
  });
  test('default count is two, and WebM output re-encodes', async ({ page }) => {
    await page.goto('/video/loop');
    await page.getByLabel('Select files', { exact: true }).setInputFiles(clip('quad.mp4'));
    await expect(page.getByLabel('Loop Count')).toHaveValue('2');
    await page.getByLabel('Output format').selectOption('webm');
    await page.getByRole('button', { name: 'Loop Video', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'All done. All yours.' })).toBeVisible({ timeout: 100000 });
    const out = probe(await save(page));
    expect([out.video!.codec_name, out.audio!.codec_name, out.frames]).toEqual(['vp8', 'vorbis', 150]);
    expect(await fail(page, 'video/loop', [clip('quad.mp4')], fill('Loop Count', 500))).toContain('Choose a loop count between 2 and 100');
  });
});

test.describe('video-reverse', () => {
  test('plays picture and sound backwards', async ({ page }) => {
    expect(await run(page, 'video/reverse', [clip('quad.mp4')])).toEqual(['quad-reversed.mp4']);
    const file = await save(page);
    const out = probe(file);
    expect([out.video!.width, out.video!.height, out.frames]).toEqual([320, 240, 75]);
    expect(frame(file, 0).brightness(50, 50)).toBeGreaterThan(200);
    expect(frame(file, 2.9).brightness(50, 50)).toBeLessThan(40);
    expect(frame(file, 1).corners()).toBe('red green blue yellow');
    // The source is silent for 1.5 s and then plays 440 Hz. Reversed, the tone comes first.
    expect(tone(file, 440, 0.2, 1)).toBeGreaterThan(0.05);
    expect(tone(file, 440, 1.9, 1)).toBeLessThan(0.01);
  });
  test('with the box unticked only the picture is reversed, also as WebM and without any audio', async ({ page }) => {
    await run(page, 'video/reverse', [clip('quad.mp4')], all(tick('Reverse Audio as well', false), select('Output format', 'webm')));
    const file = await save(page);
    expect(probe(file).video!.codec_name).toBe('vp8');
    expect(frame(file, 0).brightness(50, 50)).toBeGreaterThan(200);
    expect(tone(file, 440, 0.2, 1)).toBeLessThan(0.01);
    expect(tone(file, 440, 1.9, 1)).toBeGreaterThan(0.05);
    await run(page, 'video/reverse', [clip('silent.mov')]);
    const silent = probe(await save(page));
    expect(silent.audio).toBeUndefined();
    expect(silent.frames).toBeGreaterThanOrEqual(37);
  });
});

test.describe('video-metadata', () => {
  test('view writes a readable report (was "No metadata found." at baseline)', async ({ page }) => {
    expect(await run(page, 'video/metadata', [clip('quad.mp4')])).toEqual(['quad-metadata.txt']);
    const text = (await readFile(await save(page))).toString();
    for (const expected of ['File: quad.mp4', 'Duration: 0:00:03.00 (3 seconds)', 'Stream 1 - Video', 'Codec: h264', 'Resolution: 320 x 240', 'Frame rate: 25 fps', 'Frames: 75', 'Stream 2 - Audio', 'Codec: aac', 'Sample rate: 44100 Hz', 'Channels: 2 (stereo)', 'title: PRIVATE_TITLE', 'artist: PRIVATE_ARTIST', 'location: +17.3850+078.4867/', 'creation_time: 2024-05-06T07:08:09', 'language: tel']) expect(text).toContain(expected);
    expect(text).not.toContain('ffmpeg version');
  });
  test('strip removes every tag and keeps picture and sound bit for bit', async ({ page }) => {
    expect(await run(page, 'video/metadata', [clip('quad.mp4')], select('Action', 'strip'))).toEqual(['quad-clean.mp4']);
    const file = await save(page);
    const out = probe(file);
    const tags = JSON.stringify([out.data.format.tags, ...out.data.streams.map(s => s.tags)]);
    for (const secret of ['PRIVATE', '17.3850', '2024-05-06', 'tel', 'Lavf', 'creation_time']) expect(tags).not.toContain(secret);
    const bytes = (await readFile(file)).toString('latin1');
    for (const secret of ['PRIVATE_TITLE', 'PRIVATE_ARTIST', 'PRIVATE_COMMENT', 'PRIVATE_HANDLER', '+17.3850']) expect(bytes).not.toContain(secret);
    expect([out.video!.codec_name, out.audio!.codec_name, out.frames]).toEqual(['h264', 'aac', 75]);
    expect(pictureHash(file)).toBe(pictureHash(clip('quad.mp4')));
    expect(tone(file, 440, 1.8, 1)).toBeGreaterThan(0.05);
  });
  test('strip keeps the container of MKV, WebM, MOV and AVI files', async ({ page }) => {
    for (const [name, container, codec] of [['clip.mkv', 'matroska', 'h264'], ['portrait.webm', 'webm', 'vp8'], ['silent.mov', 'mov', 'h264'], ['clip.avi', 'avi', 'mpeg4']]) {
      const names = await run(page, 'video/metadata', [clip(name)], select('Action', 'strip'));
      expect(names).toEqual([name.replace(/\.(\w+)$/, '-clean.$1')]);
      const out = probe(await save(page));
      expect(out.container).toContain(container);
      expect(out.video!.codec_name).toBe(codec);
      expect(JSON.stringify(out.data.format.tags ?? {})).not.toContain('PRIVATE');
    }
  });
});

test('media-metadata reports audio and video files', async ({ page }) => {
  expect(await run(page, 'media/metadata', [clip('tone.mp3')])).toEqual(['tone-metadata.txt']);
  const audio = (await readFile(await save(page))).toString();
  for (const expected of ['File: tone.mp3', 'Container: MP2/3 (MPEG audio layer 2/3) (mp3)', 'Stream 1 - Audio', 'Codec: mp3', 'Sample rate: 44100 Hz', 'Channels: 2 (stereo)', 'Bitrate: 128 kb/s']) expect(audio).toContain(expected);
  await run(page, 'media/metadata', [clip('rotated.mp4')]);
  const video = (await readFile(await save(page))).toString();
  for (const expected of ['Stream 1 - Video', 'Resolution: 320 x 240', 'Rotation: ', 'title: PRIVATE_TITLE']) expect(video).toContain(expected);
  await run(page, 'media/metadata', [fixture('private-audio.wav')]);
  expect((await readFile(await save(page))).toString()).toContain('Codec: pcm_s16le');
  expect(await fail(page, 'media/metadata', [clip('broken.mp4')])).toContain('could not be read as audio or video');
});

test.describe('media-gif-extract', () => {
  const colours = ['red', 'green', 'blue', 'yellow', 'white'];
  test('a ZIP with every frame as PNG', async ({ page }) => {
    expect(await run(page, 'image/gif-extract', [clip('anim.gif')])).toEqual(['anim-frames.zip']);
    const zip = unzipSync(new Uint8Array(await readFile(await save(page))));
    expect(Object.keys(zip).sort()).toEqual([1, 2, 3, 4, 5].map(n => `anim-frame-000${n}.png`));
    for (const data of Object.values(zip)) expect(Buffer.from(data.subarray(0, 8))).toEqual(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  });
  test('individual images, one per frame, with the right picture (the option was ignored at baseline)', async ({ page }) => {
    expect(await run(page, 'image/gif-extract', [clip('anim.gif')], select('Output', 'images'))).toEqual([1, 2, 3, 4, 5].map(n => `anim-frame-000${n}.png`));
    for (let i = 0; i < 5; i++) {
      const file = await save(page, i);
      const out = probe(file);
      expect([out.video!.codec_name, out.video!.width, out.video!.height]).toEqual(['png', 100, 80]);
      expect(frame(file, 0).colour(50, 50)).toBe(colours[i]);
    }
    await expect(page.locator('.output-file img.result-preview')).toHaveCount(5);
  });
  test('refuses a file that is not a GIF', async ({ page }) => {
    await page.goto('/image/gif-extract');
    await page.getByLabel('Select files', { exact: true }).setInputFiles({ name: 'fake.gif', mimeType: 'image/gif', buffer: await readFile(clip('still-1.png')) });
    await page.getByRole('button', { name: 'Extract GIF Frames', exact: true }).click();
    await expect(page.getByRole('alert')).toContainText('is not a GIF image');
  });
});

test.describe('media-create-gif', () => {
  test('turns a video into a looping GIF without upscaling it (videos were rejected at baseline)', async ({ page }) => {
    expect(await run(page, 'image/create-gif', [clip('quad.mp4')])).toEqual(['quad.gif']);
    const file = await save(page);
    const bytes = await readFile(file);
    expect(bytes.subarray(0, 6).toString()).toBe('GIF89a');
    expect(bytes.toString('latin1')).toContain('NETSCAPE2.0');
    const out = probe(file);
    expect([out.video!.codec_name, out.video!.width, out.video!.height, out.frames]).toEqual(['gif', 320, 240, 30]);
    expect(out.duration).toBeGreaterThan(2.9); expect(out.duration).toBeLessThan(3.1);
    expect(frame(file, 0.5).corners()).toBe('red green blue yellow');
    await expect(page.locator('.output-file img.result-preview')).toBeVisible();
  });
  test('frame rate, maximum width and the loop switch are applied', async ({ page }) => {
    await run(page, 'image/create-gif', [clip('portrait.webm')], all(fill('Frames per second (video)', 5), fill('Maximum width', 120), tick('Loop infinitely', false)));
    const file = await save(page);
    const out = probe(file);
    expect([out.video!.width, out.video!.height, out.frames]).toEqual([120, 160, 10]);
    expect((await readFile(file)).toString('latin1')).not.toContain('NETSCAPE2.0');
  });
  test('combines images of different types and sizes into frames in the order shown', async ({ page }) => {
    expect(await run(page, 'image/create-gif', [clip('still-1.png'), clip('still-2.jpg'), clip('still-3.webp')], fill('Seconds per image (images)', 1))).toEqual(['still-1.gif']);
    const file = await save(page);
    const out = probe(file);
    expect([out.video!.width, out.video!.height, out.frames]).toEqual([120, 90, 3]);
    expect(out.duration).toBeGreaterThan(2.9); expect(out.duration).toBeLessThan(3.1);
    expect([gifFrame(file, 0)(50, 50), gifFrame(file, 1)(50, 50), gifFrame(file, 2)(50, 50)]).toEqual(['red', 'green', 'blue']);
    // The narrower third image is centred, not stretched.
    expect(gifFrame(file, 2)(8, 50)).not.toBe('blue');
    await run(page, 'image/create-gif', [clip('still-2.jpg'), clip('still-1.png')], async p => { await p.getByRole('button', { name: 'Move still-1.png up' }).click(); await p.getByLabel('Maximum width').fill('60'); });
    const small = await save(page);
    const reordered = probe(small);
    expect([reordered.video!.width, reordered.video!.height, reordered.frames]).toEqual([60, 45, 2]);
    expect(reordered.duration).toBeGreaterThan(0.9); expect(reordered.duration).toBeLessThan(1.1);
    expect([gifFrame(small, 0)(50, 50), gifFrame(small, 1)(50, 50)]).toEqual(['red', 'green']);
  });
  test('refuses a mix of video and images', async ({ page }) => {
    expect(await fail(page, 'image/create-gif', [clip('quad.mp4'), clip('still-1.png')])).toContain('Select one video, or one or more images');
  });
});

test.describe('wrong input', () => {
  const tools: [string, string][] = [['video/compress', 'Compress Video'], ['video/convert', 'Convert Video'], ['video/trim', 'Trim Video'], ['video/crop', 'Crop Video'], ['video/rotate', 'Rotate Video'], ['video/thumbnails', 'Extract Frames'], ['video/loop', 'Loop Video'], ['video/reverse', 'Reverse Video'], ['video/metadata', 'Video Metadata'], ['media/metadata', 'View Media Metadata']];
  test('text with a video name and an empty file are rejected on selection, on every tool', async ({ page }) => {
    for (const [slug, name] of tools) {
      await page.goto('/' + slug);
      await page.getByLabel('Select files', { exact: true }).setInputFiles(clip('not-a-video.mp4'));
      await expect(page.getByRole('alert')).toContainText('The file signature does not match a supported format');
      await expect(page.getByRole('button', { name, exact: true })).toBeDisabled();
      await page.getByRole('button', { name: 'Clear files' }).click();
      await page.getByLabel('Select files', { exact: true }).setInputFiles(clip('empty.mp4'));
      await expect(page.getByRole('alert')).toContainText('An empty file cannot be processed');
      await expect(page.getByRole('button', { name, exact: true })).toBeDisabled();
    }
  });
  test('a damaged video and an audio file give a clear message and the page stays usable', async ({ page }) => {
    for (const slug of ['video/compress', 'video/trim', 'video/rotate', 'video/thumbnails', 'video/reverse', 'video/metadata']) {
      expect(await fail(page, slug, [clip('broken.mp4')]), slug).toContain('"broken.mp4" could not be read as audio or video');
    }
    expect(await fail(page, 'video/convert', [fixture('private-audio.wav')])).toContain('has no video track');
    expect(await fail(page, 'video/thumbnails', [fixture('private-audio.wav')])).toContain('"private-audio.wav" has no video track');
    await page.getByRole('button', { name: 'Clear files' }).click();
    await page.getByLabel('Select files', { exact: true }).setInputFiles(clip('quad.mp4'));
    await page.getByRole('button', { name: 'Extract Frames', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'All done. All yours.' })).toBeVisible({ timeout: 100000 });
    await expect(page.locator('.output-file')).toHaveCount(3);
  });
});

test.describe('pages', () => {
  const pages: [string, string, string[]][] = [
    ['video/compress', 'quad.mp4', ['Output format', 'Maximum resolution', 'Video bitrate (kbps)', 'Audio bitrate']],
    ['video/convert', 'quad.mp4', ['Output format', 'Maximum resolution', 'Video bitrate (kbps)', 'Audio bitrate']],
    ['video/trim', 'quad.mp4', ['Start (seconds)', 'End (seconds)', 'Output format', 'Maximum resolution', 'Video bitrate (kbps)', 'Audio bitrate']],
    ['video/mix-audio', 'quad.mp4', ['Audio mode', 'Output format', 'Video bitrate (kbps)', 'Audio bitrate']],
    ['video/crop', 'quad.mp4', ['Preview time', 'Crop width (px)', 'Crop height (px)', 'X offset (px)', 'Y offset (px)', 'Output format', 'Maximum resolution', 'Video bitrate (kbps)', 'Audio bitrate']],
    ['video/rotate', 'quad.mp4', ['Rotate', 'Output format', 'Maximum resolution', 'Video bitrate (kbps)', 'Audio bitrate']],
    ['video/thumbnails', 'quad.mp4', ['Extract a frame every N seconds']],
    ['video/merge', 'quad.mp4', ['Output format', 'Video bitrate (kbps)', 'Audio bitrate']],
    ['video/loop', 'quad.mp4', ['Loop Count', 'Output format', 'Video bitrate (kbps)', 'Audio bitrate']],
    ['video/reverse', 'quad.mp4', ['Output format', 'Video bitrate (kbps)', 'Audio bitrate']],
    ['video/metadata', 'quad.mp4', ['Action']],
    ['media/metadata', 'quad.mp4', []],
    ['image/gif-extract', 'anim.gif', ['Output']],
    ['image/create-gif', 'quad.mp4', ['Frames per second (video)', 'Seconds per image (images)', 'Maximum width (px)']],
  ];
  test('each tool shows only its own options, with sensible defaults, and fits a phone screen', async ({ page }) => {
    for (const [slug, file, labels] of pages) {
      await page.setViewportSize({ width: 1280, height: 800 });
      await page.goto('/' + slug);
      await page.getByLabel('Select files', { exact: true }).setInputFiles(clip(file));
      await expect(page.locator('.state-label')).toHaveText(/ready/i);
      // Labels of number fields and selects inside the settings, without the option texts of selects.
      const shown = await page.locator('.waveform-editor label, fieldset.settings label:not(.checkbox)').evaluateAll(nodes => nodes.map(node => node.firstChild?.textContent ?? ''));
      // The crop preview slider only appears where the browser can play the clip (not H.264 in Linux Chromium).
      expect(shown.filter(label => label !== 'Preview time'), slug).toEqual(labels.filter(label => label !== 'Preview time'));
      if (labels.includes('Maximum resolution')) await expect(page.getByLabel('Maximum resolution')).toHaveValue(slug === 'video/compress' ? '720' : '0');
      if (labels.includes('Output format')) await expect(page.getByLabel('Output format')).toHaveValue('mp4');
      for (const width of [1280, 390]) {
        await page.setViewportSize({ width, height: width === 390 ? 844 : 800 });
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${slug} at ${width}px`).toBe(true);
      }
    }
  });
});

test('video and GIF tools work offline once the media and compatibility packs are cached', async ({ page, context }) => {
  test.setTimeout(240000);
  await page.goto('/');
  await page.evaluate(async () => { await navigator.serviceWorker.ready; const pack = await (await fetch('/offline-pack.json')).json(); const cache = await caches.open(pack.cacheName); await cache.addAll([...pack.groups.core.assets, ...pack.groups.image.assets, ...pack.groups.media.assets, ...pack.groups.compatibility.assets]); });
  await page.reload();
  await context.setOffline(true);
  // Browser codecs.
  await run(page, 'video/convert', [fixture('private-video.mp4')], select('Output format', 'webm'));
  expect(probe(await save(page)).container).toContain('webm');
  // Local FFmpeg engine, WebM and MP4.
  await run(page, 'video/convert', [clip('clip.avi')], select('Output format', 'webm'));
  expect(await engine(page)).toContain('FFmpeg WASM');
  expect(probe(await save(page)).video!.codec_name).toBe('vp8');
  expect(await run(page, 'video/merge', [clip('quad.mp4'), clip('silent.mov')])).toEqual(['quad-merged.mp4']);
  expect(await run(page, 'video/thumbnails', [clip('quad.mp4')])).toHaveLength(3);
  expect(await run(page, 'video/metadata', [clip('quad.mp4')])).toEqual(['quad-metadata.txt']);
  expect(await run(page, 'image/create-gif', [clip('quad.mp4')])).toEqual(['quad.gif']);
  expect(await run(page, 'image/gif-extract', [clip('anim.gif')])).toEqual(['anim-frames.zip']);
  await context.setOffline(false);
});
