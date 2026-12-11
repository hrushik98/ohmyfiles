// Video and GIF tools. Plain re-encodes try the browser's own codecs first (Mediabunny + WebCodecs) and fall back
// to the local FFmpeg WASM engine. Tools that need filter graphs, stream copies or probing use FFmpeg directly.
import { Input, ALL_FORMATS, BlobSource, Output, BufferTarget, StreamTarget, Conversion, Mp4OutputFormat, WebMOutputFormat } from 'mediabunny';
import type { ConversionAudioOptions, ConversionOptions, ConversionVideoOptions, Rotation } from 'mediabunny';
import { zipSync } from 'fflate';
import { jobDirectory } from '../storage/jobs';
import type { FileJob, OutputFile } from '../processing/types';

type Report = (value: number | null, stage: string) => void;
type Options = FileJob['options'];
type Format = 'mp4' | 'webm';
export interface VideoToolResult { files: OutputFile[]; engine: string; }

const TOOL_IDS = new Set(['video-compress', 'video-convert', 'video-trim', 'video-mix-audio', 'video-crop', 'video-rotate', 'video-thumbnails', 'video-merge', 'video-loop', 'video-reverse', 'video-metadata', 'media-metadata', 'media-gif-extract', 'media-create-gif']);
export const isVideoTool = (toolId: string) => TOOL_IDS.has(toolId);

const NATIVE_ENGINE = 'Mediabunny + browser codecs';
const FFMPEG_ENGINE = 'FFmpeg WASM';
const FFMPEG_INPUT_LIMIT = 128 * 1024 ** 2;
// Raw frames that FFmpeg has to hold in memory at once (reverse, GIF palette) are capped well below the WASM heap limit.
const FRAME_BUFFER_LIMIT = 900 * 1024 ** 2;
const MAX_STILL_FRAMES = 500;
const SUFFIX: Record<string, string> = { 'video-compress': 'compressed', 'video-convert': 'converted', 'video-trim': 'trimmed', 'video-mix-audio': 'with-audio', 'video-crop': 'cropped', 'video-rotate': 'rotated', 'video-merge': 'merged', 'video-loop': 'looped', 'video-reverse': 'reversed', 'video-metadata': 'clean' };

/** A problem with the input or the chosen options. It is shown as written and never retried on another engine. */
class UserError extends Error {}

const baseName = (file: File) => file.name.replace(/\.[^.]+$/, '') || 'video';
const extensionOf = (file: File) => (file.name.includes('.') ? file.name.split('.').pop()! : '').toLowerCase().replace(/[^a-z0-9]/g, '') || 'bin';
const formatOf = (o: Options): Format => (o.format === 'webm' ? 'webm' : 'mp4');
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const videoKbps = (o: Options) => clamp(Math.round(Number(o.videoBitrate) || 2000), 100, 50000);
const audioKbps = (o: Options) => clamp(Math.round(Number(o.bitrate) || 128), 32, 320);
const even = (value: number) => Math.max(2, Math.floor(value / 2) * 2);
const megabytes = (bytes: number) => Math.round(bytes / 1024 ** 2);
const seconds = (value: number) => (Math.round(value * 100) / 100).toString();

/**
 * The output size for the "Maximum resolution" option, or undefined to keep the source size.
 * "720p" limits the short side of the picture as it is shown, so an upright 1080 x 1920 clip becomes 720 x 1280
 * just as a 1920 x 1080 one becomes 1280 x 720. Video is never upscaled. Both sides are even, as encoders require.
 */
function targetSize(o: Options, width: number, height: number) {
  const requested = even(Math.round(Number(o.height) || 0));
  const short = Math.min(width, height);
  if (!(Number(o.height) > 0) || requested >= short) return undefined;
  const long = Math.max(2, Math.round(Math.max(width, height) * requested / short / 2) * 2);
  return width < height ? { width: requested, height: long } : { width: long, height: requested };
}

function trimRange(o: Options, duration: number) {
  const start = Number(o.start) || 0;
  const requestedEnd = Number(o.end) || 0;
  if (start < 0) throw new UserError('The start time cannot be negative.');
  if (requestedEnd <= start) throw new UserError('Choose an end time greater than the start time.');
  if (duration > 0 && start >= duration) throw new UserError(`The start time is past the end of this video, which is ${seconds(duration)} seconds long.`);
  return { start, end: duration > 0 ? Math.min(requestedEnd, duration) : requestedEnd };
}

function cropRect(o: Options, width: number, height: number) {
  const left = Math.round(Number(o.cropX) || 0);
  const top = Math.round(Number(o.cropY) || 0);
  if (left < 0 || top < 0 || left >= width - 1 || top >= height - 1) throw new UserError(`The crop offset is outside the video, which is ${width} x ${height} pixels.`);
  const requestedWidth = Math.round(Number(o.cropWidth) || width);
  const requestedHeight = Math.round(Number(o.cropHeight) || height);
  if (requestedWidth < 2 || requestedHeight < 2) throw new UserError('The crop area must be at least 2 x 2 pixels.');
  // Video encoders need even dimensions, so the area is clamped to the frame and rounded down.
  const rect = { left, top, width: even(Math.min(requestedWidth, width - left)), height: even(Math.min(requestedHeight, height - top)) };
  if (rect.left === 0 && rect.top === 0 && rect.width >= even(width) && rect.height >= even(height)) throw new UserError(`The crop area covers the whole video. Choose an area smaller than ${width} x ${height} pixels.`);
  return rect;
}

function rotation(o: Options) {
  const requested = Number(o.rotate) || 0;
  const degrees = (requested === 90 || requested === 180 || requested === 270 ? requested : 0) as Rotation;
  const flipH = o.flipH === true;
  const flipV = o.flipV === true;
  const mute = o.mute === true;
  if (!degrees && !flipH && !flipV && !mute) throw new UserError('Choose a rotation, a flip or Remove Audio first.');
  return { degrees, flipH, flipV, mute, changesPicture: degrees !== 0 || flipH || flipV };
}

export async function processVideoTool(job: FileJob, progress: Report): Promise<VideoToolResult> {
  const nativeFirst = ['video-compress', 'video-convert', 'video-trim', 'video-crop', 'video-rotate'].includes(job.toolId);
  if (nativeFirst) {
    if (job.inputs.length !== 1) throw new UserError('This tool processes one video at a time.');
    try {
      progress(null, 'Checking local codecs');
      return { files: [await nativeTranscode(job, progress)], engine: NATIVE_ENGINE };
    } catch (error) {
      if (error instanceof UserError) throw error;
      const reason = error instanceof Error ? error.message : 'Native codec unavailable';
      if (job.options.compatibility === false) throw new Error('CODEC_UNAVAILABLE: ' + reason + '. Enable compatibility mode to use the local FFmpeg engine.');
      console.info('Browser codecs could not handle this job, using the local FFmpeg engine instead:', reason);
    }
  }
  const ff = await openFfmpeg(job, progress);
  try {
    return { files: await ffmpegTool(job, ff), engine: FFMPEG_ENGINE };
  } finally {
    ff.close();
  }
}

// ---------------------------------------------------------------------------------------------------------------
// Browser codecs (Mediabunny)
// ---------------------------------------------------------------------------------------------------------------

async function nativeTranscode(job: FileJob, progress: Report): Promise<OutputFile> {
  const o = job.options;
  const file = job.inputs[0];
  const format = formatOf(o);
  const input = new Input({ formats: ALL_FORMATS, source: new BlobSource(file) });
  let writable: FileSystemWritableFileStream | undefined;
  try {
    const track = await input.getPrimaryVideoTrack();
    if (!track) {
      if (await input.getPrimaryAudioTrack()) throw new UserError(`"${file.name}" has no video track.`);
      // Nothing readable was found. FFmpeg knows more formats and gets the final word.
      throw new Error('No video track was found');
    }
    const encode: ConversionVideoOptions = { codec: format === 'webm' ? 'vp9' : 'avc', bitrate: videoKbps(o) * 1000, forceTranscode: true };
    const audio: ConversionAudioOptions = { codec: format === 'webm' ? 'opus' : 'aac', bitrate: audioKbps(o) * 1000, forceTranscode: true };
    const plan: Pick<ConversionOptions, 'video' | 'audio' | 'trim' | 'copy'> = { video: encode, audio, copy: false };
    let shown = { width: track.displayWidth, height: track.displayHeight };
    let copied = false;
    if (job.toolId === 'video-convert' && o.remux === true) {
      plan.video = {}; plan.audio = {}; plan.copy = { mode: 'forced' }; copied = true;
    } else if (job.toolId === 'video-trim') {
      plan.trim = trimRange(o, await input.computeDuration());
      if (o.fastTrim === true) { plan.video = {}; plan.audio = {}; plan.copy = { mode: 'forced', shiftTolerance: Infinity }; copied = true; }
    } else if (job.toolId === 'video-crop') {
      encode.crop = cropRect(o, track.displayWidth, track.displayHeight);
      shown = encode.crop;
    } else if (job.toolId === 'video-rotate') {
      const turn = rotation(o);
      if (turn.mute) plan.audio = { discard: true };
      if (turn.changesPicture) {
        // A vertical flip is a half turn followed by a horizontal flip.
        encode.rotate = ((turn.degrees + (turn.flipV ? 180 : 0)) % 360) as Rotation;
        encode.flip = turn.flipH !== turn.flipV;
        encode.allowTransformationMetadata = false;
        if (turn.degrees === 90 || turn.degrees === 270) shown = { width: track.displayHeight, height: track.displayWidth };
      } else {
        // Only the audio is removed, so the picture is copied untouched.
        plan.video = {}; plan.copy = { mode: 'forced' }; copied = true;
      }
    }
    const size = copied ? undefined : targetSize(o, shown.width, shown.height);
    if (size) { encode.width = size.width; encode.height = size.height; encode.fit = 'fill'; }

    let target: BufferTarget | StreamTarget;
    let handle: FileSystemFileHandle | undefined;
    if ('storage' in navigator && 'getDirectory' in navigator.storage) {
      const dir = await jobDirectory(job.id);
      handle = await dir.getFileHandle('output.bin', { create: true });
      writable = await handle.createWritable();
      target = new StreamTarget(writable as unknown as WritableStream<{ type: 'write'; data: Uint8Array<ArrayBuffer>; position: number }>);
    } else {
      if (file.size > FFMPEG_INPUT_LIMIT) throw new Error('OPFS is unavailable. Use files smaller than 128 MB.');
      target = new BufferTarget();
    }
    const output = new Output({ target, format: format === 'mp4' ? new Mp4OutputFormat({ fastStart: 'fragmented' }) : new WebMOutputFormat() });
    const conversion = await Conversion.init({ input, output, tracks: 'primary', showWarnings: false, tags: {}, ...plan });
    const blocked = conversion.discardedTracks.filter(t => t.reason !== 'discarded_by_user' && t.reason !== 'max_track_count_reached' && t.reason !== 'max_track_count_of_type_reached');
    if (copied && blocked.some(t => t.reason === 'cannot_copy')) {
      if (job.toolId === 'video-convert') throw new UserError(`This video cannot be placed in ${format === 'mp4' ? 'an MP4' : 'a WebM'} file without re-encoding. Turn off fast remux and try again.`);
      // A stream copy into this container is not possible here. FFmpeg can still try, or re-encode.
      throw new Error('This video cannot be copied into the chosen format without re-encoding');
    }
    if (!conversion.isValid || blocked.length) throw new Error('This browser cannot decode or encode the required tracks');
    conversion.onProgress = n => progress(n, copied ? 'Copying video' : 'Encoding video');
    await conversion.execute();
    writable = undefined;
    const mime = 'video/' + format;
    const blob = handle ? await handle.getFile() : new Blob([(target as BufferTarget).buffer!], { type: mime });
    return { name: `${baseName(file)}-${SUFFIX[job.toolId]}.${format}`, blob: blob.slice(0, blob.size, mime) };
  } finally {
    if (writable) await writable.abort().catch(() => {});
    input.dispose();
  }
}

// ---------------------------------------------------------------------------------------------------------------
// Local FFmpeg engine
// ---------------------------------------------------------------------------------------------------------------

interface FfmpegCore {
  FS: { writeFile(name: string, data: Uint8Array): void; readFile(name: string): Uint8Array; readdir(path: string): string[]; unlink(name: string): void };
  exec(...args: string[]): number;
  ffprobe(...args: string[]): number;
  reset(): void;
  setLogger(logger: (entry: { type: string; message: string }) => void): void;
  setProgress(handler: (entry: { progress: number }) => void): void;
  ret: number;
  exit?: () => void;
}
interface VideoStream { codec: string; width: number; height: number; fps: number; }
interface AudioStream { codec: string; channels: number; }
interface MediaInfo { duration: number; formatName: string; video?: VideoStream; audio?: AudioStream; raw: ProbeResult; }
interface ProbeStream { index: number; codec_type?: string; codec_name?: string; codec_long_name?: string; profile?: string; width?: number; height?: number; pix_fmt?: string; avg_frame_rate?: string; r_frame_rate?: string; sample_rate?: string; channels?: number; channel_layout?: string; bit_rate?: string; duration?: string; nb_frames?: string; tags?: Record<string, string>; disposition?: Record<string, number>; side_data_list?: { rotation?: number }[]; }
interface ProbeResult { streams?: ProbeStream[]; format?: { format_name?: string; format_long_name?: string; duration?: string; size?: string; bit_rate?: string; tags?: Record<string, string> }; }
interface Ffmpeg {
  /** Copies an input file into the engine and returns the name to use on the command line. */
  add(file: File): Promise<string>;
  probe(name: string, label: string): MediaInfo;
  /** Runs FFmpeg. Returns false when it fails and `optional` is set, otherwise throws. */
  run(args: string[], stage: string, optional?: boolean): boolean;
  read(name: string): Uint8Array<ArrayBuffer>;
  list(prefix: string): string[];
  close(): void;
}

async function openFfmpeg(job: FileJob, progress: Report): Promise<Ffmpeg> {
  if (job.inputs.reduce((sum, f) => sum + f.size, 0) > FFMPEG_INPUT_LIMIT) throw new Error('INSUFFICIENT_MEMORY: The compatibility engine accepts files up to 128 MB.');
  progress(null, 'Loading local compatibility engine (about 32 MB)');
  const mode = globalThis.crossOriginIsolated && job.options.multithread === true ? 'multi' : 'single';
  const path = `/engines/ffmpeg/${mode}/`;
  let core: FfmpegCore;
  try {
    const module = await import(/* @vite-ignore */ path + 'ffmpeg-core.js');
    core = await module.default({ locateFile: (name: string) => path + name, mainScriptUrlOrBlob: new URL(path + 'ffmpeg-core.js', self.location.origin).href + '#' + btoa(JSON.stringify({ wasmURL: new URL(path + 'ffmpeg-core.wasm', self.location.origin).href, workerURL: new URL(path + 'ffmpeg-core.worker.js', self.location.origin).href })) });
  } catch {
    throw new Error('The local FFmpeg engine could not be loaded. Go online once, or download the compatibility pack from the Offline ready panel, then try again.');
  }
  let stdout: string[] = [];
  let stderr: string[] = [];
  let stage = '';
  core.setLogger(({ type, message }) => { (type === 'stdout' ? stdout : stderr).push(message); });
  core.setProgress(({ progress: n }) => progress(Number.isFinite(n) && n >= 0 && n <= 1 ? n : null, stage));
  let count = 0;
  const execute = (probe: boolean, args: string[]) => {
    stdout = []; stderr = []; core.reset();
    // ffprobe does not report an exit code through `ret`, so its output is what gets checked.
    try { if (probe) { core.ffprobe(...args); return true; } core.exec(...args); return core.ret === 0; } catch { return false; }
  };
  return {
    async add(file) {
      const name = `in${count++}.${extensionOf(file)}`;
      core.FS.writeFile(name, new Uint8Array(await file.arrayBuffer()));
      return name;
    },
    probe(name, label) {
      const ok = execute(true, ['-v', 'error', '-show_format', '-show_streams', '-of', 'json', name]);
      let raw: ProbeResult = {};
      try { raw = JSON.parse(stdout.join('\n')) as ProbeResult; } catch { /* reported below */ }
      const streams = raw.streams ?? [];
      if (!ok || !streams.length) throw new UserError(`"${label}" could not be read as audio or video. It may be damaged or in a format this tool does not support.`);
      const video = streams.find(s => s.codec_type === 'video' && !s.disposition?.attached_pic);
      const audio = streams.find(s => s.codec_type === 'audio');
      const turned = Math.abs(Number(video?.side_data_list?.find(d => d.rotation !== undefined)?.rotation ?? video?.tags?.rotate ?? 0)) % 180 === 90;
      const [rateTop, rateBottom] = String(video?.avg_frame_rate && video.avg_frame_rate !== '0/0' ? video.avg_frame_rate : video?.r_frame_rate ?? '0/1').split('/').map(Number);
      const fps = rateTop > 0 && rateBottom > 0 ? rateTop / rateBottom : 0;
      const duration = Number(raw.format?.duration) || Math.max(0, ...streams.map(s => Number(s.duration) || 0));
      return {
        duration, formatName: raw.format?.format_name ?? '', raw,
        // FFmpeg applies rotation metadata while decoding, so filters see the displayed size.
        video: video ? { codec: video.codec_name ?? '', width: Number(turned ? video.height : video.width) || 0, height: Number(turned ? video.width : video.height) || 0, fps } : undefined,
        audio: audio ? { codec: audio.codec_name ?? '', channels: Number(audio.channels) || 2 } : undefined,
      };
    },
    run(args, label, optional = false) {
      stage = label; progress(null, label);
      if (execute(false, ['-nostdin', '-hide_banner', '-y', ...args])) return true;
      if (optional) return false;
      const detail = [...stderr].reverse().find(line => /error|invalid|unsupported|not supported|unable|could not|no such|failed|incorrect/i.test(line) && !/^Conversion failed|^Aborted/.test(line));
      throw new Error('The local FFmpeg engine could not process this file. It may be damaged or use a codec that is not available.' + (detail ? ' Detail: ' + detail.replace(/^\[[^\]]*\]\s*/, '').trim() : ''));
    },
    read(name) { return new Uint8Array(core.FS.readFile(name)); },
    list(prefix) { return core.FS.readdir('.').filter(name => name.startsWith(prefix)).sort(); },
    close() { core.exit?.(); },
  };
}

type AudioPart = 'encode' | 'stereo' | 'none';
/** Surround layouts are folded down to stereo, which every encoder here accepts. */
const audioPart = (info: MediaInfo): AudioPart => (!info.audio ? 'none' : info.audio.channels > 2 ? 'stereo' : 'encode');
/** Encoder arguments shared by every FFmpeg job that writes a video. */
function encoderArgs(format: Format, o: Options, parts: { video: 'encode' | 'copy'; audio: AudioPart }) {
  const args: string[] = [];
  // The VP9 encoder of the single-thread WASM build crashes, so WebM is written as VP8 here. Browser codecs give VP9 and Opus.
  if (parts.video === 'copy') args.push('-c:v', 'copy');
  else if (format === 'webm') args.push('-c:v', 'libvpx', '-deadline', 'realtime', '-cpu-used', '4', '-pix_fmt', 'yuv420p', '-b:v', videoKbps(o) + 'k');
  else args.push('-c:v', 'libx264', '-preset', 'veryfast', '-pix_fmt', 'yuv420p', '-b:v', videoKbps(o) + 'k');
  if (parts.audio === 'none') args.push('-an');
  // The Opus encoder of this build crashes on stereo input, so WebM audio is written as stereo Vorbis instead.
  else if (format === 'webm') args.push('-c:a', 'libvorbis', '-b:a', audioKbps(o) + 'k', '-ac', '2');
  else args.push('-c:a', 'aac', '-b:a', audioKbps(o) + 'k', ...(parts.audio === 'stereo' ? ['-ac', '2'] : []));
  args.push('-map_metadata', '-1', '-map_chapters', '-1');
  if (format === 'mp4') args.push('-movflags', '+faststart');
  return args;
}
const EVEN_SIZE = 'scale=trunc(iw/2)*2:trunc(ih/2)*2';
const canCopyVideo = (format: Format, codec: string) => (format === 'mp4' ? codec === 'h264' : ['vp8', 'vp9', 'av1'].includes(codec));
const canCopyAudio = (format: Format, codec: string) => (format === 'mp4' ? ['aac', 'mp3'].includes(codec) : ['opus', 'vorbis'].includes(codec));
const videoFile = (job: FileJob, ff: Ffmpeg, name: string, format: string): OutputFile => ({ name: `${baseName(job.inputs[0])}-${SUFFIX[job.toolId]}.${format}`, blob: new Blob([ff.read(name)], { type: format === 'mp4' ? 'video/mp4' : format === 'webm' ? 'video/webm' : format === 'mov' ? 'video/quicktime' : format === 'mkv' ? 'video/x-matroska' : format === 'avi' ? 'video/x-msvideo' : 'video/mp4' }) });

function requireVideo(info: MediaInfo, label: string): VideoStream {
  if (!info.video || !info.video.width || !info.video.height) throw new UserError(`"${label}" has no video track.`);
  return info.video;
}

async function ffmpegTool(job: FileJob, ff: Ffmpeg): Promise<OutputFile[]> {
  switch (job.toolId) {
    case 'video-mix-audio': return [await mixAudio(job, ff)];
    case 'video-merge': return [await merge(job, ff)];
    case 'video-thumbnails': return thumbnails(job, ff);
    case 'video-loop': return [await loop(job, ff)];
    case 'video-reverse': return [await reverse(job, ff)];
    case 'media-metadata': return [await metadataReport(job, ff)];
    case 'video-metadata': return [job.options.action === 'strip' ? await stripMetadata(job, ff) : await metadataReport(job, ff)];
    case 'media-gif-extract': return gifFrames(job, ff);
    case 'media-create-gif': return [await createGif(job, ff)];
    default: return [await transcode(job, ff)];
  }
}

/** FFmpeg version of the browser-codec jobs: compress, convert, trim, crop and rotate. */
async function transcode(job: FileJob, ff: Ffmpeg): Promise<OutputFile> {
  const o = job.options;
  const format = formatOf(o);
  const out = 'output.' + format;
  const source = await ff.add(job.inputs[0]);
  const info = ff.probe(source, job.inputs[0].name);
  const video = requireVideo(info, job.inputs[0].name);
  const streams = ['-map', '0:v:0', '-map', '0:a:0?'];
  if (job.toolId === 'video-convert' && o.remux === true) {
    if (!ff.run(['-i', source, ...streams, '-c', 'copy', '-map_metadata', '-1', out], 'Copying video', true)) throw new UserError(`This video cannot be placed in ${format === 'mp4' ? 'an MP4' : 'a WebM'} file without re-encoding. Turn off fast remux and try again.`);
    return videoFile(job, ff, out, format);
  }
  const before: string[] = [];
  const after: string[] = [];
  const filters: string[] = [];
  let shown = { width: video.width, height: video.height };
  let audio = audioPart(info);
  if (job.toolId === 'video-trim') {
    const range = trimRange(o, info.duration);
    before.push('-ss', String(range.start));
    after.push('-t', String(range.end - range.start));
    const copyable = canCopyVideo(format, video.codec) && (!info.audio || canCopyAudio(format, info.audio.codec));
    if (o.fastTrim === true && copyable && ff.run([...before, '-i', source, ...after, ...streams, '-c', 'copy', '-avoid_negative_ts', 'make_zero', '-map_metadata', '-1', out], 'Copying video', true)) return videoFile(job, ff, out, format);
  } else if (job.toolId === 'video-crop') {
    const rect = cropRect(o, video.width, video.height);
    filters.push(`crop=${rect.width}:${rect.height}:${rect.left}:${rect.top}`);
    shown = rect;
  } else if (job.toolId === 'video-rotate') {
    const turn = rotation(o);
    if (turn.mute) audio = 'none';
    if (!turn.changesPicture && canCopyVideo(format, video.codec)) {
      ff.run(['-i', source, '-map', '0:v:0', '-c:v', 'copy', '-an', '-map_metadata', '-1', out], 'Removing audio');
      return videoFile(job, ff, out, format);
    }
    if (turn.degrees === 90) filters.push('transpose=1');
    else if (turn.degrees === 270) filters.push('transpose=2');
    else if (turn.degrees === 180) filters.push('hflip', 'vflip');
    if (turn.flipH) filters.push('hflip');
    if (turn.flipV) filters.push('vflip');
    if (turn.degrees === 90 || turn.degrees === 270) shown = { width: video.height, height: video.width };
  }
  const size = targetSize(o, shown.width, shown.height);
  filters.push(size ? `scale=${size.width}:${size.height}` : EVEN_SIZE);
  ff.run([...before, '-i', source, ...after, ...streams, '-vf', filters.join(','), ...encoderArgs(format, o, { video: 'encode', audio }), out], 'Encoding with compatibility engine');
  return videoFile(job, ff, out, format);
}

async function mixAudio(job: FileJob, ff: Ffmpeg): Promise<OutputFile> {
  const o = job.options;
  if (job.inputs.length !== 2) throw new UserError('Select exactly two files: one video and one audio file.');
  const names = [await ff.add(job.inputs[0]), await ff.add(job.inputs[1])];
  const infos = names.map((name, i) => ff.probe(name, job.inputs[i].name));
  const videoIndex = infos.findIndex(info => info.video);
  if (videoIndex < 0) throw new UserError('Neither file has a video track. Select one video and one audio file.');
  const audioIndex = 1 - videoIndex;
  if (!infos[audioIndex].audio) throw new UserError(`"${job.inputs[audioIndex].name}" has no audio track. Select one video and one audio file.`);
  const info = infos[videoIndex];
  const format = formatOf(o);
  const out = 'output.' + format;
  const mix = o.mixMode === 'mix' && !!info.audio;
  const args = ['-i', names[videoIndex], '-i', names[audioIndex]];
  // The new audio starts with the video. The result always keeps the video's length.
  if (mix) args.push('-filter_complex', '[0:a:0][1:a:0]amix=inputs=2:duration=first:dropout_transition=0:normalize=0,alimiter=limit=0.97:level=disabled[mixed]', '-map', '0:v:0', '-map', '[mixed]');
  else args.push('-map', '0:v:0', '-map', '1:a:0');
  const copy = canCopyVideo(format, info.video!.codec);
  if (!copy) args.push('-vf', EVEN_SIZE);
  if (info.duration > 0) args.push('-t', String(info.duration));
  ff.run([...args, ...encoderArgs(format, o, { video: copy ? 'copy' : 'encode', audio: 'stereo' }), out], mix ? 'Mixing audio' : 'Replacing audio');
  return { name: `${baseName(job.inputs[videoIndex])}-${SUFFIX[job.toolId]}.${format}`, blob: new Blob([ff.read(out)], { type: 'video/' + format }) };
}

async function merge(job: FileJob, ff: Ffmpeg): Promise<OutputFile> {
  const o = job.options;
  if (job.inputs.length < 2) throw new UserError('Select at least two videos to merge.');
  const format = formatOf(o);
  const out = 'output.' + format;
  const names: string[] = [];
  const infos: MediaInfo[] = [];
  for (const file of job.inputs) {
    const name = await ff.add(file);
    names.push(name);
    const info = ff.probe(name, file.name);
    requireVideo(info, file.name);
    infos.push(info);
  }
  // Every clip is fitted to the first clip's frame size and frame rate, with bars where the shape differs.
  const width = even(infos[0].video!.width);
  const height = even(infos[0].video!.height);
  const fps = infos[0].video!.fps > 0 ? Math.min(infos[0].video!.fps, 60) : 30;
  const withAudio = infos.some(info => info.audio);
  const chains: string[] = [];
  let pads = '';
  infos.forEach((info, i) => {
    chains.push(`[${i}:v:0]scale=${width}:${height}:force_original_aspect_ratio=decrease,pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2,setsar=1,fps=${fps},format=yuv420p[v${i}]`);
    pads += `[v${i}]`;
    if (!withAudio) return;
    chains.push(info.audio ? `[${i}:a:0]aresample=44100,aformat=sample_fmts=fltp:channel_layouts=stereo[a${i}]` : `anullsrc=r=44100:cl=stereo,atrim=duration=${Math.max(info.duration, 0.1)}[a${i}]`);
    pads += `[a${i}]`;
  });
  chains.push(`${pads}concat=n=${infos.length}:v=1:a=${withAudio ? 1 : 0}[v]${withAudio ? '[a]' : ''}`);
  const args = names.flatMap(name => ['-i', name]);
  args.push('-filter_complex', chains.join(';'), '-map', '[v]');
  if (withAudio) args.push('-map', '[a]');
  ff.run([...args, ...encoderArgs(format, o, { video: 'encode', audio: withAudio ? 'stereo' : 'none' }), out], 'Merging videos');
  return videoFile(job, ff, out, format);
}

async function thumbnails(job: FileJob, ff: Ffmpeg): Promise<OutputFile[]> {
  const interval = Number(job.options.interval);
  if (!(interval > 0)) throw new UserError('Choose an interval greater than 0 seconds.');
  const file = job.inputs[0];
  const source = await ff.add(file);
  const info = ff.probe(source, file.name);
  requireVideo(info, file.name);
  const count = Math.max(1, Math.ceil(Math.max(info.duration, 0) / interval - 1e-6));
  if (count > MAX_STILL_FRAMES) throw new UserError(`That would create ${count} images. Choose an interval of at least ${seconds(Math.ceil(info.duration / MAX_STILL_FRAMES * 10) / 10)} seconds to stay under ${MAX_STILL_FRAMES}.`);
  // The default optimal Huffman pass of this build's JPEG encoder stalls, so the standard tables are used.
  const jpeg = ['-q:v', '2', '-huffman', 'default'];
  if (interval >= 1) {
    // Seeking to each moment is far quicker than decoding everything in between.
    for (let i = 0; i < count; i++) ff.run(['-ss', String(i * interval), '-i', source, '-map', '0:v:0', '-frames:v', '1', ...jpeg, `frame-${String(i + 1).padStart(3, '0')}.jpg`], `Extracting frame ${i + 1} of ${count}`, i > 0);
  } else {
    ff.run(['-i', source, '-map', '0:v:0', '-vf', `select=isnan(prev_selected_t)+gte(t-prev_selected_t\\,${interval - 1e-4})`, '-fps_mode', 'vfr', ...jpeg, 'frame-%03d.jpg'], 'Extracting frames');
  }
  const frames = ff.list('frame-').map(name => ({ name: `${baseName(file)}-${name}`, blob: new Blob([ff.read(name)], { type: 'image/jpeg' }) }));
  if (!frames.length) throw new Error('No frames could be read from this video.');
  return frames;
}

async function loop(job: FileJob, ff: Ffmpeg): Promise<OutputFile> {
  const o = job.options;
  const count = Math.round(Number(o.count) || 0);
  if (count < 2 || count > 100) throw new UserError('Choose a loop count between 2 and 100.');
  const file = job.inputs[0];
  if (file.size * count > 4 * FFMPEG_INPUT_LIMIT) throw new UserError(`Looping this video ${count} times would make a file of about ${megabytes(file.size * count)} MB, more than the local engine can hold. Choose a lower loop count.`);
  const format = formatOf(o);
  const out = 'output.' + format;
  const source = await ff.add(file);
  const info = ff.probe(source, file.name);
  const video = requireVideo(info, file.name);
  const input = ['-stream_loop', String(count - 1), '-i', source, '-map', '0:v:0', '-map', '0:a:0?'];
  const copyable = canCopyVideo(format, video.codec) && (!info.audio || canCopyAudio(format, info.audio.codec));
  if (copyable && ff.run([...input, '-c', 'copy', '-map_metadata', '-1', ...(format === 'mp4' ? ['-movflags', '+faststart'] : []), out], 'Repeating video', true)) return videoFile(job, ff, out, format);
  ff.run([...input, '-vf', EVEN_SIZE, ...encoderArgs(format, o, { video: 'encode', audio: audioPart(info) }), out], 'Repeating video');
  return videoFile(job, ff, out, format);
}

async function reverse(job: FileJob, ff: Ffmpeg): Promise<OutputFile> {
  const o = job.options;
  const file = job.inputs[0];
  const format = formatOf(o);
  const out = 'output.' + format;
  const source = await ff.add(file);
  const info = ff.probe(source, file.name);
  const video = requireVideo(info, file.name);
  // Reversing keeps every decoded frame in memory at once.
  const buffered = info.duration * (video.fps || 30) * video.width * video.height * 1.5;
  if (buffered > FRAME_BUFFER_LIMIT) throw new UserError('This video is too long to reverse in the browser at this size. Trim it to a shorter clip or reduce its resolution first.');
  const args = ['-i', source, '-map', '0:v:0', '-map', '0:a:0?', '-vf', 'reverse,' + EVEN_SIZE];
  if (info.audio && o.audio !== false) args.push('-af', 'areverse');
  ff.run([...args, ...encoderArgs(format, o, { video: 'encode', audio: audioPart(info) }), out], 'Reversing video');
  return videoFile(job, ff, out, format);
}

const STRIP_CONTAINERS = ['mp4', 'm4v', 'mov', 'webm', 'mkv', 'avi'];
async function stripMetadata(job: FileJob, ff: Ffmpeg): Promise<OutputFile> {
  const file = job.inputs[0];
  const source = await ff.add(file);
  requireVideo(ff.probe(source, file.name), file.name);
  // Streams are copied bit for bit into the same kind of container. Only tags, chapters and data tracks are left out.
  const format = STRIP_CONTAINERS.includes(extensionOf(file)) ? extensionOf(file) : 'mkv';
  const out = 'output.' + format;
  const clean = ['-map_metadata', '-1', '-map_chapters', '-1', '-c', 'copy', '-fflags', '+bitexact', '-flags:v', '+bitexact', '-flags:a', '+bitexact'];
  if (!ff.run(['-i', source, '-map', '0:v', '-map', '0:a?', '-map', '0:s?', ...clean, out], 'Removing metadata', true)) ff.run(['-i', source, '-map', '0:v', '-map', '0:a?', ...clean, out], 'Removing metadata');
  return videoFile(job, ff, out, format);
}

function describeTags(tags: Record<string, string> | undefined, indent: string) {
  return Object.entries(tags ?? {}).map(([key, value]) => `${indent}${key}: ${value}`);
}
const kbps = (bits: string | undefined) => (Number(bits) > 0 ? Math.round(Number(bits) / 1000) + ' kb/s' : '');
function clock(total: number) {
  const whole = Math.floor(total);
  return `${Math.floor(whole / 3600)}:${String(Math.floor(whole / 60) % 60).padStart(2, '0')}:${String(whole % 60).padStart(2, '0')}.${String(Math.floor((total - whole) * 100)).padStart(2, '0')}`;
}

async function metadataReport(job: FileJob, ff: Ffmpeg): Promise<OutputFile> {
  const file = job.inputs[0];
  const info = ff.probe(await ff.add(file), file.name);
  const format = info.raw.format ?? {};
  const lines = [`File: ${file.name}`, `Size: ${file.size.toLocaleString('en-US')} bytes`, `Container: ${format.format_long_name ?? 'Unknown'} (${format.format_name ?? 'unknown'})`];
  if (info.duration > 0) lines.push(`Duration: ${clock(info.duration)} (${seconds(info.duration)} seconds)`);
  if (kbps(format.bit_rate)) lines.push(`Overall bitrate: ${kbps(format.bit_rate)}`);
  const formatTags = describeTags(format.tags, '  ');
  lines.push('', 'Tags:', ...(formatTags.length ? formatTags : ['  (none)']));
  for (const stream of info.raw.streams ?? []) {
    const kind = stream.disposition?.attached_pic ? 'Cover image' : stream.codec_type === 'video' ? 'Video' : stream.codec_type === 'audio' ? 'Audio' : stream.codec_type === 'subtitle' ? 'Subtitles' : 'Data';
    lines.push('', `Stream ${stream.index + 1} - ${kind}`, `  Codec: ${stream.codec_name ?? 'unknown'}${stream.profile ? ` (${stream.profile})` : ''}${stream.codec_long_name ? ` - ${stream.codec_long_name}` : ''}`);
    if (stream.codec_type === 'video') {
      lines.push(`  Resolution: ${stream.width} x ${stream.height}`);
      const [top, bottom] = String(stream.avg_frame_rate ?? '').split('/').map(Number);
      if (top > 0 && bottom > 0) lines.push(`  Frame rate: ${Math.round(top / bottom * 100) / 100} fps`);
      if (stream.pix_fmt) lines.push(`  Pixel format: ${stream.pix_fmt}`);
      const turn = stream.side_data_list?.find(d => d.rotation !== undefined)?.rotation ?? stream.tags?.rotate;
      if (turn !== undefined) lines.push(`  Rotation: ${turn} degrees`);
    } else if (stream.codec_type === 'audio') {
      if (stream.sample_rate) lines.push(`  Sample rate: ${stream.sample_rate} Hz`);
      if (stream.channels) lines.push(`  Channels: ${stream.channels}${stream.channel_layout ? ` (${stream.channel_layout})` : ''}`);
    }
    if (kbps(stream.bit_rate)) lines.push(`  Bitrate: ${kbps(stream.bit_rate)}`);
    if (Number(stream.duration) > 0) lines.push(`  Duration: ${seconds(Number(stream.duration))} seconds`);
    if (Number(stream.nb_frames) > 0) lines.push(`  Frames: ${stream.nb_frames}`);
    const streamTags = describeTags(stream.tags, '    ');
    if (streamTags.length) lines.push('  Tags:', ...streamTags);
  }
  return { name: `${baseName(file)}-metadata.txt`, blob: new Blob([lines.join('\n') + '\n'], { type: 'text/plain' }) };
}

async function gifFrames(job: FileJob, ff: Ffmpeg): Promise<OutputFile[]> {
  const file = job.inputs[0];
  const source = await ff.add(file);
  const info = ff.probe(source, file.name);
  if (!/\bgif\b/.test(info.formatName) || !info.video) throw new UserError(`"${file.name}" is not a GIF image.`);
  ff.run(['-i', source, '-fps_mode', 'passthrough', 'frame-%04d.png'], 'Extracting frames');
  const frames = ff.list('frame-').map(name => ({ name: `${baseName(file)}-${name}`, data: ff.read(name) }));
  if (!frames.length) throw new Error('No frames could be read from this GIF.');
  if (job.options.output === 'images') return frames.map(frame => ({ name: frame.name, blob: new Blob([frame.data], { type: 'image/png' }) }));
  // PNG data is already compressed, so the archive only stores it.
  const zipped = zipSync(Object.fromEntries(frames.map(frame => [frame.name, frame.data])), { level: 0 });
  return [{ name: `${baseName(file)}-frames.zip`, blob: new Blob([new Uint8Array(zipped)], { type: 'application/zip' }) }];
}

const STILL_EXTENSIONS = ['jpg', 'jpeg', 'png', 'webp'];
async function createGif(job: FileJob, ff: Ffmpeg): Promise<OutputFile> {
  const o = job.options;
  const maxWidth = clamp(Math.round(Number(o.width) || 480), 10, 1920);
  const loops = o.loop !== false ? '0' : '-1';
  const palette = 'split[frames][sample];[sample]palettegen[palette];[frames][palette]paletteuse';
  const stills = job.inputs.filter(file => STILL_EXTENSIONS.includes(extensionOf(file)) || file.type.startsWith('image/'));
  const first = job.inputs[0];
  const result = (): OutputFile => ({ name: `${baseName(first)}.gif`, blob: new Blob([ff.read('output.gif')], { type: 'image/gif' }) });
  if (stills.length === job.inputs.length) {
    const hold = Number(o.frameSeconds) || 0.5;
    if (hold < 0.02 || hold > 60) throw new UserError('Choose between 0.02 and 60 seconds per image.');
    const names: string[] = [];
    const infos: MediaInfo[] = [];
    for (const file of job.inputs) {
      const name = await ff.add(file);
      names.push(name);
      const info = ff.probe(name, file.name);
      requireVideo(info, file.name);
      infos.push(info);
    }
    // Every image is fitted inside the first image's frame, which is scaled down to the maximum width if needed.
    const width = Math.min(maxWidth, infos[0].video!.width);
    const height = Math.max(1, Math.round(infos[0].video!.height * width / infos[0].video!.width));
    if (names.length * width * height * 4 > FRAME_BUFFER_LIMIT) throw new UserError('These images are too large to combine in the browser. Use fewer images or a smaller maximum width.');
    const chains = names.map((_, i) => `[${i}:v:0]scale=${width}:${height}:force_original_aspect_ratio=decrease:flags=lanczos,format=rgba,pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2:color=black@0,setsar=1[f${i}]`);
    chains.push(`${names.map((_, i) => `[f${i}]`).join('')}concat=n=${names.length}:v=1:a=0,setpts=N*${hold}/TB,${palette}`);
    ff.run([...names.flatMap(name => ['-i', name]), '-filter_complex', chains.join(';'), '-fps_mode', 'passthrough', '-final_delay', String(Math.round(hold * 100)), '-loop', loops, 'output.gif'], 'Building GIF');
    return result();
  }
  if (stills.length || job.inputs.length !== 1) throw new UserError('Select one video, or one or more images.');
  const fps = clamp(Number(o.fps) || 10, 1, 60);
  const source = await ff.add(first);
  const info = ff.probe(source, first.name);
  const video = requireVideo(info, first.name);
  const width = Math.min(maxWidth, video.width);
  const height = video.height * width / video.width;
  // The palette pass keeps every frame in memory until the palette is known.
  if (info.duration * fps * width * height * 4 > FRAME_BUFFER_LIMIT) throw new UserError('This GIF would be too large to build in the browser. Lower the frame rate or the maximum width, or trim the video first.');
  ff.run(['-i', source, '-map', '0:v:0', '-vf', `fps=${fps},scale=${width}:-1:flags=lanczos,${palette}`, '-loop', loops, 'output.gif'], 'Building GIF');
  return result();
}
